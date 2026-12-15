# Migrating to dynwinrt-jsx 1.0

## Progressive package entry points

`dynwinrt-jsx` exposes four consolidated entry points (plus `./jsx-runtime` and
`./jsx-dev-runtime`):

```ts
import { signal, For, createWinUIControls, runApp, thickness, styles } from 'dynwinrt-jsx'
import { defineWinUIHost, createWinUIWorkerRuntime, workerRuntimePlugin } from 'dynwinrt-jsx/host'
import { createRenderer, native, adapter, ownProjected, useProjected } from 'dynwinrt-jsx/native'
import { createDiagnosticChannel, inspectReactiveScopes } from 'dynwinrt-jsx/diagnostics'
```

The earlier `/core`, `/controls`, `/winui`, and `/worker` subpaths were
consolidated into these four entry points in v2.

Additional compatible ergonomics:

- `createWinUIControls(bindings)` lazily creates typed control components from
  a generated binding namespace;
- `showContentDialog({ renderer, dialog, xamlRoot, content })` complements the
  positional signature;
- `createWinUIThemeController({ bindings, ... })` derives generated theme enum
  pairs;
- `AsyncActionContext.throwIfAborted()` forwards to its AbortSignal.

The creator keeps `dashboard` as the default and adds
`--template minimal` for the Counter starter.

## Renderer cleanup and implicit text ownership

Native release failures now remain retryable through every mounted subtree
shape, including fragments and dynamic branches. A failed `dispose()` retains
unfinished child records; retry the same handle rather than replacing it.
Successfully completed cleanup and ref clearing are not repeated.

Objects returned by a custom `RendererOptions.createText()` are owned by the
renderer and now count toward native diagnostics and inspector snapshots.
Return a fresh object per call and let `releaseNative()` release it; do not
also release it from application cleanup. Counts can be higher while primitive
JSX text is mounted, and return to their prior baseline after disposal. Raw
primitive children without `createText()` are unchanged.

## Worker state schemas and protocol

`createStateBridge()`, `createWinUIWorkerRuntime()`, and `defineWinUIHost()`
now require runtime-state validators. Persisted-state validation remains
separate because the initialized Worker state can contain additional fields:

```ts
createStateBridge(transport, {
  role: 'client',
  initial,
  validate: isAppState,
})

createWinUIWorkerRuntime<AppState>({
  moduleId: './dist/app.js',
  validateState: isAppState,
})
```

`defineWinUIHost()` uses `state.validate` for persisted JSON and
`state.validateState` for the initialized and bridged state. The internal wire
protocol is now `dynwinrt-jsx.state.v2`; both Host and Worker must use the same
framework release. Applications can add typed incremental `patch`, Client to
Host `commands`, and Host to Client `events`. Invalid synchronization rejects
`ready`, while later invalid or conflicting messages retain or restore the
last authoritative state and publish `lastDiagnostic`.

## Keyed list indexes

`For` now keeps an entry mounted when it moves. Read its index signal inside a computed value:

```tsx
<For each={items} key={(item) => item.id}>
  {(item, index) => (
    <UI.TextBlock
      text={computed(() => `${index.value + 1}. ${item.title}`)}
    />
  )}
</For>
```

Code that treated the second argument as a number must use `index.value`.

## Binding helpers

Bindings are declarative JSX props:

```tsx
const name = signal('')

<UI.TextBlock {...bind.oneWay(name, 'text')} />
<UI.TextBox
  {...bind.twoWay(name, 'text', 'onTextChanged')}
/>
```

The default two-way reader uses `sender[property]`. Pass a fourth callback for events whose value comes from another location. Two-way bindings suppress delayed programmatic echoes using logical value equality; pass a fifth equality callback for projected reference types with domain-specific identity.

## WinUI values

The WinUI renderer converts Boolean `isChecked` values to generated nullable Boolean references and converts primitive `content` or `header` values to `TextBlock`.

```tsx
<UI.CheckBox isChecked={complete} />
<UI.ToggleSwitch header="Dark theme" />
```

Manual `PropertyValue.createBoolean()` wrappers are no longer needed for these JSX properties. `null` remains valid only when the generated native property is nullable; non-nullable controls such as `ToggleSplitButton` now reject it in TSX and at runtime.

Use the struct helpers instead of repeating object literals:

```tsx
<UI.Border
  padding={thickness(12)}
  cornerRadius={cornerRadius(8)}
/>
```

When changing theme at runtime, pass the theme signal as the third argument so a resource is looked up again:

```tsx
resource('CardBackgroundFillColorDefaultBrush', fallbackBrush, darkTheme)
```

Apply `Application.current.requestedTheme` in the same `batch()` as the signal update so resource effects run only after WinUI has switched theme.

Object-valued properties can use the generated-constructor helpers:

```tsx
const uri = createUri(Uri, 'ms-appx:///Assets/Logo.png')
const source = createBitmapImage(BitmapImage, uri)
const font = createFontFamily(FontFamily, 'Segoe UI Variable Text')
const brush = createSolidColorBrush(SolidColorBrush, color(0, 120, 212))
```

The helpers also cover `BitmapIcon`, relative URIs, and injected
`IReference<T>` boxing through `createReferenceBoxing()` and `boxNullable()`.
Create these projected objects only on the WinUI STA.

## Specialized native adapters

Use the `adapter` descriptors in `native()` instead of adding repeated
`setProperty` branches for collection-valued properties or named JSX slots.
Direct writable generated properties remain unchanged.

```tsx
const Navigation = native<
  NavigationView,
  { menuItems?: MaybeSignal<readonly NavigationViewItem[]> }
>(NavigationView, {
  adapters: {
    menuItems: adapter.collection({
      get: (instance) => {
        const items = instance.menuItems
        if (!items) throw new Error('NavigationView.menuItems is unavailable.')
        return items
      },
    }),
  },
})
```

Available descriptors classify one-way, initial-only, controlled, coercing,
reference, collection, single-slot, and collection-slot behavior. Adapter-owned
slots now dispose their child scopes with the native control.

With preview.24 bindings, a collection getter may return `null`. Treat an
absent selection as empty when displaying a count, but require the collection
before mutating it. A missing collection must not silently drop a write.

Property descriptors can opt into `afterChildren` or `afterMount` application
with `adapter.withPhase()`. The default remains `beforeChildren`. Selection
controls now use `afterChildren` directly instead of delaying model values with
wrapper signals. Reactive writes in these later phases run after ordinary
effects in the same flush, so batched item and selection updates preserve their
declared order. Native event props are connected after `afterChildren`
properties; initial programmatic writes therefore no longer invoke raw event
handlers during mount.

Controlled adapters keep the JSX source authoritative. A native change is
forwarded once; if its callback leaves the source signal unchanged, the latest
model value is written back to the control. Transactional `rollback` is
available only with `synchronous` or `setterScope` echo mode. Deferred rollback
is rejected because the failed-write and rollback echoes cannot be identified
reliably.

## Custom attached properties

Pass generated static setters through `createWinUIRenderer()`:

```tsx
createWinUIRenderer(bindings, {
  attachedProperties: {
    dock: { owner: DockPanel, method: 'setDock' },
  },
})
```

Unlike optional built-in registrations, an invalid custom registration throws
when the renderer is created.

## WinUI renderer presets

Pass the complete generated namespace to `createWinUIRendererPreset()` instead
of manually maintaining a renderer-only binding list:

```ts
import * as WinUIBindings from '#winapp/bindings'

const preset = createWinUIRendererPreset(WinUIBindings)
const renderer = preset.createRenderer()
```

The old `createWinUIRenderer(bindings, options)` API remains supported.
Presets expose detected capabilities and produce actionable errors when JSX
uses a missing nullable Boolean, text, or projected collection binding.

## Scoped overlays

For reusable tips, `createTeachingTip()` owns the current content scope across
open/close cycles.
Pass a TeachingTip already mounted in the native tree, dispose the returned
controller when its owner is released, and use `TeachingTip.isOpenProperty` to
observe closure through dependency-property callbacks when generic event
delegates are not projectable.

Generated packages export `createProjectedLifetimeScope()`. Create the scope
after Application, Window, and AppWindow, then dispose renderer state and the
scope from `AppWindow.Closing` before the native window is destroyed. Projects
that never create a scope do not allocate WeakRefs. This prevents late
`XamlRoot` release during Node environment teardown after Flyout use. Keep
failed resource references retryable, allow ordinary cleanup errors to proceed
to `Window.Closed`, and veto close only when projection-scope release itself
fails.

## Scheduled WinUI application start

Regenerate WinUI bindings and prefer the generated
`Application.startScheduled()` method. It returns a Promise when the
application exits and lets the current Node callback unwind before
`Application.Start` takes ownership of the STA. `runWinUIWorkerApp()` selects
this method and returns `Promise<number>`; await its result before disposing
Worker ports or terminating the process. Regenerate bindings before upgrading.

## Generated-binding application host

Prefer `defineWinUIApp()` for normal Worker applications. Pass the complete
generated binding namespace once; the host creates the renderer preset, injects
`releaseProjected` for renderer-owned native values, creates the generated
Window and projection scope, and delegates deterministic teardown to
`runWinUIWorkerApp()`.

`runWinUIWorkerApp()` remains available when an application intentionally owns
a custom renderer, Window factory, or projection-scope strategy. Existing
low-level callers can migrate incrementally without changing their mount and
close hooks.

## Renderer-owned native release

Pass generated `releaseProjected` to
`createWinUIRendererPreset(...).createRenderer({ releaseNative:
releaseProjected })`. The renderer releases only controls and ItemsRepeater
hosts it creates, after child, event, ref, and reactive cleanup. Application-
owned Window, AppWindow, and service projections remain the application's
responsibility.

## Awaited Worker application cleanup

Worker applications with process-owned asynchronous cleanup should use
the `beforeCloseAsync()` hook returned from `runWinUIWorkerApp()`'s `mount()`.
The lifecycle cancels the initial close and awaits the hook while native
projections remain alive, then retries the close and performs synchronous page,
renderer, diagnostics, and projection teardown. A rejected hook keeps the
window open so retryable cleanup can run on the next close attempt.

## Theme resources

Use `theme.*` or `theme.ref(key)` instead of manually coupling `resource()` to
an application theme signal. Theme references now resolve against the target
element and its ancestors, react to `ActualThemeChanged` and High Contrast,
and fall back to application resources.

```tsx
<UI.Border
  background={theme.cardBackground}
  resourceOverrides={{
    ButtonBackground: theme.accent,
  }}
/>
```

`resource()` remains the static-resource API. Custom `resolveResource`
implementations keep `key` and `fallback` as their first two arguments and can
optionally accept `target` and resource `kind` as the third and fourth.

Use `tokens` and `styles` to replace repeated styling literals. Recipes are
plain JSX prop spreads and support signal-backed variants:

```tsx
<UI.Border {...styles.card({ surface: 'layer' })}>
  <UI.TextBlock {...styles.heading({ level: 'subtitle' })} />
</UI.Border>
```

Replace separate Application, root-element, and title-bar theme assignments
with `createWinUIThemeController()`. High Contrast resource transitions remain
automatic through the WinUI resource runtime.

## ListView selection

Create list controls with `createListViewControl()` so default JSX children
populate native `items` and `header`/`footer` are owned named slots. Use a
signal for `selectedIndex` and write genuine native changes back from
`onSelectedIndexChange`. Matching programmatic `SelectionChanged` echoes are
suppressed. Prefer `Selector.selectedIndexProperty` in the control bindings;
`onSelectionChanged` remains available when the raw projected event works.

## ComboBox selection

Create ComboBox controls with `createComboBoxControl()`. JSX children populate
the native items collection, `header` owns its JSX subtree, and
`selectedIndex` is applied after items mount. `onSelectedIndexChange` receives
genuine native changes; leave the source signal unchanged to reject and restore
the model selection. The specialized control intentionally omits
`selectedItem`; use a raw native ComboBox or its ref when projected-object
selection is required.

## SelectorBar and ScrollViewer

Use `createSelectorBarControl()` to own `SelectorBarItem` children and expose
controlled `selectedIndex` instead of storing projected `selectedItem`
identities in application state. Items mount before selection is applied, and
rejected native changes reassert the model index after the reactive flush.

`createScrollViewerController()` replaces application-specific offset refs and
ViewChanged/SizeChanged subscriptions. It exposes reactive offsets, viewport
and scrollable sizes, boundary signals, clamped ChangeView helpers, and
automatic ref cleanup.

## Root replacement

Use `RenderHandle.update(nextTree)` to replace a mounted root, or `createHotRoot()` when a development integration needs to rerun a render factory.

## Runtime inspection

`Renderer.inspector` now exposes privacy-safe, JSON-serializable snapshots of
active native/component records, reactive scope and dependency graphs, event
and resource subscriptions, and recent renderer operations:

```ts
const snapshot = renderer.inspector.snapshot()
```

Operation recording is bounded to 200 entries by default. Configure
`createRenderer({ inspector: { maxOperations } })`, or use `0` when only live
ownership snapshots are required. Inspector records never include property or
signal values.

Render-handle disposal is now retryable when native child detachment throws.
The handle remains undisposed, retains its reported roots, and rejects updates
until a later `dispose()` succeeds.

`dynwinrt-jsx/worker` now exports an optional DispatcherQueue-based renderer
heartbeat controller, and `dynwinrt-jsx/host` exports its timeout monitor and
shared acknowledgement state. Applications decide whether to enable it and
where timeout or inspector JSON evidence is written.

## Structured diagnostics protocol

Use `createDiagnosticChannel()` when diagnostics are consumed by Host tooling,
automation, or an in-app diagnostics surface. It emits versioned records for
lifecycle state, native ownership, route transitions, errors, and snapshots.
The older `createDiagnosticRecord()` helper remains available for unversioned
application-specific logs.

Structured errors are type-only by default. Opt into `message` or `stack`
detail only for a suitably protected local sink because those fields can
contain paths and application data. Error context, custom snapshots, route
IDs, and route reason codes remain caller-provided and should be privacy-safe.

Use `createDiagnosticBuffer()` and `createDiagnosticEvidenceBundle()` for
bounded export files that combine protocol records with renderer, heartbeat,
and route-smoke evidence. Replace raw `activeNative`/`activeComponents` checks
with `assertRendererInspectionIdle()` when a full inspector snapshot is
available.

## Signal-native router

Applications can replace route signals plus manual switch statements with
`createRouter()`, `RouterProvider`, and `Outlet`. Route definitions support
nested layouts, index routes, static segments, `:params`, and a final `*`
segment. Router location, params, query, state, matches, route ID, and history
are signals.

Use `createRouterNavigationHost()` for `NavigationView` selection so native
selection transactions retain the existing separate disposal and mount turns.
`createNavigationHost()` remains available for non-router state machines.

`defineRouteRegistry()` provides inferred route IDs and path params.
`parentId` plus `router.up()` replaces application-specific parent/back
switches, while `navigationId` and `targetForRoute()` support stable
NavigationView selection for detail and parameterized routes.

The router owns in-memory history only; it does not add browser history or
React-style component rerenders. A route with the same ID remains mounted when
only params, query, or state change.

## New subtree primitives

- `Context.Provider` and `useContext()` pass values through renderer scopes.
- `onMount()` runs after the owned native subtree mounts and may return cleanup.
- `ErrorBoundary` catches mount and reactive update errors.
- `Portal` mounts a subtree in another native host.
- `VirtualFor` bounds fixed-height list rendering.
- `createItemsRepeaterControl()` provides native dynamic-height realization and
  recycling inside a `ScrollViewer`.

These primitives own their reactive work and release it when the subtree is removed.

ItemsRepeater applications must generate `ItemsRepeater`, `ContentControl`,
`StackLayout`, `PropertyValue`, `IObservableVector<Object>`, and their interface
dependencies. The control factory accepts those generated bindings, keeps a
bounded pool of native item hosts, applies incremental source mutations, and
preserves a row scope while its key remains stable.

## v2 built-in WinUI control adapters & tighter `native.ts` types

- `createWinUIControls(bindings, options?)` automatically equips standard WinUI
  controls (`Grid`, `ComboBox`, `ListView`, `GridView`, `FlipView`,
  `NavigationView`, `TabView`, `TreeView`, `ItemsRepeater`, `ItemsView`,
  `Pivot`, `RadioButtons`, `SelectorBar`, `Slider`, `NumberBox`, `CheckBox`,
  `ToggleButton`, `RadioButton`, `ToggleSwitch`, `ToggleSplitButton`,
  `TextBox`, `PasswordBox`, `AutoSuggestBox`, `BreadcrumbBar`, `Expander`,
  `SplitView`, `CommandBar`, `CommandBarFlyout`, `MenuBar`, `AppBarButton`,
  `DropDownButton`, `SplitButton`, `TeachingTip`, `ContentDialog`, `InfoBar`,
  `TitleBar`, `SwipeControl`, `SwipeItems`, `SemanticZoom`,
  `AnnotatedScrollBar`, `RichTextBlock`, `Paragraph`, `CalendarDatePicker`,
  `DatePicker`, `TimePicker`, etc.) with their built-in declarative adapters
  whenever their binding constructors are present on `bindings`. Pass
  `{ overrides, adapters }` to customize or replace any control.
- `ResourceReference<Value>` is now enforced by `NativeValue<Value>`.
  `theme.*` brush tokens carry `ThemeResourceReference<WinUIBrushResource>`,
  `staticResource<Value>()` complements `resource<Value>()` and
  `themeResource<Value>()`, and passing a brush resource reference to a numeric
  or boolean prop fails at compile time.
- `NativeCommonProps<Value>` structurally gates `UIElement` attached properties
  (`gridRow`, `canvasLeft`, `relativePanel*`, `toolTip*`, `automation*`,
  `resourceOverrides`) to UIElement-like types (`visibility` or `actualWidth` +
  `parent`) and gates `children?: Child` to container/content/items/rich-text
  types. Non-UIElement classes (such as `SolidColorBrush`, `BitmapImage`,
  `Run`) and leaf controls (such as `Slider`, `ProgressBar`, `Image`,
  `TextBox`, `NumberBox`) reject invalid attached props or JSX children at
  compile time.
- `NativeValueForProperty` now also covers `date`, `selectedDate`,
  `selectedTime`, `toolTip`, `background`/`foreground`/`borderBrush`/`fill`/`stroke`
  (`WinUIColor`), `fontFamily` (`string`), and `icon`/`queryIcon`
  (`WinUIIconDescriptor`), and `NativePropertyProps` supports optional upstream
  `__writableProps` companion declarations.

## v2 event-driven runtime & opt-in inspector

- **Event-driven system theme / High Contrast refresh**: `winui-resources`
  replaces the 250ms `DispatcherQueueTimer` polling loop with native
  `Windows.UI.ViewManagement.UISettings.onColorValuesChanged`, marshalling
  callbacks back to the UI thread through `dispatcherQueue.tryEnqueue()`. Add
  `UISettings` under `Windows.UI.ViewManagement` in `additionalWinmds` when
  generating WinUI bindings; namespaces without `UISettings` degrade gracefully
  without polling.
- **Subtree-local `resourceOverrides`**: Updating `resourceOverrides` on an
  element now notifies only resource bindings on that element and its
  descendants (`isInSubtree` using `sameProjectedObject`) instead of globally
  notifying every resource-bound element in the application.
- **Event-driven IPC hot reload & host status**:
  - `defineWinUIHost()` replaces 100ms `fs.watchFile` + temp JSON files
    (`hotStatePath`) with debounced `fs.watch` (`debounceMs`, default 50ms) and
    pushes `hot-reload`, `hot-build-error`, and `host-status` messages directly
    to the Worker via `worker.postMessage()`. `WinUIHostWorkerContext` and
    `WinUIWorkerRuntimeData` now expose `hotReloadEnabled: boolean` instead of
    `hotStatePath`.
  - `dynwinrt-jsx/worker` replaces `createFileHotReloadController()` (which
    polled `fs.existsSync`/`fs.readFileSync` every 250ms) with
    `createHotReloadController({ port, dispatcherQueue, ... })` driven by
    `MessagePort` push + `dispatcherQueue.tryEnqueue()`.
  - `createWinUIWorkerRuntime()` removes the 250ms `SharedArrayBuffer` polling
    timer (`hostStatusIntervalDuration` and `hotReloadIntervalDuration`) and
    delivers `onHostStatus` updates via pushed IPC messages +
    `dispatcherQueue.tryEnqueue()`.
- **Opt-in `RendererInspectorRuntime`**: Inspector recording now defaults to
  `enabled: false` for zero hot-path overhead (no `Date.now()`,
  `Object.freeze()`, node/subscription tracking, or operation log allocations).
  Pass `inspector: { enabled: true, ... }` to opt into full recording. When
  disabled, `renderer.inspector.enabled` is `false` and
  `renderer.inspector.snapshot()` returns a clean disabled snapshot (`enabled:
  false` with live `diagnostics` counters and empty `nodes`, `reactive`,
  `subscriptions`, and `operations`).

## Compatibility with `@microsoft/dynwinrt` `0.1.0-preview.25`

- `NativeValueForProperty` widens asymmetric WinRT property setters (accepting
  projected `DynWinRtObject`/`WinRtObject` values on `Object`-typed properties,
  `Uint8Array` on `IBuffer`-typed properties, and primitive
  strings/numbers/bigints on `content`, `header`, `onContent`, and
  `offContent`), and `Ref<Value>` accepts public structural interface refs for
  dual composable declarations.
- Release callbacks (`releaseNative`, `releaseProjected`,
  `releaseProjectedValue`) accept variadic null-safe `releaseProjected(...)`
  while preserving `0.1.0` inline callback typing.
- Native event wrappers in the renderer always return `undefined` to WinRT void
  delegates and forward rejected thenables to the nearest `ErrorBoundary` or
  `onError`.
- `createCompositionFrameScheduler()` accepts
  `CompositionTarget.onRendering()` unsubscribe functions while retaining
  fallback support for legacy `add_Rendering()`/`remove_Rendering()` bindings.
- `defineWinUIHost()` prefers `enterWinappsdk()` (with `OnPackageIdentityNoop`
  and post-Worker-exit shutdown) and accepts `versionTag`, `minVersion`, and
  `options` on `bootstrap`.
- `defineWinUIApp()` disposes cleanup handles returned from
  `initializeRuntime()` (such as `enterRoApartment(0)`), calls
  `disposeComposition()` before `releaseProjected()` when exported, and defers
  `AppWindow.Closing` to `ProjectedLifetimeScope.disposeAsync()` when pending
  cancelled WinRT async operations block synchronous disposal.
- `getWindowHandle()` and `bindWindowOwner()` expose `getWindowFromWindowId()`
  and `initializeWithWindow()` from `dynwinrt-jsx`, `dynwinrt-jsx/winui`, and
  `dynwinrt-jsx/worker`.

## v2 explicit window close FSM, runtime injection & Wave 6 baseline

- **Explicit Window Close FSM (`src/runtime/window-lifecycle.ts`,
  `src/winui/windowing.ts`)**: `installWinUIWindowLifecycle()` replaces the
  18-boolean lifecycle state with a compile-time checked discriminated union
  (`WinUIWindowCloseState`: `Open -> AsyncClosing -> DrainingProjection ->
  Closing -> Closed`), exposed via `controller.state`. Pending WinRT async
  operation deferral checks structured signals first —
  `projectionScope.hasPendingAsync` / `projectionScope.pendingAsyncCount > 0`
  (via `hasPendingProjectionAsync`) before attempting synchronous `dispose()`,
  followed by structured `.code === 'DYNWINRT_SCOPE_PENDING_ASYNC'` — keeping
  the legacy error-message regex strictly as a defensive fallback for
  pre-`0.1.0-preview.26` bindings. Secondary XAML and AppWindow records in
  `createSecondaryWindowManager()` also use an explicit 4-phase
  `Creating -> Open -> Closing -> Released` state machine.
- **Explicit `DynWinRTRuntime` injection without `process.cwd()` probing**:
  `src/runtime/dynwinrt-loader.ts` removes implicit `process.cwd()` module
  probing. Pass `runtime` explicitly (`import * as runtime from
  '@microsoft/dynwinrt'` or `#winapp/bindings/runtime`) to `defineWinUIHost()`,
  `defineWinUIApp()`, `createWinUIRenderer()`, `createWinUIRendererPreset()`,
  `createWinUIControls()`, `createItemsRepeaterControl()`, and
  `createVirtualizedItemsControl()` so applications work reliably from any
  working directory, bundle, or Node SEA.
- **Unified Wave 6 runtime & auto-boxing baseline**:
  - `defineWinUIHost()` and `defineWinUIApp()` unify on `enterWinappsdk()` and
    `enterRoApartment(0)` (legacy `initWinappsdk()` / `shutdownWinappsdk()`
    fallback removed; `defineWinUIApp({ runtime })` enters and disposes
    `runtime.enterRoApartment(0)` automatically unless `initializeRuntime` is
    provided or `false`).
  - `src/winui/winui-autobox.ts` heuristic probing and pre-Wave-6
    `PropertyValue.create*` / `IReference_*` / `IMap_Object_Object` forks are
    removed from `winui.ts`, `winui-resources.ts`, and `items-repeater.ts`.
    `ResourceDictionary` uses direct string keys natively, nullable WinUI
    properties rely on Wave 6 auto-boxing without duck-typed target probing,
    non-null `ToggleSplitButton.isChecked` validation lives in its built-in
    control adapter in `src/winui/controls.ts`, `WinUIRendererCapability` drops
    legacy `nullableBoolean`/`nullableDateTime`/`nullableTimeSpan` capability
    flags, and `createItemsRepeaterControl()` /
    `createVirtualizedItemsControl()` unify on Wave 6
    `toWinrtObject()`/`unboxObject()`.
  - `templates/winui/` and `templates/winui-minimal/` are synchronized to use
    `enterRoApartment(0)`, explicit `runtime` injection, v2 controlled
    adapters, and Wave 6 `additionalWinmds` (removing `PropertyValue`).

## v2 `runApp()`, 4 consolidated entrypoints, runtime bug fixes & binding pruner fix

- **10 → 4 consolidated package entrypoints**: `package.json` `exports` is
  consolidated to four clean public entrypoints (plus `./jsx-runtime` and
  `./jsx-dev-runtime`):
  1. `dynwinrt-jsx` (`.`) — reactivity, control flow, router, WinUI controls
     (`createWinUIControls`), theming/resources/styles, `runApp`,
     `defineWinUIApp` (replaces `dynwinrt-jsx/core`, `dynwinrt-jsx/controls`,
     and `dynwinrt-jsx/winui`).
  2. `dynwinrt-jsx/host` (`./host`) — `defineWinUIHost`, `StateBridge`,
     `createJsonStateStore`, host evidence, and Worker host primitives
     (`createWinUIWorkerRuntime`, `createHotReloadController`,
     `installWinUIWindowLifecycle`, `runWinUIWorkerApp`, replacing
     `dynwinrt-jsx/worker`).
  3. `dynwinrt-jsx/native` (`./native`) — low-level `Renderer`,
     `createRenderer`, `native()`, `adapter`, `createProjectedOwnership`,
     `ownProjected`, `useProjected`, Composition, and WinUI renderer
     customization.
  4. `dynwinrt-jsx/diagnostics` (`./diagnostics`) — `RendererInspector`,
     `inspectReactiveScopes`, diagnostic channels/buffers/evidence bundles,
     and heartbeat controller/monitor APIs.
- **One-call `runApp()` & simplified minimal template**:
  - `runApp({ bindings, runtime?, title?, size?, backdrop?, root, plugins?, ... })`
    wraps `defineWinUIApp()`, `createWinUIControls()`, window sizing/title,
    default Mica backdrop, and Worker error/diagnostics forwarding in a single
    call, with optional composable `hotReloadPlugin()`, `stateBridgePlugin()`,
    and `persistencePlugin()`.
  - `defineWinUIHost()` now makes `state` optional so minimal apps do not need
    `StateBridge` or JSON persistence files.
  - `templates/winui-minimal/` is reduced to `main.js` + `src/app.tsx` using
    `runApp()`.
- **Runtime bug fixes**:
  - `RendererBoundaryService` (`src/renderer/renderer-boundary.ts`) resets
    `mountingPrimary` inside `finally` and guards `setScopeErrorHandler` with
    `showingFallback` so throwing fallbacks escalate to parent boundaries
    instead of recursively self-triggering.
  - `RendererPropertyService` (`src/renderer/renderer-properties.ts`) moves
    `deferredPropertyAssignments` and its flush flag from module-level globals
    onto per-`Renderer` instance state.
  - `twoWay()` (`src/core/binding.ts`) reuses `ChangeEchoSuppressor`
    (`src/core/change-echo.ts`) so coalesced, out-of-order, or mismatched
    native events discard superseded writes cleanly instead of shifting only
    the queue head.
- **Binding pruner AST fix**: `examples/dashboard/scripts/prune-winrt-bindings.js`
  tracks `createWinUIControls(...)` proxy aliases, `<UI.Control />` JSX member
  tags, cross-file UI exports, `runApp` `ui` destructuring, custom overrides,
  and built-in control companion bindings, and automatically passes native ESM
  bindings through untouched for `esbuild` tree-shaking.

## v2 architecture convergence & root entrypoint slimming

- **Strict 4-layer unidirectional DAG**: Source modules now enforce
  `core ← renderer ← winui ← runtime` with an automated test in
  `tests/api-entrypoints.test.js`. WinUI-specific JSX attached properties and
  property value conversions live in `src/winui/native-extensions.ts` via
  TypeScript declaration merging on `src/renderer/native.ts`.
- **Declarative WinUI control descriptors**: Built-in WinUI control adapters are
  defined as declarative data tables in `src/winui/control-descriptors.ts` and
  shared by `createWinUIControls()` and `createListViewControl()`.
- **Unified `runApp()` + Host/Worker protocol**:
  - `src/runtime/worker-protocol.ts` provides shared Host ↔ Worker protocol
    types and `readWorkerHostStatus()` / `resetWorkerExportStatus()` /
    `parseWorkerHostStatus()` / `isWorkerHostStatusMessage()` from
    `dynwinrt-jsx/host`.
  - `runApp()` accepts `theme`, `extendsContentIntoTitleBar`, `controls`, and
    `exitOnComplete`, and supports `beforeStart`, `onDispose`, and
    `handlesHostReporting` on `RunAppPlugin`.
  - `workerRuntimePlugin()` (exported from `dynwinrt-jsx/host`) integrates
    `createWinUIWorkerRuntime()` directly with `runApp()`. `templates/winui`,
    `examples/dashboard`, and `examples/gallery` now all launch via `runApp()`.
- **Unified projected ownership & `twoWay()` echo fix**:
  - `configureWindow()` runs inside a transient reactive scope with
    `provideProjectedScope()`, so `ownProjected()` and `useProjected()` work
    during window setup and release in LIFO order automatically.
  - `createProjectedOwnership()` delegates to the active child
    `ProjectedLifetimeScope` when called inside a mounted reactive scope.
  - `twoWay()` no longer leaves stale pending entries after non-echoing
    user write-backs while still suppressing synchronous/clamped echoes.
- **Root entrypoint slimming (389 → 248 symbols, still 4 entrypoints)**:
  - Standalone control factories (`createGridControl`,
    `createNavigationViewControl`, `createListViewControl`,
    `createComboBoxControl`, `createPivotControl`, `createSelectorBarControl`,
    `createItemsRepeaterControl`, `createVirtualizedItemsControl`),
    `defineWinUIApp`, `createWinUIRendererPreset`,
    `createSecondaryWindowManager`, `bindWindowOwner`, `getWindowHandle`,
    `boxNullable`, `unboxReference`, `createReferenceBoxing`, and low-level
    `Native*` / `WinUI*Props` detail types are now exported from
    `dynwinrt-jsx/native`.
  - `createWinUICleanup` and `createWinUIAsyncCleanup` are exported from
    `dynwinrt-jsx/host`.
  - `DynWinRTRuntime` and related runtime loader interfaces are exported from
    `dynwinrt-jsx/host` and `dynwinrt-jsx/native`.

## Zero-`winappcli` onboarding: shared `Bootstrap.dll` cache & prebuilt `dynwinrt-jsx-winui`

- **4-tier `Bootstrap.dll` resolution & shared cache** (`src/runtime/bootstrap-cache.ts`, exported from `dynwinrt-jsx/host`):
  - `defineWinUIHost()` now resolves `Microsoft.WindowsAppRuntime.Bootstrap.dll` in order: explicit `dllPath` → `WINAPPSDK_BOOTSTRAP_DLL_PATH` → project-local `.winapp/bin/<arch>/` → shared cache `%LOCALAPPDATA%\dynwinrt-jsx\bootstrap\<major>.<minor>\<pkg>-<ver>\<arch>\` → automatic single-package NuGet download (extracting only `Bootstrap.dll` with SHA-256 verification and atomic rename; disable with `autoDownload: false` or `DYNWINRT_JSX_BOOTSTRAP_AUTO_DOWNLOAD=0`).
  - Missing Windows App Runtime errors from `enterWinappsdk()` are formatted with exact `winget` / official installer guidance.
- **Prebuilt WinUI 3 bindings package** (`packages/winui-bindings`, `dynwinrt-jsx-winui`):
  - Tracks a single latest stable Windows App SDK baseline (`2.2` / `Foundation 2.1.0`), ships pure `.js`/`.d.ts` bindings (no proprietary binaries), and exposes `dynwinrt-jsx-winui/metadata` (`winAppSdk`) for main-process `defineWinUIHost({ bootstrap: winAppSdk })`.
- **CLI & templates**:
  - `templates/winui` and `templates/winui-minimal` default to `dynwinrt-jsx-winui` with `#winapp/bindings` mapped directly to it — no `winappcli`, `dynwinrt-codegen`, or `winapp.yaml` required for `npm install && npm start`.
  - Added `dynwinrt-jsx setup`, `dynwinrt-jsx doctor`, `dynwinrt-jsx eject-bindings`, and `create --custom-bindings` so applications can opt into local `winappcli` + `dynwinrt-codegen` at any time without modifying `src/`.




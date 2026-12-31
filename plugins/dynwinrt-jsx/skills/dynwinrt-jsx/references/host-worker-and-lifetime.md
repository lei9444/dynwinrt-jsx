# Host, Worker STA, state bridge, and native lifetime

## Threading architecture

WinUI 3 requires a Single-Threaded Apartment (STA) message pump; Node's main
thread runs Host lifecycle, persistence, and dev hot reload.

1. **Main process (`main.js`)** calls `defineWinUIHost()` from `dynwinrt-jsx/host`:
   - Resolves `Microsoft.WindowsAppRuntime.Bootstrap.dll` (4-tier precedence: explicit `dllPath` / `WINAPPSDK_BOOTSTRAP_DLL_PATH` → project `.winapp/bin/<arch>` → `%LOCALAPPDATA%\dynwinrt-jsx\bootstrap` cache → `dynwinrt.findWinappsdkBootstrapDll()` → single-DLL NuGet download).
   - Calls `dynwinrt.enterWinappsdk(...)`, loads persisted JSON state, creates a `MessageChannel` state port, and spawns the UI Worker (`dist/winui-worker.js` or `dist/app.js`).
   - Shuts down `enterWinappsdk` only after the Worker exits cleanly.
2. **UI Worker (`src/app.tsx` or `src/winui-worker.tsx`)** calls `runApp()` from `dynwinrt-jsx`:
   - Initializes STA via `enterRoApartment(0)`.
   - Starts `Application.start()`, creates the `Window` and `ProjectedLifetimeScope`, mounts your `root()` TSX tree, and installs deterministic `AppWindow.Closing` / `Window.Closed` teardown.
   - Never construct WinUI objects on the main process or at module top level before `root()` / `mount()` runs.
   - **Marshal deferred UI updates onto WinUI's DispatcherQueue**: when scheduling work after `afterActivate`, timers, or async completions that touch WinUI controls or close the window, prefer `window.dispatcherQueue.tryEnqueue(() => { ... })` (or `dispatcherQueue.createTimer()`) over raw Node `setTimeout()` callbacks so mutations execute cleanly on WinUI's dispatcher turn.

## `runApp()` plugins and state persistence

Compose optional Worker capabilities via `plugins` on `runApp()`:

- `workerRuntimePlugin({ runtime, fallback, load, ... })` (from `dynwinrt-jsx/host`): wires the Host state bridge, versioned hot reload (`npm run dev`), heartbeat, and Worker exit cleanup.
- `stateBridgePlugin(...)` / `persistencePlugin(...)` / `hotReloadPlugin(...)` (from `dynwinrt-jsx`): lightweight standalone plugins when you do not need the full `createWinUIWorkerRuntime` shell.

Pass only plain JSON-serializable data across the Host↔Worker `StateBridge` — never send live projected WinRT wrappers across `MessagePort`.

## Native and projected object ownership

JSX controls mounted by the renderer are tracked and released automatically.
Whenever user code creates WinRT/WinUI objects manually inside a component or
callback, bind them to the reactive scope:

- **`ownProjected(value)`** (exported from `dynwinrt-jsx/native` and also on `runApp` / `defineWinUIApp` context): registers an existing projected object so it releases when the active component/reactive scope disposes.
- **`useProjected(factory)`** (exported from `dynwinrt-jsx/native`): creates and registers a projected object in the active component scope in one step.
- **`context.createProjected(() => new SolidColorBrush(...))`**: context method on `runApp` / `defineWinUIApp` (or `createProjectedOwnership()` from `dynwinrt-jsx/native`) — not a standalone top-level import. Must be called inside a component/reactive scope; for ephemeral objects created inside async event handlers (like a one-shot `ContentDialog`), release them explicitly in `try / finally { releaseProjected(obj) }`.
- **`createNativeResourceOwner()`** / **`createCompositionOwner()`** (from `dynwinrt-jsx/native`): reverse-order cleanup stacks for native handles and Composition animations (stops tracked animations before releasing visuals).

### Teardown order: `onBeforeCleanup` vs `onCleanup`

When a subtree or component unmounts, cleanup executes strictly in this order:

1. `onBeforeCleanup()` callbacks (LIFO — **child `ref.current` is still live and native handles are still valid**)
2. Child `ref(null)` / `ref.current = null`
3. Native child detachment and `releaseNative`
4. `onCleanup()` callbacks (bottom-up — child native handles are already released)

Rule: **Always detach native delegates, `MediaCapture`, `ScrollViewer` listeners, or Composition state inside `onBeforeCleanup()` while the ref is live**, never via a cached wrapper inside `onCleanup()`.

## Secondary windows

Create additional XAML or AppWindow windows from the UI STA thread via
`createSecondaryWindowManager()` (from `dynwinrt-jsx/native`). It manages
per-window render roots, owner binding (`bindWindowOwner`, `getWindowHandle`),
closing cancellation, and forced teardown when the primary window closes.

## Coexisting with extra `dynwinrt` bindings

You can safely import additional `dynwinrt-codegen`-generated packages
(Windows SDK WinRT APIs, Classic COM, or Flat Win32) alongside
`dynwinrt-jsx-winui`:

- **Keep non-WinUI APIs in a separate generated directory** (for example `./generated/ocr` or `./generated/com`). Both packages share the same `@microsoft/dynwinrt` native runtime.
- **Manage their lifetimes explicitly**: each generated WinRT package owns an isolated `ProjectedLifetimeScope`. `runApp()`'s built-in `projectionScope` only tracks objects from the WinUI `bindings` package passed to `runApp()`. Release objects from other generated packages via their own `createProjectedLifetimeScope()`, `releaseProjected()`, `using`, or an `onBeforeCleanup`/`onCleanup` hook.
- **Avoid two copies of WinUI controls**: if you need a WinUI control not in `dynwinrt-jsx-winui`, run `npx dynwinrt-jsx eject-bindings` so one `#winapp/bindings` package owns all WinUI classes and types.

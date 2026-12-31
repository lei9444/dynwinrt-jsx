---
name: dynwinrt-jsx
description: Build, style, debug, and test native WinUI 3 desktop apps in TypeScript TSX with dynwinrt-jsx. Use when scaffolding apps with dynwinrt-jsx CLI, writing signal-driven TSX components, using WinUI layouts/themes/controls/routing/overlays, managing Host+Worker STA lifetimes and projected COM ownership, or diagnosing WinAppSDK bootstrap and teardown issues.
---

# Build native WinUI 3 apps with dynwinrt-jsx

`dynwinrt-jsx` compiles standard TypeScript TSX into real WinUI 3 native
controls via `@microsoft/dynwinrt` — there is no browser, WebView, DOM, CSS, or
React virtual-DOM runtime. Components run **once** on mount (Solid-style
fine-grained signals); signal writes update only the bound native property or
child range.

## Choose an entry point

Always import from the narrowest consolidated public entry point:

| Entry point | Use for |
| --- | --- |
| `dynwinrt-jsx` | Signals (`signal`, `computed`, `effect`, `batch`), control flow (`Show`, `Switch`, `Match`, `For`, `Index`, `ErrorBoundary`, `Portal`, `VirtualFor`, `AsyncView`), `createWinUIControls`, layouts/values (`gridLength`, `thickness`, `cornerRadius`, `color`, `symbolIcon`, `fontIcon`), theming (`theme`, `themeResource`, `tokens`, `styles`, `createStyleRecipe`, `createWinUIThemeController`), routing (`createRouter`, `RouterProvider`, `Outlet`), overlays (`showContentDialog`, `showFlyout`, `createTeachingTip`), `runApp` |
| `dynwinrt-jsx/host` | Main-process `defineWinUIHost`, `createWinUIWorkerRuntime`, `workerRuntimePlugin`, `createStateBridge`, `createJsonStateStore`, Bootstrap DLL cache helpers (`resolveWindowsAppSdkBootstrap`, `findCachedWindowsAppSdkBootstrap`) |
| `dynwinrt-jsx/native` | Low-level `createRenderer`, `createWinUIRenderer`, `defineWinUIApp`, `native`, `adapter`, secondary windows (`createSecondaryWindowManager`), projected/native ownership (`ownProjected`, `useProjected`, `createNativeResourceOwner`, `createCompositionOwner`) |
| `dynwinrt-jsx/diagnostics` | `createDiagnosticChannel`, `createDiagnosticBuffer`, `createDiagnosticEvidenceBundle`, `inspectReactiveScopes`, `describeDiagnosticError`, `createRendererHeartbeatMonitor` |

## Scaffold and CLI workflow

Default projects use prebuilt lazy-loaded WinUI 3 bindings
(`dynwinrt-jsx-winui`) and automatic single-DLL `Bootstrap.dll` caching under
`%LOCALAPPDATA%\dynwinrt-jsx\bootstrap` — no `@microsoft/winappcli` or C++ SDK
download is required.

```powershell
npx dynwinrt-jsx create my-app                    # Full shell (routing, theme, hot reload)
npx dynwinrt-jsx create my-app --template minimal # Minimal Counter starter
cd my-app
npm install
npm run doctor                                    # Verify Node, Bootstrap.dll, Windows App Runtime
npm start
```

- Pre-warm the shared Bootstrap cache ahead of time: `npx dynwinrt-jsx setup`.
- Need extra WinUI controls not in `dynwinrt-jsx-winui`, a different Windows
  App SDK version, or MSIX packaging? Run `npx dynwinrt-jsx eject-bindings` to
  switch cleanly to local `@microsoft/winappcli` + `@microsoft/dynwinrt-codegen`
  without changing `src/`.
- Need non-WinUI WinRT, Classic COM, or Flat Win32 APIs (e.g., OCR, WMI, UIA,
  DPAPI)? Keep `dynwinrt-jsx-winui` for WinUI and generate a separate
  `dynwinrt-codegen` package alongside it; release objects from that extra
  package with its own `ProjectedLifetimeScope` or `using`.

## Minimal complete app

**`main.js`** (main thread — bootstraps Windows App SDK and spawns the UI STA Worker):

```js
'use strict'
const path = require('node:path')
const { defineWinUIHost } = require('dynwinrt-jsx/host')
const { winAppSdk } = require('dynwinrt-jsx-winui/metadata')
const WinUIRuntime = require('@microsoft/dynwinrt')

defineWinUIHost({
  rootDirectory: __dirname,
  workerPath: path.join(__dirname, 'dist', 'app.js'),
  runtime: WinUIRuntime,
  bootstrap: winAppSdk,
}).run().then((code) => {
  process.exitCode = code
})
```

**`src/app.tsx`** (UI STA Worker — creates controls and runs `Application.start()`):

```tsx
import {
  computed,
  createWinUIControls,
  runApp,
  signal,
  thickness,
} from 'dynwinrt-jsx'
import * as WinUIRuntime from '@microsoft/dynwinrt'
import * as WinUIBindings from '#winapp/bindings'

const UI = createWinUIControls(WinUIBindings, { runtime: WinUIRuntime })

function App(props: { readonly close: () => void }) {
  const count = signal(0)
  return (
    <UI.StackPanel padding={thickness(24)} spacing={12}>
      <UI.TextBlock text={computed(() => `Count: ${count.value}`)} fontSize={28} />
      <UI.Button content="Increment" onClick={() => { count.value += 1 }} />
      <UI.Button content="Close" onClick={props.close} />
    </UI.StackPanel>
  )
}

void runApp({
  bindings: WinUIBindings,
  runtime: WinUIRuntime,
  controls: UI,
  title: 'Counter',
  backdrop: 'mica',
  root: ({ close }) => <App close={close} />,
})
```

## Five rules (especially if coming from React)

1. **Components run once — never branch on `.value` directly in JSX.**
   Writing `{open.value ? <A /> : <B />}` reads `.value` once at mount and
   never updates. Pass signals to props (`text={label}`), use `<Show when={open}>`,
   `<Switch>`/`<Match>`, `<For each={items}>`, or wrap dynamic expressions in
   `computed(() => ...)`.
2. **No CSS, HTML, `className`, or inline `style={{ ... }}`.**
   Use WinUI containers (`UI.StackPanel`, `UI.Grid` with `rowDefinitions`/
   `columnDefinitions`), value helpers (`thickness()`, `cornerRadius()`,
   `color()`), reactive theme tokens (`theme.primaryText`, `theme.cardBackground`),
   and typed recipes (`tokens`, `styles.card()`, `styles.heading()`,
   `styles.button()`). The `style` prop takes a native WinUI `Style` object.
3. **Use built-in controlled `onXChange` props for form inputs.**
   Pass `text` + `onTextChange` on `UI.TextBox`, `value` + `onValueChange` on
   `UI.Slider`/`UI.NumberBox`, `isOn` + `onIsOnChange` on `UI.ToggleSwitch`,
   `selectedIndex` + `onSelectedIndexChange` on `UI.ComboBox`/`UI.ListView`.
   They suppress native change echoes automatically.
4. **Keep all WinUI objects on the UI STA after `Application.start()`.**
   Never construct WinUI controls, brushes, or resources on the main process or
   at module top level before `runApp()` / `defineWinUIApp()` enters `root` /
   `mount`. Communicate between Host and Worker with plain JSON state via
   `createStateBridge` / `createWinUIWorkerRuntime`.
5. **Release manual native objects and detach state while refs are still live.**
   JSX-rendered controls are released automatically. Manually constructed
   projected objects (`new SolidColorBrush()`, `new BitmapImage()`,
   `MediaCapture`) must be registered with `ownProjected()` / `useProjected()`
   (from `dynwinrt-jsx/native`) or `context.createProjected()` (from `runApp` /
   `defineWinUIApp`).
   Use `onBeforeCleanup()` (not `onCleanup()`) when teardown needs a live child
   `ref.current`, because refs are cleared before `onCleanup()` runs.

## Seven anti-patterns to catch

1. Reading `sig.value` outside a prop/computed/effect inside a component body (breaks reactivity).
2. Using `Array.prototype.map` over a signal array instead of `<For each={items} key={...}>` (recreates native controls or never updates).
3. Reaching for `className`, `div`, `span`, or CSS-style `style={{ padding: 12 }}` (rejected as unknown JSX props).
4. Mutating signal arrays/objects in place (`items.value.push(x)`) without assigning a new reference (`items.value = [...items.value, x]`).
5. Updating multiple related signals sequentially without `batch(() => { ... })` (triggers redundant native property writes).
6. Detaching native state from a cached ref inside `onCleanup()` after the renderer already released the child (use `onBeforeCleanup()` instead).
7. Passing `dynwinrt` bindings generated by a different package into `defineWinUIApp`'s scope and assuming automatic disposal (each generated package has its own `ProjectedLifetimeScope`).

## Focused references

- [Layout and styling](references/layout-and-styling.md): `Grid`, `StackPanel`, attached props, `thickness`/`cornerRadius`/`color`, `theme.*`, `tokens`, `styles`, `createStyleRecipe`, `resourceOverrides`, and dark/High Contrast theming.
- [Controls, lists, overlays, and routing](references/controls-and-lists.md): `<Show>`, `<Switch>`, `<For>`, `<Index>`, `ItemsRepeater`/`ItemsView`, built-in controlled controls, dialogs/flyouts/TeachingTip, focus targets, async actions, and routing.
- [Host, Worker, and lifetime](references/host-worker-and-lifetime.md): `defineWinUIHost`, `runApp` plugins, state bridge, hot reload, secondary windows, `ownProjected`/`onBeforeCleanup`, and coexisting with extra `dynwinrt` packages.
- [Troubleshooting and testing](references/troubleshooting-and-testing.md): `doctor`, Bootstrap DLL caching, `inspectError`, `getRuntimeDiagnostics`, renderer inspector, leak verification, and UI Automation testing.

## Samples and recipes

Reference real runnable code in the repository when building new screens or
wiring advanced patterns:

- [Minimal Counter template](https://github.com/lei9444/dynwinrt-jsx/tree/main/templates/winui-minimal): smallest `defineWinUIHost` + `runApp` starter.
- [Default Dashboard template](https://github.com/lei9444/dynwinrt-jsx/tree/main/templates/winui): routing, theme controller, persisted state bridge, dialog focus restoration, and hot reload.
- [WinUI 3 Gallery sample](https://github.com/lei9444/dynwinrt-jsx/tree/main/examples/gallery): 20 categories covering basic inputs, collections, `ItemsRepeater`/`ItemsView`, dialogs & flyouts, layouts, media, motion, windowing, shell notifications, theming, and accessibility.
- [Dashboard reference app](https://github.com/lei9444/dynwinrt-jsx/tree/main/examples/dashboard): production shell with diagnostics, heartbeat monitoring, and SEA / MSIX packaging.
- [Task Dashboard tutorial](https://github.com/lei9444/dynwinrt-jsx/blob/main/docs/tutorial-dashboard/README.md): step-by-step chapters from creation to packaging.
- Recipes: [Async actions](https://github.com/lei9444/dynwinrt-jsx/blob/main/docs/recipes/async-actions.md), [Native resources & Composition](https://github.com/lei9444/dynwinrt-jsx/blob/main/docs/recipes/native-resources.md), and [Startup & event coalescing](https://github.com/lei9444/dynwinrt-jsx/blob/main/docs/recipes/startup-and-events.md).

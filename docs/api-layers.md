# Package entry points

`dynwinrt-jsx` exposes four clean public entry points (plus `./jsx-runtime` and
`./jsx-dev-runtime` for TypeScript `jsxImportSource`):

| Entry point | Responsibility |
|---|---|
| `dynwinrt-jsx` | Signals, control flow, Context, routing, async work, WinUI controls (`createWinUIControls`), theming/resources/styles, `runApp` (and `hotReloadPlugin`, `stateBridgePlugin`, `persistencePlugin`) |
| `dynwinrt-jsx/host` | `defineWinUIHost`, `StateBridge`, persistence, host evidence, `workerRuntimePlugin`, shared Worker protocol helpers (`readWorkerHostStatus`), cleanup utilities (`createWinUICleanup`, `createWinUIAsyncCleanup`), and worker host primitives (`createWinUIWorkerRuntime`, `createHotReloadController`, `installWinUIWindowLifecycle`, `runWinUIWorkerApp`) |
| `dynwinrt-jsx/native` | Low-level `Renderer`, `createRenderer`, `createWinUIRendererPreset`, `defineWinUIApp`, `native()`, `adapter`, standalone `create*Control` factories, secondary window manager (`createSecondaryWindowManager`), Win32 HWND interop (`bindWindowOwner`, `getWindowHandle`), `IReference<T>` boxing, projected ownership (`createProjectedOwnership`, `ownProjected`, `useProjected`), Composition |
| `dynwinrt-jsx/diagnostics` | `RendererInspector`, `inspectReactiveScopes`, diagnostic channels/buffers/evidence bundles, heartbeat controller and monitor |

The project creator supports two starting points:

- `--template minimal` for a zero-boilerplate `runApp()` Counter;
- `--template dashboard` for routing, theme, diagnostics, persistence, and hot reload.

## Start with these APIs

### App launch & reactive UI (`dynwinrt-jsx`)

- `runApp` (plus optional `hotReloadPlugin`, `stateBridgePlugin`, `persistencePlugin`)
- `signal`, `computed`, `effect`, `batch`
- `For`, `Index`, `Show`, `Switch`, `Match`, `ErrorBoundary`, `Portal`
- `createContext`, `useContext`
- `createRouter`, `RouterProvider`, `Outlet`
- `createWinUIControls`, `createControls`, `showContentDialog`
- `thickness`, `color`, `cornerRadius`, `tokens`, `styles`, `theme`, `resource`

Do not study the remaining entry points before a task requires them.

## Escalation path

1. Build screens and launch simple apps with `dynwinrt-jsx`.
2. Add `dynwinrt-jsx/diagnostics` when the application needs inspector snapshots, reactive graph inspection (`inspectReactiveScopes`), heartbeat telemetry, or structured evidence.
3. Use `dynwinrt-jsx/native` only for a custom `Renderer`, missing `native()`/`adapter` definitions, projected resource ownership (`ownProjected`, `useProjected`), or Composition work.
4. Use `dynwinrt-jsx/host` in `main.js` and custom multi-process Worker hosts (`defineWinUIHost`, `createStateBridge`, `createWinUIWorkerRuntime`).

## Common import patterns

### A minimal app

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

void runApp({
  bindings: WinUIBindings,
  runtime: WinUIRuntime,
  controls: UI,
  title: 'Counter',
  root: () => {
    const count = signal(0)
    return (
      <UI.StackPanel padding={thickness(24)} spacing={12}>
        <UI.TextBlock text={computed(() => `Count: ${count.value}`)} />
        <UI.Button content="Increment" onClick={() => { count.value += 1 }} />
      </UI.StackPanel>
    )
  },
})
```

### A routed application shell

```tsx
import {
  Outlet,
  RouterProvider,
  createRouter,
  createRouterNavigationViewShell,
  createWinUIControls,
} from 'dynwinrt-jsx'
```

### Diagnostics

```ts
import {
  createDiagnosticChannel,
  formatRendererDiagnostics,
  inspectReactiveScopes,
} from 'dynwinrt-jsx/diagnostics'
```

### A deliberate native escape hatch

```ts
import {
  adapter,
  createNativeResourceOwner,
  native,
  ownProjected,
  useProjected,
} from 'dynwinrt-jsx/native'
```

### Main-process Host and Worker runtime

```js
const { defineWinUIHost } = require('dynwinrt-jsx/host')
```

## Mental model

All entry points share one renderer, reactive graph, scope hierarchy, and
native ownership model. A function component runs once per mount. Signals
update the affected native property or child range directly. Removing a subtree
releases its effects, subscriptions, refs, native events, and owned projected
values.

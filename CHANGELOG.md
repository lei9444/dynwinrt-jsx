# Changelog

## Unreleased

## 0.1.1

- Validate and activate passwordless npm Trusted Publishing (OIDC) for
  `winui-jsx` and `winui-jsx-bindings`.
- Fix PowerShell 7 hashtable splatting in `.github/workflows/release.yml` when
  invoking `scripts/prepare-release.ps1`.

## 0.1.0

Initial public release of `winui-jsx` and `winui-jsx-bindings` for building
native Windows WinUI 3 desktop applications in TypeScript TSX with fine-grained
signals on top of `@microsoft/dynwinrt` (`0.1.0-preview.28`) and Windows App SDK
`2.7.2`.

### Core & Reactive Runtime
- Fine-grained signals (`signal`, `computed`, `effect`, `batch`, `untrack`,
  `createRoot`, `createScope`, `onMount`, `onBeforeCleanup`, `onCleanup`) with
  deterministic depth-ordered scheduling, glitch-free diamond propagation,
  intrusive uniform-depth FIFO queue fast path, and inline single-observer /
  single-dependency slots.
- Control flow and composition primitives: `Show`, `Switch`/`Match`, keyed
  `For`, `Index`, `ErrorBoundary`, `Portal`, `VirtualFor`, `createContext`,
  `createLazyComponent`, and `createAsyncAction`/`AsyncView`.
- Signal-native nested routing (`createRouter`, `RouterProvider`, `Outlet`,
  `defineRouteRegistry`, `createRouterNavigationViewShell`).

### Native WinUI 3 Controls, Theming & Performance
- Consolidated 4-layer architecture (`core <- renderer <- winui <- runtime`)
  exposed through four focused entry points: `winui-jsx`, `winui-jsx/host`,
  `winui-jsx/native`, and `winui-jsx/diagnostics` (plus JSX runtimes).
- Declarative `createWinUIControls()` with echo-suppressed controlled adapters,
  typed `Grid` layouts, native `ItemsRepeater`/`ItemsView` virtualization,
  scoped overlays (`showContentDialog`, `showFlyout`, `showMenuFlyout`,
  `showPopup`, `createTeachingTip`), focus targets, and accessibility attached
  properties.
- Reactive `theme.*` tokens, `themeResource`/`staticResource`, transactional
  `resourceOverrides`, typed `tokens`/`styles`/`createStyleRecipe`,
  `createWinUIThemeController`, single-walk ancestor resource resolution, and
  per-element native event multiplexing.
- Linear child synchronization (eliminating quadratic sibling mount/disposal),
  WeakMap-cached adapter plans, and zero-overhead opt-in `RendererInspector`.

### Host, Worker STA, Zero-`winappcli` Onboarding & Diagnostics
- Main-process `defineWinUIHost()` + Worker STA `runApp()` / `defineWinUIApp()`
  with deterministic close FSM, `StateBridge`, JSON persistence, versioned hot
  reload, secondary window management, and projected/Composition ownership.
- Prebuilt pure-JS `winui-jsx-bindings` package (`winui-jsx-bindings/metadata`)
  with automatic single-DLL `Bootstrap.dll` caching, runtime discovery via
  `dynwinrt.findWinappsdkBootstrapDll()`, automatic package-identity skip via
  `dynwinrt.hasPackageIdentity()`, and `winui-jsx setup` / `doctor` /
  `eject-bindings` CLI commands.
- Structured diagnostics (`createDiagnosticChannel`, `describeDiagnosticError`,
  `createDiagnosticEvidenceBundle`, `createRendererHeartbeatMonitor`) with
  post-teardown `@microsoft/dynwinrt` `getRuntimeDiagnostics()` leak reporting.
- Shared AI coding agent plugin (`plugins/winui-jsx/`, `llms.txt`) for GitHub
  Copilot CLI, Claude Code, and Codex, plus full WinUI 3 Gallery and Dashboard
  reference applications.

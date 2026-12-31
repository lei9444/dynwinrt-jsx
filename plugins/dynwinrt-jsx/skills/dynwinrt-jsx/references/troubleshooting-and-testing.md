# Troubleshooting, diagnostics, and UI testing

## Environment and Bootstrap checklist

Run `npx dynwinrt-jsx doctor` (or `npm run doctor` inside a scaffolded app)
first whenever startup fails. It checks:

1. Node.js >= 20 on Windows (`x64` or `arm64`).
2. `Microsoft.WindowsAppRuntime.Bootstrap.dll` availability in `WINAPPSDK_BOOTSTRAP_DLL_PATH`, project `.winapp/bin/<arch>`, or the `%LOCALAPPDATA%\dynwinrt-jsx\bootstrap` cache (at runtime, `defineWinUIHost()` also honors explicit `bootstrap.dllPath`, `dynwinrt.findWinappsdkBootstrapDll()`, and Tier 4 single-DLL NuGet download).
3. Installed `Microsoft.WindowsAppRuntime.*` MSIX framework package matching the configured Windows App SDK major/minor version.

Common fixes:
- **Missing Windows App Runtime** (`0x80040010` / `STATEREPOSITORY_E_DEPENDENCY_NOT_FOUND` / DDLM errors): install once with:
  ```powershell
  winget install --id Microsoft.WindowsAppRuntime.2 -e
  ```
- **Offline or corporate network blocking NuGet download**: pre-warm cache with `npx dynwinrt-jsx setup` on a connected machine, point `DYNWINRT_JSX_NUGET_FEED_URL` at an internal NuGet flat-container feed, or set `WINAPPSDK_BOOTSTRAP_DLL_PATH` to an existing `Microsoft.WindowsAppRuntime.Bootstrap.dll`.
- **Packaged MSIX / sparse-package apps**: `defineWinUIHost()` automatically detects package identity via `dynwinrt.hasPackageIdentity()` (and also honors `DYNWINRT_JSX_PACKAGED=1`) when `skipWhenPackaged` is enabled (the default), skipping all `Bootstrap.dll` lookup, downloads, and `enterWinappsdk()` calls.

## Inspecting native errors

Do not parse localized Windows error strings. Use structured diagnostics:

```ts
import { inspectError } from '@microsoft/dynwinrt'
import { describeDiagnosticError } from 'dynwinrt-jsx/diagnostics'

try {
  // WinRT / WinUI call
} catch (error) {
  const nativeInfo = inspectError(error)         // { code, surface, hresultHex, win32Error, remediation, retryable }
  const safeDiag = describeDiagnosticError(error) // privacy-safe metadata (omits message/stack unless detail is requested)
}
```

## Diagnosing leaks and close hangs

1. **Check renderer disposal counts**: at clean window close, `renderer.diagnostics` must report `activeNative === 0` and `activeComponents === 0`.
2. **Inspect reactive graph & subscriptions** (opt-in, zero overhead when disabled):
   Enable `rendererOptions: { inspector: { enabled: true } }` in `runApp()` / `defineWinUIApp()`, then inspect `renderer.inspector.snapshot()` (its `.reactive` field contains the renderer's full reactive graph). For standalone scopes outside a renderer, call `inspectReactiveScopes(rootScopes)` from `dynwinrt-jsx/diagnostics`.
3. **Check native handle leaks (`@microsoft/dynwinrt` >= `0.1.0-preview.28`)**:
   Compare `runtime.getRuntimeDiagnostics()` before mount and after teardown. When a `DiagnosticChannel` (`createDiagnosticChannel`) is passed to `runApp()` / `defineWinUIApp()`, the framework automatically emits a post-teardown `runtime-final` ownership + snapshot record.
4. **Window fails to close or Worker hangs on exit**:
   - Ensure no pending WinRT async operation, active `withByteView()`, or undisposed secondary window is holding the apartment open.
   - Check that event handlers and `onBeforeCleanup` callbacks do not throw and leave native listeners subscribed.
   - Attach `createRendererHeartbeatMonitor()` + `createDiagnosticEvidenceBundle()` from `dynwinrt-jsx/diagnostics` to capture UI-thread stalls and final-idle evidence.

## UI Automation (UIA) and testing

Make controls reliably testable and accessible by adding automation metadata
directly as JSX props:

```tsx
<UI.Button
  automationId="SaveSettingsButton"
  automationName="Save settings"
  automationHelpText="Persists theme and preferences"
  content="Save"
  onClick={save}
/>
```

Supported attached accessibility props include `automationId`,
`automationName`, `automationHelpText`, `automationHeadingLevel`,
`automationLabeledBy`, `automationLiveSetting`, `automationPositionInSet`,
`automationSizeOfSet`, `automationIsDialog`, and `automationControlType`.

Verify real WinUI behavior on Windows:
- Unit-test pure signal models and component logic with `node --test` and `createRenderer()` fake controls.
- For COM lifetime, focus, theme resources, High Contrast, and teardown order, drive the real WinUI window via UI Automation (e.g., `winapp ui search`, `winapp ui invoke`, `winapp ui wait-for`) and assert clean process exit (`exitCode === 0`) and zero active renderer records.

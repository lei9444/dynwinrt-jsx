# Minimal dynwinrt-jsx app

This starter launches a native WinUI 3 Counter with `runApp()`, prebuilt WinUI
bindings (`dynwinrt-jsx-winui`), and automatic `Bootstrap.dll` caching — no
`winapp` CLI, local C++ SDK restore, or codegen step required.

```powershell
npm install
npm start
```

On first launch, `dynwinrt-jsx/host` fetches `Microsoft.WindowsAppRuntime.Bootstrap.dll`
once from NuGet into `%LOCALAPPDATA%\dynwinrt-jsx\bootstrap` and reuses it across
projects. Run `npm run doctor` to check your Windows App Runtime installation,
or `npm run eject-bindings` if you need custom WinRT APIs, a different
Windows App SDK version, or MSIX packaging via `winappcli`.

Edit `src/app.tsx` to build your UI. Add `hotReloadPlugin()`,
`stateBridgePlugin()`, or `persistencePlugin()` to `runApp()` when needed, or
use the `dashboard` template when routing, diagnostics, hot reload, themes, and
persisted Host/Worker state should be generated up front.

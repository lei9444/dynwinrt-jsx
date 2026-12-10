# Minimal dynwinrt-jsx app

This starter launches a native WinUI 3 Counter with `runApp()` and a minimal
main-process Host — no `StateBridge`, persistence schema, or multi-file
boilerplate required.

```powershell
npm install
npm run setup
npm start
```

Edit `src/app.tsx` to build your UI. Add `hotReloadPlugin()`,
`stateBridgePlugin()`, or `persistencePlugin()` to `runApp()` when needed, or
use the `dashboard` template when routing, diagnostics, hot reload, themes, and
persisted Host/Worker state should be generated up front.

# dynwinrt-jsx WinUI app

The generated application includes:

- prebuilt lazy-loaded WinUI 3 bindings (`dynwinrt-jsx-winui`) and automatic
  `Bootstrap.dll` caching (no `winappcli` or local C++ SDK required);
- a Worker-owned WinUI STA and stable host state bridge;
- a NavigationView application shell;
- scoped ContentDialog rendering;
- renderer diagnostics and accessibility selectors; and
- versioned TSX hot reload that preserves the Window and model state.

```powershell
npm install
npm start
```

Run `npm run doctor` to verify your Windows App Runtime, or `npm run setup` to
pre-warm the shared `%LOCALAPPDATA%\dynwinrt-jsx\bootstrap` cache ahead of time.
Use development hot reload:

```powershell
npm run dev
```

Need custom WinRT APIs, a different Windows App SDK version, or MSIX packaging?
Eject to local `winappcli` + `@microsoft/dynwinrt-codegen` without changing
your `src/` files:

```powershell
npm run eject-bindings
npm install
npm run setup
npm run generate
```

Changes to `src/app.tsx` replace the root tree without restarting the Worker.
Changes to `src/app-model.ts`, `src/winui-worker.tsx`, generated bindings, or
the native runtime require a restart.

The main process persists count/theme state under
`%LOCALAPPDATA%\dynwinrt-jsx\<project>\state.json`. Override it with
`DYNWINRT_JSX_STATE_PATH`. Invalid state is preserved as `.corrupt-*` and
reported in the Diagnostics page.

`main.js` bootstraps the Windows App SDK before starting the UI Worker. The
Worker owns the STA, `Application`, `Window`, model, and renderer; `src/app.tsx`
contains the reloadable TSX application tree.

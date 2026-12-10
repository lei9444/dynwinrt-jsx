# 1. Create and run the project

Create the application from an empty parent directory:

```powershell
npx dynwinrt-jsx@1.0.0 create task-dashboard --template minimal
cd task-dashboard
npm install
npm run setup
npm start
```

`setup` restores the Windows App SDK inputs and generates the dynwinrt
JavaScript bindings. `start` compiles TypeScript and launches the WinUI Worker.
The `dashboard` template is the larger ready-made shell; this tutorial starts
minimal and adds each capability deliberately.

## Generated structure

```text
main.js                 Main-process Host
src/app.tsx             runApp() entry point and initial Counter screen
```

As your app grows through this tutorial, you can split out:

- `src/app-state.ts` for persisted/runtime schemas;
- `src/app-model.ts` for Signals and operations;
- `src/winui-worker.tsx` when migrating from `runApp()` to full `defineWinUIApp()` + `StateBridge` orchestration.

When later chapters add an application shell, keep renderer and
projected-ownership types in a dedicated shell context file using
`dynwinrt-jsx/native`. Ordinary screen modules stay on `dynwinrt-jsx`.

## Recommended imports

Application screens import from `dynwinrt-jsx`:

```ts
import {
  computed,
  createWinUIControls,
  signal,
  styles,
  thickness,
} from 'dynwinrt-jsx'
```

Generated native classes still come from:

```ts
import {
  Button,
  StackPanel,
  TextBlock,
} from '#winapp/bindings'
```

These are real projected WinUI classes, not DOM elements.

## Checkpoint

Run:

```powershell
npm run build
npm start
```

The generated Counter should open, increment, and close without editing
renderer or Worker lifecycle code.

Next: [Build the reactive model](02-reactive-model.md).

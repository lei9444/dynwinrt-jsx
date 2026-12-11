import {
  type Child,
  createWinUIControls,
  runApp,
  thickness,
} from 'dynwinrt-jsx'
import { createDiagnosticChannel } from 'dynwinrt-jsx/diagnostics'
import {
  createWinUIWorkerRuntime,
  workerRuntimePlugin,
  type WinUIWorkerRuntimeHotReloadMessage,
} from 'dynwinrt-jsx/host'
import * as WinUIRuntime from '@microsoft/dynwinrt'
import * as WinUIBindings from '#winapp/bindings'
import {
  createAppModel,
  type AppState,
} from './app-model'
import { isAppState } from './app-state'
import type { AppContext } from './app-shell'

interface AppModule {
  renderApp(context: AppContext): Child
}

const runtime =
  createWinUIWorkerRuntime<AppState>({
    channel: 'app-state',
    moduleId: './dist/app.js',
    validateState: isAppState,
  })
const {
  bridge,
  workerData,
} = runtime
const FallbackUI = createWinUIControls(WinUIBindings, {
  runtime: WinUIRuntime,
})
const diagnostics = createDiagnosticChannel({
  source: 'app-worker',
  onRecord(record) {
    runtime.postMessage({
      type: 'diagnostic',
      value: record,
    })
  },
})

const loadApp = (
  invalidate: boolean,
): AppModule =>
  runtime.loadModule<AppModule>(invalidate)

const errorTree = (error: unknown): Child => (
  <FallbackUI.StackPanel
    padding={thickness(24)}
    spacing={12}
  >
    <FallbackUI.TextBlock
      text="Hot reload failed"
      fontSize={24}
    />
    <FallbackUI.TextBlock
      automationId="HotReloadError"
      text={
        error instanceof Error
          ? error.stack ?? error.message
          : String(error)
      }
      textWrapping={1}
    />
  </FallbackUI.StackPanel>
)

let appModel: ReturnType<typeof createAppModel> | undefined
let appContext: AppContext | undefined

void runApp({
  bindings: WinUIBindings,
  runtime: WinUIRuntime,
  controls: FallbackUI,
  title: 'dynwinrt-jsx',
  theme: workerData.initialState.darkTheme ? 'dark' : 'light',
  backdrop: 'mica',
  diagnostics,
  plugins: [
    workerRuntimePlugin({
      runtime,
      fallback: errorTree,
      beforeReload(message) {
        if (appModel) {
          appModel.hotStatus.value =
            message.type === 'hot-build-error'
              ? 'build error'
              : 'reloading'
        }
      },
      load(
        message: WinUIWorkerRuntimeHotReloadMessage,
      ) {
        if (message.type === 'hot-build-error') {
          throw new Error(
            message.message ?? 'TypeScript build failed.',
          )
        }
        return loadApp(true).renderApp(appContext!)
      },
      onReload(version, { renderer }) {
        if (appModel) {
          appModel.hotStatus.value = 'ready'
          appModel.hotVersion.value = version
          appModel.lastError.value = null
          appModel.diagnostics.value = renderer.diagnostics
        }
      },
      onReloadError(error, version) {
        if (appModel) {
          appModel.hotStatus.value = 'error'
          appModel.hotVersion.value = version
          appModel.lastError.value =
            error instanceof Error
              ? error.stack ?? error.message
              : String(error)
        }
      },
    }),
  ],
  root({
    window,
    renderer,
    createProjectedOwner,
    ownProjected,
    createProjected,
  }) {
    const model = createAppModel(
      bridge,
      workerData.initialState,
    )
    appModel = model
    const context: AppContext = {
      model,
      renderer,
      window,
      createProjectedOwner,
      ownProjected,
      createProjected,
      refreshDiagnostics() {
        model.diagnostics.value = renderer.diagnostics
      },
    }
    appContext = context

    try {
      return loadApp(false).renderApp(context)
    }
    catch (error) {
      return errorTree(error)
    }
  },
  beforeClose() {
    if (appModel) {
      bridge.set(appModel.snapshot('closed'))
    }
  },
  disposeAfterRender() {
    appModel?.dispose()
  },
})

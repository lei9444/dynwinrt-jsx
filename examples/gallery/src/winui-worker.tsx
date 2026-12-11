import {
  createControls,
  runApp,
  thickness,
  type Child,
} from 'dynwinrt-jsx'
import {
  createWinUIAsyncCleanup,
  createWinUICleanup,
  createWinUIWorkerRuntime,
  workerRuntimePlugin,
  type WinUIWorkerHostStatus,
  type WinUIWorkerRuntimeHotReloadMessage,
} from 'dynwinrt-jsx/host'
import { ownProjected } from 'dynwinrt-jsx/native'
import * as WinUIRuntime from '@microsoft/dynwinrt'
import * as WinUIBindings from '#winapp/bindings'
import {
  AppNotificationManager,
  DispatchingDispatcherQueuePriority as DispatcherQueuePriority,
  StackPanel,
  TextBlock,
  TextWrapping,
  TitleBarHeightOption,
} from '#winapp/bindings'
import {
  createAppModel,
  type AppModel,
  type AppState,
} from './app-model'
import { isAppState } from './app-state'
import {
  createAppNotificationOwner,
  type AppNotificationOwner,
} from './app-notification-owner'
import {
  createGallerySecondaryWindowManager,
  type GallerySecondaryWindowManager,
} from './secondary-window-manager'
import type { AppContext } from './app'

interface AppModule {
  renderApp(context: AppContext): Child
}

const runtime = createWinUIWorkerRuntime<
  AppState,
  {
    readonly shellCapabilities:
      AppContext['shellCapabilities']
  }
>({
  channel: 'app-state',
  moduleId: './dist/app.js',
  validateState: isAppState,
})
const {
  bridge,
  workerData,
} = runtime
const FallbackUI = createControls({
  StackPanel,
  TextBlock,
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
      textWrapping={TextWrapping.Wrap}
    />
  </FallbackUI.StackPanel>
)

let galleryModel: AppModel | undefined
let galleryContext: AppContext | undefined
let galleryNotifications: AppNotificationOwner | undefined
let gallerySecondaryWindows: GallerySecondaryWindowManager | undefined
let galleryDisposeAfterRender: (() => void) | undefined
let galleryBeforeCloseAsync: (() => Promise<void>) | undefined
let lastTimeoutCount = 0n
let lastExportRevision = 0n

const refreshHostDiagnostics = (
  status: WinUIWorkerHostStatus | null = runtime.readHostStatus(),
) => {
  if (!status || !galleryModel) {
    return
  }
  if (
    status.timeoutCount > lastTimeoutCount &&
    status.timeoutAt > 0n
  ) {
    lastTimeoutCount = status.timeoutCount
    galleryModel.heartbeatTimedOut(Number(status.timeoutAt))
  }
  if (
    status.acknowledgedSequence > 0n &&
    status.acknowledgedAt >= status.timeoutAt
  ) {
    galleryModel.heartbeatAcknowledged(
      Number(status.acknowledgedSequence),
      Number(status.acknowledgedAt),
      status.timeoutCount > 0n,
    )
  }
  if (status.exportRevision > lastExportRevision) {
    lastExportRevision = status.exportRevision
    if (status.exportStatus === 1n) {
      galleryModel.inspectorExported(
        runtime.inspectorExportPath ?? 'inspector snapshot',
      )
    }
    else if (status.exportStatus === -1n) {
      galleryModel.inspectorExportFailed(
        'The Host could not write the snapshot.',
      )
    }
  }
}

void runApp({
  bindings: WinUIBindings,
  runtime: WinUIRuntime,
  title: 'dynwinrt-jsx Gallery',
  size: { width: 1280, height: 820 },
  theme: workerData.initialState.darkTheme ? 'dark' : 'light',
  extendsContentIntoTitleBar: true,
  backdrop: 'mica',
  rendererOptions: {
    inspector: {
      enabled: true,
    },
  },
  configureWindow({ appWindow }) {
    const titleBar = ownProjected(appWindow.titleBar)
    titleBar.preferredHeightOption = TitleBarHeightOption.Tall
  },
  plugins: [
    workerRuntimePlugin({
      runtime,
      fallback: errorTree,
      beforeReload(message) {
        if (galleryModel) {
          galleryModel.hotStatus.value =
            message.type === 'hot-build-error'
              ? 'build error'
              : 'reloading'
        }
      },
      load(message: WinUIWorkerRuntimeHotReloadMessage) {
        if (message.type === 'hot-build-error') {
          throw new Error(
            message.message ?? 'TypeScript build failed.',
          )
        }
        return loadApp(true).renderApp(galleryContext!)
      },
      onReload(version, { renderer }) {
        if (galleryModel) {
          galleryModel.hotStatus.value = 'ready'
          galleryModel.hotVersion.value = version
          galleryModel.lastError.value = null
          galleryModel.diagnostics.value = renderer.diagnostics
        }
      },
      onReloadError(error, version) {
        if (galleryModel) {
          galleryModel.hotStatus.value = 'error'
          galleryModel.hotVersion.value = version
          galleryModel.lastError.value =
            error instanceof Error
              ? error.stack ?? error.message
              : String(error)
        }
      },
      onHeartbeat(heartbeat) {
        galleryModel?.heartbeatSent(
          heartbeat.sequence,
          heartbeat.sentAt,
          heartbeat.snapshot,
        )
      },
      onHeartbeatError(error) {
        if (galleryModel) {
          galleryModel.lastError.value =
            error instanceof Error
              ? error.stack ?? error.message
              : String(error)
        }
      },
      onHostStatus: refreshHostDiagnostics,
      beforeDispose() {
        galleryModel?.heartbeatDisabled()
      },
    }),
  ],
  root({
    window,
    renderer,
    createProjectedOwner,
    ownProjected: contextOwnProjected,
    createProjected,
  }) {
    const appNotifications = createAppNotificationOwner({
      getManager: () => AppNotificationManager.default_,
    })
    const secondaryWindows =
      createGallerySecondaryWindowManager(renderer)
    const model = createAppModel(
      bridge,
      workerData.initialState,
    )
    if (!workerData.heartbeatEnabled) {
      model.heartbeatDisabled()
    }
    galleryNotifications = appNotifications
    gallerySecondaryWindows = secondaryWindows
    galleryModel = model

    const context: AppContext = {
      model,
      renderer,
      window,
      appNotifications,
      secondaryWindows,
      shellCapabilities: workerData.shellCapabilities,
      createProjectedOwner,
      ownProjected: contextOwnProjected,
      createProjected,
      refreshDiagnostics() {
        model.updateInspection(renderer.inspector.snapshot())
      },
      exportDiagnostics() {
        model.inspectorExportStatus.value =
          `Export requested: ${
            runtime.inspectorExportPath ?? 'Host evidence path'
          }`
        runtime.requestInspectorExport(
          renderer.inspector.snapshot(),
        )
      },
    }
    galleryContext = context

    galleryDisposeAfterRender = createWinUICleanup([
      () => gallerySecondaryWindows?.dispose(),
      () => galleryModel?.dispose(),
    ], 'Gallery synchronous cleanup failed.')
    galleryBeforeCloseAsync = createWinUIAsyncCleanup([
      () => galleryNotifications?.dispose(),
      () => gallerySecondaryWindows?.disposeAsync(
        (callback) =>
          window.dispatcherQueue.tryEnqueue(
            DispatcherQueuePriority.Low,
            callback,
          ),
      ),
    ], 'Gallery asynchronous cleanup failed.')

    try {
      return loadApp(false).renderApp(context)
    }
    catch (error) {
      return errorTree(error)
    }
  },
  beforeClose() {
    if (galleryModel) {
      bridge.set(galleryModel.snapshot('closed'))
    }
  },
  beforeCloseAsync() {
    return galleryBeforeCloseAsync?.()
  },
  disposeAfterRender() {
    galleryDisposeAfterRender?.()
  },
})

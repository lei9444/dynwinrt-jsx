import { type Child, runApp } from 'dynwinrt-jsx'
import {
  createDiagnosticBuffer,
  createDiagnosticChannel,
  createDiagnosticEvidenceBundle,
  createRendererHeartbeatController,
  getRendererHeartbeatSharedState,
  type RendererHeartbeat,
} from 'dynwinrt-jsx/diagnostics'
import {
  isWorkerHostStatusMessage,
  readWorkerHostStatus,
  resetWorkerExportStatus,
  type StateBridge,
} from 'dynwinrt-jsx/host'
import * as WinUIRuntime from '@microsoft/dynwinrt'
import * as WinUIBindings from '#winapp/bindings'
import type { XamlRoot } from '#winapp/bindings'
import type {
  DashboardAppContext,
} from '../dashboard-shell'
import {
  createDashboardModel,
  type DashboardState,
} from '../dashboard-model'
import type {
  DashboardStatePatch,
} from '../dashboard-state'
import type { NativeSelfTest } from '../native-selftest'
import {
  createDashboardAppLoader,
  createDashboardErrorTree,
  createDashboardHotReload,
} from './hot-reload'
import {
  runDashboardSelfTest,
} from './selftest'
import type {
  DashboardStartupStageReporter,
  DashboardWorkerData,
  DashboardWorkerParentPort,
} from './contracts'

interface NodeRequire {
  (id: string): unknown
}

export interface RunDashboardApplicationOptions {
  readonly parentPort: DashboardWorkerParentPort
  readonly workerData: DashboardWorkerData
  readonly stateBridge:
    StateBridge<DashboardState, DashboardStatePatch>
  readonly postStartupStage: DashboardStartupStageReporter
}

declare const require: NodeRequire
declare const performance: {
  now(): number
}

export function runDashboardApplication(
  options: RunDashboardApplicationOptions,
): Promise<number> {
  const {
    parentPort,
    workerData,
    stateBridge,
    postStartupStage,
  } = options
  const loader = createDashboardAppLoader()
  const diagnosticBuffer = createDiagnosticBuffer({
    maxRecords: 500,
  })
  const diagnostics = createDiagnosticChannel({
    source: 'dashboard-worker',
    onRecord(record) {
      diagnosticBuffer.append(record)
      parentPort.postMessage({
        type: 'diagnostic',
        value: record,
      })
    },
  })
  const heartbeatState = getRendererHeartbeatSharedState(
    workerData.heartbeatState,
  )

  let model: ReturnType<typeof createDashboardModel> | undefined
  let unsubscribeDiagnostics: (() => void) | undefined
  let context: DashboardAppContext | undefined
  let nativeSelfTest: NativeSelfTest | undefined
  let xamlRoot: XamlRoot | undefined
  let lastTimeoutCount = 0n
  let lastExportRevision = 0n

  const refreshHostDiagnostics = () => {
    const status = readWorkerHostStatus(heartbeatState)
    if (!status || !model) {
      return
    }
    if (
      status.timeoutCount > lastTimeoutCount &&
      status.timeoutAt > 0n
    ) {
      lastTimeoutCount = status.timeoutCount
      model.heartbeatSummary.value =
        `UI heartbeat timed out ${status.timeoutCount} time(s).`
    }
    if (
      status.acknowledgedSequence > 0n &&
      status.acknowledgedAt >= status.timeoutAt
    ) {
      model.heartbeatSummary.value =
        `UI heartbeat ${status.acknowledgedSequence} acknowledged.` +
        (status.timeoutCount > 0n ? ' Recovered.' : '')
    }
    if (status.exportRevision > lastExportRevision) {
      lastExportRevision = status.exportRevision
      model.diagnosticExportStatus.value =
        status.exportStatus === 1n
          ? `Diagnostics exported: ${workerData.diagnosticsExportPath}`
          : 'Diagnostics export failed in the Host.'
    }
  }

  return runApp({
    bindings: WinUIBindings,
    runtime: WinUIRuntime,
    initializeRuntime: false,
    exitOnComplete: false,
    title: 'DynWinRT JSX Workspace',
    theme: workerData.initialState.darkTheme ? 'dark' : 'light',
    backdrop: 'mica',
    diagnostics,
    root({
      window,
      renderer,
      createProjectedOwner,
      ownProjected,
      createProjected,
    }) {
      const createdModel = createDashboardModel(
        stateBridge,
        workerData.initialState,
      )
      model = createdModel
      const updateDiagnosticSummary = (
        kind?: string,
      ) => {
        const last =
          kind ??
          diagnosticBuffer.snapshot().records.at(-1)?.kind ??
          'none'
        createdModel.diagnosticSummary.value =
          `${diagnosticBuffer.size} structured events; ` +
          `${diagnosticBuffer.droppedRecords} dropped; last ${last}.`
      }
      updateDiagnosticSummary()
      unsubscribeDiagnostics =
        diagnosticBuffer.subscribe((record) => {
          updateDiagnosticSummary(record.kind)
        })
      if (!workerData.heartbeatEnabled) {
        createdModel.heartbeatSummary.value =
          'UI heartbeat is disabled.'
      }
      parentPort.postMessage({
        type: 'state-initialized',
        value: {
          taskCount: createdModel.tasks.value.length,
          darkTheme: createdModel.darkTheme.value,
          updatedAt: createdModel.updatedAt.value,
          persistenceError: createdModel.persistenceError.value,
        },
      })
      postStartupStage('state-initialized')

      const appContext: DashboardAppContext = {
        model: createdModel,
        renderer,
        window,
        diagnostics,
        createProjectedOwner,
        ownProjected,
        createProjected,
        getXamlRoot() {
          xamlRoot ??= window.content.xamlRoot
          return xamlRoot
        },
        refreshDiagnostics() {
          createdModel.diagnostics.value = renderer.diagnostics
          updateDiagnosticSummary()
          refreshHostDiagnostics()
        },
        exportDiagnostics() {
          createdModel.diagnosticExportStatus.value =
            `Export requested: ${workerData.diagnosticsExportPath}`
          resetWorkerExportStatus(heartbeatState)
          parentPort.postMessage({
            type: 'diagnostics-export',
            value: createDiagnosticEvidenceBundle({
              diagnostics: diagnosticBuffer.snapshot(),
              renderer: renderer.inspector.snapshot(),
              metadata: {
                source: 'dashboard-worker',
              },
            }),
          })
        },
      }
      context = appContext

      if (workerData.selfTest) {
        const selfTestModuleStartedAt = performance.now()
        const {
          createNativeSelfTest,
        } = require('../native-selftest') as typeof import('../native-selftest')
        postStartupStage('native-selftest-loaded', {
          durationMs: Math.round(
            (performance.now() - selfTestModuleStartedAt) * 10,
          ) / 10,
        })
        nativeSelfTest = createNativeSelfTest({
          renderer,
          window,
          failureMode: workerData.selfTestFailure,
        })
        return nativeSelfTest.tree
      }

      const appModuleStartedAt = performance.now()
      try {
        const tree = loader
          .load(false)
          .renderDashboardApp(appContext)
        postStartupStage('app-module-loaded', {
          durationMs: Math.round(
            (performance.now() - appModuleStartedAt) * 10,
          ) / 10,
        })
        return tree
      }
      catch (error) {
        createdModel.hotStatus.value = 'error'
        createdModel.lastError.value =
          error instanceof Error
            ? error.stack ?? error.message
            : String(error)
        return createDashboardErrorTree(error)
      }
    },
    beforeClose() {
      if (model) {
        model.status.value = 'closed'
      }
    },
    disposeAfterRender() {
      let firstError: unknown
      try {
        unsubscribeDiagnostics?.()
      }
      catch (error) {
        firstError = error
      }
      try {
        model?.dispose()
      }
      catch (error) {
        firstError ??= error
      }
      if (firstError !== undefined) {
        throw firstError
      }
    },
    onProjectionDisposed() {
      xamlRoot = undefined
    },
    afterRender({ window, renderer, renderHandle }) {
      if (nativeSelfTest || !model || !context) {
        return
      }
      const activeModel = model
      const activeContext = context
      const hotReloadController =
        createDashboardHotReload({
          enabled: workerData.hotReloadEnabled,
          dispatcherQueue: window.dispatcherQueue,
          renderHandle,
          context: activeContext,
          model: activeModel,
          parentPort,
          loader,
        })
      if (hotReloadController) {
        postStartupStage('hot-session-created')
      }
      let hostStatusDisposed = false
      const handleHostStatusMessage = (
        raw: unknown,
      ) => {
        if (
          hostStatusDisposed ||
          !isWorkerHostStatusMessage(raw)
        ) {
          return
        }
        window.dispatcherQueue.tryEnqueue(() => {
          if (!hostStatusDisposed) {
            refreshHostDiagnostics()
          }
        })
      }
      parentPort.on('message', handleHostStatusMessage)
      const heartbeatController =
        workerData.heartbeatEnabled
          ? createRendererHeartbeatController({
              dispatcherQueue: window.dispatcherQueue,
              renderer,
              onHeartbeat(heartbeat: RendererHeartbeat) {
                activeModel.heartbeatSummary.value =
                  `UI heartbeat ${heartbeat.sequence} sent.`
                refreshHostDiagnostics()
                parentPort.postMessage({
                  type: 'heartbeat',
                  value: heartbeat,
                })
              },
              onError(error) {
                const message =
                  error instanceof Error
                    ? error.stack ?? error.message
                    : String(error)
                activeModel.lastError.value = message
                parentPort.postMessage({
                  type: 'heartbeat-error',
                  message,
                })
              },
            })
          : undefined
      return {
        disposeBeforeRender() {
          parentPort.postMessage({
            type: 'heartbeat-suspend',
          })
          let firstError: unknown
          const attempt = (dispose: () => void) => {
            try {
              dispose()
            }
            catch (error) {
              firstError ??= error
            }
          }
          attempt(() => hotReloadController?.dispose())
          attempt(() => {
            if (!hostStatusDisposed) {
              hostStatusDisposed = true
              parentPort.off(
                'message',
                handleHostStatusMessage,
              )
            }
          })
          attempt(() => heartbeatController?.dispose())
          if (firstError !== undefined) {
            throw firstError
          }
        },
      }
    },
    afterActivate(runtime) {
      if (!nativeSelfTest) {
        return
      }
      runDashboardSelfTest({
        nativeSelfTest,
        renderer: runtime.renderer,
        window: runtime.window,
        parentPort,
        disposeRender: runtime.disposeRender,
        setExitCode: runtime.setExitCode,
        exitApplication: runtime.exitApplication,
      })
    },
    onDiagnostics(diagnostics) {
      parentPort.postMessage({
        type: 'diagnostics',
        value: diagnostics,
      })
    },
    onError(error) {
      parentPort.postMessage({
        type: 'error',
        message:
          error instanceof Error
            ? error.stack
            : String(error),
      })
    },
    onStage(stage) {
      if (
        stage === 'renderer-created' ||
        stage === 'application-starting' ||
        stage === 'window-created' ||
        stage === 'projection-created' ||
        stage === 'tree-rendered' ||
        stage === 'window-activated'
      ) {
        postStartupStage(stage)
      }
    },
  })
}

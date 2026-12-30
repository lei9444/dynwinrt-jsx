import { createRoot } from '../core/reactive'
import {
  createRendererOwnershipCounts,
  type DiagnosticChannel,
  type DiagnosticLifecycleEvent,
} from './diagnostics'
import type {
  Renderer,
  RendererDiagnostics,
} from '../renderer/renderer'
import type {
  RendererInspectionSnapshot,
} from '../renderer/inspector'
import type { Child } from '../core/vnode'
import type {
  DynWinRTRuntime,
} from '../renderer/dynwinrt-loader'
import type {
  WinUIAsyncCloseOperation,
  WinUIWorkerAppWindow,
} from './window-lifecycle'
import {
  createWinUIRendererPreset,
  type WinUIBindings,
  type WinUIRendererCapabilities,
  type WinUIRendererOptions,
} from '../winui/winui'
import {
  createProjectedOwnership,
  provideProjectedScope,
  type ProjectedOwnership,
  type ProjectedReleaseCallback,
} from '../renderer/projected-owner'
import {
  runWinUIWorkerApp,
  type WinUIProjectedLifetimeScope,
  type WinUIWorkerActivatableWindow,
  type WinUIWorkerAppContext,
  type WinUIWorkerApplicationHost,
  type WinUIWorkerRenderedContext,
  type WinUIWorkerRenderedHooks,
  type WinUIWorkerRuntimeCleanup,
  type WinUIWorkerStage,
} from './worker-host'

type WinUIAppApplicationBinding =
  WinUIWorkerApplicationHost &
  NonNullable<WinUIBindings['Application']>

export interface WinUIAppBindingNamespace
  extends WinUIBindings {
  readonly Application: WinUIAppApplicationBinding
  readonly Window: new () =>
    WinUIWorkerActivatableWindow<WinUIWorkerAppWindow>
  readonly createProjectedLifetimeScope:
    () => WinUIProjectedLifetimeScope
  readonly releaseProjected: ProjectedReleaseCallback
  readonly disposeComposition?: ProjectedReleaseCallback
}

export type WinUIAppWindow<
  Bindings extends WinUIAppBindingNamespace,
> = InstanceType<Bindings['Window']>

export type WinUIAppAppWindow<
  Bindings extends WinUIAppBindingNamespace,
> = WinUIAppWindow<Bindings>['appWindow']

export type WinUIAppProjectionScope<
  Bindings extends WinUIAppBindingNamespace,
> = ReturnType<Bindings['createProjectedLifetimeScope']>

export type DefinedWinUIProjectedOwnership =
  ProjectedOwnership

export type DefinedWinUIAppContext<
  Bindings extends WinUIAppBindingNamespace,
> = WinUIWorkerAppContext<
  WinUIAppWindow<Bindings>,
  WinUIAppAppWindow<Bindings>,
  WinUIAppProjectionScope<Bindings>
> & {
  readonly bindings: Bindings
  readonly runtime: DynWinRTRuntime | undefined
  readonly capabilities: WinUIRendererCapabilities
  readonly releaseProjected: Bindings['releaseProjected']
  readonly createProjectedOwner:
    DefinedWinUIProjectedOwnership['createProjectedOwner']
  readonly ownProjected:
    DefinedWinUIProjectedOwnership['ownProjected']
  readonly createProjected:
    DefinedWinUIProjectedOwnership['createProjected']
  readonly diagnostics: DiagnosticChannel | undefined
}

export type DefinedWinUIAppRenderedContext<
  Bindings extends WinUIAppBindingNamespace,
> = WinUIWorkerRenderedContext<
  WinUIAppWindow<Bindings>,
  WinUIAppAppWindow<Bindings>,
  WinUIAppProjectionScope<Bindings>
> & {
  readonly bindings: Bindings
  readonly runtime: DynWinRTRuntime | undefined
  readonly capabilities: WinUIRendererCapabilities
  readonly releaseProjected: Bindings['releaseProjected']
  readonly createProjectedOwner:
    DefinedWinUIProjectedOwnership['createProjectedOwner']
  readonly ownProjected:
    DefinedWinUIProjectedOwnership['ownProjected']
  readonly createProjected:
    DefinedWinUIProjectedOwnership['createProjected']
  readonly diagnostics: DiagnosticChannel | undefined
}

export interface DefinedWinUIAppMountedApp<
  Bindings extends WinUIAppBindingNamespace,
> {
  readonly child: Child
  readonly beforeClose?: () => void
  readonly beforeCloseAsync?: (
  ) => void | WinUIAsyncCloseOperation
  readonly disposeAfterRender?: () => void
  readonly onProjectionDisposed?: () => void
  readonly afterRender?: (
    context: DefinedWinUIAppRenderedContext<Bindings>,
  ) => WinUIWorkerRenderedHooks | void
  readonly afterActivate?: (
    context: DefinedWinUIAppRenderedContext<Bindings>,
  ) => void
}

export interface DefineWinUIAppOptions<
  Bindings extends WinUIAppBindingNamespace,
> {
  readonly bindings: Bindings
  readonly runtime?: DynWinRTRuntime
  readonly initializeRuntime?:
    | false
    | (() => void | WinUIWorkerRuntimeCleanup)
  readonly rendererOptions?: Omit<
    WinUIRendererOptions,
    'releaseNative'
  >
  readonly createWindow?: (
    bindings: Bindings,
  ) => WinUIAppWindow<Bindings>
  readonly configureWindow?: (
    context: DefinedWinUIAppContext<Bindings>,
  ) => void
  readonly mount: (
    context: DefinedWinUIAppContext<Bindings>,
  ) => DefinedWinUIAppMountedApp<Bindings>
  readonly diagnostics?: DiagnosticChannel
  readonly onDiagnostics?: (
    diagnostics: RendererDiagnostics,
  ) => void
  readonly onError: (error: unknown) => void
  readonly onStage?: (stage: WinUIWorkerStage) => void
}

export interface DefinedWinUIApp<
  Bindings extends WinUIAppBindingNamespace,
> {
  readonly bindings: Bindings
  readonly capabilities: WinUIRendererCapabilities
  readonly started: boolean
  run(): Promise<number>
}

function requireWinUIAppBindings(
  bindings: WinUIAppBindingNamespace,
): void {
  if (
    typeof bindings !== 'object' ||
    bindings === null
  ) {
    throw new TypeError(
      'defineWinUIApp bindings must be a generated binding namespace.',
    )
  }
  if (
    typeof bindings.Application?.startScheduled !==
      'function' ||
    typeof bindings.Application?.create !== 'function'
  ) {
    throw new TypeError(
      'defineWinUIApp requires generated Application.startScheduled() and Application.create(). Regenerate the WinUI bindings.',
    )
  }
  if (typeof bindings.Window !== 'function') {
    throw new TypeError(
      'defineWinUIApp requires a generated Window constructor.',
    )
  }
  if (
    typeof bindings.createProjectedLifetimeScope !==
      'function'
  ) {
    throw new TypeError(
      'defineWinUIApp requires generated createProjectedLifetimeScope().',
    )
  }
  if (typeof bindings.releaseProjected !== 'function') {
    throw new TypeError(
      'defineWinUIApp requires generated releaseProjected().',
    )
  }
}

export function defineWinUIApp<
  Bindings extends WinUIAppBindingNamespace,
>(
  options: DefineWinUIAppOptions<Bindings>,
): DefinedWinUIApp<Bindings> {
  requireWinUIAppBindings(options.bindings)
  const {
    bindings,
    diagnostics,
    runtime,
  } = options
  const rendererPreset = createWinUIRendererPreset(
    bindings,
    runtime !== undefined ? { runtime } : undefined,
  )
  const releaseProjectedObject =
    bindings.releaseProjected as (value: object) => void
  const disposeCompositionObject =
    bindings.disposeComposition as
      | ((value: object) => void)
      | undefined
  const projectedOwnership =
    createProjectedOwnership(
      releaseProjectedObject,
    )
  let started = false

  return {
    bindings,
    capabilities: rendererPreset.capabilities,
    get started() {
      return started
    },
    async run() {
      if (started) {
        throw new Error(
          'A defined WinUI application can only run once.',
        )
      }
      started = true
      let lastStage = 'worker-starting'
      let workerFailed = false
      let renderer: Renderer | undefined
      let applicationStarted = false
      let windowCreated = false
      let windowActivated = false
      let projectionScope:
        | WinUIAppProjectionScope<Bindings>
        | undefined

      const emitLifecycle = (
        event: DiagnosticLifecycleEvent,
      ) => {
        diagnostics?.lifecycle(event)
      }
      const emitOwnershipSnapshot = (
        name: string,
        inspection?: RendererInspectionSnapshot,
      ) => {
        if (!renderer || !diagnostics) {
          return
        }
        const ownershipEnabled =
          diagnostics.isEnabled('ownership')
        const snapshotEnabled =
          diagnostics.isEnabled('snapshot')
        if (!ownershipEnabled && !snapshotEnabled) {
          return
        }
        const snapshot =
          inspection ?? renderer.inspector.snapshot()
        if (ownershipEnabled) {
          const counts =
            createRendererOwnershipCounts(snapshot)
          diagnostics.ownership({
            owner: 'app-host',
            resource: 'renderer-native-tree',
            ownership: 'owned',
            action: 'snapshot',
            activeCount: counts.activeNative,
            counts,
          })
        }
        if (snapshotEnabled) {
          diagnostics.snapshot({
            name,
            data: snapshot,
          })
        }
      }
      const reportError = (error: unknown) => {
        if (!workerFailed) {
          workerFailed = true
          emitLifecycle({
            target: 'worker',
            state: 'failed',
            stage: lastStage,
          })
        }
        diagnostics?.error({
          category: 'app-host',
          operation: lastStage,
          error,
        })
        options.onError(error)
      }
      const reportStage = (stage: WinUIWorkerStage) => {
        lastStage = stage
        switch (stage) {
          case 'renderer-created':
            emitLifecycle({
              target: 'renderer',
              state: 'created',
              stage,
            })
            diagnostics?.ownership({
              owner: 'app-host',
              resource: 'renderer',
              ownership: 'owned',
              action: 'acquired',
              activeCount: 1,
            })
            break
          case 'application-starting':
            applicationStarted = true
            emitLifecycle({
              target: 'application',
              state: 'starting',
              stage,
            })
            break
          case 'window-created':
            windowCreated = true
            emitLifecycle({
              target: 'application',
              state: 'created',
              stage: 'application-created',
            })
            emitLifecycle({
              target: 'window',
              state: 'created',
              stage,
            })
            break
          case 'projection-created':
            emitLifecycle({
              target: 'projection',
              state: 'active',
              stage,
            })
            diagnostics?.ownership({
              owner: 'app-host',
              resource: 'projection-scope',
              ownership: 'owned',
              action: 'acquired',
              activeCount: 1,
            })
            break
          case 'tree-rendered':
            emitLifecycle({
              target: 'renderer',
              state: 'mounted',
              stage,
            })
            emitOwnershipSnapshot('renderer-mounted')
            break
          case 'window-activated':
            windowActivated = true
            emitLifecycle({
              target: 'window',
              state: 'active',
              stage,
            })
            emitLifecycle({
              target: 'application',
              state: 'running',
              stage,
            })
            emitLifecycle({
              target: 'worker',
              state: 'running',
              stage,
            })
            break
        }
        options.onStage?.(stage)
      }

      emitLifecycle({
        target: 'worker',
        state: 'starting',
        stage: lastStage,
      })
      let runtimeCleanup:
        | WinUIWorkerRuntimeCleanup
        | undefined
      try {
        if (typeof options.initializeRuntime === 'function') {
          runtimeCleanup =
            options.initializeRuntime() ?? undefined
        }
        else if (
          options.initializeRuntime !== false &&
          typeof runtime?.enterRoApartment === 'function'
        ) {
          runtimeCleanup = runtime.enterRoApartment(0)
        }
      }
      catch (error) {
        reportError(error)
        emitLifecycle({
          target: 'worker',
          state: 'stopped',
          stage: 'worker-stopped',
        })
        return 1
      }

      const releaseNative = disposeCompositionObject
        ? (value: object) => {
            let firstError: unknown
            try {
              disposeCompositionObject(value)
            }
            catch (error) {
              firstError = error
            }
            try {
              releaseProjectedObject(value)
            }
            catch (error) {
              firstError ??= error
            }
            if (firstError !== undefined) {
              throw firstError
            }
          }
        : releaseProjectedObject
      const sameWinrtObject =
        options.rendererOptions?.sameWinrtObject ??
        runtime?.sameWinrtObject ??
        bindings.sameWinrtObject

      let exitCode = 1
      try {
        exitCode = await runWinUIWorkerApp<
          WinUIAppWindow<Bindings>,
          WinUIAppAppWindow<Bindings>,
          WinUIAppProjectionScope<Bindings>
        >({
          application: bindings.Application,
          releaseProjectedValue: releaseProjectedObject,
          createRenderer() {
            renderer = rendererPreset.createRenderer({
              ...options.rendererOptions,
              ...(runtime !== undefined ? { runtime } : {}),
              releaseNative,
              releaseProjected: releaseProjectedObject,
              projectionScope: () => projectionScope,
              ...(sameWinrtObject !== undefined
                ? { sameWinrtObject }
                : {}),
            })
            return renderer
          },
          createWindow() {
            return options.createWindow
              ? options.createWindow(bindings)
              : new bindings.Window() as
                  WinUIAppWindow<Bindings>
          },
          configureWindow(context) {
            if (!options.configureWindow) {
              return
            }
            createRoot((dispose) => {
              provideProjectedScope({
                releaseProjected: releaseProjectedObject,
                ...(sameWinrtObject !== undefined
                  ? { sameWinrtObject }
                  : {}),
              })
              let callbackError: unknown
              try {
                options.configureWindow!({
                  ...context,
                  bindings,
                  runtime,
                  capabilities: rendererPreset.capabilities,
                  releaseProjected: bindings.releaseProjected,
                  ...projectedOwnership,
                  diagnostics,
                })
              }
              catch (error) {
                callbackError = error
              }
              if (callbackError !== undefined) {
                try {
                  dispose()
                }
                catch (cleanupError) {
                  throw new AggregateError(
                    [callbackError, cleanupError],
                    'configureWindow and projected cleanup failed.',
                  )
                }
                throw callbackError
              }
              dispose()
            })
          },
          createProjectionScope() {
            const created =
              bindings.createProjectedLifetimeScope() as
                WinUIAppProjectionScope<Bindings>
            if (
              typeof created !== 'object' ||
              created === null ||
              typeof created.dispose !== 'function' ||
              typeof created.disposed !== 'boolean'
            ) {
              throw new TypeError(
                'createProjectedLifetimeScope() must return a scope with disposed and dispose().',
              )
            }
            projectionScope = created
            return created
          },
          mount(context) {
            const mounted = options.mount({
              ...context,
              bindings,
              runtime,
              capabilities: rendererPreset.capabilities,
              releaseProjected: bindings.releaseProjected,
              ...projectedOwnership,
              diagnostics,
            })
            return {
              child: mounted.child,
              beforeClose: mounted.beforeClose,
              beforeCloseAsync: mounted.beforeCloseAsync,
              disposeAfterRender:
                mounted.disposeAfterRender,
              onProjectionDisposed:
                mounted.onProjectionDisposed,
              afterRender(renderedContext) {
                return mounted.afterRender?.({
                  ...renderedContext,
                  bindings,
                  runtime,
                  capabilities:
                    rendererPreset.capabilities,
                  releaseProjected:
                    bindings.releaseProjected,
                  ...projectedOwnership,
                  diagnostics,
                })
              },
              afterActivate(renderedContext) {
                mounted.afterActivate?.({
                  ...renderedContext,
                  bindings,
                  runtime,
                  capabilities:
                    rendererPreset.capabilities,
                  releaseProjected:
                    bindings.releaseProjected,
                  ...projectedOwnership,
                  diagnostics,
                })
              },
            }
          },
          onDiagnostics: options.onDiagnostics,
          onError: reportError,
          onStage: reportStage,
        })
      }
      finally {
        if (runtimeCleanup !== undefined) {
          try {
            if (typeof runtimeCleanup === 'function') {
              runtimeCleanup()
            }
            else {
              runtimeCleanup.dispose()
            }
          }
          catch (error) {
            exitCode = 1
            reportError(error)
          }
        }
      }

      const finalInspection =
        renderer?.inspector.snapshot()
      if (finalInspection) {
        emitOwnershipSnapshot(
          'renderer-final',
          finalInspection,
        )
      }
      if (renderer) {
        const counts = createRendererOwnershipCounts(
          finalInspection ??
            renderer.inspector.snapshot(),
        )
        const active =
          counts.activeNative +
          counts.activeComponents +
          counts.reactiveScopes +
          counts.reactiveObservers +
          counts.subscriptions
        emitLifecycle({
          target: 'renderer',
          state: active === 0 ? 'idle' : 'failed',
          stage: 'renderer-final',
        })
        diagnostics?.ownership({
          owner: 'app-host',
          resource: 'renderer',
          ownership: 'owned',
          action: active === 0
            ? 'released'
            : 'release-failed',
          activeCount: active,
        })
      }
      if (projectionScope) {
        emitLifecycle({
          target: 'projection',
          state: projectionScope.disposed
            ? 'disposed'
            : 'failed',
          stage: 'projection-final',
        })
        diagnostics?.ownership({
          owner: 'app-host',
          resource: 'projection-scope',
          ownership: 'owned',
          action: projectionScope.disposed
            ? 'released'
            : 'release-failed',
          activeCount: projectionScope.disposed ? 0 : 1,
        })
      }
      if (windowCreated) {
        const windowClosed =
          windowActivated || !workerFailed
        emitLifecycle({
          target: 'window',
          state: windowClosed ? 'closed' : 'failed',
          stage: windowClosed
            ? 'window-closed'
            : 'window-failed',
        })
      }
      if (applicationStarted) {
        const applicationExited = windowCreated
        emitLifecycle({
          target: 'application',
          state: applicationExited
            ? 'exited'
            : 'failed',
          stage: applicationExited
            ? 'application-exited'
            : 'application-failed',
        })
      }
      if (
        diagnostics &&
        typeof runtime?.getRuntimeDiagnostics === 'function'
      ) {
        const ownershipEnabled =
          diagnostics.isEnabled('ownership')
        const snapshotEnabled =
          diagnostics.isEnabled('snapshot')
        if (ownershipEnabled || snapshotEnabled) {
          lastStage = 'runtime-final'
          try {
            const runtimeDiagnostics =
              runtime.getRuntimeDiagnostics() as unknown as
                | Record<string, unknown>
                | null
                | undefined
            if (ownershipEnabled && runtimeDiagnostics && typeof runtimeDiagnostics === 'object') {
              const readCount = (
                section: unknown,
                key: string,
              ): number | undefined => {
                if (typeof section !== 'object' || section === null) {
                  return undefined
                }
                const value = (
                  section as Record<string, unknown>
                )[key]
                return typeof value === 'number' &&
                  Number.isInteger(value) &&
                  value >= 0
                  ? value
                  : undefined
              }
              const thread = runtimeDiagnostics.thread
              const winrt = runtimeDiagnostics.winrt
              const com = runtimeDiagnostics.com
              const win32 = runtimeDiagnostics.win32
              const counts: Record<string, number> = {}
              const entries: Array<
                readonly [string, number | undefined]
              > = [
                ['winrtValues', readCount(winrt, 'values')],
                ['winrtStructs', readCount(winrt, 'structs')],
                ['winrtArrays', readCount(winrt, 'arrays')],
                ['winrtDelegates', readCount(winrt, 'delegates')],
                ['winrtEventTokens', readCount(winrt, 'eventTokens')],
                [
                  'winrtAsyncOperations',
                  readCount(winrt, 'asyncOperations'),
                ],
                [
                  'winrtMemoryBufferPins',
                  readCount(winrt, 'memoryBufferPins'),
                ],
                [
                  'activeProjectedScopes',
                  readCount(thread, 'activeProjectedScopes'),
                ],
                [
                  'apartmentOwnersLive',
                  readCount(thread, 'apartmentOwnersLive'),
                ],
                ['comValues', readCount(com, 'values')],
                ['win32Resources', readCount(win32, 'resources')],
              ]
              for (const [name, value] of entries) {
                if (value !== undefined) {
                  counts[name] = value
                }
              }
              if (Object.keys(counts).length > 0) {
                // winrtEventTokens and winrtAsyncOperations overlap with winrtValues.
                const activeNativeHandles =
                  (counts.winrtValues ?? 0) +
                  (counts.winrtStructs ?? 0) +
                  (counts.winrtArrays ?? 0) +
                  (counts.winrtDelegates ?? 0) +
                  (counts.winrtMemoryBufferPins ?? 0) +
                  (counts.activeProjectedScopes ?? 0) +
                  (counts.apartmentOwnersLive ?? 0) +
                  (counts.comValues ?? 0) +
                  (counts.win32Resources ?? 0)
                diagnostics.ownership({
                  owner: 'dynwinrt',
                  resource: 'runtime',
                  ownership: 'shared',
                  action: 'snapshot',
                  activeCount: activeNativeHandles,
                  counts,
                })
              }
            }
            if (
              snapshotEnabled &&
              runtimeDiagnostics !== undefined
            ) {
              diagnostics.snapshot({
                name: 'runtime-final',
                data: runtimeDiagnostics,
              })
            }
          }
          catch (error) {
            exitCode = 1
            reportError(error)
          }
        }
      }
      emitLifecycle({
        target: 'worker',
        state: 'stopped',
        stage: 'worker-stopped',
      })
      return exitCode
    },
  }
}

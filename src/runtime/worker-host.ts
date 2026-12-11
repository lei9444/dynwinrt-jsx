import {
  createHotReloadSession,
  type HotReloadSession,
} from '../renderer/hot'
import type {
  RenderHandle,
  Renderer,
  RendererDiagnostics,
} from '../renderer/renderer'
import type { Child } from '../core/vnode'
import type {
  RendererHeartbeat,
} from './heartbeat'
import {
  installWinUIWindowLifecycle,
  isPendingCancelledProjectionError,
  type WinUIAsyncCloseOperation,
  type WinUIWindowLifecycleController,
  type WinUIWorkerAppWindow,
  type WinUIWorkerApplication,
  type WinUIWorkerApplicationCurrent,
  type WinUIWorkerWindow,
} from './window-lifecycle'
import type {
  ProjectedReleaseCallback,
} from '../renderer/projected-owner'
import {
  createWinUIWorkerRuntimeBase,
  type CreateWinUIWorkerRuntimeOptions,
  type WinUIWorkerRuntime,
  type WinUIWorkerRuntimeData,
} from './worker-session'

export interface WinUIWorkerApplicationHost
  extends WinUIWorkerApplication {
  startScheduled(callback: () => void): Promise<void>
  create(callback: () => void): void
}

export interface WinUIWorkerActivatableWindow<
  AppWindow extends WinUIWorkerAppWindow,
> extends WinUIWorkerWindow {
  readonly appWindow: AppWindow
  activate(): void
}

export interface WinUIWorkerAppContext<
  Window extends WinUIWorkerWindow,
  AppWindow extends WinUIWorkerAppWindow,
  ProjectionScope,
> {
  readonly window: Window
  readonly appWindow: AppWindow
  readonly renderer: Renderer
  readonly projectionScope: ProjectionScope | undefined
}

export interface WinUIWorkerRenderedContext<
  Window extends WinUIWorkerWindow,
  AppWindow extends WinUIWorkerAppWindow,
  ProjectionScope,
> extends WinUIWorkerAppContext<
  Window,
  AppWindow,
  ProjectionScope
> {
  readonly renderHandle: RenderHandle
  getRenderHandle(): RenderHandle | undefined
  disposeRender(): void
  setExitCode(value: number): void
  exitApplication(): void
}

export interface WinUIWorkerRenderedHooks {
  readonly disposeBeforeRender?: () => void
}

export interface WinUIWorkerMountedApp<
  Window extends WinUIWorkerWindow,
  AppWindow extends WinUIWorkerAppWindow,
  ProjectionScope,
> {
  readonly child: Child
  readonly beforeClose?: () => void
  readonly beforeCloseAsync?: (
  ) => void | WinUIAsyncCloseOperation
  readonly disposeAfterRender?: () => void
  readonly onProjectionDisposed?: () => void
  readonly afterRender?: (
    context: WinUIWorkerRenderedContext<
      Window,
      AppWindow,
      ProjectionScope
    >,
  ) => WinUIWorkerRenderedHooks | void
  readonly afterActivate?: (
    context: WinUIWorkerRenderedContext<
      Window,
      AppWindow,
      ProjectionScope
    >,
  ) => void
}

export type WinUIWorkerStage =
  | 'renderer-created'
  | 'application-starting'
  | 'window-created'
  | 'projection-created'
  | 'tree-rendered'
  | 'window-activated'

export interface RunWinUIWorkerAppOptions<
  Window extends WinUIWorkerActivatableWindow<AppWindow>,
  AppWindow extends WinUIWorkerAppWindow,
  ProjectionScope extends {
    readonly disposed?: boolean
    readonly hasPendingAsync?: boolean
    readonly pendingAsyncCount?: number
    dispose(): void
    disposeAsync?(timeoutMs?: number): Promise<void>
  },
  ReleaseValue = object | null | undefined,
> {
  readonly application: WinUIWorkerApplicationHost
  readonly createRenderer: () => Renderer
  readonly createWindow: () => Window
  readonly releaseProjectedValue?:
    ProjectedReleaseCallback<ReleaseValue>
  readonly configureWindow?: (
    context: WinUIWorkerAppContext<
      Window,
      AppWindow,
      ProjectionScope
    >,
  ) => void
  readonly createProjectionScope?: (
    context: WinUIWorkerAppContext<
      Window,
      AppWindow,
      ProjectionScope
    >,
  ) => ProjectionScope
  readonly mount: (
    context: WinUIWorkerAppContext<
      Window,
      AppWindow,
      ProjectionScope
    >,
  ) => WinUIWorkerMountedApp<
    Window,
    AppWindow,
    ProjectionScope
  >
  readonly onDiagnostics?: (
    diagnostics: RendererDiagnostics,
  ) => void
  readonly onError: (error: unknown) => void
  readonly onStage?: (stage: WinUIWorkerStage) => void
}

export interface WinUIProjectedLifetimeScope {
  readonly disposed: boolean
  readonly hasPendingAsync?: boolean
  readonly pendingAsyncCount?: number
  dispose(): void
  disposeAsync?(timeoutMs?: number): Promise<void>
  createChildScope?(): WinUIProjectedLifetimeScope
  run?<T>(callback: () => T): T
  track?<T extends object>(value: T): T | void
}

export type WinUIWorkerRuntimeCleanup =
  | (() => void)
  | { dispose(): void }

async function yieldAfterScheduledStart(): Promise<void> {
  // Let Application.startScheduled()'s native napi_make_callback unwind before
  // downstream RoUninitialize() or Worker process.exit() runs.
  const schedule = (
    globalThis as {
      readonly setImmediate?: (callback: () => void) => unknown
    }
  ).setImmediate
  if (typeof schedule === 'function') {
    await new Promise<void>((resolve) => {
      schedule(resolve)
    })
    return
  }
  const timeout = (
    globalThis as {
      readonly setTimeout?: (
        callback: () => void,
        delay?: number,
      ) => unknown
    }
  ).setTimeout
  if (typeof timeout === 'function') {
    await new Promise<void>((resolve) => {
      timeout(resolve, 0)
    })
  }
}

export async function runWinUIWorkerApp<
  Window extends WinUIWorkerActivatableWindow<AppWindow>,
  AppWindow extends WinUIWorkerAppWindow,
  ProjectionScope extends {
    readonly disposed?: boolean
    readonly hasPendingAsync?: boolean
    readonly pendingAsyncCount?: number
    dispose(): void
    disposeAsync?(timeoutMs?: number): Promise<void>
  },
  ReleaseValue = object,
>(
  options: RunWinUIWorkerAppOptions<
    Window,
    AppWindow,
    ProjectionScope,
    ReleaseValue
  >,
): Promise<number> {
  let renderer: Renderer
  try {
    renderer = options.createRenderer()
    options.onStage?.('renderer-created')
  }
  catch (error) {
    options.onError(error)
    return 1
  }

  let exitCode = 1
  let requestedExitCode = 1
  let window: Window | undefined
  let appWindow: AppWindow | undefined
  let applicationCurrent:
    | WinUIWorkerApplicationCurrent
    | undefined
  let applicationCurrentReleased = false
  let appWindowReleased = false
  let windowReleased = false
  let projectionScope: ProjectionScope | undefined
  let renderHandle: RenderHandle | undefined
  let mounted:
    | WinUIWorkerMountedApp<
        Window,
        AppWindow,
        ProjectionScope
      >
    | undefined
  let renderedHooks: WinUIWorkerRenderedHooks | undefined
  let lifecycleInstalled = false
  let windowLifecycle:
    | WinUIWindowLifecycleController
    | undefined
  let beforeClose: (() => void) | undefined
  let disposeBeforeRender: (() => void) | undefined
  let disposeAfterRender: (() => void) | undefined
  let onProjectionDisposed: (() => void) | undefined

  const onceSuccessful = (
    action: (() => void) | undefined,
  ): (() => void) | undefined => {
    if (!action) {
      return undefined
    }

    let completed = false
    return () => {
      if (completed) {
        return
      }
      action()
      completed = true
    }
  }

  const onceAttempted = (
    action: (() => void) | undefined,
  ): (() => void) | undefined => {
    if (!action) {
      return undefined
    }
    let attempted = false
    return () => {
      if (attempted) {
        return
      }
      attempted = true
      action()
    }
  }

  const reportError = (error: unknown) => {
    exitCode = 1
    requestedExitCode = 1
    options.onError(error)
  }

  const reportLifecycleError = (error: unknown) => {
    exitCode = 1
    options.onError(error)
  }

  const releaseProjectedValue =
    options.releaseProjectedValue as
      | ((value: object) => void)
      | undefined

  const releaseApplicationCurrent = () => {
    if (
      applicationCurrentReleased ||
      !applicationCurrent
    ) {
      return
    }
    releaseProjectedValue?.(
      applicationCurrent as object,
    )
    applicationCurrentReleased = true
  }

  const releaseAppWindow = () => {
    if (appWindowReleased || !appWindow) {
      return
    }
    releaseProjectedValue?.(appWindow as object)
    appWindowReleased = true
  }

  const releaseWindow = () => {
    if (windowReleased || !window) {
      return
    }
    releaseProjectedValue?.(window as object)
    windowReleased = true
  }

  const exitApplicationAfterFailure = () => {
    const current =
      applicationCurrent ?? options.application.current
    let firstError: unknown
    const attempt = (action: () => void) => {
      try {
        action()
      }
      catch (error) {
        firstError ??= error
      }
    }
    attempt(releaseAppWindow)
    attempt(releaseWindow)
    attempt(() => current.exit())
    if (current === applicationCurrent) {
      attempt(releaseApplicationCurrent)
    }
    else {
      attempt(() => {
        releaseProjectedValue?.(current as object)
      })
    }
    if (firstError !== undefined) {
      options.onError(firstError)
    }
  }

  const cleanupStartupFailure = () => {
    let firstError: unknown
    for (const cleanup of [
      beforeClose,
      disposeBeforeRender,
      () => {
        renderHandle?.dispose()
        renderHandle = undefined
      },
      disposeAfterRender,
      () => {
        projectionScope?.dispose()
        projectionScope = undefined
        onProjectionDisposed?.()
      },
    ]) {
      if (!cleanup) {
        continue
      }
      try {
        cleanup()
      }
      catch (error) {
        firstError ??= error
      }
    }
    if (firstError !== undefined) {
      options.onError(firstError)
    }
  }

  try {
    options.onStage?.('application-starting')
    const initializeApplication = () => {
      try {
        options.application.create(() => {
          try {
            applicationCurrent = options.application.current
            window = options.createWindow()
            appWindow = window.appWindow
            options.onStage?.('window-created')

            const baseContext: WinUIWorkerAppContext<
              Window,
              AppWindow,
              ProjectionScope
            > = {
              window,
              appWindow,
              renderer,
              projectionScope,
            }
            options.configureWindow?.(baseContext)
            projectionScope =
              options.createProjectionScope?.(baseContext)
            if (projectionScope) {
              options.onStage?.('projection-created')
            }

            const mountedContext: WinUIWorkerAppContext<
              Window,
              AppWindow,
              ProjectionScope
            > = {
              window,
              appWindow,
              renderer,
              projectionScope,
            }
            mounted = options.mount(mountedContext)
            beforeClose = onceAttempted(
              mounted.beforeClose,
            )
            disposeAfterRender = onceSuccessful(
              mounted.disposeAfterRender,
            )
            onProjectionDisposed = onceSuccessful(
              mounted.onProjectionDisposed,
            )
            renderHandle = renderer.render(
              mounted.child,
              window,
            )
            options.onStage?.('tree-rendered')

            const renderedContext:
              WinUIWorkerRenderedContext<
                Window,
                AppWindow,
                ProjectionScope
              > = {
                ...mountedContext,
                renderHandle,
                getRenderHandle() {
                  return renderHandle
                },
                disposeRender() {
                  renderHandle?.dispose()
                  renderHandle = undefined
                },
                setExitCode(value) {
                  requestedExitCode = value
                  exitCode = value
                },
                exitApplication() {
                  applicationCurrent!.exit()
                },
              }
            renderedHooks =
              mounted.afterRender?.(renderedContext) ??
              undefined
            disposeBeforeRender = onceSuccessful(
              renderedHooks?.disposeBeforeRender,
            )

            windowLifecycle = installWinUIWindowLifecycle({
              application: options.application,
              applicationCurrent,
              releaseApplicationCurrent,
              releaseAppWindow,
              releaseWindow,
              window,
              appWindow,
              renderer,
              beforeClose,
              beforeCloseAsync: mounted.beforeCloseAsync,
              disposeBeforeRender,
              disposeRender() {
                renderHandle?.dispose()
                renderHandle = undefined
              },
              disposeAfterRender,
              disposeProjection() {
                if (projectionScope?.disposed) {
                  projectionScope = undefined
                  onProjectionDisposed?.()
                  return
                }
                projectionScope?.dispose()
                projectionScope = undefined
                onProjectionDisposed?.()
              },
              ...(projectionScope &&
              typeof projectionScope.disposeAsync === 'function'
                ? {
                    hasPendingProjectionAsync() {
                      const current = projectionScope
                      if (!current || current.disposed) {
                        return false
                      }
                      return (
                        current.hasPendingAsync === true ||
                        (typeof current.pendingAsyncCount ===
                          'number' &&
                          current.pendingAsyncCount > 0)
                      )
                    },
                    shouldDeferProjectionError:
                      isPendingCancelledProjectionError,
                    disposeProjectionAsync() {
                      const current = projectionScope
                      if (!current || current.disposed) {
                        projectionScope = undefined
                        onProjectionDisposed?.()
                        return Promise.resolve()
                      }
                      return Promise.resolve()
                        .then(() => current.disposeAsync!())
                        .then(() => {
                          projectionScope = undefined
                          onProjectionDisposed?.()
                        })
                    },
                  }
                : {}),
              onDiagnostics: options.onDiagnostics,
              onError: reportLifecycleError,
              getRequestedExitCode() {
                return requestedExitCode
              },
              setExitCode(value) {
                exitCode = value
              },
            })
            lifecycleInstalled = true

            window.activate()
            requestedExitCode = 0
            exitCode = 0
            options.onStage?.('window-activated')
            mounted.afterActivate?.(renderedContext)
          }
          catch (error) {
            reportError(error)
            if (lifecycleInstalled && window) {
              try {
                window.close()
                if (
                  !windowLifecycle?.closed &&
                  !windowLifecycle?.closePending
                ) {
                  windowLifecycle?.shutdownAfterCloseFailure()
                }
              }
              catch (closeError) {
                options.onError(closeError)
                windowLifecycle?.shutdownAfterCloseFailure()
              }
            }
            else {
              cleanupStartupFailure()
              exitApplicationAfterFailure()
            }
          }
        })
      }
      catch (error) {
        reportError(error)
        exitApplicationAfterFailure()
      }
    }
    try {
      await options.application.startScheduled(
        initializeApplication,
      )
    }
    finally {
      await yieldAfterScheduledStart()
    }
  }
  catch (error) {
    reportError(error)
  }

  return exitCode
}

export interface RendererHeartbeatTimer {
  interval: {
    duration: bigint
  }
  isRepeating: boolean
  onTick(callback: () => void): () => void
  start(): void
  stop(): void
}

export interface RendererHeartbeatDispatcherQueue {
  createTimer(): RendererHeartbeatTimer
}

export interface RendererHeartbeatOptions {
  readonly dispatcherQueue: RendererHeartbeatDispatcherQueue
  readonly renderer: Renderer
  readonly onHeartbeat: (
    heartbeat: RendererHeartbeat,
  ) => void
  readonly onError: (error: unknown) => void
  readonly intervalDuration?: bigint
  readonly now?: () => number
}

export interface RendererHeartbeatController {
  readonly sequence: number
  readonly disposed: boolean
  readonly lastHeartbeat: RendererHeartbeat | null
  emit(): void
  dispose(): void
}

export function createRendererHeartbeatController(
  options: RendererHeartbeatOptions,
): RendererHeartbeatController {
  const intervalDuration =
    options.intervalDuration ?? 10_000_000n
  if (intervalDuration <= 0n) {
    throw new RangeError(
      'Renderer heartbeat intervalDuration must be positive.',
    )
  }
  const now = options.now ?? Date.now
  const timer = options.dispatcherQueue.createTimer()
  timer.interval = { duration: intervalDuration }
  timer.isRepeating = true
  let sequence = 0
  let disposed = false
  let disposeRequested = false
  let timerStopped = false
  let timerUnsubscribed = false
  let lastHeartbeat: RendererHeartbeat | null = null

  const emit = () => {
    if (disposed || disposeRequested) {
      return
    }
    try {
      sequence += 1
      lastHeartbeat = {
        sequence,
        sentAt: now(),
        snapshot: options.renderer.inspector.snapshot(),
      }
      options.onHeartbeat(lastHeartbeat)
    }
    catch (error) {
      options.onError(error)
    }
  }
  const timerSubscription = timer.onTick(emit)
  try {
    timer.start()
    emit()
  }
  catch (error) {
    let cleanupError: unknown
    for (const cleanup of [
      () => timer.stop(),
      timerSubscription,
    ]) {
      try {
        cleanup()
      }
      catch (failure) {
        cleanupError ??= failure
      }
    }
    if (cleanupError !== undefined) {
      throw new AggregateError(
        [error, cleanupError],
        'Renderer heartbeat failed to start and roll back.',
      )
    }
    throw error
  }

  return {
    get sequence() {
      return sequence
    },
    get disposed() {
      return disposed
    },
    get lastHeartbeat() {
      return lastHeartbeat
    },
    emit,
    dispose() {
      if (disposed) {
        return
      }
      disposeRequested = true
      let firstError: unknown
      if (!timerStopped) {
        try {
          timer.stop()
          timerStopped = true
        }
        catch (error) {
          firstError ??= error
        }
      }
      if (!timerUnsubscribed) {
        try {
          timerSubscription()
          timerUnsubscribed = true
        }
        catch (error) {
          firstError ??= error
        }
      }
      if (timerStopped && timerUnsubscribed) {
        disposed = true
      }
      if (firstError !== undefined) {
        throw firstError
      }
    },
  }
}

export interface HotReloadMessage {
  readonly type?: string
  readonly version?: number
  readonly changedFiles?: readonly string[]
  readonly message?: string
}

export interface HotReloadMessagePort {
  on(
    type: 'message',
    listener: (message: unknown) => void,
  ): unknown
  off(
    type: 'message',
    listener: (message: unknown) => void,
  ): unknown
}

export interface HotReloadDispatcherQueue {
  tryEnqueue(callback: () => void): boolean
}

export interface HotReloadControllerOptions {
  readonly port: HotReloadMessagePort
  readonly dispatcherQueue?: HotReloadDispatcherQueue
  readonly renderHandle: RenderHandle
  readonly load: (message: HotReloadMessage) => Child
  readonly fallback?: (error: unknown) => Child
  readonly beforeReload?: (
    message: HotReloadMessage,
  ) => void
  readonly onReload?: (version: number) => void
  readonly onError: (error: unknown, version: number) => void
}

export interface HotReloadController {
  readonly version: number
  readonly disposed: boolean
  dispose(): void
}

function isHotReloadMessage(
  value: unknown,
): value is HotReloadMessage {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const type = (value as { type?: unknown }).type
  return type === 'hot-reload' || type === 'hot-build-error'
}

export function createHotReloadController(
  options: HotReloadControllerOptions,
): HotReloadController {
  const session: HotReloadSession = createHotReloadSession(
    options.renderHandle,
    {
      fallback: options.fallback,
      onReload: options.onReload,
      onError: options.onError,
    },
  )
  let disposed = false

  const applyMessage = (message: HotReloadMessage) => {
    if (disposed) {
      return
    }
    try {
      const version =
        typeof message.version === 'number'
          ? message.version
          : 0
      if (version <= session.version) {
        return
      }
      options.beforeReload?.(message)
      void session.reload(version, () => options.load(message))
    }
    catch (error) {
      options.onError(error, session.version)
    }
  }

  const handleMessage = (raw: unknown) => {
    if (disposed || !isHotReloadMessage(raw)) {
      return
    }
    const message = raw
    if (options.dispatcherQueue) {
      try {
        const queued =
          options.dispatcherQueue.tryEnqueue(() => {
            applyMessage(message)
          })
        if (!queued && !disposed) {
          options.onError(
            new Error(
              'Hot reload update could not be queued on the UI dispatcher.',
            ),
            session.version,
          )
        }
      }
      catch (error) {
        options.onError(error, session.version)
      }
      return
    }
    applyMessage(message)
  }

  try {
    options.port.on('message', handleMessage)
  }
  catch (error) {
    session.dispose()
    throw error
  }

  return {
    get version() {
      return session.version
    },
    get disposed() {
      return disposed
    },
    dispose() {
      if (disposed) {
        return
      }
      disposed = true

      let firstError: unknown
      for (const cleanup of [
        () => options.port.off('message', handleMessage),
        () => session.dispose(),
      ]) {
        try {
          cleanup()
        }
        catch (error) {
          firstError ??= error
        }
      }

      if (firstError !== undefined) {
        throw firstError
      }
    },
  }
}

export function createWinUIWorkerRuntime<
  State,
  Extra extends object = Record<string, never>,
  Patch = never,
  Command = never,
  Event = never,
>(
  options: CreateWinUIWorkerRuntimeOptions<
    State,
    Patch,
    Command,
    Event
  >,
): WinUIWorkerRuntime<
  State,
  WinUIWorkerRuntimeData<State> & Extra,
  Patch,
  Command,
  Event
> {
  return createWinUIWorkerRuntimeBase<
    State,
    Extra,
    Patch,
    Command,
    Event
  >(options, {
    createHotReload:
      createHotReloadController,
    createHeartbeat:
      createRendererHeartbeatController,
  })
}

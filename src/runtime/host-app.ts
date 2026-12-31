import {
  createMessageTransport,
  createStateBridge,
  type MessageEndpoint,
  type StateBridge,
  type StateBridgeCommandOptions,
  type StateBridgeEventOptions,
  type StateBridgePatchOptions,
  type StateBridgeValidator,
} from './bridge'
import {
  createDiagnosticRecord,
  formatDiagnosticRecord,
  isDiagnosticProtocolRecord,
} from './diagnostics'
import {
  formatDiagnosticProtocolRecordSummary,
} from './diagnostic-evidence'
import {
  createJsonStateStore,
  type JsonStateLoadResult,
} from './persistence'
import {
  createWinUIHostEvidenceSession,
  type WinUIHostEvidenceOptions,
  type WinUIHostEvidencePaths,
  type WinUIHostEvidenceSession,
} from './host-evidence'
import {
  DEFAULT_WINAPPSDK_MAJOR,
  DEFAULT_WINAPPSDK_MINOR,
  formatWindowsAppSdkBootstrapError,
  resolveWindowsAppSdkBootstrap,
  type WinAppSdkBootstrapFetch,
} from './bootstrap-cache'
import {
  resolveDynWinRTRuntime,
  type DynWinRTRuntime,
  type WinAppSdkContextLike,
  type WinAppSdkEnterOptions,
} from '../renderer/dynwinrt-loader'

interface HostFileWatcher {
  close(): void
  on?(
    type: 'error',
    listener: (error: Error) => void,
  ): unknown
}

interface HostTimer {
  unref?(): void
}

interface HostTimers {
  setTimeout(
    callback: () => void,
    delayMs: number,
  ): HostTimer
  clearTimeout(timer: HostTimer): void
}

interface HostRealpathSync {
  (path: string): string
  native?(path: string): string
}

interface HostFileSystem {
  existsSync(path: string): boolean
  realpathSync?: HostRealpathSync
  watch(
    path: string,
    options: { readonly recursive?: boolean },
    listener: (
      eventType: string,
      filename: string | Uint8Array | null,
    ) => void,
  ): HostFileWatcher
}

interface HostOperatingSystem {
  homedir(): string
}

interface HostPath {
  basename(path: string): string
  join(...parts: string[]): string
}

interface HostMessagePort extends MessageEndpoint {
  close(): void
}

interface HostMessageChannel {
  readonly port1: HostMessagePort
  readonly port2: HostMessagePort
}

interface HostMessageChannelConstructor {
  new(): HostMessageChannel
}

export interface WinUIHostWorker {
  readonly threadId: number
  postMessage(message: unknown): void
  on(
    type: 'message',
    listener: (message: unknown) => void,
  ): this
  on(
    type: 'error',
    listener: (error: Error) => void,
  ): this
  on(
    type: 'exit',
    listener: (code: number) => void,
  ): this
  terminate(): Promise<number>
}

interface HostWorkerConstructor {
  new(
    filename: string,
    options: {
      readonly workerData: Readonly<Record<string, unknown>>
      readonly transferList: readonly HostMessagePort[]
    },
  ): WinUIHostWorker
}

interface HostWorkerThreads {
  readonly MessageChannel: HostMessageChannelConstructor
  readonly Worker: HostWorkerConstructor
}

interface HostProcess {
  readonly arch: string
  readonly pid: number
  readonly env: Record<string, string | undefined>
  exitCode: number | undefined
  on?(
    type: 'message',
    listener: (message: unknown) => void,
  ): unknown
  off?(
    type: 'message',
    listener: (message: unknown) => void,
  ): unknown
  removeListener?(
    type: 'message',
    listener: (message: unknown) => void,
  ): unknown
}

export interface WinUIHostLogger {
  log(message: string): void
  warn(message: string): void
  error(message: unknown): void
}

declare const process: HostProcess
declare const console: WinUIHostLogger
declare function require(id: string): unknown

export interface WinUIHostBootstrapOptions {
  readonly major?: number
  readonly minor?: number
  readonly dllPath?: string
  readonly versionTag?: string
  readonly minVersion?:
    | bigint
    | number
    | string
    | readonly [number, number, number, number]
  readonly options?: number
  readonly skipWhenPackaged?: boolean
  readonly packageId?: string
  readonly packageVersion?: string
  readonly cacheDirectory?: string
  readonly nugetFeedUrl?: string
  readonly expectedSha256?: string
  readonly autoDownload?: boolean
  readonly fetch?: WinAppSdkBootstrapFetch
}

export interface WinUIHostStateOptions<
  State,
  PersistedState,
  Patch = never,
  Command = never,
  Event = never,
> {
  readonly channel?: string
  readonly path?: string
  readonly defaultState: () => PersistedState
  readonly validate: (
    value: unknown,
  ) => value is PersistedState
  readonly validateState: StateBridgeValidator<State>
  readonly patch?: StateBridgePatchOptions<State, Patch>
  readonly commands?: StateBridgeCommandOptions<Command>
  readonly events?: StateBridgeEventOptions<Event>
  readonly initialize: (
    loaded: JsonStateLoadResult<PersistedState>,
  ) => State
  readonly persist: (state: State) => PersistedState
  readonly isReady?: (state: State) => boolean
  readonly describe?: (
    state: State,
    persisted: PersistedState,
  ) => Readonly<Record<string, unknown>>
}

export interface WinUIHostHotReloadOptions {
  readonly enabled?: boolean
  readonly directory?: string
  readonly reloadFiles?: readonly string[]
  readonly restartFiles?: readonly string[]
  readonly debounceMs?: number
}

export interface WinUIHostWorkerContext<State = unknown> {
  readonly statePort?: MessageEndpoint
  readonly initialState?: State
  readonly hotReloadEnabled: boolean
  readonly evidencePaths: WinUIHostEvidencePaths | null
}

export interface DefineWinUIHostOptions<
  State = unknown,
  PersistedState = unknown,
  Patch = never,
  Command = never,
  Event = never,
> {
  readonly rootDirectory: string
  readonly applicationName?: string
  readonly workerPath?: string
  readonly runtime?: DynWinRTRuntime
  readonly bootstrap?: false | WinUIHostBootstrapOptions
  readonly state?: WinUIHostStateOptions<
    State,
    PersistedState,
    Patch,
    Command,
    Event
  >
  readonly workerData?:
    | Readonly<Record<string, unknown>>
    | ((
      context: WinUIHostWorkerContext<State>,
    ) => Readonly<Record<string, unknown>>)
  readonly hotReload?: WinUIHostHotReloadOptions
  readonly evidence?: WinUIHostEvidenceOptions
  readonly logger?: WinUIHostLogger
  readonly diagnosticSource?: string
  readonly workerDiagnosticSource?: string
  readonly onWorkerMessage?: (message: unknown) => void
  readonly onWorkerCreated?: (
    worker: WinUIHostWorker,
  ) => void
}

export interface DefinedWinUIHost<
  State = unknown,
  Patch = never,
  Command = never,
  Event = never,
> {
  readonly statePath: string
  readonly bridge:
    StateBridge<State, Patch, Command, Event> | null
  readonly worker: WinUIHostWorker | null
  readonly evidencePaths: WinUIHostEvidencePaths | null
  readonly started: boolean
  readonly disposed: boolean
  run(): Promise<number>
  dispose(): Promise<void>
}

interface HostRuntimeModules {
  readonly fs: HostFileSystem
  readonly os: HostOperatingSystem
  readonly path: HostPath
  readonly timers: HostTimers
  readonly workerThreads: HostWorkerThreads
}

function resolveWatchDirectory(
  fs: HostFileSystem,
  directory: string,
): string {
  const realpath = fs.realpathSync
  if (typeof realpath?.native === 'function') {
    return realpath.native(directory)
  }
  if (typeof realpath === 'function') {
    return realpath(directory)
  }
  return directory
}

function loadHostRuntime(): HostRuntimeModules {
  return {
    fs: require('node:fs') as HostFileSystem,
    os: require('node:os') as HostOperatingSystem,
    path: require('node:path') as HostPath,
    timers: require('node:timers') as HostTimers,
    workerThreads: require(
      'node:worker_threads',
    ) as HostWorkerThreads,
  }
}

function isRecord(
  value: unknown,
): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null
}

function describeError(error: unknown): string {
  return error instanceof Error
    ? error.stack ?? error.message
    : String(error)
}

async function initializeWindowsAppSdk(
  options: false | WinUIHostBootstrapOptions,
  rootDirectory: string,
  explicitRuntime: DynWinRTRuntime | undefined,
  logger: WinUIHostLogger,
  isCancelled: () => boolean,
): Promise<WinAppSdkContextLike | null> {
  if (options === false || isCancelled()) {
    return null
  }
  const major = options.major ?? DEFAULT_WINAPPSDK_MAJOR
  const minor = options.minor ?? DEFAULT_WINAPPSDK_MINOR
  const skipWhenPackaged = options.skipWhenPackaged !== false
  if (skipWhenPackaged && process.env.DYNWINRT_JSX_PACKAGED === '1') {
    // Packaged MSIX apps receive Windows App Runtime from their package graph.
    return null
  }
  let cachedRuntime: DynWinRTRuntime | undefined
  let runtimeProbeAttempted = false
  const tryLoadRuntime = (): DynWinRTRuntime | undefined => {
    if (!runtimeProbeAttempted) {
      runtimeProbeAttempted = true
      try {
        cachedRuntime = resolveDynWinRTRuntime(
          explicitRuntime,
          rootDirectory,
        )
      }
      catch {
        cachedRuntime = undefined
      }
    }
    return cachedRuntime
  }
  if (skipWhenPackaged) {
    const runtime = tryLoadRuntime()
    if (typeof runtime?.hasPackageIdentity === 'function') {
      try {
        if (runtime.hasPackageIdentity() === true) {
          return null
        }
      }
      catch (error) {
        logger.warn(
          `hasPackageIdentity() probe failed; continuing with Windows App SDK bootstrap: ${describeError(error)}`,
        )
      }
    }
  }
  const findRuntimeBootstrapDll = (discoveryOptions: {
    readonly major: number
    readonly minor: number
    readonly arch: 'x64' | 'arm64'
    readonly searchRoots?: readonly string[]
  }): string | null => {
    const runtime = tryLoadRuntime()
    if (
      typeof runtime?.findWinappsdkBootstrapDll !== 'function'
    ) {
      return null
    }
    return runtime.findWinappsdkBootstrapDll(discoveryOptions)
  }
  const resolved = await resolveWindowsAppSdkBootstrap({
    rootDirectory,
    dllPath: options.dllPath,
    major,
    minor,
    packageId: options.packageId,
    packageVersion: options.packageVersion,
    cacheDirectory: options.cacheDirectory,
    nugetFeedUrl: options.nugetFeedUrl,
    expectedSha256: options.expectedSha256,
    autoDownload: options.autoDownload,
    fetch: options.fetch,
    logger,
    findRuntimeBootstrapDll,
  })
  if (isCancelled()) {
    return null
  }
  const dynwinrt =
    cachedRuntime ??
    resolveDynWinRTRuntime(explicitRuntime, rootDirectory)
  if (typeof dynwinrt.enterWinappsdk !== 'function') {
    throw new TypeError(
      'WinUI Host bootstrap requires a Wave 6 @microsoft/dynwinrt runtime exporting enterWinappsdk().',
    )
  }
  const onPackageIdentityNoop =
    isRecord(dynwinrt.WinAppSdkInitializeOptions) &&
    typeof dynwinrt.WinAppSdkInitializeOptions
      .OnPackageIdentityNoop === 'number'
      ? dynwinrt.WinAppSdkInitializeOptions
          .OnPackageIdentityNoop
      : 0x0010
  const initOptions =
    options.skipWhenPackaged === false
      ? options.options
      : (options.options ?? 0) | onPackageIdentityNoop
  const bootstrapOptions: WinAppSdkEnterOptions = {
    major,
    minor,
    bootstrapDllPath: resolved.dllPath,
    ...(options.versionTag !== undefined
      ? { versionTag: options.versionTag }
      : {}),
    ...(options.minVersion !== undefined
      ? { minVersion: options.minVersion }
      : {}),
    ...(initOptions !== undefined
      ? { options: initOptions }
      : {}),
  }
  try {
    return dynwinrt.enterWinappsdk(bootstrapOptions)
  }
  catch (error) {
    throw formatWindowsAppSdkBootstrapError(error, {
      major,
      minor,
      arch: resolved.arch,
      dllPath: resolved.dllPath,
    })
  }
}

export function defineWinUIHost<
  State = unknown,
  PersistedState = unknown,
  Patch = never,
  Command = never,
  Event = never,
>(
  options: DefineWinUIHostOptions<
    State,
    PersistedState,
    Patch,
    Command,
    Event
  >,
): DefinedWinUIHost<State, Patch, Command, Event> {
  if (
    typeof options !== 'object' ||
    options === null ||
    typeof options.rootDirectory !== 'string' ||
    options.rootDirectory.length === 0
  ) {
    throw new TypeError(
      'defineWinUIHost() requires rootDirectory.',
    )
  }
  const stateOptions = options.state
  if (
    stateOptions !== undefined && (
      typeof stateOptions !== 'object' ||
      stateOptions === null ||
      typeof stateOptions.defaultState !== 'function' ||
      typeof stateOptions.validate !== 'function' ||
      typeof stateOptions.validateState !== 'function' ||
      typeof stateOptions.initialize !== 'function' ||
      typeof stateOptions.persist !== 'function'
    )
  ) {
    throw new TypeError(
      'defineWinUIHost() state option requires defaultState, validate, validateState, initialize, and persist.',
    )
  }
  const runtime = loadHostRuntime()
  const logger = options.logger ?? console
  const applicationName =
    options.applicationName ??
    runtime.path.basename(options.rootDirectory)
  const statePath =
    stateOptions?.path ??
    process.env.DYNWINRT_JSX_STATE_PATH ??
    runtime.path.join(
      process.env.LOCALAPPDATA ??
        runtime.os.homedir(),
      'dynwinrt-jsx',
      applicationName,
      'state.json',
    )
  let bridge:
    StateBridge<State, Patch, Command, Event> | null = null
  let worker: WinUIHostWorker | null = null
  let hostPort: HostMessagePort | null = null
  let pendingWorkerPort: HostMessagePort | null = null
  let started = false
  let disposed = false
  let disposing = false
  let disposalRequested = false
  let pendingBootstrap: Promise<unknown> | null = null
  let cleanupComplete = false
  let hotWatcher: HostFileWatcher | null = null
  let hotDebounceTimer: HostTimer | null = null
  let processMessageListener:
    | ((message: unknown) => void)
    | null = null
  let resolveExit: ((code: number) => void) | null = null
  let runPromise: Promise<number> | null = null
  let workerFailed = false
  let stateSubscription: (() => void) | null = null
  let evidenceSession: WinUIHostEvidenceSession | null =
    null
  let evidencePaths: WinUIHostEvidencePaths | null =
    null
  let winappsdkContext: WinAppSdkContextLike | null =
    null

  const shutdownWindowsAppSdk = (): unknown => {
    const current = winappsdkContext
    if (current === null) {
      return undefined
    }
    try {
      if (current.disposed !== true) {
        if (typeof current.shutdown === 'function') {
          current.shutdown()
        }
        else {
          current.dispose?.()
        }
      }
      winappsdkContext = null
      return undefined
    }
    catch (error) {
      logger.error(error)
      return error
    }
  }

  const diagnosticSource =
    options.diagnosticSource ?? 'app-host'
  const workerDiagnosticSource =
    options.workerDiagnosticSource ?? 'app-worker'
  const writeDiagnostic = (
    level: 'log' | 'warn' | 'error',
    source: string,
    event: string,
    details: Readonly<Record<string, unknown>>,
  ) => {
    const message = formatDiagnosticRecord(
      createDiagnosticRecord(
        source,
        event,
        details,
        level === 'warn'
          ? 'warning'
          : level === 'error'
            ? 'error'
            : 'info',
      ),
    )
    logger[level](message)
  }

  const cleanup = (): unknown => {
    if (cleanupComplete) {
      return undefined
    }
    let firstError: unknown
    const attempt = (callback: () => void): boolean => {
      try {
        callback()
        return true
      }
      catch (error) {
        firstError ??= error
        logger.error(error)
        return false
      }
    }
    if (
      stateSubscription !== null &&
      attempt(stateSubscription)
    ) {
      stateSubscription = null
    }
    if (hotDebounceTimer !== null) {
      const timer = hotDebounceTimer
      if (
        attempt(() => {
          runtime.timers.clearTimeout(timer)
        })
      ) {
        hotDebounceTimer = null
      }
    }
    if (
      hotWatcher !== null &&
      attempt(() => {
        hotWatcher?.close()
      })
    ) {
      hotWatcher = null
    }
    if (processMessageListener) {
      const listener = processMessageListener
      if (
        attempt(() => {
          if (process.off) {
            process.off('message', listener)
          } else {
            process.removeListener?.(
              'message',
              listener,
            )
          }
        })
      ) {
        processMessageListener = null
      }
    }
    if (
      bridge !== null &&
      attempt(() => {
        bridge?.dispose()
      })
    ) {
      bridge = null
    }
    if (
      hostPort !== null &&
      attempt(() => {
        hostPort?.close()
      })
    ) {
      hostPort = null
    }
    if (
      pendingWorkerPort !== null &&
      attempt(() => {
        pendingWorkerPort?.close()
      })
    ) {
      pendingWorkerPort = null
    }
    if (
      evidenceSession !== null &&
      attempt(() => {
        evidenceSession?.dispose()
      })
    ) {
      evidenceSession = null
    }
    cleanupComplete =
      stateSubscription === null &&
      hotDebounceTimer === null &&
      hotWatcher === null &&
      processMessageListener === null &&
      bridge === null &&
      hostPort === null &&
      pendingWorkerPort === null &&
      evidenceSession === null
    return firstError
  }

  const host: DefinedWinUIHost<State, Patch, Command, Event> = {
    statePath,
    get bridge() {
      return bridge
    },
    get worker() {
      return worker
    },
    get evidencePaths() {
      return evidencePaths
    },
    get started() {
      return started
    },
    get disposed() {
      return disposed
    },
    run() {
      if (started) {
        throw new Error(
          'A defined WinUI Host can only run once.',
        )
      }
      if (disposed) {
        throw new Error(
          'Cannot run a disposed WinUI Host.',
        )
      }
      started = true
      const exitPromise = new Promise<number>((resolve) => {
        resolveExit = resolve
      })
      runPromise = (async () => {
        try {
          const bootstrapPromise = initializeWindowsAppSdk(
            options.bootstrap ?? {},
            options.rootDirectory,
            options.runtime,
            logger,
            () => disposalRequested,
          )
          pendingBootstrap = bootstrapPromise
          try {
            winappsdkContext = await bootstrapPromise
          }
          finally {
            if (pendingBootstrap === bootstrapPromise) {
              pendingBootstrap = null
            }
          }
          if (disposalRequested) {
            const shutdownError = shutdownWindowsAppSdk()
            resolveExit?.(1)
            resolveExit = null
            if (shutdownError !== undefined) {
              throw shutdownError
            }
            return 1
          }
        let stateStore:
          | ReturnType<typeof createJsonStateStore<PersistedState>>
          | undefined
        let loadedState:
          | JsonStateLoadResult<PersistedState>
          | undefined
        let initialState: State | undefined
        let workerPort: HostMessagePort | undefined

        if (stateOptions !== undefined) {
          stateStore = createJsonStateStore({
            path: statePath,
            defaultState: stateOptions.defaultState,
            validate: stateOptions.validate,
          })
          loadedState = stateStore.load()
          initialState = stateOptions.initialize(loadedState)
          if (!stateOptions.validateState(initialState)) {
            throw new TypeError(
              'Initialized WinUI Host state failed schema validation.',
            )
          }
          if (loadedState.error) {
            writeDiagnostic(
              'warn',
              diagnosticSource,
              'state.recovered',
              {
                path: statePath,
                error: loadedState.error,
                corruptPath: loadedState.corruptPath,
              },
            )
          }

          const {
            port1,
            port2,
          } = new runtime.workerThreads.MessageChannel()
          hostPort = port1
          pendingWorkerPort = port2
          workerPort = port2
          bridge = createStateBridge(
            createMessageTransport(port1),
            {
              role: 'host',
              channel:
                stateOptions.channel ?? 'app-state',
              initial: initialState,
              validate: stateOptions.validateState,
              patch: stateOptions.patch,
              commands: stateOptions.commands,
              events: stateOptions.events,
              onDiagnostic(diagnostic) {
                writeDiagnostic(
                  diagnostic.severity === 'error'
                    ? 'error'
                    : 'warn',
                  diagnosticSource,
                  `state.bridge.${diagnostic.code}`,
                  {
                    channel: diagnostic.channel,
                    direction: diagnostic.direction,
                    expectedRevision:
                      diagnostic.expectedRevision,
                    receivedRevision:
                      diagnostic.receivedRevision,
                    message: diagnostic.message,
                  },
                )
                if (diagnostic.severity === 'error') {
                  workerFailed = true
                }
              },
            },
          )
        }

        const hotOptions = options.hotReload ?? {}
        const hotEnabled =
          hotOptions.enabled ??
          process.env.DYNWINRT_JSX_HOT === '1'
        const hotDebounceMs = hotOptions.debounceMs ?? 50
        if (
          hotEnabled &&
          (!Number.isInteger(hotDebounceMs) || hotDebounceMs < 0)
        ) {
          throw new RangeError(
            'Hot reload debounceMs must be a non-negative integer.',
          )
        }
        let hotVersion = 0
        if (options.evidence) {
          evidenceSession =
            createWinUIHostEvidenceSession({
              options: options.evidence,
              statePath,
              logger,
              onError(error) {
                logger.error(error)
                workerFailed = true
              },
              onHostStatus(status) {
                if (worker === null) {
                  return
                }
                try {
                  worker.postMessage({
                    type: 'host-status',
                    value: status,
                  })
                }
                catch {
                  // Ignore postMessage failures after worker exit/termination.
                }
              },
            })
          evidencePaths = evidenceSession.paths
        }

        const workerContext: WinUIHostWorkerContext<State> = {
          ...(workerPort !== undefined
            ? { statePort: workerPort }
            : {}),
          ...(stateOptions !== undefined
            ? { initialState }
            : {}),
          hotReloadEnabled: hotEnabled,
          evidencePaths:
            evidenceSession?.paths ?? null,
        }
        const additionalWorkerData =
          typeof options.workerData === 'function'
            ? options.workerData(workerContext)
            : options.workerData ?? {}
        worker = new runtime.workerThreads.Worker(
          options.workerPath ??
            runtime.path.join(
              options.rootDirectory,
              'dist',
              'winui-worker.js',
            ),
          {
            workerData: {
              ...additionalWorkerData,
              ...evidenceSession?.workerData,
              ...(workerPort !== undefined
                ? { statePort: workerPort }
                : {}),
              hotReloadEnabled: hotEnabled,
              ...(stateOptions !== undefined
                ? { initialState }
                : {}),
              rootDirectory:
                options.rootDirectory,
            },
            transferList:
              workerPort !== undefined ? [workerPort] : [],
          },
        )
        pendingWorkerPort = null
        evidenceSession?.attachWorker(worker.threadId)
        let announcedReady = false
        const announceReady = () => {
          if (announcedReady) {
            return
          }
          announcedReady = true
          logger.log('WinUI app is ready.')
          writeDiagnostic(
            'log',
            diagnosticSource,
            'application.ready',
            stateOptions !== undefined
              ? { statePath }
              : {},
          )
        }
        worker.on('message', (message) => {
          if (
            isRecord(message) &&
            message.type === 'ready'
          ) {
            announceReady()
          } else if (
            isRecord(message) &&
            message.type === 'diagnostic'
          ) {
            if (!isDiagnosticProtocolRecord(message.value)) {
              logger.error(
                'The WinUI Worker sent an invalid diagnostic record.',
              )
              workerFailed = true
            } else {
              evidenceSession?.recordDiagnostic(
                message.value,
              )
              logger.log(
                formatDiagnosticProtocolRecordSummary(
                  message.value,
                ),
              )
            }
          } else if (
            isRecord(message) &&
            message.type === 'state-bridge-diagnostic'
          ) {
            const diagnostic = message.value
            if (
              !isRecord(diagnostic) ||
              typeof diagnostic.code !== 'string' ||
              typeof diagnostic.message !== 'string'
            ) {
              logger.error(
                'The WinUI Worker sent an invalid state bridge diagnostic.',
              )
              workerFailed = true
            } else {
              const severity =
                diagnostic.severity === 'warning'
                  ? 'warn'
                  : 'error'
              writeDiagnostic(
                severity,
                workerDiagnosticSource,
                `state.bridge.${diagnostic.code}`,
                {
                  channel: diagnostic.channel,
                  direction: diagnostic.direction,
                  expectedRevision:
                    diagnostic.expectedRevision,
                  receivedRevision:
                    diagnostic.receivedRevision,
                  message: diagnostic.message,
                },
              )
              if (severity === 'error') {
                logger.error(diagnostic.message)
                workerFailed = true
              } else {
                logger.warn(diagnostic.message)
              }
            }
          } else if (
            isRecord(message) &&
            message.type === 'error'
          ) {
            const errorMessage = String(message.message)
            logger.error(errorMessage)
            writeDiagnostic(
              'error',
              workerDiagnosticSource,
              'worker.error',
              { message: errorMessage },
            )
            workerFailed = true
          } else if (
            isRecord(message) &&
            message.type === 'diagnostics'
          ) {
            logger.log(
              `dynwinrt-jsx renderer disposed cleanly: ${JSON.stringify(message.value)}`,
            )
            writeDiagnostic(
              'log',
              workerDiagnosticSource,
              'renderer.disposed',
              isRecord(message.value)
                ? message.value
                : { value: message.value },
            )
          } else if (
            isRecord(message) &&
            message.type === 'hot-reload'
          ) {
            const status = String(message.status)
            logger.log(
              `dynwinrt-jsx hot reload ${status} (version ${String(message.version)}).`,
            )
            if (message.message !== undefined) {
              logger.error(String(message.message))
            }
          }
          try {
            evidenceSession?.handleWorkerMessage(
              message,
            )
          }
          catch (error) {
            logger.error(error)
            workerFailed = true
          }
          try {
            options.onWorkerMessage?.(message)
          }
          catch (error) {
            logger.error(error)
            workerFailed = true
          }
        })
        worker.on('error', (error) => {
          logger.error(error)
          writeDiagnostic(
            'error',
            workerDiagnosticSource,
            'worker.thread-error',
            { message: describeError(error) },
          )
          workerFailed = true
        })
        worker.on('exit', (code) => {
          try {
            evidenceSession?.finalize(code)
          }
          catch (error) {
            logger.error(error)
            workerFailed = true
          }
          const cleanupError = cleanup()
          if (cleanupError !== undefined) {
            workerFailed = true
          }
          const shutdownError = shutdownWindowsAppSdk()
          if (shutdownError !== undefined) {
            workerFailed = true
          }
          worker = null
          disposed =
            cleanupComplete && winappsdkContext === null
          const exitCode =
            workerFailed && code === 0 ? 1 : code
          resolveExit?.(exitCode)
          resolveExit = null
        })
        options.onWorkerCreated?.(worker)

        if (
          stateOptions !== undefined &&
          stateStore !== undefined &&
          loadedState !== undefined &&
          bridge !== null
        ) {
          let persistedFingerprint = JSON.stringify(
            loadedState.state,
          )
          const handleState = (state: State) => {
            if (!announcedReady) {
              try {
                const ready =
                  stateOptions.isReady?.(state) ??
                  (
                    isRecord(state) &&
                    state.status === 'running'
                  )
                if (ready) {
                  announceReady()
                }
              }
              catch (error) {
                workerFailed = true
                writeDiagnostic(
                  'error',
                  diagnosticSource,
                  'state.ready-error',
                  { message: describeError(error) },
                )
              }
            }
            let persisted: PersistedState
            let fingerprint: string
            try {
              persisted = stateOptions.persist(state)
              fingerprint = JSON.stringify(persisted)
            }
            catch (error) {
              workerFailed = true
              writeDiagnostic(
                'error',
                diagnosticSource,
                'state.persist-error',
                {
                  path: statePath,
                  message: describeError(error),
                },
              )
              return
            }
            if (fingerprint === persistedFingerprint) {
              return
            }
            let description: Readonly<Record<
              string,
              unknown
            >> = {}
            try {
              description =
                stateOptions.describe?.(
                  state,
                  persisted,
                ) ?? {}
            }
            catch (error) {
              workerFailed = true
              writeDiagnostic(
                'error',
                diagnosticSource,
                'state.describe-error',
                { message: describeError(error) },
              )
            }
            try {
              stateStore.save(persisted)
              persistedFingerprint = fingerprint
              writeDiagnostic(
                'log',
                diagnosticSource,
                'state.saved',
                {
                  path: statePath,
                  ...description,
                },
              )
            }
            catch (error) {
              workerFailed = true
              writeDiagnostic(
                'error',
                diagnosticSource,
                'state.save-error',
                {
                  path: statePath,
                  message: describeError(error),
                },
              )
            }
          }
          stateSubscription =
            bridge.state.subscribe(handleState)
          handleState(initialState as State)
        }

        if (hotEnabled) {
          const directory =
            hotOptions.directory ??
            runtime.path.join(
              options.rootDirectory,
              'dist',
            )
          const postHotMessage = (
            type: 'hot-reload' | 'hot-build-error',
            value: Readonly<Record<string, unknown>>,
          ) => {
            if (worker === null) {
              return
            }
            hotVersion += 1
            worker.postMessage({
              type,
              version: hotVersion,
              ...value,
            })
          }
          const reloadFiles =
            hotOptions.reloadFiles ?? ['app.js']
          const restartFiles =
            hotOptions.restartFiles ?? [
              'winui-worker.js',
              'app-model.js',
            ]
          const reloadFileMap = new Map<string, string>()
          for (const filename of reloadFiles) {
            const normalized = filename.replaceAll('\\', '/')
            reloadFileMap.set(normalized.toLowerCase(), normalized)
          }
          const restartFileMap = new Map<string, string>()
          for (const filename of restartFiles) {
            const normalized = filename.replaceAll('\\', '/')
            restartFileMap.set(normalized.toLowerCase(), normalized)
          }
          if (
            (reloadFileMap.size > 0 || restartFileMap.size > 0) &&
            runtime.fs.existsSync(directory)
          ) {
            const pendingReloadFiles = new Set<string>()
            const pendingRestartFiles = new Set<string>()
            const flushWatchedChanges = () => {
              hotDebounceTimer = null
              for (const filename of pendingRestartFiles) {
                logger.log(
                  `Hot reload boundary changed (${filename}); restart the Worker.`,
                )
              }
              pendingRestartFiles.clear()
              if (pendingReloadFiles.size === 0) {
                return
              }
              const changedFiles = [...pendingReloadFiles]
              pendingReloadFiles.clear()
              try {
                postHotMessage('hot-reload', {
                  changedFiles,
                })
              }
              catch (error) {
                workerFailed = true
                writeDiagnostic(
                  'error',
                  diagnosticSource,
                  'hot-reload.post-error',
                  {
                    message: describeError(error),
                  },
                )
              }
            }
            const scheduleFlush = () => {
              if (hotDebounceTimer !== null) {
                runtime.timers.clearTimeout(hotDebounceTimer)
              }
              hotDebounceTimer = runtime.timers.setTimeout(
                flushWatchedChanges,
                hotDebounceMs,
              )
              hotDebounceTimer.unref?.()
            }
            const watchDirectory = resolveWatchDirectory(
              runtime.fs,
              directory,
            )
            hotWatcher = runtime.fs.watch(
              watchDirectory,
              { recursive: true },
              (_eventType, rawFilename) => {
                if (
                  hotWatcher === null ||
                  worker === null ||
                  !rawFilename
                ) {
                  return
                }
                const normalized = String(rawFilename).replaceAll(
                  '\\',
                  '/',
                )
                const key = normalized.toLowerCase()
                if (reloadFileMap.has(key)) {
                  pendingReloadFiles.add(reloadFileMap.get(key)!)
                  scheduleFlush()
                }
                else if (restartFileMap.has(key)) {
                  pendingRestartFiles.add(restartFileMap.get(key)!)
                  scheduleFlush()
                }
              },
            )
            hotWatcher.on?.('error', (error) => {
              writeDiagnostic(
                'error',
                diagnosticSource,
                'hot-reload.watch-error',
                {
                  message: describeError(error),
                },
              )
            })
          }
          processMessageListener = (message) => {
            if (
              isRecord(message) &&
              message.type === 'hot-build-complete'
            ) {
              const changedFiles = Array.isArray(
                message.changedFiles,
              )
                ? message.changedFiles.filter(
                    (filename): filename is string =>
                      typeof filename === 'string',
                  )
                : ['app.js']
              const reloadableFiles: string[] = []
              for (const filename of changedFiles) {
                const normalized =
                  filename.replaceAll('\\', '/')
                if (restartFileMap.has(normalized.toLowerCase())) {
                  logger.log(
                    `Hot reload boundary changed (${normalized}); restart the Worker.`,
                  )
                }
                else {
                  reloadableFiles.push(normalized)
                }
              }
              if (reloadableFiles.length > 0) {
                try {
                  postHotMessage('hot-reload', {
                    changedFiles: reloadableFiles,
                  })
                }
                catch (error) {
                  workerFailed = true
                  writeDiagnostic(
                    'error',
                    diagnosticSource,
                    'hot-reload.post-error',
                    {
                      message: describeError(error),
                    },
                  )
                }
              }
            }
            else if (
              isRecord(message) &&
              message.type === 'hot-build-error'
            ) {
              try {
                postHotMessage('hot-build-error', {
                  message: message.message,
                })
              }
              catch (error) {
                workerFailed = true
                writeDiagnostic(
                  'error',
                  diagnosticSource,
                  'hot-reload.post-error',
                  { message: describeError(error) },
                )
              }
            }
          }
          process.on?.(
            'message',
            processMessageListener,
          )
          logger.log(
            'dynwinrt-jsx hot reload is active.',
          )
        }

      }
        catch (error) {
          const failedWorker = worker
          worker = null
          let cleanupError = cleanup()
          disposed =
            cleanupComplete &&
            failedWorker === null &&
            winappsdkContext === null
          resolveExit?.(1)
          resolveExit = null
          let terminationError: unknown
          if (failedWorker !== null) {
            try {
              await failedWorker.terminate()
            }
            catch (terminateFailure) {
              terminationError = terminateFailure
            }
          }
          const shutdownError =
            terminationError === undefined
              ? shutdownWindowsAppSdk()
              : undefined
          if (!cleanupComplete) {
            cleanupError = cleanup() ?? cleanupError
          }
          if (cleanupComplete) {
            cleanupError = undefined
          }
          disposed =
            cleanupComplete &&
            terminationError === undefined &&
            shutdownError === undefined &&
            winappsdkContext === null
          const failures = [
            error,
            cleanupError,
            terminationError,
            shutdownError,
          ].filter(
            (failure) => failure !== undefined,
          )
          if (failures.length > 1) {
            throw new AggregateError(
              failures,
              'WinUI Host startup and cleanup failed.',
            )
          }
          throw error
        }
        return await exitPromise
      })()
      return runPromise
    },
    async dispose() {
      disposalRequested = true
      if (disposed || disposing) {
        return
      }
      disposing = true
      try {
        if (pendingBootstrap !== null) {
          try {
            await pendingBootstrap
          }
          catch {
            // Startup bootstrap errors are reported by run().
          }
        }
        const currentWorker = worker
        let cleanupError = cleanup()
        let terminationError: unknown
        try {
          if (currentWorker !== null) {
            await currentWorker.terminate()
          }
        }
        catch (error) {
          terminationError = error
        }
        if (!cleanupComplete) {
          cleanupError = cleanup() ?? cleanupError
        }
        const shutdownError =
          terminationError === undefined
            ? shutdownWindowsAppSdk()
            : undefined
        if (cleanupComplete) {
          cleanupError = undefined
        }
        if (terminationError === undefined) {
          worker = null
        }
        resolveExit?.(1)
        resolveExit = null
        disposed =
          cleanupError === undefined &&
          terminationError === undefined &&
          shutdownError === undefined &&
          winappsdkContext === null
        const disposalFailures = [
          cleanupError,
          terminationError,
          shutdownError,
        ].filter((failure) => failure !== undefined)
        if (disposalFailures.length > 1) {
          throw new AggregateError(
            disposalFailures,
            'WinUI Host disposal failed.',
          )
        }
        if (disposalFailures.length === 1) {
          throw disposalFailures[0]
        }
      }
      finally {
        disposing = false
      }
    },
  }
  return host
}

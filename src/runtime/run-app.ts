import type { Child } from '../core/vnode'
import {
  ownProjected,
  type ProjectedReleaseCallback,
} from '../renderer/projected-owner'
import type {
  RenderHandle,
  Renderer,
  RendererDiagnostics,
} from '../renderer/renderer'
import {
  createWinUIControls,
  type WinUIControls,
  type WinUIControlsOptions,
} from '../winui/controls'
import type {
  WinUIRendererCapabilities,
  WinUIRendererOptions,
} from '../winui/winui'
import type { StateBridge } from './bridge'
import {
  createWinUIAsyncCleanup,
  createWinUICleanup,
} from './cleanup'
import type { DiagnosticChannel } from './diagnostics'
import type { DynWinRTRuntime } from '../renderer/dynwinrt-loader'
import {
  createJsonStateStore,
  type JsonStateLoadResult,
  type JsonStateStore,
} from './persistence'
import type {
  WinUIAsyncCloseOperation,
  WinUIWorkerAppWindow,
} from './window-lifecycle'
import {
  defineWinUIApp,
  type DefinedWinUIAppContext,
  type DefinedWinUIAppRenderedContext,
  type DefinedWinUIProjectedOwnership,
  type WinUIAppBindingNamespace,
  type WinUIAppWindow,
} from './winui-app'
import {
  createHotReloadController,
  type HotReloadMessage,
  type HotReloadMessagePort,
  type WinUIProjectedLifetimeScope,
  type WinUIWorkerActivatableWindow,
  type WinUIWorkerRenderedHooks,
  type WinUIWorkerRuntimeCleanup,
  type WinUIWorkerStage,
} from './worker-host'

interface RunAppParentPort extends HotReloadMessagePort {
  postMessage(message: unknown): void
}

declare function require(id: string): unknown

function resolveWorkerParentPort(): RunAppParentPort | null {
  try {
    const workerThreads = require('node:worker_threads') as {
      readonly parentPort?: RunAppParentPort | null
    }
    return workerThreads.parentPort ?? null
  }
  catch {
    return null
  }
}

function describeError(error: unknown): string {
  return error instanceof Error
    ? error.stack ?? error.message
    : String(error)
}

export interface RunAppWindowSize {
  readonly width: number
  readonly height: number
}

export type RunAppTheme = 'dark' | 'light'

export type RunAppBackdrop<
  Bindings extends WinUIAppBindingNamespace = WinUIAppBindingNamespace,
> =
  | 'mica'
  | 'acrylic'
  | 'none'
  | ((bindings: Bindings) => unknown)

export interface RunAppBaseContext {
  readonly window: WinUIWorkerActivatableWindow<WinUIWorkerAppWindow>
  readonly appWindow: WinUIWorkerAppWindow
  readonly renderer: Renderer
  readonly projectionScope: WinUIProjectedLifetimeScope | undefined
  readonly bindings: WinUIAppBindingNamespace
  readonly runtime: DynWinRTRuntime | undefined
  readonly capabilities: WinUIRendererCapabilities
  readonly releaseProjected: ProjectedReleaseCallback
  readonly createProjectedOwner:
    DefinedWinUIProjectedOwnership['createProjectedOwner']
  readonly ownProjected:
    DefinedWinUIProjectedOwnership['ownProjected']
  readonly createProjected:
    DefinedWinUIProjectedOwnership['createProjected']
  readonly diagnostics: DiagnosticChannel | undefined
  readonly ui: Readonly<Record<string, unknown>>
  close(): void
}

export interface RunAppBaseRenderedContext extends RunAppBaseContext {
  readonly renderHandle: RenderHandle
  getRenderHandle(): RenderHandle | undefined
  disposeRender(): void
  setExitCode(value: number): void
  exitApplication(): void
}

export interface RunAppContext<
  Bindings extends WinUIAppBindingNamespace = WinUIAppBindingNamespace,
> extends DefinedWinUIAppContext<Bindings> {
  readonly ui: WinUIControls<Bindings>
  close(): void
}

export interface RunAppRenderedContext<
  Bindings extends WinUIAppBindingNamespace = WinUIAppBindingNamespace,
> extends DefinedWinUIAppRenderedContext<Bindings> {
  readonly ui: WinUIControls<Bindings>
  close(): void
}

type RunAppPluginContext<
  Bindings extends WinUIAppBindingNamespace,
> = [Bindings] extends [never]
  ? RunAppBaseContext
  : RunAppContext<Bindings>

type RunAppPluginRenderedContext<
  Bindings extends WinUIAppBindingNamespace,
> = [Bindings] extends [never]
  ? RunAppBaseRenderedContext
  : RunAppRenderedContext<Bindings>

export interface RunAppMountHooks<
  Bindings extends WinUIAppBindingNamespace = never,
> {
  readonly beforeClose?: () => void
  readonly beforeCloseAsync?: (
  ) => void | WinUIAsyncCloseOperation
  readonly afterRender?: (
    context: RunAppPluginRenderedContext<Bindings>,
  ) => WinUIWorkerRenderedHooks | void
  readonly afterActivate?: (
    context: RunAppPluginRenderedContext<Bindings>,
  ) => void
  readonly disposeAfterRender?: () => void
  readonly onProjectionDisposed?: () => void
}

export interface RunAppPlugin<
  Bindings extends WinUIAppBindingNamespace = never,
> {
  readonly name?: string
  readonly handlesHostReporting?: boolean
  beforeStart?(): void | Promise<void>
  configureWindow?(
    context: RunAppPluginContext<Bindings>,
  ): void
  onMount?(
    context: RunAppPluginContext<Bindings>,
  ): RunAppMountHooks<Bindings> | void
  onDiagnostics?(diagnostics: RendererDiagnostics): void
  onError?(error: unknown): void
  onStage?(stage: WinUIWorkerStage): void
  onDispose?(): void
}

export interface RunAppOptions<
  Bindings extends WinUIAppBindingNamespace,
> {
  readonly bindings: Bindings
  readonly runtime?: DynWinRTRuntime
  readonly title?: string
  readonly size?: RunAppWindowSize
  readonly theme?: RunAppTheme
  readonly extendsContentIntoTitleBar?: boolean
  readonly backdrop?: RunAppBackdrop<Bindings>
  readonly controls?: WinUIControls<Bindings>
  readonly controlsOptions?: WinUIControlsOptions<Bindings>
  readonly rendererOptions?: Omit<
    WinUIRendererOptions,
    'releaseNative'
  >
  readonly initializeRuntime?:
    | false
    | (() => void | WinUIWorkerRuntimeCleanup)
  readonly exitOnComplete?: boolean
  readonly createWindow?: (
    bindings: Bindings,
  ) => WinUIAppWindow<Bindings>
  readonly configureWindow?: (
    context: RunAppContext<Bindings>,
  ) => void
  readonly root: (
    context: RunAppContext<Bindings>,
  ) => Child
  readonly plugins?: readonly (
    | RunAppPlugin<NoInfer<Bindings>>
    | RunAppPlugin
  )[]
  readonly diagnostics?: DiagnosticChannel
  readonly onDiagnostics?: (
    diagnostics: RendererDiagnostics,
  ) => void
  readonly onError?: (error: unknown) => void
  readonly onStage?: (stage: WinUIWorkerStage) => void
  readonly beforeClose?: () => void
  readonly beforeCloseAsync?: (
  ) => void | WinUIAsyncCloseOperation
  readonly afterRender?: (
    context: RunAppRenderedContext<Bindings>,
  ) => WinUIWorkerRenderedHooks | void
  readonly afterActivate?: (
    context: RunAppRenderedContext<Bindings>,
  ) => void
  readonly disposeAfterRender?: () => void
  readonly onProjectionDisposed?: () => void
}

export interface HotReloadPluginOptions<
  Bindings extends WinUIAppBindingNamespace = never,
> {
  readonly port?: HotReloadMessagePort
  readonly load: (
    message: HotReloadMessage,
    context: RunAppPluginRenderedContext<Bindings>,
  ) => Child
  readonly fallback?: (error: unknown) => Child
  readonly beforeReload?: (message: HotReloadMessage) => void
  readonly onReload?: (version: number) => void
  readonly onError?: (error: unknown, version: number) => void
}

export function hotReloadPlugin<
  Bindings extends WinUIAppBindingNamespace = never,
>(
  options: HotReloadPluginOptions<Bindings>,
): RunAppPlugin<Bindings> {
  if (
    typeof options !== 'object' ||
    options === null ||
    typeof options.load !== 'function'
  ) {
    throw new TypeError(
      'hotReloadPlugin() requires a load() callback.',
    )
  }
  return {
    name: 'hot-reload',
    onMount() {
      return {
        afterRender(context) {
          const port =
            options.port ?? resolveWorkerParentPort()
          if (!port) {
            return undefined
          }
          const controller = createHotReloadController({
            port,
            dispatcherQueue: context.window.dispatcherQueue,
            renderHandle: context.renderHandle,
            load: (message) => options.load(message, context),
            fallback: options.fallback,
            beforeReload: options.beforeReload,
            onReload(version) {
              options.onReload?.(version)
              if (
                'postMessage' in port &&
                typeof (port as RunAppParentPort).postMessage ===
                  'function'
              ) {
                ;(port as RunAppParentPort).postMessage({
                  type: 'hot-reload',
                  status: 'applied',
                  version,
                })
              }
            },
            onError(error, version) {
              options.onError?.(error, version)
              if (
                'postMessage' in port &&
                typeof (port as RunAppParentPort).postMessage ===
                  'function'
              ) {
                ;(port as RunAppParentPort).postMessage({
                  type: 'hot-reload',
                  status: 'error',
                  version,
                  message: describeError(error),
                })
              }
            },
          })
          return {
            disposeBeforeRender() {
              controller.dispose()
            },
          }
        },
      }
    },
  }
}

export interface StateBridgePluginOptions<
  State,
  Patch = never,
  Command = never,
  Event = never,
  Bindings extends WinUIAppBindingNamespace = never,
> {
  readonly bridge: StateBridge<State, Patch, Command, Event>
  readonly beforeClose?: (
    bridge: StateBridge<State, Patch, Command, Event>,
    context: RunAppPluginContext<Bindings>,
  ) => void
  readonly afterActivate?: (
    bridge: StateBridge<State, Patch, Command, Event>,
    context: RunAppPluginRenderedContext<Bindings>,
  ) => void
  readonly disposeBridge?: boolean
}

export function stateBridgePlugin<
  State,
  Patch = never,
  Command = never,
  Event = never,
  Bindings extends WinUIAppBindingNamespace = never,
>(
  options: StateBridgePluginOptions<
    State,
    Patch,
    Command,
    Event,
    Bindings
  >,
): RunAppPlugin<Bindings> {
  if (
    typeof options !== 'object' ||
    options === null ||
    typeof options.bridge?.dispose !== 'function'
  ) {
    throw new TypeError(
      'stateBridgePlugin() requires a StateBridge instance.',
    )
  }
  const shouldDispose = options.disposeBridge !== false
  return {
    name: 'state-bridge',
    onMount(context) {
      return {
        ...(options.beforeClose
          ? {
              beforeClose() {
                options.beforeClose?.(
                  options.bridge,
                  context,
                )
              },
            }
          : {}),
        ...(options.afterActivate
          ? {
              afterActivate(renderedContext) {
                options.afterActivate?.(
                  options.bridge,
                  renderedContext,
                )
              },
            }
          : {}),
        ...(shouldDispose
          ? {
              disposeAfterRender() {
                options.bridge.dispose()
              },
            }
          : {}),
      }
    },
  }
}

export interface PersistencePluginOptions<
  PersistedState,
  Bindings extends WinUIAppBindingNamespace = never,
> {
  readonly path: string
  readonly defaultState: () => PersistedState
  readonly validate: (value: unknown) => value is PersistedState
  readonly onLoad?: (
    loaded: JsonStateLoadResult<PersistedState>,
    store: JsonStateStore<PersistedState>,
    context: RunAppPluginContext<Bindings>,
  ) => void
  readonly getState?: () => PersistedState
  readonly saveOnClose?: boolean
}

export function persistencePlugin<
  PersistedState,
  Bindings extends WinUIAppBindingNamespace = never,
>(
  options: PersistencePluginOptions<PersistedState, Bindings>,
): RunAppPlugin<Bindings> {
  if (
    typeof options !== 'object' ||
    options === null ||
    typeof options.path !== 'string' ||
    options.path.length === 0 ||
    typeof options.defaultState !== 'function' ||
    typeof options.validate !== 'function'
  ) {
    throw new TypeError(
      'persistencePlugin() requires path, defaultState, and validate options.',
    )
  }
  return {
    name: 'persistence',
    onMount(context) {
      const store = createJsonStateStore({
        path: options.path,
        defaultState: options.defaultState,
        validate: options.validate,
      })
      const loaded = store.load()
      options.onLoad?.(loaded, store, context)
      const shouldSaveOnClose =
        options.saveOnClose !== false &&
        typeof options.getState === 'function'
      return shouldSaveOnClose
        ? {
            beforeClose() {
              store.save(options.getState!())
            },
          }
        : undefined
    },
  }
}

function applyWindowBackdrop<
  Bindings extends WinUIAppBindingNamespace,
>(
  window: WinUIAppWindow<Bindings>,
  bindings: Bindings,
  backdrop: RunAppBackdrop<Bindings> | undefined,
): void {
  if (backdrop === 'none') {
    return
  }
  const target = window as unknown as {
    systemBackdrop?: unknown
  }
  const bindingRecord = bindings as Record<string, unknown>

  if (typeof backdrop === 'function') {
    const value = backdrop(bindings)
    if (value !== undefined) {
      target.systemBackdrop = value
    }
    return
  }

  if (backdrop === 'acrylic') {
    const Acrylic = bindingRecord.DesktopAcrylicBackdrop
    if (typeof Acrylic !== 'function') {
      throw new TypeError(
        'runApp backdrop "acrylic" requires DesktopAcrylicBackdrop in bindings.',
      )
    }
    target.systemBackdrop = new (Acrylic as new () => unknown)()
    return
  }

  const Mica = bindingRecord.MicaBackdrop
  if (backdrop === 'mica') {
    if (typeof Mica !== 'function') {
      throw new TypeError(
        'runApp backdrop "mica" requires MicaBackdrop in bindings.',
      )
    }
    target.systemBackdrop = new (Mica as new () => unknown)()
    return
  }

  if (typeof Mica === 'function') {
    target.systemBackdrop = new (Mica as new () => unknown)()
  }
}

function applyWindowSize(
  appWindow: unknown,
  size: RunAppWindowSize,
): void {
  if (
    !Number.isFinite(size.width) ||
    !Number.isFinite(size.height) ||
    size.width <= 0 ||
    size.height <= 0
  ) {
    throw new RangeError(
      'runApp size width and height must be positive finite numbers.',
    )
  }
  const resizable = appWindow as {
    resize?(size: { readonly width: number; readonly height: number }): void
  }
  if (typeof resizable?.resize !== 'function') {
    throw new TypeError(
      'runApp size requires appWindow.resize().',
    )
  }
  resizable.resize({
    width: Math.round(size.width),
    height: Math.round(size.height),
  })
}

function applyWindowTheme<
  Bindings extends WinUIAppBindingNamespace,
>(
  appWindow: unknown,
  bindings: Bindings,
  themeChoice: RunAppTheme,
): void {
  const isDark = themeChoice === 'dark'
  const bindingRecord = bindings as Record<string, unknown>
  const appThemeEnum = bindingRecord.ApplicationTheme as
    | { readonly Dark?: unknown; readonly Light?: unknown }
    | undefined
  if (appThemeEnum) {
    const application = bindings.Application.current as
      | (object & { requestedTheme?: unknown })
      | null
      | undefined
    if (application) {
      const ownedApp = ownProjected(application)
      ownedApp.requestedTheme = isDark
        ? appThemeEnum.Dark
        : appThemeEnum.Light
    }
  }

  const titleBarThemeEnum = bindingRecord.TitleBarTheme as
    | { readonly Dark?: unknown; readonly Light?: unknown }
    | undefined
  if (titleBarThemeEnum && appWindow && typeof appWindow === 'object') {
    const rawTitleBar = (
      appWindow as {
        readonly titleBar?:
          | (object & { preferredTheme?: unknown })
          | null
      }
    ).titleBar
    if (rawTitleBar) {
      const ownedTitleBar = ownProjected(rawTitleBar)
      ownedTitleBar.preferredTheme = isDark
        ? titleBarThemeEnum.Dark
        : titleBarThemeEnum.Light
    }
  }
}

export function runApp<
  Bindings extends WinUIAppBindingNamespace,
>(
  options: RunAppOptions<Bindings>,
): Promise<number> {
  if (
    typeof options !== 'object' ||
    options === null ||
    typeof options.root !== 'function'
  ) {
    throw new TypeError(
      'runApp() requires bindings and a root() render function.',
    )
  }

  const plugins: readonly RunAppPlugin<Bindings>[] =
    (options.plugins ?? []) as readonly RunAppPlugin<Bindings>[]
  const parentPort = resolveWorkerParentPort()
  const pluginHandlesHostReporting = plugins.some(
    (plugin) => plugin.handlesHostReporting === true,
  )
  const ui =
    options.controls ??
    createWinUIControls(options.bindings, {
      ...(options.runtime !== undefined
        ? { runtime: options.runtime }
        : {}),
      ...options.controlsOptions,
    })

  const disposedPlugins = new Set<RunAppPlugin<Bindings>>()
  const reportError = (error: unknown) => {
    if (options.onError) {
      try {
        options.onError(error)
      }
      catch {
        // Keep teardown and exit resilient if an error handler throws.
      }
    }
    else if (!pluginHandlesHostReporting) {
      try {
        if (parentPort !== null) {
          parentPort.postMessage({
            type: 'error',
            message: describeError(error),
          })
        }
        else {
          console.error(error)
        }
      }
      catch {
        // Ignore reporting failures when the parent port is already closed.
      }
    }
    for (const plugin of plugins) {
      if (disposedPlugins.has(plugin)) {
        continue
      }
      try {
        plugin.onError?.(error)
      }
      catch {
        // Never allow one plugin's error callback to abort remaining teardown.
      }
    }
  }

  const augmentContext = (
    context: DefinedWinUIAppContext<Bindings>,
  ): RunAppContext<Bindings> => ({
    ...context,
    ui,
    close() {
      context.window.close()
    },
  })

  const augmentRenderedContext = (
    context: DefinedWinUIAppRenderedContext<Bindings>,
  ): RunAppRenderedContext<Bindings> => ({
    ...context,
    ui,
    close() {
      context.window.close()
    },
  })

  const app = defineWinUIApp<Bindings>({
    bindings: options.bindings,
    runtime: options.runtime,
    initializeRuntime: options.initializeRuntime,
    rendererOptions: options.rendererOptions,
    createWindow: options.createWindow,
    diagnostics: options.diagnostics,
    configureWindow(baseContext) {
      if (options.extendsContentIntoTitleBar !== undefined) {
        ;(
          baseContext.window as unknown as {
            extendsContentIntoTitleBar?: boolean
          }
        ).extendsContentIntoTitleBar =
          options.extendsContentIntoTitleBar
      }
      if (options.theme !== undefined) {
        applyWindowTheme(
          baseContext.appWindow,
          baseContext.bindings,
          options.theme,
        )
      }
      if (options.title !== undefined) {
        ;(
          baseContext.window as unknown as {
            title?: string
          }
        ).title = options.title
      }
      if (options.size !== undefined) {
        applyWindowSize(baseContext.appWindow, options.size)
      }
      const runContext = augmentContext(baseContext)
      options.configureWindow?.(runContext)
      for (const plugin of plugins) {
        plugin.configureWindow?.(runContext)
      }
    },
    mount(baseContext) {
      applyWindowBackdrop(
        baseContext.window,
        baseContext.bindings,
        options.backdrop,
      )
      const runContext = augmentContext(baseContext)
      const mountedPluginHooks: RunAppMountHooks<Bindings>[] =
        []
      let child: Child
      try {
        for (const plugin of plugins) {
          const hooks = plugin.onMount?.(runContext)
          if (hooks) {
            mountedPluginHooks.push(hooks)
          }
        }
        child = options.root(runContext)
      }
      catch (error) {
        const rollbackCleanups = mountedPluginHooks
          .map((hooks) => hooks.disposeAfterRender)
          .filter(
            (fn): fn is () => void => typeof fn === 'function',
          )
          .reverse()
        if (rollbackCleanups.length > 0) {
          const rollback = createWinUICleanup(
            rollbackCleanups,
            'runApp plugin rollback failed.',
          )
          try {
            rollback()
          }
          catch (rollbackError) {
            throw new AggregateError(
              [error, rollbackError],
              'runApp mount and plugin rollback failed.',
            )
          }
        }
        throw error
      }

      const beforeCloseSteps = [
        ...(options.beforeClose ? [options.beforeClose] : []),
        ...mountedPluginHooks
          .map((hooks) => hooks.beforeClose)
          .filter(
            (fn): fn is () => void => typeof fn === 'function',
          ),
      ]
      const beforeCloseAsyncSteps = [
        ...(options.beforeCloseAsync
          ? [options.beforeCloseAsync]
          : []),
        ...mountedPluginHooks
          .map((hooks) => hooks.beforeCloseAsync)
          .filter(
            (
              fn,
            ): fn is () => void | WinUIAsyncCloseOperation =>
              typeof fn === 'function',
          ),
      ]
      const disposeAfterRenderSteps = [
        ...mountedPluginHooks
          .map((hooks) => hooks.disposeAfterRender)
          .filter(
            (fn): fn is () => void => typeof fn === 'function',
          )
          .reverse(),
        ...(options.disposeAfterRender
          ? [options.disposeAfterRender]
          : []),
      ]
      const onProjectionDisposedSteps = [
        ...mountedPluginHooks
          .map((hooks) => hooks.onProjectionDisposed)
          .filter(
            (fn): fn is () => void => typeof fn === 'function',
          )
          .reverse(),
        ...(options.onProjectionDisposed
          ? [options.onProjectionDisposed]
          : []),
      ]

      const composedBeforeClose =
        beforeCloseSteps.length > 0
          ? createWinUICleanup(
              beforeCloseSteps,
              'runApp beforeClose failed.',
            )
          : undefined
      const composedBeforeCloseAsync =
        beforeCloseAsyncSteps.length > 0
          ? createWinUIAsyncCleanup(
              beforeCloseAsyncSteps,
              'runApp beforeCloseAsync failed.',
            )
          : undefined
      const composedDisposeAfterRender =
        disposeAfterRenderSteps.length > 0
          ? createWinUICleanup(
              disposeAfterRenderSteps,
              'runApp disposeAfterRender failed.',
            )
          : undefined
      const composedOnProjectionDisposed =
        onProjectionDisposedSteps.length > 0
          ? createWinUICleanup(
              onProjectionDisposedSteps,
              'runApp onProjectionDisposed failed.',
            )
          : undefined

      return {
        child,
        beforeClose: composedBeforeClose,
        beforeCloseAsync: composedBeforeCloseAsync,
        disposeAfterRender: composedDisposeAfterRender,
        onProjectionDisposed: composedOnProjectionDisposed,
        afterRender(renderedContext) {
          const runRendered =
            augmentRenderedContext(renderedContext)
          const beforeRenderCleanups: Array<() => void> = []
          try {
            const optionHooks =
              options.afterRender?.(runRendered)
            if (optionHooks?.disposeBeforeRender) {
              beforeRenderCleanups.push(
                optionHooks.disposeBeforeRender,
              )
            }
            for (const hooks of mountedPluginHooks) {
              const pluginRendered =
                hooks.afterRender?.(runRendered)
              if (pluginRendered?.disposeBeforeRender) {
                beforeRenderCleanups.push(
                  pluginRendered.disposeBeforeRender,
                )
              }
            }
          }
          catch (error) {
            if (beforeRenderCleanups.length > 0) {
              const rollback = createWinUICleanup(
                [...beforeRenderCleanups].reverse(),
                'runApp afterRender rollback failed.',
              )
              try {
                rollback()
              }
              catch (rollbackError) {
                throw new AggregateError(
                  [error, rollbackError],
                  'runApp afterRender and rollback failed.',
                )
              }
            }
            throw error
          }
          if (beforeRenderCleanups.length === 0) {
            return undefined
          }
          const disposeBeforeRender = createWinUICleanup(
            [...beforeRenderCleanups].reverse(),
            'runApp disposeBeforeRender failed.',
          )
          return {
            disposeBeforeRender,
          }
        },
        afterActivate(renderedContext) {
          const runRendered =
            augmentRenderedContext(renderedContext)
          for (const hooks of mountedPluginHooks) {
            hooks.afterActivate?.(runRendered)
          }
          options.afterActivate?.(runRendered)
        },
      }
    },
    onDiagnostics(diagnostics) {
      if (options.onDiagnostics) {
        options.onDiagnostics(diagnostics)
      }
      else if (
        !pluginHandlesHostReporting &&
        parentPort !== null
      ) {
        parentPort.postMessage({
          type: 'diagnostics',
          value: diagnostics,
        })
      }
      for (const plugin of plugins) {
        plugin.onDiagnostics?.(diagnostics)
      }
    },
    onError: reportError,
    onStage(stage) {
      if (
        stage === 'window-activated' &&
        !pluginHandlesHostReporting &&
        parentPort !== null
      ) {
        parentPort.postMessage({ type: 'ready' })
      }
      options.onStage?.(stage)
      for (const plugin of plugins) {
        plugin.onStage?.(stage)
      }
    },
  })

  return (async () => {
    let exitCode = 1
    try {
      for (const plugin of plugins) {
        await plugin.beforeStart?.()
      }
      exitCode = await app.run()
    }
    catch (error) {
      exitCode = 1
      reportError(error)
    }
    for (const plugin of [...plugins].reverse()) {
      disposedPlugins.add(plugin)
      try {
        plugin.onDispose?.()
      }
      catch (error) {
        exitCode = 1
        reportError(error)
      }
    }
    const shouldExit =
      options.exitOnComplete ?? parentPort !== null
    if (shouldExit) {
      const proc = (
        globalThis as {
          readonly process?: {
            exitCode?: number
            exit?(code?: number): never
          }
        }
      ).process
      if (typeof proc?.exit === 'function') {
        return proc.exit(exitCode)
      }
      if (proc && exitCode !== 0) {
        proc.exitCode = exitCode
      }
    }
    return exitCode
  })()
}

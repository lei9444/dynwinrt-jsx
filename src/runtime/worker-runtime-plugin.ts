import type { Child } from '../core/vnode'
import type { RendererHeartbeat } from './heartbeat'
import type {
  RunAppBaseRenderedContext,
  RunAppPlugin,
  RunAppRenderedContext,
} from './run-app'
import type { WinUIAppBindingNamespace } from './winui-app'
import type {
  WinUIWorkerHostStatus,
  WinUIWorkerRuntime,
  WinUIWorkerRuntimeData,
  WinUIWorkerRuntimeDispatcherQueue,
  WinUIWorkerRuntimeHotReloadMessage,
} from './worker-session'

type WorkerPluginRenderedContext<
  Bindings extends WinUIAppBindingNamespace,
> = [Bindings] extends [never]
  ? RunAppBaseRenderedContext
  : RunAppRenderedContext<Bindings>

export interface WorkerRuntimePluginOptions<
  State,
  Data extends WinUIWorkerRuntimeData<State>,
  Patch = never,
  Command = never,
  Event = never,
  Bindings extends WinUIAppBindingNamespace = never,
> {
  readonly runtime: WinUIWorkerRuntime<
    State,
    Data,
    Patch,
    Command,
    Event
  >
  readonly load: (
    message: WinUIWorkerRuntimeHotReloadMessage,
    context: WorkerPluginRenderedContext<Bindings>,
  ) => Child
  readonly fallback?: (error: unknown) => Child
  readonly beforeReload?: (
    message: WinUIWorkerRuntimeHotReloadMessage,
  ) => void
  readonly onReload?: (
    version: number,
    context: WorkerPluginRenderedContext<Bindings>,
  ) => void
  readonly onReloadError?: (
    error: unknown,
    version: number,
  ) => void
  readonly onHeartbeat?: (
    heartbeat: RendererHeartbeat,
  ) => void
  readonly onHeartbeatError?: (error: unknown) => void
  readonly onHostStatus?: (
    status: WinUIWorkerHostStatus,
  ) => void
  readonly beforeDispose?: () => void
  readonly heartbeatIntervalDuration?: bigint
}

export function workerRuntimePlugin<
  State,
  Data extends WinUIWorkerRuntimeData<State>,
  Patch = never,
  Command = never,
  Event = never,
  Bindings extends WinUIAppBindingNamespace = never,
>(
  options: WorkerRuntimePluginOptions<
    State,
    Data,
    Patch,
    Command,
    Event,
    Bindings
  >,
): RunAppPlugin<Bindings> {
  if (
    typeof options !== 'object' ||
    options === null ||
    typeof options.runtime?.createRenderedHooks !== 'function' ||
    typeof options.load !== 'function'
  ) {
    throw new TypeError(
      'workerRuntimePlugin() requires a runtime and a load() callback.',
    )
  }

  let disposed = false

  return {
    name: 'worker-runtime',
    handlesHostReporting: true,
    async beforeStart() {
      await options.runtime.bridge.ready
    },
    onMount() {
      return {
        afterRender(context) {
          const dispatcherQueue = (
            context.window as unknown as {
              readonly dispatcherQueue?:
                WinUIWorkerRuntimeDispatcherQueue
            }
          ).dispatcherQueue
          if (!dispatcherQueue) {
            throw new TypeError(
              'workerRuntimePlugin() requires window.dispatcherQueue.',
            )
          }
          return options.runtime.createRenderedHooks({
            dispatcherQueue,
            renderer: context.renderer,
            renderHandle: context.renderHandle,
            fallback: options.fallback,
            beforeReload: options.beforeReload,
            load: (message) => options.load(message, context),
            onReload: options.onReload
              ? (version) => options.onReload?.(version, context)
              : undefined,
            onReloadError: options.onReloadError,
            onHeartbeat: options.onHeartbeat,
            onHeartbeatError: options.onHeartbeatError,
            onHostStatus: options.onHostStatus,
            beforeDispose: options.beforeDispose,
            heartbeatIntervalDuration:
              options.heartbeatIntervalDuration,
          })
        },
      }
    },
    onDiagnostics(diagnostics) {
      if (!disposed) {
        options.runtime.appCallbacks.onDiagnostics(diagnostics)
      }
    },
    onError(error) {
      if (!disposed) {
        options.runtime.appCallbacks.onError(error)
      }
    },
    onDispose() {
      if (disposed) {
        return
      }
      disposed = true
      options.runtime.dispose()
    },
  }
}

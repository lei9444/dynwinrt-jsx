import {
  type Child,
} from 'dynwinrt-jsx/core'
import {
  createWinUIControls,
} from 'dynwinrt-jsx/controls'
import {
  thickness,
} from 'dynwinrt-jsx/winui'
import type {
  RenderHandle,
} from 'dynwinrt-jsx/native'
import {
  createHotReloadController,
  type HotReloadController,
  type HotReloadDispatcherQueue,
  type HotReloadMessage,
} from 'dynwinrt-jsx/worker'
import * as WinUIRuntime from '@microsoft/dynwinrt'
import * as WinUIBindings from '#winapp/bindings'
import type {
  DashboardAppContext,
} from '../dashboard-shell'
import type { DashboardModel } from '../dashboard-model'
import type { DashboardWorkerParentPort } from './contracts'

interface NodeRequire {
  (id: string): unknown
  readonly cache: Record<string, unknown>
  resolve(id: string): string
}

interface DashboardAppModule {
  renderDashboardApp(context: DashboardAppContext): Child
}

export interface DashboardAppLoader {
  load(invalidate: boolean): DashboardAppModule
}

export interface DashboardHotReloadOptions {
  readonly enabled: boolean
  readonly dispatcherQueue: HotReloadDispatcherQueue
  readonly renderHandle: RenderHandle
  readonly context: DashboardAppContext
  readonly model: DashboardModel
  readonly parentPort: DashboardWorkerParentPort
  readonly loader: DashboardAppLoader
}

declare const require: NodeRequire

const FallbackUI = createWinUIControls(WinUIBindings, {
  runtime: WinUIRuntime,
})

export function createDashboardAppLoader(): DashboardAppLoader {
  const moduleId = '../dashboard-app.js'
  const modulePath = require.resolve(moduleId)

  return {
    load(invalidate) {
      if (invalidate) {
        delete require.cache[modulePath]
      }
      return require(moduleId) as DashboardAppModule
    },
  }
}

export function createDashboardErrorTree(error: unknown): Child {
  return (
    <FallbackUI.StackPanel padding={thickness(24)} spacing={12}>
      <FallbackUI.TextBlock
        text="Dashboard hot reload failed"
        fontSize={24}
        fontWeight={{ weight: 700 }}
      />
      <FallbackUI.TextBlock
        automationId="HotReloadError"
        text={error instanceof Error ? error.stack ?? error.message : String(error)}
        textWrapping={1}
      />
    </FallbackUI.StackPanel>
  )
}

export function createDashboardHotReload(
  options: DashboardHotReloadOptions,
): HotReloadController | undefined {
  if (!options.enabled) {
    return undefined
  }
  return createHotReloadController({
    port: options.parentPort,
    dispatcherQueue: options.dispatcherQueue,
    renderHandle: options.renderHandle,
    fallback: createDashboardErrorTree,
    beforeReload(message) {
      options.model.hotStatus.value =
        message.type === 'hot-build-error'
          ? 'build error'
          : 'reloading'
    },
    load(message: HotReloadMessage) {
      if (message.type === 'hot-build-error') {
        throw new Error(
          message.message ?? 'TypeScript build failed.',
        )
      }
      return options.loader
        .load(true)
        .renderDashboardApp(options.context)
    },
    onReload(version) {
      options.model.hotStatus.value = 'ready'
      options.model.hotVersion.value = version
      options.model.lastError.value = null
      options.model.diagnostics.value =
        options.context.renderer.diagnostics
      options.parentPort.postMessage({
        type: 'hot-reload',
        status: 'applied',
        version,
      })
    },
    onError(error, version) {
      options.model.hotStatus.value = 'error'
      options.model.hotVersion.value = version
      options.model.lastError.value =
        error instanceof Error
          ? error.stack ?? error.message
          : String(error)
      options.model.diagnostics.value =
        options.context.renderer.diagnostics
      options.parentPort.postMessage({
        type: 'hot-reload',
        status: 'error',
        version,
        message: options.model.lastError.value,
      })
    },
  })
}

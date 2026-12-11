import { createControls } from 'dynwinrt-jsx'
import { defineWinUIApp } from 'dynwinrt-jsx/native'
import { createWinUIWorkerRuntime } from 'dynwinrt-jsx/host'
import { enterRoApartment } from '@microsoft/dynwinrt'
import {
  Application,
} from '#winapp/bindings/microsoft/ui/xaml/Application'
import {
  CompositionTarget,
} from '#winapp/bindings/microsoft/ui/xaml/media/CompositionTarget'
import {
  DispatcherQueuePriority,
} from '#winapp/bindings/microsoft/ui/dispatching/DispatcherQueuePriority'
import {
  TextBlock,
} from '#winapp/bindings/microsoft/ui/xaml/controls/TextBlock'
import {
  Window,
} from '#winapp/bindings/microsoft/ui/xaml/Window'
import {
  createProjectedLifetimeScope,
  releaseProjected,
} from '#winapp/bindings/lifetime'
import type { BenchmarkOptions } from './app'

interface BenchmarkState {
  readonly version: 1
}

declare const process: {
  memoryUsage(): {
    readonly rss: number
    readonly heapUsed: number
  }
}

const moduleEnteredAt = Date.now()
const StartupBindings = {
  Application,
  Window,
  TextBlock,
  createProjectedLifetimeScope,
  releaseProjected,
}
const runtime = createWinUIWorkerRuntime<
  BenchmarkState,
  {
    readonly benchmarkOptions: BenchmarkOptions
  }
>({
  moduleId: './dist/app.js',
  validateState(value): value is BenchmarkState {
    return (
      typeof value === 'object' &&
      value !== null &&
      (value as { version?: unknown }).version === 1
    )
  },
})
const startupEpochMs =
  runtime.workerData.benchmarkOptions.startupEpochMs
const startupMilestones: Record<string, number> = {
  moduleEntered: moduleEnteredAt - startupEpochMs,
  runtimeCreated: Date.now() - startupEpochMs,
}
const markStartup = (name: string) => {
  startupMilestones[name] ??=
    Date.now() - startupEpochMs
}
const UI = createControls({ TextBlock })
const app = defineWinUIApp({
  bindings: StartupBindings,
  initializeRuntime() {
    markStartup('runtimeInitializeStarted')
    const apartment = enterRoApartment(0)
    markStartup('runtimeInitialized')
    return apartment
  },
  configureWindow({ window }) {
    markStartup('windowConfigureStarted')
    window.title = 'DynWinRT JSX Startup'
    window.appWindow.resize({
      width: 1000,
      height: 1000,
    })
    markStartup('windowConfigured')
  },
  mount({ window }) {
    markStartup('mountEntered')
    let stopRendering: (() => void) | undefined
    let reported = false
    const child = (
      <UI.TextBlock
        text="Blank dynwinrt-jsx startup benchmark"
        fontSize={14}
        onLoaded={() => {
          markStartup('rootLoaded')
          stopRendering =
            CompositionTarget.onRendering(() => {
              if (reported) {
                return
              }
              reported = true
              const firstFrameAt = Date.now()
              markStartup('firstFrame')
              stopRendering?.()
              stopRendering = undefined
              const queued =
                window.dispatcherQueue.tryEnqueue(
                  DispatcherQueuePriority.Low,
                  () => {
                    markStartup('idle')
                    const memory =
                      process.memoryUsage()
                    runtime.postMessage({
                      type: 'benchmark-result',
                      value: {
                        app:
                          'DynWinRTJsx.Startup',
                        moduleEnteredMs:
                          moduleEnteredAt -
                          startupEpochMs,
                        firstFrameMs:
                          firstFrameAt -
                          startupEpochMs,
                        interactiveMs:
                          Date.now() -
                          startupEpochMs,
                        rssMB:
                          memory.rss /
                          1_048_576,
                        jsHeapUsedMB:
                          memory.heapUsed /
                          1_048_576,
                        startupMilestones: {
                          ...startupMilestones,
                        },
                      },
                    })
                    window.close()
                  },
                )
              if (!queued) {
                throw new Error(
                  'Failed to queue startup idle marker.',
                )
              }
            })
        }}
      />
    )
    markStartup('jsxBuilt')
    return {
      child,
      afterRender() {
        markStartup('afterRender')
      },
      afterActivate() {
        markStartup('afterActivate')
      },
      disposeAfterRender() {
        stopRendering?.()
        stopRendering = undefined
      },
    }
  },
  onStage(stage) {
    markStartup(stage)
  },
  ...runtime.appCallbacks,
})
markStartup('appDefined')

void runtime.run(app)

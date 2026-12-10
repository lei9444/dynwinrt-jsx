import {
  assertRendererIdle,
} from './diagnostics'
import {
  assertRendererInspectionIdle,
} from './diagnostic-evidence'
import type {
  Renderer,
  RendererDiagnostics,
} from '../renderer/renderer'

export interface WinUIWorkerClosingArgs {
  cancel: boolean
}

export interface WinUIWorkerAppWindow {
  readonly id?: { readonly value: bigint }
  onClosing(
    callback: (
      sender: unknown,
      args: WinUIWorkerClosingArgs,
    ) => void,
  ): () => void
}

export interface WinUIWorkerWindow {
  onClosed(callback: () => void): () => void
  close(): void
  readonly dispatcherQueue?: {
    tryEnqueue(callback: () => void): boolean
  }
}

export interface WinUIWorkerApplicationCurrent {
  exit(): void
}

export interface WinUIWorkerApplication {
  readonly current: WinUIWorkerApplicationCurrent
}

export interface WinUIAsyncCloseOperation {
  then(
    onFulfilled: () => void,
    onRejected: (error: unknown) => void,
  ): unknown
}

export type WinUIWindowClosePhase =
  | 'Open'
  | 'AsyncClosing'
  | 'DrainingProjection'
  | 'Closing'
  | 'Closed'

export type WinUIWindowCloseState =
  | {
      readonly phase: 'Open'
    }
  | {
      readonly phase: 'AsyncClosing'
      readonly windowClosedDuringWait: boolean
    }
  | {
      readonly phase: 'DrainingProjection'
      readonly windowClosedDuringWait: boolean
    }
  | {
      readonly phase: 'Closing'
      readonly mode: 'final-close' | 'native-close'
      readonly teardownCompleted: boolean
      readonly windowClosedObserved: boolean
      readonly retryAttempted: boolean
      readonly retryQueued: boolean
    }
  | {
      readonly phase: 'Closed'
    }

type InternalWindowCloseState =
  | Exclude<WinUIWindowCloseState, { readonly phase: 'Closing' }>
  | {
      readonly phase: 'Closing'
      readonly mode: 'final-close' | 'native-close'
      readonly attemptId: number
      readonly teardownCompleted: boolean
      readonly windowClosedObserved: boolean
      readonly retryAttempted: boolean
      readonly retryQueued: boolean
    }

export const PENDING_ASYNC_SCOPE_ERROR_CODE =
  'DYNWINRT_SCOPE_PENDING_ASYNC'

export function isPendingCancelledProjectionError(
  error: unknown,
): boolean {
  if (
    typeof error === 'object' &&
    error !== null &&
    (error as { readonly code?: unknown }).code ===
      PENDING_ASYNC_SCOPE_ERROR_CODE
  ) {
    return true
  }
  // Defensive fallback for pre-0.1.0-preview.26 generated bindings that report
  // pending cancelled WinRT async operations without a structured error code.
  return (
    error instanceof Error &&
    /pending cancelled|cancelled WinRT async operation|disposeAsync\(\)/i.test(
      error.message,
    )
  )
}

export interface WinUIWindowLifecycleOptions {
  readonly application: WinUIWorkerApplication
  readonly applicationCurrent?:
    WinUIWorkerApplicationCurrent
  readonly releaseApplicationCurrent?: () => void
  readonly releaseAppWindow?: () => void
  readonly releaseWindow?: () => void
  readonly window: WinUIWorkerWindow
  readonly appWindow: WinUIWorkerAppWindow
  readonly renderer:
    Pick<Renderer, 'diagnostics'> &
    Partial<Pick<Renderer, 'inspector'>>
  readonly beforeClose?: () => void
  readonly beforeCloseAsync?: (
  ) => void | WinUIAsyncCloseOperation
  readonly disposeBeforeRender?: () => void
  readonly disposeRender: () => void
  readonly disposeAfterRender?: () => void
  readonly disposeProjection?: () => void
  readonly disposeProjectionAsync?: (
  ) => WinUIAsyncCloseOperation
  readonly hasPendingProjectionAsync?: () => boolean
  readonly shouldDeferProjectionError?: (
    error: unknown,
  ) => boolean
  readonly onDiagnostics?: (
    diagnostics: RendererDiagnostics,
  ) => void
  readonly onError: (error: unknown) => void
  readonly getRequestedExitCode: () => number
  readonly setExitCode: (value: number) => void
}

export interface WinUIWindowLifecycleController {
  readonly state: WinUIWindowCloseState
  readonly closed: boolean
  readonly closePending: boolean
  shutdownAfterCloseFailure(): void
}

function toPublicCloseState(
  current: InternalWindowCloseState,
): WinUIWindowCloseState {
  if (current.phase !== 'Closing') {
    return Object.freeze({ ...current })
  }
  return Object.freeze({
    phase: 'Closing',
    mode: current.mode,
    teardownCompleted: current.teardownCompleted,
    windowClosedObserved: current.windowClosedObserved,
    retryAttempted: current.retryAttempted,
    retryQueued: current.retryQueued,
  })
}

export function installWinUIWindowLifecycle(
  options: WinUIWindowLifecycleOptions,
): WinUIWindowLifecycleController {
  const applicationCurrent =
    options.applicationCurrent ?? options.application.current

  let state: InternalWindowCloseState = {
    phase: 'Open',
  }
  let closingSubscription: (() => void) | undefined
  let closeSubscription: (() => void) | undefined
  let finalCloseAttemptSeq = 0
  let diagnosticsReported = false
  let projectionDrainAttempted = false
  let priorFailureRecorded = false

  const transition = (next: InternalWindowCloseState) => {
    state = next
  }

  const reportClosedCleanupError = (error: unknown) => {
    options.setExitCode(1)
    options.onError(error)
  }

  const completeWindowClosed = () => {
    if (state.phase === 'Closed') {
      return
    }
    transition({ phase: 'Closed' })
    const unsubscribe = closeSubscription
    closeSubscription = undefined
    let firstError: unknown
    try {
      unsubscribe?.()
    }
    catch (error) {
      firstError ??= error
    }
    try {
      options.releaseAppWindow?.()
    }
    catch (error) {
      firstError ??= error
    }
    try {
      options.releaseWindow?.()
    }
    catch (error) {
      firstError ??= error
    }
    try {
      applicationCurrent.exit()
    }
    catch (error) {
      firstError ??= error
    }
    try {
      options.releaseApplicationCurrent?.()
    }
    catch (error) {
      firstError ??= error
    }
    if (firstError !== undefined) {
      throw firstError
    }
  }

  const performSynchronousTeardown = (
    cancel?: () => void,
    unsubscribeClosing = true,
  ): 'completed' | 'deferred' | 'failed' => {
    let firstError: unknown
    const attempt = (action: (() => void) | undefined) => {
      if (!action) {
        return true
      }
      try {
        action()
        return true
      }
      catch (error) {
        firstError ??= error
        return false
      }
    }

    attempt(options.beforeClose)
    attempt(options.disposeBeforeRender)
    attempt(options.disposeRender)
    attempt(options.disposeAfterRender)

    const diagnostics = options.renderer.diagnostics
    attempt(() => {
      assertRendererIdle(diagnostics)
    })
    attempt(() => {
      if (options.renderer.inspector) {
        assertRendererInspectionIdle(
          options.renderer.inspector.snapshot(),
          'Renderer disposal',
        )
      }
    })
    if (!diagnosticsReported) {
      if (
        attempt(() => {
          options.onDiagnostics?.(diagnostics)
        })
      ) {
        diagnosticsReported = true
      }
    }

    const preProjectionError = firstError
    const canDeferProjection =
      cancel !== undefined &&
      options.disposeProjectionAsync !== undefined &&
      !projectionDrainAttempted

    let projectionError: unknown
    let pendingAsyncDetected = false
    if (
      canDeferProjection &&
      options.hasPendingProjectionAsync !== undefined
    ) {
      try {
        pendingAsyncDetected =
          options.hasPendingProjectionAsync() === true
      }
      catch (error) {
        projectionError = error
        firstError ??= error
      }
    }

    if (pendingAsyncDetected) {
      cancel!()
      if (preProjectionError !== undefined) {
        priorFailureRecorded = true
        options.setExitCode(1)
        options.onError(preProjectionError)
      }
      return 'deferred'
    }

    if (projectionError === undefined) {
      try {
        options.disposeProjection?.()
      }
      catch (error) {
        const shouldDefer =
          options.shouldDeferProjectionError
            ? options.shouldDeferProjectionError(error)
            : isPendingCancelledProjectionError(error)
        if (canDeferProjection && shouldDefer) {
          cancel!()
          if (preProjectionError !== undefined) {
            priorFailureRecorded = true
            options.setExitCode(1)
            options.onError(preProjectionError)
          }
          return 'deferred'
        }
        projectionError = error
        firstError ??= error
      }
    }

    if (projectionError === undefined) {
      if (unsubscribeClosing) {
        if (attempt(closingSubscription)) {
          closingSubscription = undefined
        }
      }
    }
    else {
      cancel?.()
    }

    if (preProjectionError !== undefined) {
      priorFailureRecorded = true
    }
    if (firstError !== undefined) {
      options.setExitCode(1)
      options.onError(firstError)
    }
    if (
      projectionError !== undefined &&
      projectionError !== firstError
    ) {
      options.onError(projectionError)
    }
    if (firstError === undefined) {
      options.setExitCode(
        priorFailureRecorded
          ? 1
          : options.getRequestedExitCode(),
      )
    }
    return projectionError === undefined
      ? 'completed'
      : 'failed'
  }

  const enterNativeClosing = (
    teardownCompleted: boolean,
  ) => {
    transition({
      phase: 'Closing',
      mode: 'native-close',
      attemptId: 0,
      teardownCompleted,
      windowClosedObserved: true,
      retryAttempted: false,
      retryQueued: false,
    })
  }

  const runClosedTeardown = () => {
    if (state.phase === 'Closed') {
      return
    }
    if (state.phase !== 'Closing') {
      enterNativeClosing(false)
    }
    if (state.phase !== 'Closing' || state.retryQueued) {
      return
    }
    try {
      if (!state.teardownCompleted) {
        if (
          performSynchronousTeardown(
            undefined,
            false,
          ) === 'completed'
        ) {
          transition({
            ...state,
            teardownCompleted: true,
          })
        }
        else {
          if (state.retryAttempted) {
            return
          }
          transition({
            ...state,
            retryAttempted: true,
          })
          let retryRan = false
          const retry = () => {
            retryRan = true
            if (state.phase === 'Closing') {
              transition({
                ...state,
                retryQueued: false,
              })
            }
            runClosedTeardown()
          }
          if (options.window.dispatcherQueue) {
            let queued = false
            try {
              queued =
                options.window.dispatcherQueue.tryEnqueue(retry)
            }
            catch (error) {
              reportClosedCleanupError(error)
              if (!retryRan) {
                retry()
              }
              return
            }
            if (queued) {
              if (!retryRan && state.phase === 'Closing') {
                transition({
                  ...state,
                  retryQueued: true,
                })
              }
            }
            else {
              reportClosedCleanupError(new Error(
                'The Window.Closed teardown retry could not be queued.',
              ))
              if (!retryRan) {
                retry()
              }
            }
          }
          else {
            retry()
          }
          return
        }
      }

      if (
        state.phase === 'Closing' &&
        state.mode === 'native-close'
      ) {
        if (closingSubscription) {
          try {
            closingSubscription()
            closingSubscription = undefined
          }
          catch (error) {
            reportClosedCleanupError(error)
          }
        }
        completeWindowClosed()
      }
    }
    catch (error) {
      reportClosedCleanupError(error)
    }
  }

  const failAsyncClose = (error: unknown) => {
    priorFailureRecorded = true
    options.setExitCode(1)
    options.onError(error)

    if (
      state.phase === 'Closed' ||
      (state.phase === 'Closing' &&
        state.mode === 'native-close')
    ) {
      return
    }
    if (
      (state.phase === 'AsyncClosing' ||
        state.phase === 'DrainingProjection') &&
      state.windowClosedDuringWait
    ) {
      enterNativeClosing(false)
      runClosedTeardown()
      return
    }
    transition({
      phase: 'Open',
    })
  }

  const closeAfterAsyncStep = () => {
    if (state.phase === 'Closed') {
      return
    }
    if (
      (state.phase === 'AsyncClosing' ||
        state.phase === 'DrainingProjection') &&
      state.windowClosedDuringWait
    ) {
      enterNativeClosing(false)
      runClosedTeardown()
      return
    }

    try {
      if (closingSubscription) {
        closingSubscription()
        closingSubscription =
          options.appWindow.onClosing(onClosing)
      }

      const attemptId = (finalCloseAttemptSeq += 1)
      transition({
        phase: 'Closing',
        mode: 'final-close',
        attemptId,
        teardownCompleted: false,
        windowClosedObserved: false,
        retryAttempted: false,
        retryQueued: false,
      })

      let closeError: unknown
      try {
        options.window.close()
      }
      catch (error) {
        closeError = error
      }

      // If onClosing transitioned out of this final-close attempt (e.g. into
      // DrainingProjection, or into Open via a synchronous drain failure),
      // avoid emitting a spurious "without raising Window.Closed" error.
      if (
        state.phase !== 'Closing' ||
        state.mode !== 'final-close' ||
        state.attemptId !== attemptId
      ) {
        if (closeError !== undefined) {
          priorFailureRecorded = true
          options.setExitCode(1)
          options.onError(closeError)
        }
        return
      }

      if (!state.windowClosedObserved) {
        failAsyncClose(
          closeError ??
            new Error(
              'The final Window.close() call returned without raising Window.Closed.',
            ),
        )
        return
      }

      let unsubscribeError: unknown
      if (closingSubscription) {
        try {
          closingSubscription()
          closingSubscription = undefined
        }
        catch (error) {
          unsubscribeError = error
        }
      }

      transition({
        ...state,
        mode: 'native-close',
      })
      runClosedTeardown()

      if (
        closeError !== undefined &&
        unsubscribeError !== undefined
      ) {
        failAsyncClose(new AggregateError(
          [closeError, unsubscribeError],
          'Window close and Closing unsubscribe failed.',
        ))
      }
      else if (closeError !== undefined) {
        failAsyncClose(closeError)
      }
      else if (unsubscribeError !== undefined) {
        failAsyncClose(unsubscribeError)
      }
    }
    catch (error) {
      failAsyncClose(error)
    }
  }

  const enqueueFinalClose = () => {
    if (state.phase === 'Closed') {
      return
    }
    if (
      (state.phase === 'AsyncClosing' ||
        state.phase === 'DrainingProjection') &&
      state.windowClosedDuringWait
    ) {
      enterNativeClosing(false)
      runClosedTeardown()
      return
    }

    let queued = false
    try {
      queued =
        options.window.dispatcherQueue?.tryEnqueue(
          closeAfterAsyncStep,
        ) ?? false
    }
    catch (error) {
      failAsyncClose(error)
      return
    }
    if (options.window.dispatcherQueue && !queued) {
      failAsyncClose(
        new Error(
          'The async close continuation could not be queued.',
        ),
      )
      return
    }
    if (!options.window.dispatcherQueue) {
      closeAfterAsyncStep()
    }
  }

  const startProjectionAsyncDrain = () => {
    if (
      state.phase === 'DrainingProjection' ||
      state.phase === 'Closed' ||
      !options.disposeProjectionAsync
    ) {
      return
    }
    projectionDrainAttempted = true
    transition({
      phase: 'DrainingProjection',
      windowClosedDuringWait: false,
    })
    try {
      const result = options.disposeProjectionAsync()
      void result.then(enqueueFinalClose, failAsyncClose)
    }
    catch (error) {
      failAsyncClose(error)
    }
  }

  const onClosing = (
    _sender: unknown,
    args: WinUIWorkerClosingArgs,
  ) => {
    switch (state.phase) {
      case 'Closed':
        return

      case 'Closing': {
        if (state.mode !== 'final-close') {
          return
        }
        if (args.cancel) {
          return
        }
        const outcome = performSynchronousTeardown(
          () => {
            args.cancel = true
          },
          false,
        )
        if (outcome === 'completed') {
          if (state.phase === 'Closing') {
            transition({
              ...state,
              teardownCompleted: true,
            })
          }
        }
        else if (outcome === 'deferred') {
          startProjectionAsyncDrain()
        }
        return
      }

      case 'AsyncClosing':
      case 'DrainingProjection': {
        if (args.cancel) {
          return
        }
        args.cancel = true
        return
      }

      case 'Open': {
        if (args.cancel) {
          return
        }
        if (options.beforeCloseAsync) {
          args.cancel = true
          transition({
            phase: 'AsyncClosing',
            windowClosedDuringWait: false,
          })
          try {
            const result = options.beforeCloseAsync()
            if (result) {
              void result.then(
                enqueueFinalClose,
                failAsyncClose,
              )
            }
            else {
              enqueueFinalClose()
            }
          }
          catch (error) {
            failAsyncClose(error)
          }
          return
        }

        const outcome = performSynchronousTeardown(() => {
          args.cancel = true
        })
        if (outcome === 'completed') {
          transition({
            phase: 'Closing',
            mode: 'native-close',
            attemptId: 0,
            teardownCompleted: true,
            windowClosedObserved: false,
            retryAttempted: false,
            retryQueued: false,
          })
        }
        else if (outcome === 'deferred') {
          startProjectionAsyncDrain()
        }
        return
      }
    }
  }

  closingSubscription = options.appWindow.onClosing(onClosing)

  closeSubscription = options.window.onClosed(() => {
    switch (state.phase) {
      case 'Closed':
        return

      case 'AsyncClosing':
      case 'DrainingProjection':
        transition({
          ...state,
          windowClosedDuringWait: true,
        })
        return

      case 'Closing':
        transition({
          ...state,
          windowClosedObserved: true,
        })
        runClosedTeardown()
        return

      case 'Open':
        enterNativeClosing(false)
        runClosedTeardown()
        return
    }
  })

  return {
    get state() {
      return toPublicCloseState(state)
    },
    get closed() {
      return state.phase === 'Closed'
    },
    get closePending() {
      return (
        state.phase === 'AsyncClosing' ||
        state.phase === 'DrainingProjection' ||
        (state.phase === 'Closing' &&
          (state.mode === 'final-close' || state.retryQueued))
      )
    },
    shutdownAfterCloseFailure() {
      if (state.phase === 'Closed') {
        return
      }
      if (closingSubscription) {
        try {
          closingSubscription()
          closingSubscription = undefined
        }
        catch (error) {
          reportClosedCleanupError(error)
        }
      }
      if (state.phase === 'Closing') {
        transition({
          ...state,
          mode: 'native-close',
          windowClosedObserved: true,
        })
      }
      else {
        enterNativeClosing(false)
      }
      runClosedTeardown()
    },
  }
}

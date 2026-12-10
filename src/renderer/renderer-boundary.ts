import {
  createScope,
  effect,
  runInScope,
  setReactiveScopeInspection,
  setScopeErrorHandler,
  type ReactiveScope,
} from '../core/reactive'
import {
  RecordState,
  type MountedRecord,
} from './renderer-lifecycle'
import type { RendererErrorContext } from './renderer'
import type {
  Child,
  ErrorBoundaryNode,
} from '../core/vnode'

export interface RendererBoundaryHost {
  mount(
    child: Child,
    onNodesChanged: (nodes: readonly unknown[]) => void,
    parentScope: ReactiveScope,
  ): MountedRecord
  mountOwned(
    read: () => Child,
    onNodesChanged: (nodes: readonly unknown[]) => void,
    parentScope: ReactiveScope,
  ): MountedRecord
  mountEmpty(
    onNodesChanged: (nodes: readonly unknown[]) => void,
  ): MountedRecord
  handleError(
    error: unknown,
    context: RendererErrorContext,
    scope: ReactiveScope,
  ): void
}

const validErrorPhases = new Set<RendererErrorContext['phase']>([
  'create',
  'property',
  'event',
  'children',
  'component',
  'render',
  'portal',
  'items-repeater',
  'reactive',
])

export class RendererBoundaryService {
  constructor(
    private readonly host: RendererBoundaryHost,
  ) {}

  mount(
    boundary: ErrorBoundaryNode,
    onNodesChanged: (nodes: readonly unknown[]) => void,
    parentScope: ReactiveScope,
  ): MountedRecord {
    const scope = createScope(parentScope)
    setReactiveScopeInspection(scope, {
      kind: 'boundary',
      label: 'ErrorBoundary',
    })
    let current: MountedRecord | undefined
    let disposed = false
    let mountingPrimary = false
    let transitioning = false
    let showingFallback = false
    let pendingError:
      | {
          error: unknown
          context: RendererErrorContext
        }
      | undefined

    const record = new RecordState(
      onNodesChanged,
      () => {
        disposed = true
        transitioning = true
        let firstError: unknown
        try {
          setScopeErrorHandler(scope, undefined)
          try {
            current?.dispose()
            current = undefined
          }
          catch (error) {
            firstError = error
          }
          try {
            scope.dispose()
          }
          catch (error) {
            firstError ??= error
          }
        }
        finally {
          transitioning = false
        }
        if (firstError !== undefined) {
          throw firstError
        }
      },
    )

    const normalizeContext = (
      context: unknown,
    ): RendererErrorContext => {
      if (
        typeof context === 'object' &&
        context !== null &&
        'phase' in context &&
        typeof (context as { phase?: unknown }).phase ===
          'string' &&
        validErrorPhases.has(
          (context as { phase: RendererErrorContext['phase'] })
            .phase,
        )
      ) {
        return context as RendererErrorContext
      }

      return { phase: 'reactive' }
    }

    const mountFallback = (
      error: unknown,
      context: RendererErrorContext,
    ) => {
      if (showingFallback) {
        this.host.handleError(
          error,
          context,
          parentScope,
        )
        return
      }
      showingFallback = true
      transitioning = true
      try {
        current = this.host.mountOwned(
          () => boundary.fallback(error, context),
          (nodes) => record.setNodes(nodes),
          scope,
        )
      }
      catch (fallbackError) {
        current = this.host.mountEmpty(
          (nodes) => record.setNodes(nodes),
        )
        this.host.handleError(
          fallbackError,
          { phase: 'component' },
          parentScope,
        )
      }
      finally {
        transitioning = false
      }
    }

    const takePendingError = () => {
      const captured:
        | {
            error: unknown
            context: RendererErrorContext
          }
        | undefined = pendingError
      pendingError = undefined
      return captured
    }

    const mountPrimary = () => {
      transitioning = true
      try {
        const previous = current
        current = undefined
        showingFallback = false
        pendingError = undefined
        previous?.dispose()
      }
      finally {
        transitioning = false
      }

      let candidate: MountedRecord
      mountingPrimary = true
      try {
        candidate = this.host.mount(
          boundary.children,
          (nodes) => record.setNodes(nodes),
          scope,
        )
      }
      catch (error) {
        pendingError = undefined
        throw error
      }
      finally {
        mountingPrimary = false
      }

      const captured = takePendingError()
      if (captured) {
        transitioning = true
        try {
          candidate.dispose()
        }
        finally {
          transitioning = false
        }
        mountFallback(captured.error, captured.context)
      }
      else {
        current = candidate
      }
    }

    setScopeErrorHandler(scope, (error, rawContext) => {
      if (disposed || transitioning || showingFallback) {
        return false
      }

      const captured = {
        error,
        context: normalizeContext(rawContext),
      }

      if (mountingPrimary) {
        pendingError = captured
        return true
      }

      transitioning = true
      try {
        const previous = current
        current = undefined
        previous?.dispose()
      }
      finally {
        transitioning = false
      }
      mountFallback(captured.error, captured.context)
      return true
    })

    mountPrimary()

    if (boundary.readReset) {
      let initialized = false
      let previous: unknown
      runInScope(scope, () => {
        effect(() => {
          const next = boundary.readReset?.()
          if (
            initialized &&
            showingFallback &&
            !Object.is(previous, next)
          ) {
            mountPrimary()
          }
          previous = next
          initialized = true
        })
      })
    }

    return record
  }
}

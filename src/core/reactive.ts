import {
  IntrusiveConsumerQueue,
  type IntrusiveQueueItem,
} from './observer-queue'

export type Cleanup = () => void

export interface SubscribeOptions {
  immediate?: boolean
}

export interface EffectOptions {
  onError?: (error: unknown) => void
}

export interface ReadonlySignal<T> {
  readonly __dynwinrtSignal: true
  readonly value: T
  peek(): T
  subscribe(listener: (value: T, previous: T) => void, options?: SubscribeOptions): Cleanup
}

export interface Signal<T> extends ReadonlySignal<T> {
  value: T
  set(value: T | ((previous: T) => T)): T
  update(updater: (previous: T) => T): T
}

export type MaybeSignal<T> = T | ReadonlySignal<T>

const enum NodeState {
  CLEAN = 0,
  CHECK = 1,
  DIRTY = 2,
}

const MAX_CONSUMER_RUNS_PER_FLUSH = 1_000

class CycleError extends Error {
  constructor() {
    super('Cycle detected in computed signal.')
    this.name = 'CycleError'
  }
}

const emptyDependencies: readonly ReactiveDependency[] = []

interface ReactiveDependency {
  readonly inspectionId: number
  readonly inspectionListenerCount: number
  version: number
  observer0: ReactiveObserver | undefined
  observers: Set<ReactiveObserver> | undefined
  readonly producer: ReactiveObserver | undefined
  onConsumerRemoved?(): void
}

interface ReactiveObserver {
  readonly observerInspectionId: number
  readonly kind: ObserverKind
  readonly inspectionScope: ScopeImpl | null
  readonly inspectionDisposed: boolean
  readonly inspectionRunning: boolean
  readonly inspectionScheduled: boolean
  readonly inspectionHasCleanup: boolean
  readonly inspectionOutput: ReactiveDependency | undefined
  getInspectionDependencies(): Iterable<ReactiveDependency>
  track(dependency: ReactiveDependency): void
  markDirty(source: ReactiveDependency): void
  markCheck(source: ReactiveDependency): void
}

interface PendingConsumer extends IntrusiveQueueItem {
  flushEpoch: number
  flushRuns: number
  flush(): void
  reportError(error: unknown): boolean
}

type ObserverKind = 'computed' | 'effect'
type ScopeErrorHandler = (
  error: unknown,
  context?: unknown,
) => boolean
type MountCallback = () => void | Cleanup

export interface ReactiveScopeInspectionMetadata {
  readonly kind: string
  readonly label?: string
}

export interface ReactiveScopeInspection {
  readonly id: number
  readonly parentId?: number
  readonly kind: string
  readonly label?: string
  readonly disposed: boolean
  readonly childIds: readonly number[]
  readonly observerIds: readonly number[]
  readonly dependencyIds: readonly number[]
  readonly cleanupCount: number
  readonly pendingMountCount: number
  readonly handlesErrors: boolean
}

export interface ReactiveObserverInspection {
  readonly id: number
  readonly scopeId?: number
  readonly kind: ObserverKind
  readonly dependencyIds: readonly number[]
  readonly outputDependencyId?: number
  readonly running: boolean
  readonly scheduled: boolean
  readonly hasCleanup: boolean
}

export interface ReactiveDependencyInspection {
  readonly id: number
  readonly producerObserverId?: number
  readonly observerIds: readonly number[]
  readonly listenerCount: number
}

export interface ReactiveGraphInspection {
  readonly rootScopeIds: readonly number[]
  readonly scopes: readonly ReactiveScopeInspection[]
  readonly observers: readonly ReactiveObserverInspection[]
  readonly dependencies: readonly ReactiveDependencyInspection[]
}

let nextScopeInspectionId = 1
let nextObserverInspectionId = 1
let nextDependencyInspectionId = 1

class ScopeImpl {
  readonly inspectionId = nextScopeInspectionId++
  readonly depth: number
  children: Set<ScopeImpl> | undefined
  beforeCleanups: Set<Cleanup> | undefined
  cleanups: Set<Cleanup> | undefined
  values: Map<symbol, unknown> | undefined
  mounts: MountCallback[] | undefined
  observers: Set<ReactiveObserver> | undefined
  subscribedDependencies:
    Map<ReactiveDependency, number> | undefined
  inspectionKind = 'scope'
  inspectionLabel: string | undefined
  errorHandler: ScopeErrorHandler | undefined
  mountsFlushed = false
  beforeCleanupsFlushed = false
  disposed = false

  constructor(readonly parent: ScopeImpl | null) {
    const parentDepth = parent ? parent.depth + 1 : 0
    const activeEffect = activeEffects[activeEffects.length - 1]
    this.depth = activeEffect
      ? Math.max(parentDepth, activeEffect.depth + 1)
      : parentDepth
    parent?.addChild(this)
  }

  addChild(child: ScopeImpl): void {
    ;(this.children ??= new Set()).add(child)
  }

  removeChild(child: ScopeImpl): void {
    this.children?.delete(child)
    if (this.children?.size === 0) {
      this.children = undefined
    }
  }

  addObserver(observer: ReactiveObserver): void {
    ;(this.observers ??= new Set()).add(observer)
  }

  removeObserver(observer: ReactiveObserver): void {
    this.observers?.delete(observer)
    if (this.observers?.size === 0) {
      this.observers = undefined
    }
  }

  add(cleanup: Cleanup): Cleanup {
    if (this.disposed) {
      cleanup()
      return () => {}
    }

    let active = true
    const dispose = () => {
      if (!active) {
        return
      }

      active = false
      this.cleanups?.delete(dispose)
      if (this.cleanups?.size === 0) {
        this.cleanups = undefined
      }
      cleanup()
    }

    ;(this.cleanups ??= new Set()).add(dispose)
    return dispose
  }

  addBeforeCleanup(cleanup: Cleanup): Cleanup {
    if (this.disposed || this.beforeCleanupsFlushed) {
      cleanup()
      return () => {}
    }

    let active = true
    const dispose = () => {
      if (!active) {
        return
      }

      active = false
      this.beforeCleanups?.delete(dispose)
      if (this.beforeCleanups?.size === 0) {
        this.beforeCleanups = undefined
      }
      cleanup()
    }

    ;(this.beforeCleanups ??= new Set()).add(dispose)
    return dispose
  }

  flushBeforeCleanups(): void {
    if (this.beforeCleanupsFlushed) {
      return
    }

    this.beforeCleanupsFlushed = true
    const callbacks = [...(this.beforeCleanups ?? [])].reverse()
    this.beforeCleanups = undefined
    let firstError: unknown
    for (const cleanup of callbacks) {
      try {
        untrack(cleanup)
      } catch (error) {
        firstError ??= error
      }
    }
    if (firstError !== undefined) {
      throw firstError
    }
  }

  addMount(callback: MountCallback): void {
    if (this.disposed) {
      return
    }

    if (this.mountsFlushed) {
      const previousScope = currentScope
      currentScope = this
      try {
        const cleanup = callback()
        if (typeof cleanup === 'function') {
          this.add(cleanup)
        }
      } finally {
        currentScope = previousScope
      }
      return
    }

    ;(this.mounts ??= []).push(callback)
  }

  addSubscribedDependency(
    dependency: ReactiveDependency,
  ): void {
    const dependencies =
      this.subscribedDependencies ??= new Map()
    dependencies.set(
      dependency,
      (dependencies.get(dependency) ?? 0) + 1,
    )
  }

  removeSubscribedDependency(
    dependency: ReactiveDependency,
  ): void {
    const count =
      this.subscribedDependencies?.get(dependency) ?? 0
    if (count <= 1) {
      this.subscribedDependencies?.delete(dependency)
      if (this.subscribedDependencies?.size === 0) {
        this.subscribedDependencies = undefined
      }
      return
    }
    this.subscribedDependencies?.set(
      dependency,
      count - 1,
    )
  }

  flushMounts(): void {
    if (this.disposed || this.mountsFlushed) {
      return
    }

    this.mountsFlushed = true
    const callbacks = this.mounts ?? []
    this.mounts = undefined
    const previousScope = currentScope
    for (const callback of callbacks) {
      if (this.disposed) {
        break
      }
      currentScope = this
      try {
        const cleanup = callback()
        if (typeof cleanup === 'function') {
          this.add(cleanup)
        }
      } catch (error) {
        if (!reportScopeError(this, error)) {
          throw error
        }
      } finally {
        currentScope = previousScope
      }
    }
  }

  dispose(): void {
    if (this.disposed) {
      return
    }

    this.disposed = true

    let firstError: unknown

    try {
      this.flushBeforeCleanups()
    } catch (error) {
      firstError = error
    }

    for (const child of [...(this.children ?? [])]) {
      try {
        child.dispose()
      } catch (error) {
        firstError ??= error
      }
    }
    this.children = undefined
    this.mounts = undefined

    for (
      const cleanup of
        [...(this.cleanups ?? [])].reverse()
    ) {
      try {
        cleanup()
      } catch (error) {
        firstError ??= error
      }
    }
    this.cleanups = undefined
    this.observers = undefined
    this.subscribedDependencies = undefined
    this.values = undefined
    this.parent?.removeChild(this)

    if (firstError !== undefined && !reportScopeError(this.parent, firstError)) {
      throw firstError
    }
  }
}

export interface ReactiveScope {
  readonly disposed: boolean
  dispose(): void
}

let currentScope: ScopeImpl | null = null
let currentTracker: ReactiveObserver | null = null
const activeEffects: EffectNode[] = []
let globalEpoch = 0
let batchDepth = 0
let notificationDepth = 0
let flushing = false
let currentFlushEpoch = 0
const pendingConsumers = new IntrusiveConsumerQueue<PendingConsumer>()
const pendingAfterFlush: Array<() => void> = []

function computeConsumerDepth(scope: ScopeImpl | null): number {
  const scopeDepth = scope ? scope.depth : 0
  const parentEffect = activeEffects[activeEffects.length - 1]
  return parentEffect
    ? Math.max(scopeDepth, parentEffect.depth + 1)
    : scopeDepth
}

function addDependencyObserver(
  dependency: ReactiveDependency,
  observer: ReactiveObserver,
): void {
  if (dependency.observers !== undefined) {
    dependency.observers.add(observer)
    return
  }
  if (
    dependency.observer0 === undefined ||
    dependency.observer0 === observer
  ) {
    dependency.observer0 = observer
    return
  }
  const set = new Set<ReactiveObserver>()
  set.add(dependency.observer0)
  set.add(observer)
  dependency.observer0 = undefined
  dependency.observers = set
}

function removeDependencyObserver(
  dependency: ReactiveDependency,
  observer: ReactiveObserver,
): void {
  if (dependency.observers !== undefined) {
    if (!dependency.observers.delete(observer)) {
      return
    }
    if (dependency.observers.size === 0) {
      dependency.observers = undefined
      dependency.onConsumerRemoved?.()
    }
    return
  }
  if (dependency.observer0 !== observer) {
    return
  }
  dependency.observer0 = undefined
  dependency.onConsumerRemoved?.()
}

class EffectNode implements ReactiveObserver, PendingConsumer {
  readonly observerInspectionId = nextObserverInspectionId++
  readonly kind = 'effect' as const
  readonly depth: number
  readonly inspectionOutput = undefined
  queueIndex = -1
  queueOrder = 0
  flushEpoch = 0
  flushRuns = 0

  private dep0: ReactiveDependency | undefined
  private dep0Version = 0
  private dep0RunId = 0
  private staleDep0: ReactiveDependency | undefined
  private extraDeps: Map<ReactiveDependency, number> | undefined
  private prevExtraDeps:
    Map<ReactiveDependency, number> | undefined
  private spareDeps: Map<ReactiveDependency, number> | undefined
  private runId = 0

  cleanup: Cleanup | undefined
  state: NodeState = NodeState.DIRTY
  disposed = false
  running = false

  constructor(
    private readonly callback: () => void | Cleanup,
    readonly scope: ScopeImpl | null,
    private readonly onError?: (error: unknown) => void,
  ) {
    this.depth = computeConsumerDepth(scope)
    scope?.addObserver(this)
  }

  get inspectionScope(): ScopeImpl | null {
    return this.scope
  }

  get inspectionDisposed(): boolean {
    return this.disposed
  }

  get inspectionRunning(): boolean {
    return this.running
  }

  get inspectionScheduled(): boolean {
    return this.queueIndex !== -1
  }

  get inspectionHasCleanup(): boolean {
    return this.cleanup !== undefined
  }

  getInspectionDependencies(): Iterable<ReactiveDependency> {
    const activeDep0 =
      this.dep0 !== undefined &&
      (!this.running || this.dep0RunId === this.runId)
        ? this.dep0
        : undefined
    if (activeDep0 === undefined) {
      return this.extraDeps
        ? this.extraDeps.keys()
        : emptyDependencies
    }
    if (this.extraDeps === undefined || this.extraDeps.size === 0) {
      return [activeDep0]
    }
    return [activeDep0, ...this.extraDeps.keys()]
  }

  private hasTrackedInCurrentRun(
    source: ReactiveDependency,
  ): boolean {
    return (
      (this.dep0 === source && this.dep0RunId === this.runId) ||
      (this.extraDeps !== undefined && this.extraDeps.has(source))
    )
  }

  track(dependency: ReactiveDependency): void {
    if (this.disposed) {
      return
    }
    if (this.dep0 === dependency) {
      this.dep0Version = dependency.version
      this.dep0RunId = this.runId
      return
    }
    if (this.dep0 === undefined) {
      this.dep0 = dependency
      this.dep0Version = dependency.version
      this.dep0RunId = this.runId
      if (!this.prevExtraDeps?.has(dependency)) {
        addDependencyObserver(dependency, this)
      }
      return
    }
    if (this.dep0RunId !== this.runId) {
      this.staleDep0 = this.dep0
      this.dep0 = dependency
      this.dep0Version = dependency.version
      this.dep0RunId = this.runId
      if (!this.prevExtraDeps?.has(dependency)) {
        addDependencyObserver(dependency, this)
      }
      return
    }
    let extra = this.extraDeps
    if (extra === undefined) {
      extra = new Map()
      this.extraDeps = extra
    }
    if (extra.has(dependency)) {
      extra.set(dependency, dependency.version)
      return
    }
    extra.set(dependency, dependency.version)
    if (this.staleDep0 === dependency) {
      this.staleDep0 = undefined
    }
    else if (!this.prevExtraDeps?.has(dependency)) {
      addDependencyObserver(dependency, this)
    }
  }

  markDirty(source: ReactiveDependency): void {
    if (this.disposed) {
      return
    }
    if (this.running && !this.hasTrackedInCurrentRun(source)) {
      return
    }
    this.state = NodeState.DIRTY
    pendingConsumers.add(this)
    flushIfReady()
  }

  markCheck(source: ReactiveDependency): void {
    if (this.disposed) {
      return
    }
    if (this.running && !this.hasTrackedInCurrentRun(source)) {
      return
    }
    if (this.state === NodeState.CLEAN) {
      this.state = NodeState.CHECK
    }
    pendingConsumers.add(this)
    flushIfReady()
  }

  flush(): void {
    if (this.disposed || this.state === NodeState.CLEAN) {
      return
    }

    if (this.state === NodeState.CHECK) {
      if (!this.hasChangedDependencies()) {
        if (!this.disposed) {
          this.state = NodeState.CLEAN
        }
        return
      }
      if (this.disposed) {
        return
      }
    }

    this.run()
  }

  run(): void {
    if (this.disposed) {
      return
    }

    const previousCleanup = this.cleanup
    this.cleanup = undefined
    if (previousCleanup) {
      try {
        previousCleanup()
      } catch (error) {
        if (!this.reportError(error)) {
          throw error
        }
      }
    }

    if (this.disposed) {
      return
    }

    this.runId += 1
    this.staleDep0 = undefined
    if (this.extraDeps !== undefined) {
      this.prevExtraDeps = this.extraDeps
      this.extraDeps = this.spareDeps
      this.spareDeps = undefined
    }
    this.state = NodeState.CLEAN
    if (this.queueIndex !== -1) {
      pendingConsumers.delete(this)
    }
    this.running = true

    const previousTracker = currentTracker
    const previousScope = currentScope
    currentTracker = this
    currentScope = this.scope
    activeEffects.push(this)

    try {
      const cleanup = this.callback()
      if (typeof cleanup === 'function') {
        if (this.disposed) {
          cleanup()
        } else {
          this.cleanup = cleanup
        }
      }
    } catch (error) {
      if (!this.reportError(error)) {
        throw error
      }
    } finally {
      activeEffects.pop()
      currentTracker = previousTracker
      currentScope = previousScope
      this.running = false

      if (this.dep0 !== undefined && this.dep0RunId !== this.runId) {
        const dropped = this.dep0
        this.dep0 = undefined
        this.dep0RunId = 0
        removeDependencyObserver(dropped, this)
      }
      if (this.staleDep0 !== undefined) {
        const stale = this.staleDep0
        this.staleDep0 = undefined
        if (stale !== this.dep0 && !this.extraDeps?.has(stale)) {
          removeDependencyObserver(stale, this)
        }
      }
      const prevExtra = this.prevExtraDeps
      if (prevExtra !== undefined) {
        this.prevExtraDeps = undefined
        for (const dependency of prevExtra.keys()) {
          if (
            dependency !== this.dep0 &&
            !this.extraDeps?.has(dependency)
          ) {
            removeDependencyObserver(dependency, this)
          }
        }
        prevExtra.clear()
        this.spareDeps = prevExtra
      }
    }

    if (
      pendingConsumers.size > 0 ||
      pendingAfterFlush.length > 0
    ) {
      flushIfReady()
    }
  }

  dispose(): void {
    if (this.disposed) {
      return
    }

    this.disposed = true
    if (this.queueIndex !== -1) {
      pendingConsumers.delete(this)
    }
    let cleanupError: unknown
    try {
      this.cleanup?.()
    } catch (error) {
      cleanupError = error
    } finally {
      this.cleanup = undefined
      const d0 = this.dep0
      const sd0 = this.staleDep0
      const extra = this.extraDeps
      const prevExtra = this.prevExtraDeps
      this.dep0 = undefined
      this.dep0RunId = 0
      this.staleDep0 = undefined
      this.extraDeps = undefined
      this.prevExtraDeps = undefined
      this.spareDeps = undefined
      if (d0 !== undefined) {
        removeDependencyObserver(d0, this)
      }
      if (sd0 !== undefined && sd0 !== d0) {
        removeDependencyObserver(sd0, this)
      }
      if (extra !== undefined) {
        for (const dependency of extra.keys()) {
          removeDependencyObserver(dependency, this)
        }
      }
      if (prevExtra !== undefined) {
        for (const dependency of prevExtra.keys()) {
          removeDependencyObserver(dependency, this)
        }
      }
      this.scope?.removeObserver(this)
    }
    if (
      cleanupError !== undefined &&
      !this.reportError(cleanupError)
    ) {
      throw cleanupError
    }
  }

  reportError(error: unknown): boolean {
    if (this.onError) {
      this.onError(error)
      return true
    }

    return reportScopeError(this.scope, error)
  }

  private hasChangedDependencies(): boolean {
    if (this.dep0 !== undefined) {
      const dependency = this.dep0
      if (dependency instanceof ComputedImpl) {
        try {
          dependency.refresh()
        } catch (error) {
          if (error instanceof CycleError) {
            return true
          }
          throw error
        }
      }
      if (this.disposed) {
        return false
      }
      if (
        this.state === NodeState.DIRTY ||
        dependency.version !== this.dep0Version
      ) {
        return true
      }
    }
    if (this.extraDeps !== undefined) {
      for (const [dependency, recordedVersion] of this.extraDeps) {
        if (dependency instanceof ComputedImpl) {
          try {
            dependency.refresh()
          } catch (error) {
            if (error instanceof CycleError) {
              return true
            }
            throw error
          }
        }
        if (this.disposed) {
          return false
        }
        if (
          this.state === NodeState.DIRTY ||
          dependency.version !== recordedVersion
        ) {
          return true
        }
      }
    }
    return false
  }
}

class SignalImpl<T> implements ReactiveDependency, Signal<T> {
  readonly inspectionId = nextDependencyInspectionId++
  readonly __dynwinrtSignal = true as const
  readonly producer = undefined
  version = 0
  observer0: ReactiveObserver | undefined
  observers: Set<ReactiveObserver> | undefined
  listeners:
    Set<(value: T, previous: T) => void> | undefined

  constructor(private currentValue: T) {}

  get inspectionListenerCount(): number {
    return this.listeners?.size ?? 0
  }

  get value(): T {
    currentTracker?.track(this)
    return this.currentValue
  }

  set value(next: T) {
    this.write(next)
  }

  peek(): T {
    return this.currentValue
  }

  set(value: T | ((previous: T) => T)): T {
    const next =
      typeof value === 'function'
        ? (value as (previous: T) => T)(this.currentValue)
        : value

    this.write(next)
    return this.currentValue
  }

  update(updater: (previous: T) => T): T {
    return this.set(updater)
  }

  subscribe(
    listener: (value: T, previous: T) => void,
    options?: SubscribeOptions,
  ): Cleanup {
    ;(this.listeners ??= new Set()).add(listener)
    try {
      if (options?.immediate) {
        listener(this.currentValue, this.currentValue)
      }
    } catch (error) {
      this.removeListener(listener)
      throw error
    }

    const scope = currentScope
    scope?.addSubscribedDependency(this)
    let active = true
    const unsubscribe = () => {
      if (!active) {
        return
      }
      active = false
      this.removeListener(listener)
      scope?.removeSubscribedDependency(this)
    }
    return scope?.add(unsubscribe) ?? unsubscribe
  }

  private write(next: T): void {
    const previous = this.currentValue
    if (Object.is(previous, next)) {
      return
    }

    this.currentValue = next
    this.version += 1
    globalEpoch += 1
    notificationDepth += 1
    let firstError: unknown

    try {
      if (this.observer0 !== undefined) {
        this.observer0.markDirty(this)
      }
      else if (this.observers !== undefined) {
        for (const observer of this.observers) {
          observer.markDirty(this)
        }
      }

      if (this.listeners) {
        for (const listener of [...this.listeners]) {
          try {
            listener(next, previous)
          } catch (error) {
            firstError ??= error
          }
        }
      }
    } finally {
      notificationDepth -= 1
      try {
        flushIfReady()
      } catch (error) {
        firstError ??= error
      }
    }

    if (firstError !== undefined) {
      throw firstError
    }
  }

  private removeListener(
    listener: (value: T, previous: T) => void,
  ): void {
    this.listeners?.delete(listener)
    if (this.listeners?.size === 0) {
      this.listeners = undefined
    }
  }
}

class ComputedSubscription<T> implements PendingConsumer {
  readonly depth: number
  queueIndex = -1
  queueOrder = 0
  flushEpoch = 0
  flushRuns = 0
  lastValue: T = undefined as T
  hadError = false
  disposed = false

  constructor(
    private readonly source: ComputedImpl<T>,
    private readonly listener: (value: T, previous: T) => void,
    readonly scope: ScopeImpl | null,
  ) {
    this.depth = computeConsumerDepth(scope)
  }

  flush(): void {
    if (this.disposed) {
      return
    }

    try {
      this.source.refresh()
    } catch (error) {
      this.hadError = true
      if (!this.reportError(error)) {
        throw error
      }
      return
    }

    if (this.disposed) {
      return
    }

    if (this.source.hasError) {
      this.hadError = true
      if (!this.reportError(this.source.error)) {
        throw this.source.error
      }
      return
    }

    const next = this.source.currentValue
    if (!this.hadError && Object.is(this.lastValue, next)) {
      return
    }

    const previous = this.lastValue
    this.lastValue = next
    this.hadError = false
    try {
      this.listener(next, previous)
    } catch (error) {
      if (!this.reportError(error)) {
        throw error
      }
    }
  }

  reportError(error: unknown): boolean {
    return reportScopeError(this.scope, error)
  }

  dispose(): void {
    if (this.disposed) {
      return
    }
    this.disposed = true
    pendingConsumers.delete(this)
    this.source.removeSubscription(this)
  }
}

class ComputedImpl<T>
  implements ReactiveDependency, ReactiveObserver, ReadonlySignal<T>
{
  readonly inspectionId = nextDependencyInspectionId++
  readonly observerInspectionId = nextObserverInspectionId++
  readonly __dynwinrtSignal = true as const
  readonly kind = 'computed' as const
  readonly producer: ReactiveObserver = this
  readonly inspectionOutput: ReactiveDependency = this

  private dep0: ReactiveDependency | undefined
  private dep0Version = 0
  private dep0RunId = 0
  private staleDep0: ReactiveDependency | undefined
  private extraDeps: Map<ReactiveDependency, number> | undefined
  private prevExtraDeps:
    Map<ReactiveDependency, number> | undefined
  private spareDeps: Map<ReactiveDependency, number> | undefined
  private runId = 0

  observer0: ReactiveObserver | undefined
  observers: Set<ReactiveObserver> | undefined
  private subscriptions: Set<ComputedSubscription<T>> | undefined

  version = 0
  state: NodeState = NodeState.DIRTY
  active = false
  computing = false
  private activating = false
  private hadCycle = false
  hasValue = false
  hasError = false
  currentValue: T = undefined as T
  error: unknown = undefined
  private unobservedEpoch = -1

  constructor(
    private readonly compute: () => T,
    readonly creatorScope: ScopeImpl | null,
  ) {}

  get inspectionListenerCount(): number {
    return this.subscriptions?.size ?? 0
  }

  get inspectionScope(): ScopeImpl | null {
    return this.creatorScope
  }

  get inspectionDisposed(): boolean {
    return !this.active
  }

  get inspectionRunning(): boolean {
    return this.computing
  }

  get inspectionScheduled(): boolean {
    return this.active && this.state !== NodeState.CLEAN
  }

  get inspectionHasCleanup(): boolean {
    return false
  }

  getInspectionDependencies(): Iterable<ReactiveDependency> {
    const activeDep0 =
      this.dep0 !== undefined &&
      (!this.computing || this.dep0RunId === this.runId)
        ? this.dep0
        : undefined
    if (activeDep0 === undefined) {
      return this.extraDeps
        ? this.extraDeps.keys()
        : emptyDependencies
    }
    if (this.extraDeps === undefined || this.extraDeps.size === 0) {
      return [activeDep0]
    }
    return [activeDep0, ...this.extraDeps.keys()]
  }

  get value(): T {
    if (this.computing) {
      throw new CycleError()
    }

    const tracker = currentTracker
    if (tracker !== null) {
      try {
        this.refreshForActiveRead()
      } catch (error) {
        if (error instanceof CycleError && this.active) {
          tracker.track(this)
          if (this.active && !this.hasConsumers()) {
            this.deactivate()
          }
        }
        throw error
      }
      tracker.track(this)
      if (this.active && !this.hasConsumers()) {
        this.deactivate()
      }
    } else if (this.active) {
      this.refresh()
    } else {
      this.evaluateUnobserved()
    }

    if (this.hasError) {
      throw this.error
    }
    return this.currentValue
  }

  peek(): T {
    if (this.computing) {
      throw new CycleError()
    }

    if (this.active) {
      this.refresh()
    } else {
      this.evaluateUnobserved()
    }

    if (this.hasError) {
      throw this.error
    }
    return this.currentValue
  }

  subscribe(
    listener: (value: T, previous: T) => void,
    options?: SubscribeOptions,
  ): Cleanup {
    const scope = currentScope
    const subscription = new ComputedSubscription(
      this,
      listener,
      scope,
    )
    ;(this.subscriptions ??= new Set()).add(subscription)

    try {
      if (!this.active) {
        this.activate()
      }
      this.refresh()
      if (this.hasError) {
        throw this.error
      }
      subscription.lastValue = this.currentValue
      if (options?.immediate) {
        listener(this.currentValue, this.currentValue)
      }
    } catch (error) {
      subscription.dispose()
      throw error
    }

    scope?.addSubscribedDependency(this)
    let active = true
    const unsubscribe = () => {
      if (!active) {
        return
      }
      active = false
      subscription.dispose()
      scope?.removeSubscribedDependency(this)
    }
    return scope?.add(unsubscribe) ?? unsubscribe
  }

  removeSubscription(subscription: ComputedSubscription<T>): void {
    if (!this.subscriptions?.delete(subscription)) {
      return
    }
    if (this.subscriptions.size === 0) {
      this.subscriptions = undefined
    }
    this.onConsumerRemoved()
  }

  private hasTrackedInCurrentRun(
    source: ReactiveDependency,
  ): boolean {
    return (
      (this.dep0 === source && this.dep0RunId === this.runId) ||
      (this.extraDeps !== undefined && this.extraDeps.has(source))
    )
  }

  track(dependency: ReactiveDependency): void {
    if (this.dep0 === dependency) {
      this.dep0Version = dependency.version
      this.dep0RunId = this.runId
      return
    }
    if (this.dep0 === undefined) {
      this.dep0 = dependency
      this.dep0Version = dependency.version
      this.dep0RunId = this.runId
      if (!this.prevExtraDeps?.has(dependency)) {
        addDependencyObserver(dependency, this)
      }
      return
    }
    if (this.dep0RunId !== this.runId) {
      this.staleDep0 = this.dep0
      this.dep0 = dependency
      this.dep0Version = dependency.version
      this.dep0RunId = this.runId
      if (!this.prevExtraDeps?.has(dependency)) {
        addDependencyObserver(dependency, this)
      }
      return
    }
    let extra = this.extraDeps
    if (extra === undefined) {
      extra = new Map()
      this.extraDeps = extra
    }
    if (extra.has(dependency)) {
      extra.set(dependency, dependency.version)
      return
    }
    extra.set(dependency, dependency.version)
    if (this.staleDep0 === dependency) {
      this.staleDep0 = undefined
    }
    else if (!this.prevExtraDeps?.has(dependency)) {
      addDependencyObserver(dependency, this)
    }
  }

  markDirty(source: ReactiveDependency): void {
    if (!this.active) {
      return
    }
    if (this.computing && !this.hasTrackedInCurrentRun(source)) {
      return
    }
    if (this.state === NodeState.DIRTY && !this.hadCycle) {
      return
    }
    const previousState = this.state
    const hadCycle = this.hadCycle
    this.state = NodeState.DIRTY
    this.hadCycle = false
    if (previousState === NodeState.CLEAN || hadCycle) {
      this.propagateCheck()
    }
  }

  markCheck(source: ReactiveDependency): void {
    if (!this.active) {
      return
    }
    if (this.computing && !this.hasTrackedInCurrentRun(source)) {
      return
    }
    if (this.state !== NodeState.CLEAN && !this.hadCycle) {
      return
    }
    this.state = NodeState.CHECK
    this.hadCycle = false
    this.propagateCheck()
  }

  onConsumerRemoved(): void {
    if (!this.computing && !this.activating && !this.hasConsumers()) {
      this.deactivate()
    }
  }

  refresh(): void {
    if (this.computing) {
      throw new CycleError()
    }
    if (this.state === NodeState.CLEAN) {
      return
    }
    if (this.state === NodeState.CHECK) {
      if (!this.hasChangedDependencies()) {
        this.state = NodeState.CLEAN
        return
      }
    }
    this.recompute()
  }

  private hasConsumers(): boolean {
    return (
      this.observer0 !== undefined ||
      (this.observers !== undefined && this.observers.size > 0) ||
      (this.subscriptions !== undefined && this.subscriptions.size > 0)
    )
  }

  private propagateCheck(): void {
    if (this.observer0 !== undefined) {
      this.observer0.markCheck(this)
    }
    else if (this.observers !== undefined) {
      for (const observer of this.observers) {
        observer.markCheck(this)
      }
    }
    if (this.subscriptions) {
      for (const subscription of this.subscriptions) {
        pendingConsumers.add(subscription)
      }
      flushIfReady()
    }
  }

  private refreshForActiveRead(): void {
    if (this.active) {
      this.refresh()
      return
    }

    this.activate()
    this.activating = true
    try {
      this.refresh()
    } catch (error) {
      this.activating = false
      if (!(error instanceof CycleError) && !this.hasConsumers()) {
        this.deactivate()
      }
      throw error
    }
    this.activating = false
  }

  private activate(): void {
    if (this.active) {
      return
    }
    this.active = true
    this.state = NodeState.DIRTY
    this.unobservedEpoch = -1
    if (this.creatorScope && !this.creatorScope.disposed) {
      this.creatorScope.addObserver(this)
    }
  }

  private deactivate(): void {
    if (!this.active) {
      return
    }
    this.active = false
    this.state = NodeState.DIRTY
    this.unobservedEpoch = -1
    this.hadCycle = false
    this.hasValue = false
    this.currentValue = undefined as T
    this.hasError = false
    this.error = undefined
    this.creatorScope?.removeObserver(this)
    const d0 = this.dep0
    const sd0 = this.staleDep0
    const extra = this.extraDeps
    const prevExtra = this.prevExtraDeps
    this.dep0 = undefined
    this.dep0RunId = 0
    this.staleDep0 = undefined
    this.extraDeps = undefined
    this.prevExtraDeps = undefined
    this.spareDeps = undefined
    if (d0 !== undefined) {
      removeDependencyObserver(d0, this)
    }
    if (sd0 !== undefined && sd0 !== d0) {
      removeDependencyObserver(sd0, this)
    }
    if (extra !== undefined) {
      for (const dependency of extra.keys()) {
        removeDependencyObserver(dependency, this)
      }
    }
    if (prevExtra !== undefined) {
      for (const dependency of prevExtra.keys()) {
        removeDependencyObserver(dependency, this)
      }
    }
  }

  private hasChangedDependencies(): boolean {
    if (this.dep0 !== undefined) {
      const dependency = this.dep0
      if (dependency instanceof ComputedImpl) {
        try {
          dependency.refresh()
        } catch (error) {
          if (error instanceof CycleError) {
            return true
          }
          throw error
        }
      }
      if (
        this.state === NodeState.DIRTY ||
        dependency.version !== this.dep0Version
      ) {
        return true
      }
    }
    if (this.extraDeps !== undefined) {
      for (const [dependency, recordedVersion] of this.extraDeps) {
        if (dependency instanceof ComputedImpl) {
          try {
            dependency.refresh()
          } catch (error) {
            if (error instanceof CycleError) {
              return true
            }
            throw error
          }
        }
        if (
          this.state === NodeState.DIRTY ||
          dependency.version !== recordedVersion
        ) {
          return true
        }
      }
    }
    return false
  }

  private recompute(): void {
    this.runId += 1
    this.staleDep0 = undefined
    if (this.extraDeps !== undefined) {
      this.prevExtraDeps = this.extraDeps
      this.extraDeps = this.spareDeps
      this.spareDeps = undefined
    }
    this.computing = true
    this.hadCycle = false

    const previousTracker = currentTracker
    const previousScope = currentScope
    currentTracker = this
    currentScope =
      this.creatorScope && !this.creatorScope.disposed
        ? this.creatorScope
        : null

    let threwCycle = false
    try {
      const next = this.compute()
      const changed =
        !this.hasValue ||
        this.hasError ||
        !Object.is(this.currentValue, next)
      this.currentValue = next
      this.hasValue = true
      this.hasError = false
      this.error = undefined
      this.state = NodeState.CLEAN
      if (changed) {
        this.version += 1
      }
    } catch (error) {
      if (error instanceof CycleError) {
        threwCycle = true
        this.hadCycle = true
        this.hasValue = false
        this.state = NodeState.DIRTY
        this.version += 1
        throw error
      }
      this.hasValue = false
      this.currentValue = undefined as T
      this.hasError = true
      this.error = error
      this.state = NodeState.CLEAN
      this.version += 1
    } finally {
      this.computing = false
      currentTracker = previousTracker
      currentScope = previousScope

      if (this.dep0 !== undefined && this.dep0RunId !== this.runId) {
        const dropped = this.dep0
        this.dep0 = undefined
        this.dep0RunId = 0
        removeDependencyObserver(dropped, this)
      }
      if (this.staleDep0 !== undefined) {
        const stale = this.staleDep0
        this.staleDep0 = undefined
        if (stale !== this.dep0 && !this.extraDeps?.has(stale)) {
          removeDependencyObserver(stale, this)
        }
      }
      const prevExtra = this.prevExtraDeps
      if (prevExtra !== undefined) {
        this.prevExtraDeps = undefined
        for (const dependency of prevExtra.keys()) {
          if (
            dependency !== this.dep0 &&
            !this.extraDeps?.has(dependency)
          ) {
            removeDependencyObserver(dependency, this)
          }
        }
        prevExtra.clear()
        this.spareDeps = prevExtra
      }

      if (!threwCycle && !this.activating && !this.hasConsumers()) {
        this.deactivate()
      }
    }
  }

  private evaluateUnobserved(): void {
    if (
      this.unobservedEpoch === globalEpoch &&
      this.hasValue &&
      !this.hasError
    ) {
      return
    }

    const startEpoch = globalEpoch
    const previousTracker = currentTracker
    const previousScope = currentScope
    currentTracker = null
    currentScope =
      this.creatorScope && !this.creatorScope.disposed
        ? this.creatorScope
        : null
    this.computing = true

    try {
      const next = this.compute()
      this.currentValue = next
      this.hasValue = true
      this.hasError = false
      this.error = undefined
      this.unobservedEpoch =
        globalEpoch === startEpoch ? startEpoch : -1
    } catch (error) {
      this.hasValue = false
      this.currentValue = undefined as T
      this.unobservedEpoch = -1
      throw error
    } finally {
      this.computing = false
      currentTracker = previousTracker
      currentScope = previousScope
    }
  }
}

function reportScopeError(
  scope: ScopeImpl | null,
  error: unknown,
  context?: unknown,
): boolean {
  let current = scope
  while (current) {
    if (current.errorHandler?.(error, context)) {
      return true
    }
    current = current.parent
  }

  return false
}

function flushIfReady(): void {
  if (
    batchDepth === 0 &&
    notificationDepth === 0 &&
    !flushing &&
    activeEffects.length === 0
  ) {
    flushPendingObservers()
  }
}

function runPendingConsumer(consumer: PendingConsumer): unknown {
  try {
    consumer.flush()
    return undefined
  } catch (error) {
    return error
  }
}

function flushPendingObservers(): void {
  if (flushing) {
    return
  }

  flushing = true
  currentFlushEpoch += 1
  const flushEpoch = currentFlushEpoch
  let firstError: unknown
  try {
    while (
      pendingConsumers.size > 0 ||
      pendingAfterFlush.length > 0
    ) {
      while (pendingConsumers.size > 0) {
        const consumer = pendingConsumers.take()!
        let runs: number
        if (consumer.flushEpoch !== flushEpoch) {
          consumer.flushEpoch = flushEpoch
          runs = 1
        }
        else {
          runs = consumer.flushRuns + 1
          if (runs > MAX_CONSUMER_RUNS_PER_FLUSH) {
            const error = new Error(
              'Maximum reactive update depth exceeded.',
            )
            if (!consumer.reportError(error)) {
              firstError ??= error
            }
            continue
          }
        }
        consumer.flushRuns = runs
        const error = runPendingConsumer(consumer)
        firstError ??= error
      }

      while (
        pendingConsumers.size === 0 &&
        pendingAfterFlush.length > 0
      ) {
        const callback = pendingAfterFlush.shift()
        try {
          callback?.()
        } catch (error) {
          firstError ??= error
        }
      }
    }
  } finally {
    flushing = false
  }

  if (firstError !== undefined) {
    throw firstError
  }
}

export function afterReactiveFlush(callback: () => void): void {
  if (
    batchDepth === 0 &&
    notificationDepth === 0 &&
    !flushing &&
    activeEffects.length === 0
  ) {
    callback()
    return
  }

  pendingAfterFlush.push(callback)
}

function asScope(scope: ReactiveScope): ScopeImpl {
  return scope as ScopeImpl
}

export function setReactiveScopeInspection(
  scope: ReactiveScope,
  metadata: ReactiveScopeInspectionMetadata,
): void {
  const target = asScope(scope)
  target.inspectionKind = metadata.kind
  target.inspectionLabel = metadata.label
}

export function getReactiveScopeInspectionId(
  scope: ReactiveScope,
): number {
  return asScope(scope).inspectionId
}

export function inspectReactiveScopes(
  roots: readonly ReactiveScope[],
): ReactiveGraphInspection {
  const rootScopes = roots
    .map(asScope)
    .filter((scope) => !scope.disposed)
  const scopes = new Set<ScopeImpl>()
  const visitScope = (scope: ScopeImpl) => {
    if (scopes.has(scope)) {
      return
    }
    scopes.add(scope)
    for (const child of scope.children ?? []) {
      visitScope(child)
    }
  }
  for (const root of rootScopes) {
    visitScope(root)
  }

  const observers = new Set<ReactiveObserver>()
  const dependencies = new Set<ReactiveDependency>()
  const visitObserver = (observer: ReactiveObserver) => {
    if (observer.inspectionDisposed || observers.has(observer)) {
      return
    }
    observers.add(observer)
    if (observer.inspectionOutput) {
      dependencies.add(observer.inspectionOutput)
    }
    for (const dependency of observer.getInspectionDependencies()) {
      dependencies.add(dependency)
      if (dependency.producer) {
        visitObserver(dependency.producer)
      }
    }
  }
  for (const scope of scopes) {
    for (const observer of scope.observers ?? []) {
      visitObserver(observer)
    }
    for (const dependency of
      scope.subscribedDependencies?.keys() ?? []) {
      dependencies.add(dependency)
      if (dependency.producer) {
        visitObserver(dependency.producer)
      }
    }
  }

  return {
    rootScopeIds: rootScopes
      .map((scope) => scope.inspectionId)
      .sort((left, right) => left - right),
    scopes: [...scopes]
      .sort(
        (left, right) =>
          left.inspectionId - right.inspectionId,
      )
      .map((scope) => ({
        id: scope.inspectionId,
        ...(scope.parent && scopes.has(scope.parent)
          ? { parentId: scope.parent.inspectionId }
          : {}),
        kind: scope.inspectionKind,
        ...(scope.inspectionLabel
          ? { label: scope.inspectionLabel }
          : {}),
        disposed: scope.disposed,
        childIds: [...(scope.children ?? [])]
          .filter((child) => scopes.has(child))
          .map((child) => child.inspectionId)
          .sort((left, right) => left - right),
        observerIds: [...(scope.observers ?? [])]
          .filter((observer) => observers.has(observer))
          .map((observer) => observer.observerInspectionId)
          .sort((left, right) => left - right),
        dependencyIds: [...(scope.observers ?? [])]
          .filter((observer) => observers.has(observer))
          .flatMap((observer) => [
            ...observer.getInspectionDependencies(),
            ...(observer.inspectionOutput
              ? [observer.inspectionOutput]
              : []),
          ])
          .filter(
            (dependency, index, values) =>
              dependencies.has(dependency) &&
              values.indexOf(dependency) === index,
          )
          .concat([
            ...(
              scope.subscribedDependencies?.keys() ??
              []
            ),
          ])
          .filter(
            (dependency, index, values) =>
              dependencies.has(dependency) &&
              values.indexOf(dependency) === index,
          )
          .map((dependency) => dependency.inspectionId)
          .sort((left, right) => left - right),
        cleanupCount:
          (scope.cleanups?.size ?? 0) +
          (scope.beforeCleanups?.size ?? 0),
        pendingMountCount:
          scope.mounts?.length ?? 0,
        handlesErrors: scope.errorHandler !== undefined,
      })),
    observers: [...observers]
      .sort(
        (left, right) =>
          left.observerInspectionId - right.observerInspectionId,
      )
      .map((observer) => ({
        id: observer.observerInspectionId,
        ...(observer.inspectionScope && scopes.has(observer.inspectionScope)
          ? { scopeId: observer.inspectionScope.inspectionId }
          : {}),
        kind: observer.kind,
        dependencyIds: [...observer.getInspectionDependencies()]
          .filter((dependency) =>
            dependencies.has(dependency),
          )
          .map((dependency) => dependency.inspectionId)
          .sort((left, right) => left - right),
        ...(observer.inspectionOutput
          ? {
              outputDependencyId:
                observer.inspectionOutput.inspectionId,
            }
          : {}),
        running: observer.inspectionRunning,
        scheduled: observer.inspectionScheduled,
        hasCleanup: observer.inspectionHasCleanup,
      })),
    dependencies: [...dependencies]
      .sort(
        (left, right) =>
          left.inspectionId - right.inspectionId,
      )
      .map((dependency) => ({
        id: dependency.inspectionId,
        ...(dependency.producer &&
        observers.has(dependency.producer)
          ? {
              producerObserverId:
                dependency.producer.observerInspectionId,
            }
          : {}),
        observerIds: (
          dependency.observer0 !== undefined
            ? [dependency.observer0]
            : [...(dependency.observers ?? [])]
        )
          .filter((observer) => observers.has(observer))
          .map((observer) => observer.observerInspectionId)
          .sort((left, right) => left - right),
        listenerCount: dependency.inspectionListenerCount,
      })),
  }
}

export function createRoot<T>(
  callback: (dispose: Cleanup) => T,
): T {
  const scope = createScope(null)
  const dispose = () => scope.dispose()
  try {
    return runInScope(scope, () => callback(dispose))
  } catch (error) {
    dispose()
    throw error
  }
}

export function onMount(callback: MountCallback): void {
  if (!currentScope) {
    throw new Error('onMount() must be called while mounting a component.')
  }

  currentScope.addMount(callback)
}

export function flushScopeMounts(scope: ReactiveScope): void {
  asScope(scope).flushMounts()
}

export function provideScopeValue<T>(
  key: symbol,
  value: T,
): void {
  if (!currentScope) {
    throw new Error('A context provider must run while mounting a component.')
  }

  ;(currentScope.values ??= new Map()).set(
    key,
    value,
  )
}

export function readScopeValue<T>(
  key: symbol,
  fallback: T,
): T {
  let scope = currentScope
  while (scope) {
    if (scope.values?.has(key)) {
      return scope.values.get(key) as T
    }
    scope = scope.parent
  }

  return fallback
}

export function setScopeErrorHandler(
  scope: ReactiveScope,
  handler: ScopeErrorHandler | undefined,
): void {
  asScope(scope).errorHandler = handler
}

export function captureScopeError(
  scope: ReactiveScope,
  error: unknown,
  context?: unknown,
): boolean {
  return reportScopeError(asScope(scope), error, context)
}

export function signal<T>(initialValue: T): Signal<T> {
  return new SignalImpl(initialValue)
}

export function computed<T>(compute: () => T): ReadonlySignal<T> {
  return new ComputedImpl(compute, currentScope)
}

export function effect(
  callback: () => void | Cleanup,
  options?: EffectOptions,
): Cleanup {
  const observer = new EffectNode(
    callback,
    currentScope,
    options?.onError,
  )
  const dispose = () => observer.dispose()
  const registeredDispose = currentScope?.add(dispose) ?? dispose

  try {
    observer.run()
    return registeredDispose
  } catch (error) {
    registeredDispose()
    throw error
  }
}

export function batch<T>(callback: () => T): T {
  batchDepth += 1
  let callbackFailed = false
  try {
    return callback()
  } catch (error) {
    callbackFailed = true
    throw error
  } finally {
    batchDepth -= 1
    if (batchDepth === 0) {
      if (callbackFailed) {
        try {
          flushIfReady()
        } catch {
          // Preserve the original callback error while still draining pending work.
        }
      } else {
        flushIfReady()
      }
    }
  }
}

export function untrack<T>(callback: () => T): T {
  const previous = currentTracker
  currentTracker = null
  try {
    return callback()
  } finally {
    currentTracker = previous
  }
}

export function isSignal<T = unknown>(value: unknown): value is ReadonlySignal<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Partial<ReadonlySignal<unknown>>).__dynwinrtSignal === true
  )
}

export function readSignal<T>(value: MaybeSignal<T>): T {
  return isSignal<T>(value) ? value.value : value
}

export function createScope(parent: ReactiveScope | null = currentScope): ReactiveScope {
  return new ScopeImpl(parent as ScopeImpl | null)
}

export function runInScope<T>(scope: ReactiveScope, callback: () => T): T {
  if (scope.disposed) {
    throw new Error('Cannot run work in a disposed reactive scope.')
  }

  const previous = currentScope
  currentScope = scope as ScopeImpl
  try {
    return callback()
  } finally {
    currentScope = previous
  }
}

export function onCleanup(cleanup: Cleanup): Cleanup {
  if (!currentScope) {
    throw new Error('onCleanup() must be called while mounting a component or running an effect.')
  }

  return currentScope.add(cleanup)
}

export function onBeforeCleanup(cleanup: Cleanup): Cleanup {
  if (!currentScope) {
    throw new Error(
      'onBeforeCleanup() must be called while mounting a component or running an effect.',
    )
  }

  return currentScope.addBeforeCleanup(cleanup)
}

export function flushScopeBeforeCleanups(scope: ReactiveScope): void {
  asScope(scope).flushBeforeCleanups()
}

export function getCurrentScope(): ReactiveScope | null {
  return currentScope
}

export function registerScopedCleanup(
  cleanup: Cleanup,
): Cleanup {
  return currentScope?.add(cleanup) ?? cleanup
}

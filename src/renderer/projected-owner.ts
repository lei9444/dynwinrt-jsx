import {
  getCurrentScope,
  onCleanup,
  provideScopeValue,
  readScopeValue,
  type ReactiveScope,
} from '../core/reactive'
import { loadConsumerDynWinRT } from './dynwinrt-loader'

export interface ProjectedValueOwner<Value extends object> {
  readonly value: Value
  readonly disposed: boolean
  dispose(): void
}

export interface ProjectedOwnership {
  createProjectedOwner<Value extends object>(
    value: Value,
  ): ProjectedValueOwner<Value>
  ownProjected<Value extends object>(
    value: Value,
  ): Value
  createProjected<Value extends object>(
    factory: () => Value,
  ): Value
}

export interface ProjectedLifetimeScopeLike {
  readonly disposed?: boolean
  readonly hasPendingAsync?: boolean
  readonly pendingAsyncCount?: number
  dispose(): void
  disposeAsync?(timeoutMs?: number): Promise<void>
  createChildScope?(): ProjectedLifetimeScopeLike
  run?<T>(callback: () => T): T
  track?<T extends object>(value: T): T | void
}

export interface ProjectedScopeRuntime<
  ReleaseValue = object | null | undefined,
> {
  readonly releaseProjected?: ProjectedReleaseCallback<ReleaseValue>
  readonly projectionScope?: ProjectedLifetimeScopeLike | undefined
  readonly sameWinrtObject?: (
    left: unknown,
    right: unknown,
  ) => boolean
}

const projectedScopeKey = Symbol.for(
  'dynwinrt-jsx.projected-scope',
)
const scopedChildProjectionScopes = new WeakMap<
  ReactiveScope,
  ProjectedLifetimeScopeLike
>()

let consumerSameWinrtObjectCache:
  | ((left: unknown, right: unknown) => boolean)
  | null
  | undefined

function getConsumerSameWinrtObject():
  | ((left: unknown, right: unknown) => boolean)
  | undefined {
  if (consumerSameWinrtObjectCache !== undefined) {
    return consumerSameWinrtObjectCache ?? undefined
  }
  try {
    const dynwinrt = loadConsumerDynWinRT()
    if (typeof dynwinrt.sameWinrtObject === 'function') {
      consumerSameWinrtObjectCache =
        dynwinrt.sameWinrtObject as (
          left: unknown,
          right: unknown,
        ) => boolean
      return consumerSameWinrtObjectCache
    }
  }
  catch {
    // @microsoft/dynwinrt is optional in non-WinRT test environments.
  }
  consumerSameWinrtObjectCache = null
  return undefined
}

export function sameProjectedObject(
  left: unknown,
  right: unknown,
  compare?: (left: unknown, right: unknown) => boolean,
): boolean {
  if (Object.is(left, right)) {
    return true
  }
  if (
    typeof left !== 'object' ||
    left === null ||
    typeof right !== 'object' ||
    right === null
  ) {
    return false
  }
  const configured =
    compare ?? getProjectedScopeRuntime()?.sameWinrtObject
  if (typeof configured === 'function') {
    return Boolean(configured(left, right))
  }
  if ('_obj' in left && '_obj' in right) {
    const consumerCompare = getConsumerSameWinrtObject()
    if (typeof consumerCompare === 'function') {
      return Boolean(consumerCompare(left, right))
    }
  }
  return false
}

export function provideProjectedScope(
  runtime: ProjectedScopeRuntime,
): void {
  if (typeof runtime !== 'object' || runtime === null) {
    throw new TypeError(
      'provideProjectedScope() requires a runtime configuration object.',
    )
  }
  provideScopeValue(projectedScopeKey, runtime)
}

export function getProjectedScopeRuntime():
  | ProjectedScopeRuntime
  | undefined {
  return readScopeValue<ProjectedScopeRuntime | undefined>(
    projectedScopeKey,
    undefined,
  )
}

function getOrCreateScopedChildProjectionScope(
  scope: ReactiveScope,
  runtime: ProjectedScopeRuntime,
): ProjectedLifetimeScopeLike | undefined {
  const existing = scopedChildProjectionScopes.get(scope)
  if (existing && !existing.disposed) {
    return existing
  }
  const parent = runtime.projectionScope
  if (
    !parent ||
    parent.disposed ||
    typeof parent.createChildScope !== 'function'
  ) {
    return undefined
  }
  const child = parent.createChildScope()
  if (
    typeof child !== 'object' ||
    child === null ||
    typeof child.dispose !== 'function'
  ) {
    throw new TypeError(
      'createChildScope() must return a ProjectedLifetimeScope with dispose().',
    )
  }
  scopedChildProjectionScopes.set(scope, child)
  onCleanup(() => {
    if (!child.disposed) {
      child.dispose()
    }
  })
  provideScopeValue(projectedScopeKey, {
    ...runtime,
    projectionScope: child,
  })
  return child
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    value !== null &&
    (
      typeof value === 'object' ||
      typeof value === 'function'
    ) &&
    'then' in value &&
    typeof value.then === 'function'
  )
}

export function createProjectedValueOwner<
  Value extends object,
  Result = void,
>(
  value: Value,
  release: Extract<
    Result,
    PromiseLike<unknown>
  > extends never
    ? (value: Value) => Result
    : never,
): ProjectedValueOwner<Value> {
  if (
    typeof value !== 'object' ||
    value === null
  ) {
    throw new TypeError(
      'ProjectedValueOwner requires an object value.',
    )
  }
  if (typeof release !== 'function') {
    throw new TypeError(
      'ProjectedValueOwner requires a release callback.',
    )
  }
  let disposed = false
  let disposing = false
  let invalidRelease = false

  return {
    value,
    get disposed() {
      return disposed
    },
    dispose() {
      if (invalidRelease) {
        throw new TypeError(
          'ProjectedValueOwner release must be synchronous.',
        )
      }
      if (disposed || disposing) {
        return
      }
      disposing = true
      try {
        const result = release(value)
        if (isPromiseLike(result)) {
          invalidRelease = true
          try {
            result.then(
              () => {},
              () => {},
            )
          }
          catch {
            // The synchronous ownership contract error remains primary.
          }
          throw new TypeError(
            'ProjectedValueOwner release must be synchronous.',
          )
        }
        disposed = true
      }
      finally {
        disposing = false
      }
    },
  }
}

export function ownProjectedValue<
  Value extends object,
  Result = void,
>(
  value: Value,
  release: Extract<
    Result,
    PromiseLike<unknown>
  > extends never
    ? (value: Value) => Result
    : never,
): Value {
  const owner = createProjectedValueOwner(value, release)
  try {
    onCleanup(owner.dispose)
  }
  catch (error) {
    try {
      owner.dispose()
    }
    catch (releaseError) {
      throw new AggregateError(
        [error, releaseError],
        'Projected value scope registration and release failed.',
      )
    }
    throw error
  }
  return value
}

export function ownProjected<Value extends object>(
  value: Value,
): Value
export function ownProjected<
  Value extends object,
  Result = void,
>(
  value: Value,
  release: Extract<
    Result,
    PromiseLike<unknown>
  > extends never
    ? (value: Value) => Result
    : never,
): Value
export function ownProjected<Value extends object>(
  value: Value,
  release?: (value: Value) => unknown,
): Value {
  if (typeof value !== 'object' || value === null) {
    throw new TypeError(
      'ownProjected() requires an object value.',
    )
  }
  if (release !== undefined) {
    return ownProjectedValue(
      value,
      release as (value: Value) => void,
    )
  }
  const scope = getCurrentScope()
  if (!scope) {
    throw new Error(
      'ownProjected() must be called while mounting a component or running an effect.',
    )
  }
  const runtime = getProjectedScopeRuntime()
  if (!runtime) {
    throw new Error(
      'ownProjected() requires a projected release callback or a renderer configured with releaseProjected/releaseNative.',
    )
  }
  if (scope.disposed) {
    if (typeof runtime.releaseProjected === 'function') {
      return ownProjectedValue(
        value,
        runtime.releaseProjected as unknown as (
          current: Value,
        ) => void,
      )
    }
    return value
  }
  const childScope = getOrCreateScopedChildProjectionScope(
    scope,
    runtime,
  )
  if (childScope && typeof childScope.track === 'function') {
    const tracked = childScope.track(value)
    return (tracked ?? value) as Value
  }
  if (typeof runtime.releaseProjected === 'function') {
    return ownProjectedValue(
      value,
      runtime.releaseProjected as unknown as (
        current: Value,
      ) => void,
    )
  }
  throw new Error(
    'ownProjected() requires a projected release callback or a projectionScope with track().',
  )
}

export function useProjected<Value extends object>(
  factory: () => Value,
): Value
export function useProjected<
  Value extends object,
  Result = void,
>(
  factory: () => Value,
  release: Extract<
    Result,
    PromiseLike<unknown>
  > extends never
    ? (value: Value) => Result
    : never,
): Value
export function useProjected<Value extends object>(
  factory: () => Value,
  release?: (value: Value) => unknown,
): Value {
  if (typeof factory !== 'function') {
    throw new TypeError(
      'useProjected() requires a factory function.',
    )
  }
  const scope = getCurrentScope()
  if (!scope) {
    throw new Error(
      'useProjected() must be called while mounting a component or running an effect.',
    )
  }
  if (scope.disposed) {
    throw new Error(
      'Cannot call useProjected() in a disposed reactive scope.',
    )
  }
  if (release !== undefined) {
    if (typeof release !== 'function') {
      throw new TypeError(
        'useProjected() requires a release callback.',
      )
    }
    return ownProjectedValue(
      factory(),
      release as (value: Value) => void,
    )
  }
  const runtime = getProjectedScopeRuntime()
  if (!runtime) {
    throw new Error(
      'useProjected() requires a projected release callback or a renderer configured with releaseProjected/releaseNative.',
    )
  }
  const childScope = getOrCreateScopedChildProjectionScope(
    scope,
    runtime,
  )
  if (childScope && typeof childScope.run === 'function') {
    const value = childScope.run(factory)
    if (typeof value !== 'object' || value === null) {
      throw new TypeError(
        'useProjected() factory must return an object value.',
      )
    }
    if (
      !childScope.disposed &&
      typeof childScope.track === 'function'
    ) {
      const tracked = childScope.track(value)
      return (tracked ?? value) as Value
    }
    if (typeof runtime.releaseProjected === 'function') {
      return ownProjectedValue(
        value,
        runtime.releaseProjected as unknown as (
          current: Value,
        ) => void,
      )
    }
    return value
  }
  if (
    !(childScope && typeof childScope.track === 'function') &&
    typeof runtime.releaseProjected !== 'function'
  ) {
    throw new Error(
      'useProjected() requires a projected release callback or a projectionScope with run()/track().',
    )
  }
  const value = factory()
  if (typeof value !== 'object' || value === null) {
    throw new TypeError(
      'useProjected() factory must return an object value.',
    )
  }
  if (
    childScope &&
    !childScope.disposed &&
    typeof childScope.track === 'function'
  ) {
    const tracked = childScope.track(value)
    return (tracked ?? value) as Value
  }
  return ownProjectedValue(
    value,
    runtime.releaseProjected as unknown as (
      current: Value,
    ) => void,
  )
}

export type ProjectedReleaseCallback<
  Value = object | null | undefined,
  Result = void,
> = [NonNullable<Value>] extends [never]
  ? never
  : [NonNullable<Value>] extends [object]
    ? { bivariance(value: Value): Result }['bivariance']
    : never

export function createProjectedOwnership<
  ReleaseValue = object,
  Result = void,
>(
  release: Extract<
    Result,
    PromiseLike<unknown>
  > extends never
    ? ProjectedReleaseCallback<ReleaseValue, Result>
    : never,
): ProjectedOwnership
export function createProjectedOwnership(
  release: (value: object) => unknown,
): ProjectedOwnership {
  if (typeof release !== 'function') {
    throw new TypeError(
      'createProjectedOwnership() requires a release callback.',
    )
  }
  const ownership: ProjectedOwnership = {
    createProjectedOwner(value) {
      return createProjectedValueOwner(
        value,
        release,
      )
    },
    ownProjected(value) {
      const scope = getCurrentScope()
      const runtime =
        scope && !scope.disposed
          ? getProjectedScopeRuntime()
          : undefined
      if (scope && runtime) {
        const childScope =
          getOrCreateScopedChildProjectionScope(
            scope,
            runtime,
          )
        if (childScope && typeof childScope.track === 'function') {
          const tracked = childScope.track(value)
          return (tracked ?? value) as typeof value
        }
      }
      return ownProjectedValue(value, release)
    },
    createProjected(factory) {
      if (typeof factory !== 'function') {
        throw new TypeError(
          'createProjected() requires a factory.',
        )
      }
      const scope = getCurrentScope()
      const runtime =
        scope && !scope.disposed
          ? getProjectedScopeRuntime()
          : undefined
      if (scope && runtime) {
        const childScope =
          getOrCreateScopedChildProjectionScope(
            scope,
            runtime,
          )
        if (childScope && typeof childScope.run === 'function') {
          const value = childScope.run(factory)
          if (typeof value !== 'object' || value === null) {
            throw new TypeError(
              'createProjected() factory must return an object value.',
            )
          }
          if (
            !childScope.disposed &&
            typeof childScope.track === 'function'
          ) {
            const tracked = childScope.track(value)
            return (tracked ?? value) as typeof value
          }
          return ownProjectedValue(value, release)
        }
        if (childScope && typeof childScope.track === 'function') {
          const value = factory()
          if (typeof value !== 'object' || value === null) {
            throw new TypeError(
              'createProjected() factory must return an object value.',
            )
          }
          const tracked = childScope.track(value)
          return (tracked ?? value) as typeof value
        }
      }
      return ownProjectedValue(factory(), release)
    },
  }
  return ownership
}

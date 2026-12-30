import type {
  NativeAdapter,
  NativeItemsRepeaterAdapter,
  NativePropertyAdapter,
  NativePropertyPhase,
  NativeSlotAdapter,
} from './adapters'
import { ChangeEchoSuppressor } from '../core/change-echo'
import {
  afterReactiveFlush,
  effect,
  isSignal,
  onCleanup,
  runInScope,
  signal,
  getReactiveScopeInspectionId,
  type ReactiveScope,
  type ReadonlySignal,
  type Signal,
} from '../core/reactive'
import {
  isResourceReference,
  type ResourceReference,
} from './resource'
import {
  replaceNativeCollection,
  requireNativeArray,
} from './native-collection'
import type {
  RendererErrorContext,
  RendererOptions,
} from './renderer'
import {
  describeInspectionTarget,
  type RendererInspectorRuntime,
} from './inspector'

const ownedPropertyValueBrand = Symbol.for(
  'dynwinrt-jsx.owned-property-value',
)

export interface OwnedPropertyValue<Value = unknown> {
  readonly [ownedPropertyValueBrand]: true
  readonly value: Value
  readonly release?: () => void
}

export function ownedPropertyValue<Value>(
  value: Value,
  release?: () => void,
): OwnedPropertyValue<Value> {
  return {
    [ownedPropertyValueBrand]: true,
    value,
    ...(release ? { release } : {}),
  }
}

export function isOwnedPropertyValue(
  value: unknown,
): value is OwnedPropertyValue {
  return (
    typeof value === 'object' &&
    value !== null &&
    ownedPropertyValueBrand in value
  )
}

type ComponentPropertySetter = (
  instance: object,
  property: string,
  value: unknown,
) => boolean

type RendererErrorHandler = (
  error: unknown,
  context: RendererErrorContext,
  scope: ReactiveScope,
) => void

interface ControlledPropertyBinding {
  readonly suppressor: ChangeEchoSuppressor<unknown>
  desiredValue: unknown
  hasDesiredValue: boolean
  revision: number
}

type DeferredPropertyPhase = Exclude<
  NativePropertyPhase,
  'beforeChildren'
>

interface DeferredPropertyAssignment {
  readonly scope: ReactiveScope
  readonly assign: () => void
}

type ControlledPropertyAdapter = NativePropertyAdapter<object> & {
  readonly controlled: NonNullable<
    NativePropertyAdapter<object>['controlled']
  >
}

export interface CompiledAdapterPlan {
  readonly changeProperties: ReadonlySet<string> | undefined
  readonly controlledByPhase: Readonly<
    Record<
      NativePropertyPhase,
      readonly (readonly [string, ControlledPropertyAdapter])[] | undefined
    >
  >
  readonly childSlotEntries:
    | readonly (readonly [
        string,
        NativeSlotAdapter<object> | NativeItemsRepeaterAdapter<object>,
      ])[]
    | undefined
  readonly hasAfterChildren: boolean
  readonly hasAfterMount: boolean
}

const adapterPlanCache = new WeakMap<
  object,
  CompiledAdapterPlan
>()

function getPropertyPhase(
  adapter: NativeAdapter<object> | undefined,
): NativePropertyPhase {
  if (adapter?.kind !== 'property') {
    return 'beforeChildren'
  }
  const phase = adapter.phase ?? 'beforeChildren'
  if (
    phase !== 'beforeChildren' &&
    phase !== 'afterChildren' &&
    phase !== 'afterMount'
  ) {
    throw new TypeError(
      `Unknown native property phase "${String(phase)}".`,
    )
  }
  return phase
}

function compileAdapterPlan(
  adapters: Record<string, NativeAdapter<object> | undefined>,
): CompiledAdapterPlan {
  let changeProperties: Set<string> | undefined
  let beforeControlled:
    | Array<readonly [string, ControlledPropertyAdapter]>
    | undefined
  let afterChildrenControlled:
    | Array<readonly [string, ControlledPropertyAdapter]>
    | undefined
  let afterMountControlled:
    | Array<readonly [string, ControlledPropertyAdapter]>
    | undefined
  let childSlotEntries:
    | Array<
        readonly [
          string,
          NativeSlotAdapter<object> | NativeItemsRepeaterAdapter<object>,
        ]
      >
    | undefined
  let hasAfterChildren = false
  let hasAfterMount = false

  for (const property in adapters) {
    if (!Object.prototype.hasOwnProperty.call(adapters, property)) {
      continue
    }
    const descriptor = adapters[property]
    if (!descriptor) {
      continue
    }
    if (
      descriptor.kind === 'slot' ||
      descriptor.kind === 'itemsRepeater'
    ) {
      ;(childSlotEntries ??= []).push([property, descriptor])
      continue
    }
    if (descriptor.kind === 'property') {
      const phase = getPropertyPhase(descriptor)
      if (phase === 'afterChildren') {
        hasAfterChildren = true
      }
      else if (phase === 'afterMount') {
        hasAfterMount = true
      }
      if (descriptor.controlled) {
        ;(changeProperties ??= new Set()).add(
          descriptor.controlled.changeProperty,
        )
        const pair: readonly [string, ControlledPropertyAdapter] = [
          property,
          descriptor as ControlledPropertyAdapter,
        ]
        if (phase === 'beforeChildren') {
          ;(beforeControlled ??= []).push(pair)
        }
        else if (phase === 'afterChildren') {
          ;(afterChildrenControlled ??= []).push(pair)
        }
        else {
          ;(afterMountControlled ??= []).push(pair)
        }
      }
    }
  }

  return {
    changeProperties,
    controlledByPhase: {
      beforeChildren: beforeControlled,
      afterChildren: afterChildrenControlled,
      afterMount: afterMountControlled,
    },
    childSlotEntries,
    hasAfterChildren,
    hasAfterMount,
  }
}

function isReservedProperty(property: string): boolean {
  return (
    property === 'children' ||
    property === 'key' ||
    property === 'ref'
  )
}

function startsWithOn(property: string): boolean {
  return (
    property.length >= 2 &&
    property.charCodeAt(0) === 111 &&
    property.charCodeAt(1) === 110
  )
}

function isEventProperty(
  target: Record<string, unknown>,
  property: string,
  value: unknown,
): boolean {
  if (
    !startsWithOn(property) ||
    typeof target[property] !== 'function'
  ) {
    return false
  }
  const callback = isSignal(value) ? value.peek() : value
  return typeof callback === 'function'
}

export class RendererPropertyService {
  private readonly ownedProperties = new WeakMap<
    object,
    Map<string, OwnedPropertyValue>
  >()
  private readonly ownedCollections = new WeakMap<
    object,
    Map<string, OwnedPropertyValue[]>
  >()
  private readonly deferredPropertyAssignments: Record<
    DeferredPropertyPhase,
    DeferredPropertyAssignment[]
  > = {
    afterChildren: [],
    afterMount: [],
  }
  private deferredPropertyFlushScheduled = false

  constructor(
    private readonly options: RendererOptions,
    private readonly handleError: RendererErrorHandler,
    private readonly inspector: RendererInspectorRuntime,
  ) {}

  private schedulePropertyAssignment(
    phase: NativePropertyPhase,
    scope: ReactiveScope,
    assign: () => void,
  ): void {
    if (phase === 'beforeChildren') {
      assign()
      return
    }

    this.deferredPropertyAssignments[phase].push({
      scope,
      assign,
    })
    if (this.deferredPropertyFlushScheduled) {
      return
    }
    this.deferredPropertyFlushScheduled = true
    afterReactiveFlush(() => {
      this.deferredPropertyFlushScheduled = false
      let firstError: unknown
      for (const deferredPhase of [
        'afterChildren',
        'afterMount',
      ] as const) {
        const pending =
          this.deferredPropertyAssignments[
            deferredPhase
          ].splice(0)
        for (const entry of pending) {
          if (!entry.scope.disposed) {
            try {
              entry.assign()
            }
            catch (error) {
              firstError ??= error
            }
          }
        }
      }
      if (firstError !== undefined) {
        throw firstError
      }
    })
  }

  private getReleaseProjected():
    | ((value: object) => void)
    | undefined {
    const release =
      this.options.releaseProjected ??
      this.options.releaseNative
    return typeof release === 'function'
      ? (release as unknown as (value: object) => void)
      : undefined
  }

  private releaseOwnedEntry(
    owned: OwnedPropertyValue,
  ): void {
    if (owned.release) {
      owned.release()
      return
    }
    const release = this.getReleaseProjected()
    if (
      release &&
      typeof owned.value === 'object' &&
      owned.value !== null
    ) {
      release(owned.value)
    }
  }

  private getOwnedPropertyMap(
    target: object,
    scope: ReactiveScope,
  ): Map<string, OwnedPropertyValue> {
    let map = this.ownedProperties.get(target)
    if (!map) {
      map = new Map()
      this.ownedProperties.set(target, map)
      runInScope(scope, () => {
        onCleanup(() => {
          const entries = [...map!.values()].reverse()
          map!.clear()
          this.ownedProperties.delete(target)
          let firstError: unknown
          for (const entry of entries) {
            try {
              this.releaseOwnedEntry(entry)
            }
            catch (error) {
              firstError ??= error
            }
          }
          if (firstError !== undefined) {
            throw firstError
          }
        })
      })
    }
    return map
  }

  private getOwnedCollectionMap(
    target: object,
    scope: ReactiveScope,
  ): Map<string, OwnedPropertyValue[]> {
    let map = this.ownedCollections.get(target)
    if (!map) {
      map = new Map()
      this.ownedCollections.set(target, map)
      runInScope(scope, () => {
        onCleanup(() => {
          const groups = [...map!.values()].reverse()
          map!.clear()
          this.ownedCollections.delete(target)
          let firstError: unknown
          for (const group of groups) {
            for (const entry of [...group].reverse()) {
              try {
                this.releaseOwnedEntry(entry)
              }
              catch (error) {
                firstError ??= error
              }
            }
          }
          if (firstError !== undefined) {
            throw firstError
          }
        })
      })
    }
    return map
  }

  getAdapterPlan(
    adapters:
      | Record<string, NativeAdapter<object> | undefined>
      | undefined,
  ): CompiledAdapterPlan | undefined {
    if (!adapters) {
      return undefined
    }
    let plan = adapterPlanCache.get(adapters)
    if (!plan) {
      plan = compileAdapterPlan(adapters)
      adapterPlanCache.set(adapters, plan)
    }
    return plan
  }

  applyProperties(
    target: object,
    props: Record<string, unknown>,
    componentSetter: ComponentPropertySetter | undefined,
    adapters:
      | Record<string, NativeAdapter<object> | undefined>
      | undefined,
    scope: ReactiveScope,
    phase: NativePropertyPhase = 'beforeChildren',
    plan: CompiledAdapterPlan | undefined =
      this.getAdapterPlan(adapters),
  ): boolean {
    const changeProperties = plan?.changeProperties
    const controlledBindings =
      this.bindControlledProperties(
        target,
        props,
        plan?.controlledByPhase[phase],
        scope,
      )
    let hasPotentialEvents = false

    for (const property in props) {
      if (!Object.prototype.hasOwnProperty.call(props, property)) {
        continue
      }
      if (scope.disposed) {
        return hasPotentialEvents
      }
      if (
        isReservedProperty(property) ||
        changeProperties?.has(property)
      ) {
        continue
      }
      const descriptor = adapters?.[property]
      if (
        descriptor?.kind === 'slot' ||
        descriptor?.kind === 'itemsRepeater'
      ) {
        continue
      }
      const sourceValue = props[property]
      if (startsWithOn(property)) {
        hasPotentialEvents = true
        if (
          isEventProperty(
            target as Record<string, unknown>,
            property,
            sourceValue,
          )
        ) {
          continue
        }
      }
      if (getPropertyPhase(descriptor) !== phase) {
        continue
      }

      const controlledBinding = controlledBindings?.get(property)
      if (isSignal(sourceValue)) {
        if (
          descriptor?.kind === 'property' &&
          descriptor.mode === 'initialOnly'
        ) {
          this.resolveAndAssignProperty(
            target,
            property,
            sourceValue.peek(),
            componentSetter,
            descriptor,
            controlledBinding,
            scope,
            phase,
          )
          continue
        }
        this.bindProperty(
          target,
          property,
          sourceValue,
          undefined,
          componentSetter,
          descriptor,
          controlledBinding,
          scope,
          phase,
        )
      }
      else if (
        this.getResourceObservationKind(
          target,
          property,
          sourceValue,
        )
      ) {
        this.bindProperty(
          target,
          property,
          undefined,
          sourceValue,
          componentSetter,
          descriptor,
          controlledBinding,
          scope,
          phase,
        )
      }
      else {
        this.resolveAndAssignProperty(
          target,
          property,
          sourceValue,
          componentSetter,
          descriptor,
          controlledBinding,
          scope,
          phase,
        )
      }
    }
    return hasPotentialEvents
  }

  applyEvents(
    target: object,
    props: Record<string, unknown>,
    adapters:
      | Record<string, NativeAdapter<object> | undefined>
      | undefined,
    scope: ReactiveScope,
    plan: CompiledAdapterPlan | undefined =
      this.getAdapterPlan(adapters),
  ): void {
    const record = target as Record<string, unknown>
    const controlledChangeProperties = plan?.changeProperties

    for (const property in props) {
      if (!Object.prototype.hasOwnProperty.call(props, property)) {
        continue
      }
      if (
        !startsWithOn(property) ||
        controlledChangeProperties?.has(property)
      ) {
        continue
      }
      const callbackSource = props[property]
      if (!isEventProperty(record, property, callbackSource)) {
        continue
      }

      try {
        const callback = (...args: unknown[]) => {
          if (this.inspector.recordsOperations) {
            this.inspector.record('event.invoke', {
              scopeId:
                getReactiveScopeInspectionId(scope),
              target: describeInspectionTarget(target),
              name: property,
            })
          }
          const current = isSignal(callbackSource)
            ? callbackSource.peek()
            : callbackSource
          const result = (
            current as (...values: unknown[]) => unknown
          )(...args)
          if (
            result !== null &&
            (typeof result === 'object' ||
              typeof result === 'function') &&
            typeof (result as PromiseLike<unknown>).then ===
              'function'
          ) {
            void Promise.resolve(result).then(
              undefined,
              (error) => {
                this.handleError(error, {
                  phase: 'event',
                  target,
                  property,
                }, scope)
              },
            )
          }
        }
        const unsubscribe = (
          record[property] as (handler: unknown) => unknown
        ).call(target, callback)
        if (typeof unsubscribe === 'function') {
          const subscriptionId =
            this.inspector.trackSubscriptions
              ? this.inspector.registerSubscription(
                  'event',
                  scope,
                  target,
                  property,
                )
              : 0
          runInScope(scope, () => {
            onCleanup(() => {
              try {
                ;(unsubscribe as () => void)()
                if (subscriptionId !== 0) {
                  this.inspector.releaseSubscription(
                    subscriptionId,
                  )
                }
              }
              catch (error) {
                if (subscriptionId !== 0) {
                  this.inspector.failSubscription(
                    subscriptionId,
                    error,
                  )
                }
                throw error
              }
            })
          })
        }
      }
      catch (error) {
        this.handleError(error, {
          phase: 'event',
          target,
          property,
        }, scope)
      }
    }
  }

  private bindProperty(
    target: object,
    property: string,
    sourceSignal: ReadonlySignal<unknown> | undefined,
    staticSource: unknown,
    componentSetter: ComponentPropertySetter | undefined,
    adapter: NativeAdapter<object> | undefined,
    controlledBinding: ControlledPropertyBinding | undefined,
    scope: ReactiveScope,
    phase: NativePropertyPhase,
  ): void {
    let resourceRevision: Signal<number> | undefined
    let observedKind: ResourceReference['kind'] | undefined
    let unsubscribe: (() => void) | undefined
    let resourceSubscriptionId: number | undefined
    let cleanupRegistered = false
    let initialized = false

    const stopObserving = (): unknown => {
      const cleanup = unsubscribe
      unsubscribe = undefined
      observedKind = undefined
      const inspectionSubscriptionId =
        resourceSubscriptionId
      resourceSubscriptionId = undefined
      try {
        cleanup?.()
        if (inspectionSubscriptionId !== undefined) {
          this.inspector.releaseSubscription(
            inspectionSubscriptionId,
          )
        }
        return undefined
      }
      catch (error) {
        if (inspectionSubscriptionId !== undefined) {
          this.inspector.failSubscription(
            inspectionSubscriptionId,
            error,
          )
        }
        return error
      }
    }

    runInScope(scope, () => {
      effect(() => {
        if (scope.disposed) {
          return
        }
        const source = sourceSignal
          ? sourceSignal.value
          : staticSource
        let observationError: unknown
        const observationKind = this.getResourceObservationKind(
          target,
          property,
          source,
        )
        if (observationKind) {
          const revision = (resourceRevision ??= signal(0))
          revision.value
          if (observedKind !== observationKind) {
            if (observedKind) {
              observationError = stopObserving()
            }
            observedKind = observationKind
            if (this.options.observeResourceChanges) {
              const cleanup =
                this.options.observeResourceChanges(
                  target,
                  () => {
                    revision.value = revision.peek() + 1
                  },
                  observationKind,
                )
              if (typeof cleanup === 'function') {
                if (scope.disposed) {
                  observedKind = undefined
                  cleanup()
                  return
                }
                if (!cleanupRegistered) {
                  cleanupRegistered = true
                  runInScope(scope, () => {
                    onCleanup(() => {
                      const error = stopObserving()
                      if (error !== undefined) {
                        throw error
                      }
                    })
                  })
                }
                resourceSubscriptionId =
                  this.inspector.trackSubscriptions
                    ? this.inspector.registerSubscription(
                        'resource',
                        scope,
                        target,
                        `${property}:${observationKind}`,
                      )
                    : undefined
                unsubscribe = cleanup
              }
            }
          }
        }
        else if (observedKind) {
          observationError = stopObserving()
        }

        if (!initialized || phase === 'beforeChildren') {
          initialized = true
          this.resolveAndAssignProperty(
            target,
            property,
            source,
            componentSetter,
            adapter,
            controlledBinding,
            scope,
            phase,
          )
          if (
            observationError !== undefined &&
            !scope.disposed
          ) {
            this.handleError(
              observationError,
              { phase: 'event', target, property },
              scope,
            )
          }
          return
        }

        this.schedulePropertyAssignment(
          phase,
          scope,
          () => {
            this.resolveAndAssignProperty(
              target,
              property,
              source,
              componentSetter,
              adapter,
              controlledBinding,
              scope,
              phase,
            )
            if (
              observationError !== undefined &&
              !scope.disposed
            ) {
              this.handleError(
                observationError,
                { phase: 'event', target, property },
                scope,
              )
            }
          },
        )
      })
    })
  }

  private getResourceObservationKind(
    target: object,
    property: string,
    value: unknown,
  ): ResourceReference['kind'] | undefined {
    if (isResourceReference(value)) {
      return value.kind
    }
    return this.options.getResourceObservationKind?.(
      property,
      value,
      target,
    )
  }

  private assignPropertyCore(
    target: object,
    property: string,
    value: unknown,
    componentSetter: ComponentPropertySetter | undefined,
    adapter: NativeAdapter<object> | undefined,
    controlledBinding: ControlledPropertyBinding | undefined,
    scope: ReactiveScope,
  ): void {
    if (adapter?.kind === 'collection') {
      const values = requireNativeArray(value, property)
      const mappedValues: unknown[] = []
      const newOwned: OwnedPropertyValue[] = []
      const releaseList = (
        entries: readonly OwnedPropertyValue[],
      ): unknown => {
        let firstError: unknown
        for (const entry of [...entries].reverse()) {
          try {
            this.releaseOwnedEntry(entry)
          }
          catch (failure) {
            firstError ??= failure
          }
        }
        return firstError
      }
      try {
        if (adapter.map) {
          for (let index = 0; index < values.length; index += 1) {
            const converted = adapter.map(
              values[index],
              index,
              target,
            )
            if (isOwnedPropertyValue(converted)) {
              newOwned.push(converted)
              mappedValues.push(converted.value)
            }
            else {
              mappedValues.push(converted)
            }
          }
        }
        else {
          mappedValues.push(...values)
        }
        replaceNativeCollection(
          adapter.get(target),
          mappedValues,
          adapter.label ??
            `${target.constructor.name}.${property}`,
        )
      }
      catch (error) {
        const rollbackError = releaseList(newOwned)
        if (rollbackError !== undefined) {
          throw new AggregateError(
            [error, rollbackError],
            `${target.constructor.name}.${property} collection update and owned value rollback failed.`,
          )
        }
        throw error
      }

      const previousOwned =
        this.ownedCollections.get(target)?.get(property) ?? []
      if (scope.disposed) {
        const disposeError = releaseList(newOwned)
        if (disposeError !== undefined) {
          throw disposeError
        }
        return
      }
      if (newOwned.length > 0) {
        this.getOwnedCollectionMap(target, scope).set(
          property,
          newOwned,
        )
      }
      else {
        this.ownedCollections.get(target)?.delete(property)
      }
      const retained = new Set(
        newOwned.map((entry) => entry.value),
      )
      const toRelease = previousOwned.filter(
        (entry) => !retained.has(entry.value),
      )
      const releaseError = releaseList(toRelease)
      if (releaseError !== undefined) {
        throw releaseError
      }
      return
    }

    if (adapter?.kind === 'property') {
      if (adapter.coerce) {
        value = adapter.coerce(value, target)
      }
      if (adapter.controlled) {
        if (controlledBinding) {
          controlledBinding.desiredValue = value
          controlledBinding.hasDesiredValue = true
          controlledBinding.revision += 1
        }
        this.writeControlledProperty(
          target,
          property,
          value,
          adapter.controlled,
          controlledBinding?.suppressor,
        )
        return
      }
      if (adapter.set) {
        adapter.set(target, value)
        return
      }
    }

    if (componentSetter?.(target, property, value)) {
      return
    }

    const namedSetter =
      this.options.propertySetters?.[property]
    if (namedSetter) {
      namedSetter(target, value, scope)
      return
    }

    if (
      this.options.setProperty?.(
        target,
        property,
        value,
      )
    ) {
      return
    }

    if (property in target) {
      ;(target as Record<string, unknown>)[property] = value
      return
    }

    if (this.options.onUnknownProperty) {
      this.options.onUnknownProperty(
        target,
        property,
        value,
      )
      return
    }

    throw new Error(
      `Unknown JSX property ${target.constructor.name}.${property}.`,
    )
  }

  private resolveAndAssignProperty(
    target: object,
    property: string,
    source: unknown,
    componentSetter: ComponentPropertySetter | undefined,
    adapter: NativeAdapter<object> | undefined,
    controlledBinding: ControlledPropertyBinding | undefined,
    scope: ReactiveScope,
    phase: NativePropertyPhase,
  ): void {
    if (this.inspector.recordsOperations) {
      this.inspector.record('property.apply', {
        scopeId: getReactiveScopeInspectionId(scope),
        target: describeInspectionTarget(target),
        property,
        name: phase,
      })
    }
    const previousOwned =
      this.ownedProperties.get(target)?.get(property)
    const namedConverter =
      this.options.propertyConverters?.[property]
    const globalConverter = this.options.convertProperty

    let value = source
    let owned: OwnedPropertyValue | undefined

    if (
      isResourceReference(source) ||
      namedConverter !== undefined ||
      globalConverter !== undefined
    ) {
      try {
        if (isResourceReference(value)) {
          if (this.inspector.recordsOperations) {
            this.inspector.record('resource.resolve', {
              scopeId: getReactiveScopeInspectionId(scope),
              target: describeInspectionTarget(target),
              property,
              name: `${value.kind}:${value.key}`,
            })
          }
          if (!this.options.resolveResource) {
            if (value.fallback !== undefined) {
              value = value.fallback
            }
            else {
              throw new Error(
                `No resource resolver is configured for "${value.key}".`,
              )
            }
          }
          else {
            value = this.options.resolveResource(
              value.key,
              value.fallback,
              target,
              value.kind,
            )
          }
        }

        let conversionContext:
          | {
              readonly previousOwned: unknown
              readonly releaseProjected:
                | ((value: object) => void)
                | undefined
              readonly scope: ReactiveScope
            }
          | undefined

        if (namedConverter) {
          conversionContext = {
            previousOwned: previousOwned?.value,
            releaseProjected: this.getReleaseProjected(),
            scope,
          }
          const converted = namedConverter(
            target,
            value,
            property,
            conversionContext,
          )
          if (isOwnedPropertyValue(converted)) {
            owned = converted
            value = converted.value
          }
          else {
            value = converted
          }
        }

        if (globalConverter) {
          const intermediateOwned = owned
          if (!conversionContext) {
            conversionContext = {
              previousOwned: previousOwned?.value,
              releaseProjected: this.getReleaseProjected(),
              scope,
            }
          }
          let converted: unknown
          try {
            converted = globalConverter(
              target,
              value,
              property,
              conversionContext,
            )
          }
          catch (error) {
            if (
              intermediateOwned &&
              !Object.is(intermediateOwned.value, previousOwned?.value)
            ) {
              let releaseError: unknown
              try {
                this.releaseOwnedEntry(intermediateOwned)
              }
              catch (failure) {
                releaseError = failure
              }
              if (releaseError !== undefined) {
                throw new AggregateError(
                  [error, releaseError],
                  `${target.constructor.name}.${property} conversion and owned value rollback failed.`,
                )
              }
            }
            throw error
          }
          if (isOwnedPropertyValue(converted)) {
            if (
              intermediateOwned &&
              !Object.is(intermediateOwned.value, converted.value) &&
              !Object.is(intermediateOwned.value, previousOwned?.value)
            ) {
              this.releaseOwnedEntry(intermediateOwned)
            }
            owned = converted
            value = converted.value
          }
          else {
            if (
              intermediateOwned &&
              !Object.is(converted, intermediateOwned.value) &&
              !Object.is(intermediateOwned.value, previousOwned?.value)
            ) {
              this.releaseOwnedEntry(intermediateOwned)
            }
            if (
              intermediateOwned &&
              !Object.is(converted, intermediateOwned.value)
            ) {
              owned = undefined
            }
            value = converted
          }
        }
      }
      catch (error) {
        this.handleError(error, {
          phase: 'property',
          target,
          property,
        }, scope)
        return
      }
    }

    try {
      this.assignPropertyCore(
        target,
        property,
        value,
        componentSetter,
        adapter,
        controlledBinding,
        scope,
      )
    }
    catch (error) {
      let releaseError: unknown
      if (
        owned &&
        !Object.is(owned.value, previousOwned?.value)
      ) {
        try {
          this.releaseOwnedEntry(owned)
        }
        catch (failure) {
          releaseError = failure
        }
      }
      this.handleError(
        releaseError === undefined
          ? error
          : new AggregateError(
              [error, releaseError],
              `${target.constructor.name}.${property} assignment and owned value rollback failed.`,
            ),
        {
          phase: 'property',
          target,
          property,
        },
        scope,
      )
      return
    }

    if (owned === undefined && previousOwned === undefined) {
      return
    }

    if (scope.disposed) {
      if (
        owned &&
        !Object.is(owned.value, previousOwned?.value)
      ) {
        try {
          this.releaseOwnedEntry(owned)
        }
        catch (releaseError) {
          this.handleError(releaseError, {
            phase: 'property',
            target,
            property,
          }, scope)
        }
      }
      return
    }

    if (owned) {
      this.getOwnedPropertyMap(target, scope).set(
        property,
        owned,
      )
      if (
        previousOwned &&
        !Object.is(previousOwned.value, owned.value)
      ) {
        try {
          this.releaseOwnedEntry(previousOwned)
        }
        catch (releaseError) {
          this.handleError(releaseError, {
            phase: 'property',
            target,
            property,
          }, scope)
        }
      }
    }
    else if (previousOwned) {
      this.ownedProperties.get(target)?.delete(property)
      try {
        this.releaseOwnedEntry(previousOwned)
      }
      catch (releaseError) {
        this.handleError(releaseError, {
          phase: 'property',
          target,
          property,
        }, scope)
      }
    }
  }

  private writeControlledProperty(
    target: object,
    property: string,
    value: unknown,
    controlled: NonNullable<
      Extract<NativeAdapter<object>, { kind: 'property' }>['controlled']
    >,
    suppressor: ChangeEchoSuppressor<unknown> | undefined,
  ): void {
    const current = controlled.read(target)
    const equals = controlled.equals ?? Object.is
    if (equals(value, current)) {
      return
    }

    suppressor?.record(value)
    try {
      controlled.write(target, value)
    }
    catch (error) {
      suppressor?.clear()
      if (controlled.rollback) {
        suppressor?.record(current)
        try {
          controlled.rollback(
            target,
            current,
            value,
            error,
          )
        }
        catch (rollbackError) {
          throw new AggregateError(
            [error, rollbackError],
            `${target.constructor.name}.${property} write and rollback failed.`,
          )
        }
        finally {
          suppressor?.finishWrite()
        }
      }
      throw error
    }
    finally {
      suppressor?.finishWrite()
    }
  }

  private bindControlledProperties(
    target: object,
    props: Record<string, unknown>,
    controlledEntries:
      | readonly (readonly [string, ControlledPropertyAdapter])[]
      | undefined,
    scope: ReactiveScope,
  ): Map<string, ControlledPropertyBinding> | undefined {
    if (!controlledEntries || controlledEntries.length === 0) {
      return undefined
    }
    let bindings: Map<string, ControlledPropertyBinding> | undefined

    for (let i = 0; i < controlledEntries.length; i += 1) {
      const [property, adapter] = controlledEntries[i]!
      const controlled = adapter.controlled
      const callbackSource =
        props[controlled.changeProperty]
      if (
        !isSignal(callbackSource) &&
        typeof callbackSource !== 'function'
      ) {
        continue
      }

      const suppressor =
        new ChangeEchoSuppressor<unknown>({
          mode: controlled.echo,
          equals: controlled.equals,
          maxPending: controlled.maxPendingWrites,
        })
      const binding: ControlledPropertyBinding = {
        suppressor,
        desiredValue: undefined,
        hasDesiredValue: false,
        revision: 0,
      }

      try {
        const cleanup = controlled.subscribe(
          target,
          () => {
            if (this.inspector.recordsOperations) {
              this.inspector.record('event.invoke', {
                scopeId:
                  getReactiveScopeInspectionId(scope),
                target: describeInspectionTarget(target),
                name: controlled.changeProperty,
              })
            }
            const value = controlled.read(target)
            if (suppressor.consume(value)) {
              return
            }
            const revision = binding.revision
            const callback = isSignal(callbackSource)
              ? callbackSource.peek()
              : callbackSource
            let callbackError: unknown
            try {
              if (typeof callback === 'function') {
                callback(value, target)
              }
            }
            catch (error) {
              callbackError = error
            }

            afterReactiveFlush(() => {
              let reassertError: unknown
              if (
                !scope.disposed &&
                binding.hasDesiredValue &&
                binding.revision === revision
              ) {
                try {
                  this.writeControlledProperty(
                    target,
                    property,
                    binding.desiredValue,
                    controlled,
                    suppressor,
                  )
                }
                catch (error) {
                  reassertError = error
                }
              }

              if (
                callbackError !== undefined &&
                reassertError !== undefined
              ) {
                this.handleError(
                  new AggregateError(
                    [callbackError, reassertError],
                    `${target.constructor.name}.${property} change callback and model reassertion failed.`,
                  ),
                  {
                    phase: 'event',
                    target,
                    property: controlled.changeProperty,
                  },
                  scope,
                )
              }
              else if (callbackError !== undefined) {
                this.handleError(
                  callbackError,
                  {
                    phase: 'event',
                    target,
                    property: controlled.changeProperty,
                  },
                  scope,
                )
              }
              else if (reassertError !== undefined) {
                this.handleError(
                  reassertError,
                  {
                    phase: 'property',
                    target,
                    property,
                  },
                  scope,
                )
              }
            })
          },
        )
        ;(bindings ??= new Map()).set(property, binding)
        runInScope(scope, () => {
          if (typeof cleanup === 'function') {
            const subscriptionId =
              this.inspector.trackSubscriptions
                ? this.inspector.registerSubscription(
                    'event',
                    scope,
                    target,
                    controlled.changeProperty,
                  )
                : 0
            onCleanup(() => {
              try {
                suppressor.clear()
                cleanup()
                if (subscriptionId !== 0) {
                  this.inspector.releaseSubscription(
                    subscriptionId,
                  )
                }
              }
              catch (error) {
                if (subscriptionId !== 0) {
                  this.inspector.failSubscription(
                    subscriptionId,
                    error,
                  )
                }
                throw error
              }
            })
          }
          else {
            onCleanup(() => {
              suppressor.clear()
            })
          }
        })
      }
      catch (error) {
        this.handleError(error, {
          phase: 'event',
          target,
          property,
        }, scope)
      }
    }

    return bindings
  }
}

import type {
  NativeItemsRepeaterAdapter,
  NativeItemsRepeaterData,
} from './adapters'
import {
  batch,
  createScope,
  effect,
  flushScopeBeforeCleanups,
  flushScopeMounts,
  runInScope,
  setReactiveScopeInspection,
  signal,
  untrack,
  type ReactiveScope,
  type Signal,
} from '../core/reactive'
import {
  syncNativeCollection,
  type NativeCollection,
} from './renderer-children'
import type { RendererErrorContext } from './renderer'
import type { Child, Key } from '../core/vnode'

interface ItemsRepeaterChildController {
  dispose(): void
}

interface ItemsRepeaterEntry {
  readonly host: object
  readonly mountHost: object
  readonly scope: ReactiveScope
  readonly controller: ItemsRepeaterChildController
  readonly item: Signal<unknown>
  readonly index: Signal<number>
  readonly inspectionNodeId: number
  readonly mountHostInspectionNodeId?: number
  keyToken: string | undefined
  pooled: boolean
  reserved: boolean
}

interface ItemDescriptor {
  readonly key: Key
  readonly token: string
  readonly item: unknown
  readonly index: number
  readonly sourceValue: unknown
}

export interface RendererItemsRepeaterHost {
  createItemController(
    host: object,
    scope: ReactiveScope,
    child: Child,
  ): ItemsRepeaterChildController
  handleError(
    error: unknown,
    context: RendererErrorContext,
    scope: ReactiveScope,
  ): void
  registerNative(
    host: object,
    scope: ReactiveScope,
  ): number
  releaseNative(
    value: object,
    id: number,
    owned: boolean,
  ): void
  releaseProjected?(value: object): void
}

export interface RendererItemsRepeaterController {
  dispose(): void
}

export class RendererItemsRepeaterService {
  constructor(
    private readonly host: RendererItemsRepeaterHost,
  ) {}

  bind(
    instance: object,
    data: NativeItemsRepeaterData,
    adapter: NativeItemsRepeaterAdapter<object>,
    scope: ReactiveScope,
  ): RendererItemsRepeaterController {
    const entries = new Set<ItemsRepeaterEntry>()
    const entryByHost = new Map<object, ItemsRepeaterEntry>()
    const activeByKey = new Map<string, ItemsRepeaterEntry>()
    const pooledByKey = new Map<string, ItemsRepeaterEntry>()
    const pool: ItemsRepeaterEntry[] = []
    const preservedKeys = new Set<string>()
    const tokenByKey = new Map<Key, string>()
    const sourceValueByToken = new Map<string, unknown>()
    const releasedProjected = new Set<object>()
    let descriptors = new Map<string, ItemDescriptor>()
    let source: NativeCollection | undefined
    let sourceValues: unknown[] = []
    let factory: unknown
    let nextToken = 1
    let disposed = false
    let updatingSource = false

    const releaseProjectedValue = (
      value: unknown,
    ): unknown => {
      if (
        !this.host.releaseProjected ||
        typeof value !== 'object' ||
        value === null ||
        releasedProjected.has(value)
      ) {
        return undefined
      }
      releasedProjected.add(value)
      try {
        this.host.releaseProjected(value)
        return undefined
      }
      catch (error) {
        return error
      }
    }

    const releaseSourceValues = (
      values: Iterable<unknown>,
      activeValues?: ReadonlySet<unknown>,
    ): unknown => {
      let firstError: unknown
      for (const value of values) {
        if (activeValues?.has(value)) {
          continue
        }
        const error = releaseProjectedValue(value)
        firstError ??= error
      }
      return firstError
    }

    const updateEntry = (
      entry: ItemsRepeaterEntry,
      descriptor: ItemDescriptor,
    ) => {
      entry.keyToken = descriptor.token
      untrack(() => {
        batch(() => {
          entry.item.value = descriptor.item
          entry.index.value = descriptor.index
        })
      })
    }

    const removeFromPool = (entry: ItemsRepeaterEntry) => {
      const index = pool.indexOf(entry)
      if (index >= 0) {
        pool.splice(index, 1)
      }
      if (
        entry.keyToken !== undefined &&
        pooledByKey.get(entry.keyToken) === entry
      ) {
        pooledByKey.delete(entry.keyToken)
      }
      entry.pooled = false
      entry.reserved =
        entry.keyToken !== undefined &&
        preservedKeys.has(entry.keyToken)
    }

    const releaseEntryNative = (
      host: object,
      mountHost: object,
      inspectionNodeId: number,
      mountHostInspectionNodeId?: number,
    ) => {
      let firstError: unknown
      if (mountHostInspectionNodeId !== undefined) {
        try {
          this.host.releaseNative(
            mountHost,
            mountHostInspectionNodeId,
            adapter.ownsElementMountHost === true,
          )
        }
        catch (error) {
          firstError = error
        }
      }
      try {
        this.host.releaseNative(
          host,
          inspectionNodeId,
          true,
        )
      }
      catch (error) {
        firstError ??= error
      }
      if (firstError !== undefined) {
        throw firstError
      }
    }

    const disposeEntry = (
      entry: ItemsRepeaterEntry,
    ): unknown => {
      let firstError: unknown
      try {
        flushScopeBeforeCleanups(entry.scope)
      }
      catch (error) {
        firstError = error
      }
      try {
        entry.controller.dispose()
      }
      catch (error) {
        firstError ??= error
      }
      try {
        entry.scope.dispose()
      }
      catch (error) {
        firstError ??= error
      }
      try {
        releaseEntryNative(
          entry.host,
          entry.mountHost,
          entry.inspectionNodeId,
          entry.mountHostInspectionNodeId,
        )
      }
      catch (error) {
        firstError ??= error
      }
      return firstError
    }

    const createEntry = (
      descriptor: ItemDescriptor,
    ): ItemsRepeaterEntry => {
      const host = adapter.createElementHost()
      const mountHost =
        adapter.getElementMountHost?.(host) ?? host
      const inspectionNodeId =
        this.host.registerNative(host, scope)
      const mountHostInspectionNodeId =
        mountHost === host
          ? undefined
          : this.host.registerNative(mountHost, scope)
      const entryScope = createScope(scope)
      setReactiveScopeInspection(entryScope, {
        kind: 'itemsRepeaterEntry',
      })
      const item = signal<unknown>(descriptor.item)
      const index = signal(descriptor.index)
      let controller: ItemsRepeaterChildController
      try {
        controller = untrack(() =>
          runInScope(entryScope, () => {
            const child = data.renderItem(item, index)
            const created = this.host.createItemController(
              mountHost,
              entryScope,
              child,
            )
            flushScopeMounts(entryScope)
            return created
          }),
        )
      }
      catch (error) {
        let cleanupError: unknown
        try {
          entryScope.dispose()
        }
        catch (disposeError) {
          cleanupError = disposeError
        }
        try {
          releaseEntryNative(
            host,
            mountHost,
            inspectionNodeId,
            mountHostInspectionNodeId,
          )
        }
        catch (releaseError) {
          cleanupError ??= releaseError
        }
        if (cleanupError !== undefined) {
          throw new AggregateError(
            [error, cleanupError],
            'ItemsRepeater entry creation and native release failed.',
          )
        }
        throw error
      }
      const entry: ItemsRepeaterEntry = {
        host,
        mountHost,
        scope: entryScope,
        controller,
        item,
        index,
        inspectionNodeId,
        mountHostInspectionNodeId,
        keyToken: descriptor.token,
        pooled: false,
        reserved: false,
      }
      entries.add(entry)
      entryByHost.set(host, entry)
      return entry
    }

    const getElement = (
      args: { readonly data: unknown },
    ): object => {
      if (disposed) {
        throw new Error(
          'ItemsRepeater requested an element after disposal.',
        )
      }

      const token = adapter.readItemsSourceKey(
        args.data,
        this.host.releaseProjected,
      )
      const descriptor = descriptors.get(token)
      if (!descriptor) {
        throw new Error(
          `ItemsRepeater requested unknown item key "${token}".`,
        )
      }

      const active = activeByKey.get(token)
      if (active) {
        return active.host
      }

      let entry = pooledByKey.get(token)
      if (entry) {
        removeFromPool(entry)
      }
      else {
        let reusableIndex = -1
        for (
          let index = pool.length - 1;
          index >= 0;
          index -= 1
        ) {
          const candidate = pool[index]
          if (!candidate || candidate.reserved) {
            continue
          }
          if (candidate.keyToken === undefined) {
            reusableIndex = index
            break
          }
          if (reusableIndex === -1) {
            reusableIndex = index
          }
        }
        entry = reusableIndex >= 0
          ? pool.splice(reusableIndex, 1)[0]
          : undefined
        if (entry) {
          if (
            entry.keyToken !== undefined &&
            pooledByKey.get(entry.keyToken) === entry
          ) {
            pooledByKey.delete(entry.keyToken)
          }
          entry.pooled = false
          entry.reserved = false
        }
      }

      if (entry) {
        updateEntry(entry, descriptor)
      }
      else {
        entry = createEntry(descriptor)
      }

      activeByKey.set(token, entry)
      return entry.host
    }

    const recycleElement = (
      args: {
        readonly element: object | null | undefined
      },
    ) => {
      if (disposed || !args.element) {
        return
      }
      const entry = entryByHost.get(args.element)
      if (!entry) {
        throw new Error(
          'ItemsRepeater recycled an unknown element.',
        )
      }
      if (entry.pooled) {
        return
      }

      if (
        entry.keyToken !== undefined &&
        activeByKey.get(entry.keyToken) === entry
      ) {
        activeByKey.delete(entry.keyToken)
      }
      entry.pooled = true
      if (
        entry.keyToken !== undefined &&
        descriptors.has(entry.keyToken)
      ) {
        entry.reserved =
          preservedKeys.has(entry.keyToken) ||
          updatingSource
        pooledByKey.set(entry.keyToken, entry)
      }
      else {
        entry.keyToken = undefined
        entry.reserved = false
      }
      pool.push(entry)
    }

    const buildDescriptors = (
      previousActiveValues: ReadonlySet<unknown>,
    ): {
      readonly descriptors: Map<string, ItemDescriptor>
      readonly keys: Set<Key>
      readonly sourceValues: readonly unknown[]
      readonly createdSourceValues: readonly unknown[]
    } => {
      const items = data.readItems()
      const seen = new Set<Key>()
      const nextDescriptors =
        new Map<string, ItemDescriptor>()
      const keys = new Set<Key>()
      const sourceValues: unknown[] = []
      const createdSourceValues: unknown[] = []

      try {
        items.forEach((item, index) => {
          const key = data.getKey(item, index)
          if (seen.has(key)) {
            throw new Error(
              `Duplicate ItemsRepeater key: ${String(key)}`,
            )
          }
          seen.add(key)
          keys.add(key)

          let token = tokenByKey.get(key)
          if (!token) {
            token = String(nextToken)
            nextToken += 1
            tokenByKey.set(key, token)
          }
          let sourceValue = sourceValueByToken.get(token)
          if (!sourceValue) {
            sourceValue =
              adapter.createItemsSourceValue(token)
            sourceValueByToken.set(token, sourceValue)
            createdSourceValues.push(sourceValue)
          }

          nextDescriptors.set(token, {
            key,
            token,
            item,
            index,
            sourceValue,
          })
          sourceValues.push(sourceValue)
        })
      }
      catch (error) {
        const releaseError = releaseSourceValues(
          createdSourceValues,
          previousActiveValues,
        )
        if (releaseError !== undefined) {
          throw new AggregateError(
            [error, releaseError],
            'ItemsRepeater descriptor build and value cleanup failed.',
          )
        }
        throw error
      }

      return {
        descriptors: nextDescriptors,
        keys,
        sourceValues,
        createdSourceValues,
      }
    }

    const trimOrphanedPool = (): unknown => {
      let firstError: unknown
      for (let i = pool.length - 1; i >= 0; i -= 1) {
        const entry = pool[i]!
        if (
          entry.keyToken !== undefined &&
          !descriptors.has(entry.keyToken)
        ) {
          if (pooledByKey.get(entry.keyToken) === entry) {
            pooledByKey.delete(entry.keyToken)
          }
          entry.keyToken = undefined
          entry.reserved = false
        }
      }

      for (
        let i = pool.length - 1;
        i >= 0 && activeByKey.size + pool.length > descriptors.size;
        i -= 1
      ) {
        const entry = pool[i]!
        if (entry.reserved || entry.keyToken !== undefined) {
          continue
        }
        pool.splice(i, 1)
        entries.delete(entry)
        entryByHost.delete(entry.host)
        const error = disposeEntry(entry)
        firstError ??= error
      }
      return firstError
    }

    const applyItems = () => {
      const previousTokens = new Map(tokenByKey)
      const previousSourceValueCache =
        new Map(sourceValueByToken)
      const previousActiveValues = new Set(
        previousSourceValueCache.values(),
      )
      let next: ReturnType<typeof buildDescriptors>
      try {
        next = buildDescriptors(previousActiveValues)
      }
      catch (error) {
        tokenByKey.clear()
        sourceValueByToken.clear()
        for (const [key, token] of previousTokens) {
          tokenByKey.set(key, token)
        }
        for (
          const [token, value] of previousSourceValueCache
        ) {
          sourceValueByToken.set(token, value)
        }
        throw error
      }
      let initialSource: (NativeCollection & object) | undefined
      try {
        initialSource = source
          ? undefined
          : adapter.createItemsSource(next.sourceValues)
      }
      catch (error) {
        tokenByKey.clear()
        sourceValueByToken.clear()
        for (const [key, token] of previousTokens) {
          tokenByKey.set(key, token)
        }
        for (
          const [token, value] of previousSourceValueCache
        ) {
          sourceValueByToken.set(token, value)
        }
        const releaseError = releaseSourceValues(
          next.createdSourceValues,
          new Set(previousSourceValueCache.values()),
        )
        if (releaseError !== undefined) {
          throw new AggregateError(
            [error, releaseError],
            'ItemsRepeater source creation and value cleanup failed.',
          )
        }
        throw error
      }
      const previousDescriptors = descriptors
      const previousSourceValues = [...sourceValues]
      const previousPreservedKeys =
        new Set(preservedKeys)
      const snapshots = [...entries].map((entry) => ({
        entry,
        keyToken: entry.keyToken,
        item: entry.item.peek(),
        index: entry.index.peek(),
        reserved: entry.reserved,
      }))
      let assignedInitialSource = false
      const removedSourceValues: unknown[] = []

      descriptors = next.descriptors
      try {
        const activeKeys = [...activeByKey.keys()]
        preservedKeys.clear()
        for (const token of activeKeys) {
          if (descriptors.has(token)) {
            preservedKeys.add(token)
          }
        }
        for (const entry of pool) {
          entry.reserved =
            entry.keyToken !== undefined &&
            preservedKeys.has(entry.keyToken)
        }
        for (const entry of activeByKey.values()) {
          entry.reserved =
            entry.keyToken !== undefined &&
            preservedKeys.has(entry.keyToken)
        }

        untrack(() => {
          batch(() => {
            for (const entry of activeByKey.values()) {
              if (entry.keyToken === undefined) {
                continue
              }
              const descriptor =
                descriptors.get(entry.keyToken)
              if (descriptor) {
                entry.item.value = descriptor.item
                entry.index.value = descriptor.index
              }
            }
          })
        })

        if (source) {
          const current = [...sourceValues]
          updatingSource = true
          try {
            syncNativeCollection(
              source,
              current,
              next.sourceValues,
              { trackCurrentOnFailure: true },
            )
          }
          catch (error) {
            let rollbackError: unknown
            try {
              syncNativeCollection(
                source,
                current,
                sourceValues,
              )
            }
            catch (rollbackFailure) {
              rollbackError = rollbackFailure
            }
            if (rollbackError !== undefined) {
              throw new AggregateError(
                [error, rollbackError],
                'ItemsRepeater source update and rollback failed.',
              )
            }
            throw error
          }
          finally {
            updatingSource = false
          }
        }
        else {
          source = initialSource!
          assignedInitialSource = true
          updatingSource = true
          try {
            adapter.setItemsSource(instance, source)
          }
          finally {
            updatingSource = false
          }
        }
        sourceValues = [...next.sourceValues]

        for (const [key, token] of tokenByKey) {
          if (!next.keys.has(key)) {
            tokenByKey.delete(key)
            const removedValue =
              sourceValueByToken.get(token)
            sourceValueByToken.delete(token)
            if (removedValue !== undefined) {
              removedSourceValues.push(removedValue)
            }
          }
        }
      }
      catch (error) {
        descriptors = previousDescriptors
        preservedKeys.clear()
        for (const token of previousPreservedKeys) {
          preservedKeys.add(token)
        }
        tokenByKey.clear()
        sourceValueByToken.clear()
        for (const [key, token] of previousTokens) {
          tokenByKey.set(key, token)
        }
        for (
          const [token, value] of previousSourceValueCache
        ) {
          sourceValueByToken.set(token, value)
        }
        let rollbackError: unknown
        try {
          untrack(() => {
            batch(() => {
              for (const snapshot of snapshots) {
                snapshot.entry.keyToken =
                  snapshot.keyToken
                snapshot.entry.item.value = snapshot.item
                snapshot.entry.index.value = snapshot.index
                snapshot.entry.reserved = snapshot.reserved
              }
            })
          })
          if (assignedInitialSource) {
            adapter.clearItemsSource(instance)
            source = undefined
          }
          sourceValues = previousSourceValues
        }
        catch (rollbackFailure) {
          rollbackError = rollbackFailure
        }
        if (initialSource !== undefined) {
          const sourceReleaseError =
            releaseProjectedValue(initialSource)
          rollbackError ??= sourceReleaseError
        }
        const valueReleaseError = releaseSourceValues(
          next.createdSourceValues,
          new Set(previousSourceValueCache.values()),
        )
        rollbackError ??= valueReleaseError

        if (rollbackError !== undefined) {
          throw new AggregateError(
            [error, rollbackError],
            'ItemsRepeater source update and rollback failed.',
          )
        }
        throw error
      }

      const releaseRemovedError = releaseSourceValues(
        removedSourceValues,
        new Set(sourceValueByToken.values()),
      )
      const trimError = trimOrphanedPool()
      const finalizeError = trimError ?? releaseRemovedError
      if (finalizeError !== undefined) {
        throw finalizeError
      }
    }

    try {
      factory = adapter.createElementFactory({
        getElement: (args) => {
          try {
            return getElement(args)
          }
          catch (error) {
            this.host.handleError(
              error,
              { phase: 'items-repeater', target: instance },
              scope,
            )
            throw error
          }
        },
        recycleElement: (args) => {
          try {
            recycleElement(args)
          }
          catch (error) {
            this.host.handleError(
              error,
              { phase: 'items-repeater', target: instance },
              scope,
            )
            throw error
          }
        },
      })
      adapter.setItemTemplate(instance, factory)
      runInScope(scope, () => {
        effect(applyItems)
      })
    }
    catch (error) {
      disposed = true
      let cleanupError: unknown
      try {
        adapter.clearItemsSource(instance)
      }
      catch (failure) {
        cleanupError = failure
      }
      if (factory !== undefined) {
        try {
          adapter.releaseElementFactory(factory)
        }
        catch (failure) {
          cleanupError ??= failure
        }
      }
      for (const entry of entries) {
        const entryError = disposeEntry(entry)
        cleanupError ??= entryError
      }
      const remainingSource = source
      const remainingValues = [...sourceValueByToken.values()]
      entries.clear()
      entryByHost.clear()
      activeByKey.clear()
      pooledByKey.clear()
      pool.length = 0
      preservedKeys.clear()
      descriptors.clear()
      tokenByKey.clear()
      sourceValueByToken.clear()
      source = undefined
      sourceValues = []
      factory = undefined
      if (remainingSource !== undefined) {
        const sourceError = releaseProjectedValue(remainingSource)
        cleanupError ??= sourceError
      }
      const valuesError = releaseSourceValues(remainingValues)
      cleanupError ??= valuesError
      if (cleanupError !== undefined) {
        throw new AggregateError(
          [error, cleanupError],
          'ItemsRepeater setup and cleanup failed.',
        )
      }
      throw error
    }

    return {
      dispose: () => {
        if (disposed) {
          return
        }
        disposed = true
        let firstError: unknown
        try {
          adapter.clearItemsSource(instance)
        }
        catch (error) {
          firstError ??= error
        }
        // WinUI rejects clearing ItemTemplate after realization. Releasing the
        // callback refs detaches JavaScript state while the native shell remains
        // attached until the repeater itself is released.
        try {
          adapter.releaseElementFactory(factory)
        }
        catch (error) {
          firstError ??= error
        }

        for (const entry of entries) {
          const entryError = disposeEntry(entry)
          firstError ??= entryError
        }
        const remainingSource = source
        const remainingValues = [...sourceValueByToken.values()]
        entries.clear()
        entryByHost.clear()
        activeByKey.clear()
        pooledByKey.clear()
        pool.length = 0
        preservedKeys.clear()
        descriptors.clear()
        tokenByKey.clear()
        sourceValueByToken.clear()
        source = undefined
        sourceValues = []
        factory = undefined

        if (remainingSource !== undefined) {
          const sourceError = releaseProjectedValue(remainingSource)
          firstError ??= sourceError
        }
        const valuesError = releaseSourceValues(remainingValues)
        firstError ??= valuesError

        if (firstError !== undefined) {
          throw firstError
        }
      },
    }
  }
}

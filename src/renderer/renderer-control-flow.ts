import {
  batch,
  createScope,
  effect,
  runInScope,
  setReactiveScopeInspection,
  signal,
  untrack,
  type ReactiveScope,
  type Signal,
} from '../core/reactive'
import {
  ChildSyncRestoredError,
  resolveChildAdapter,
  type ChildAdapter,
  type ChildAdapterOptions,
} from './renderer-children'
import {
  RecordState,
  runWithChildSynchronizationErrors,
  type MountedRecord,
} from './renderer-lifecycle'
import type { RendererErrorContext } from './renderer'
import type {
  Child,
  Key,
  ListNode,
  PortalNode,
  SwitchNode,
} from '../core/vnode'

interface ListEntry<Item> {
  readonly key: Key
  readonly item: Signal<Item>
  readonly index: Signal<number>
  active: boolean
  nodes: readonly unknown[]
  record: MountedRecord
}

export interface RendererChildController {
  dispose(): void
}

export interface RendererControlFlowHost {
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
  createChildrenController(
    adapter: ChildAdapter,
    scope: ReactiveScope,
    children: Child,
  ): RendererChildController
  handleError(
    error: unknown,
    context: RendererErrorContext,
    scope: ReactiveScope,
  ): void
  markListEntryCreated(scope: ReactiveScope): void
  markListEntryReused(scope: ReactiveScope): void
}

function collectEntryNodes<Item>(
  entries: readonly ListEntry<Item>[],
): unknown[] {
  const result: unknown[] = []
  for (let i = 0; i < entries.length; i += 1) {
    const nodes = entries[i]!.nodes
    const length = nodes.length
    if (length === 1) {
      result.push(nodes[0])
    }
    else if (length > 1) {
      for (let j = 0; j < length; j += 1) {
        result.push(nodes[j])
      }
    }
  }
  return result
}

export class RendererControlFlowService {
  constructor(
    private readonly options: ChildAdapterOptions,
    private readonly host: RendererControlFlowHost,
  ) {}

  mountDynamic(
    read: () => Child,
    onNodesChanged: (nodes: readonly unknown[]) => void,
    parentScope: ReactiveScope,
    beforeDispose?: () => void,
  ): MountedRecord {
    const scope = createScope(parentScope)
    setReactiveScopeInspection(scope, {
      kind: 'dynamic',
    })
    let current: MountedRecord | undefined

    const record = new RecordState(
      onNodesChanged,
      () => {
        let firstError: unknown
        const cleanup = beforeDispose
        beforeDispose = undefined
        try {
          cleanup?.()
        }
        catch (error) {
          firstError = error
        }
        try {
          current?.dispose()
          current = undefined
        }
        catch (error) {
          firstError ??= error
        }
        try {
          scope.dispose()
        }
        catch (error) {
          firstError ??= error
        }
        if (firstError !== undefined) {
          throw firstError
        }
      },
    )

    runInScope(scope, () => {
      effect(() => {
        current?.dispose()
        current = this.host.mountOwned(
          read,
          (nodes) => record.setNodes(nodes),
          scope,
        )
      })
    })

    return record
  }

  mountSwitch(
    switchNode: SwitchNode,
    onNodesChanged: (nodes: readonly unknown[]) => void,
    parentScope: ReactiveScope,
  ): MountedRecord {
    const scope = createScope(parentScope)
    setReactiveScopeInspection(scope, {
      kind: 'switch',
    })
    let current: MountedRecord | undefined
    let activeBranchIndex: number | undefined
    let activeKeyedValue: unknown
    let activeValueSignal: Signal<unknown> | undefined

    const disposeCurrent = () => {
      if (!current) {
        return
      }
      current.dispose()
      current = undefined
      activeBranchIndex = undefined
      activeKeyedValue = undefined
      activeValueSignal = undefined
    }

    const mountBranch = (
      nextBranchIndex: number,
      nextKeyedValue: unknown,
      nextValueSignal: Signal<unknown> | undefined,
      createBranch: () => Child,
    ) => {
      activeBranchIndex = undefined
      activeKeyedValue = undefined
      activeValueSignal = undefined
      let mounted: MountedRecord
      try {
        mounted = untrack(() =>
          this.host.mountOwned(
            createBranch,
            (nodes) => record.setNodes(nodes),
            scope,
          ),
        )
      }
      catch (error) {
        record.setNodes([])
        throw error
      }
      if (mounted.disposed || scope.disposed) {
        if (!mounted.disposed) {
          mounted.dispose()
        }
        current = undefined
        record.setNodes([])
        return
      }
      current = mounted
      activeBranchIndex = nextBranchIndex
      activeKeyedValue = nextKeyedValue
      activeValueSignal = nextValueSignal
    }

    const record = new RecordState(
      onNodesChanged,
      () => {
        let firstError: unknown
        try {
          disposeCurrent()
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
        if (firstError !== undefined) {
          throw firstError
        }
      },
    )

    runInScope(scope, () => {
      effect(() => {
        let matchedIndex = -1
        let matchedValue: unknown
        try {
          for (
            let index = 0;
            index < switchNode.branches.length;
            index += 1
          ) {
            const candidate = switchNode.branches[index]!.readWhen()
            if (candidate) {
              matchedIndex = index
              matchedValue = candidate
              break
            }
          }
        }
        catch (error) {
          this.host.handleError(
            error,
            { phase: 'children' },
            scope,
          )
          return
        }

        if (matchedIndex >= 0 && matchedIndex === activeBranchIndex) {
          const branch = switchNode.branches[matchedIndex]!
          if (branch.keyed) {
            if (Object.is(activeKeyedValue, matchedValue)) {
              return
            }
            try {
              disposeCurrent()
            }
            catch (error) {
              this.host.handleError(
                error,
                { phase: 'children' },
                scope,
              )
              return
            }
            const render = branch.children
            mountBranch(
              matchedIndex,
              matchedValue,
              undefined,
              () =>
                typeof render === 'function'
                  ? (render as (value: unknown) => Child)(matchedValue)
                  : render,
            )
            return
          }
          if (activeValueSignal) {
            try {
              untrack(() => {
                activeValueSignal!.value = matchedValue
              })
            }
            catch (error) {
              this.host.handleError(
                error,
                { phase: 'children' },
                scope,
              )
            }
          }
          return
        }

        if (matchedIndex === -1 && activeBranchIndex === -1) {
          return
        }

        try {
          disposeCurrent()
        }
        catch (error) {
          this.host.handleError(
            error,
            { phase: 'children' },
            scope,
          )
          return
        }

        if (matchedIndex === -1) {
          if (switchNode.fallback != null) {
            const fallback = switchNode.fallback
            mountBranch(
              -1,
              undefined,
              undefined,
              () => fallback,
            )
          }
          else {
            activeBranchIndex = -1
            record.setNodes([])
          }
          return
        }

        const branch = switchNode.branches[matchedIndex]!
        const render = branch.children
        if (branch.keyed) {
          mountBranch(
            matchedIndex,
            matchedValue,
            undefined,
            () =>
              typeof render === 'function'
                ? (render as (value: unknown) => Child)(matchedValue)
                : render,
          )
        }
        else if (typeof render === 'function') {
          const valueSignal = signal<unknown>(matchedValue)
          mountBranch(
            matchedIndex,
            undefined,
            valueSignal,
            () =>
              (render as (value: Signal<unknown>) => Child)(
                valueSignal,
              ),
          )
        }
        else {
          mountBranch(
            matchedIndex,
            undefined,
            undefined,
            () => render,
          )
        }
      })
    })

    return record
  }

  mountList<Item>(
    list: ListNode<Item>,
    onNodesChanged: (nodes: readonly unknown[]) => void,
    parentScope: ReactiveScope,
  ): MountedRecord {
    const scope = createScope(parentScope)
    setReactiveScopeInspection(scope, {
      kind: 'list',
    })
    let entries: ListEntry<Item>[] = []
    let fallback: MountedRecord | undefined
    let retiredEntries: ListEntry<Item>[] = []
    let retiredFallbacks: MountedRecord[] = []
    const disposeEntries = (
      values: Iterable<ListEntry<Item>>,
    ): {
      readonly error: unknown
      readonly retained: ListEntry<Item>[]
    } => {
      let firstError: unknown
      const retained: ListEntry<Item>[] = []
      for (const entry of values) {
        entry.active = false
        try {
          entry.record.dispose()
        }
        catch (error) {
          firstError ??= error
        }
        if (!entry.record.disposed) {
          retained.push(entry)
        }
      }
      return {
        error: firstError,
        retained,
      }
    }
    const disposeFallbacks = (
      values: Iterable<MountedRecord>,
    ): {
      readonly error: unknown
      readonly retained: MountedRecord[]
    } => {
      let firstError: unknown
      const retained: MountedRecord[] = []
      for (const value of values) {
        try {
          value.dispose()
        }
        catch (error) {
          firstError ??= error
        }
        if (!value.disposed) {
          retained.push(value)
        }
      }
      return {
        error: firstError,
        retained,
      }
    }

    const record = new RecordState(
      onNodesChanged,
      () => {
        let firstError: unknown
        if (fallback) {
          const result = disposeFallbacks([fallback])
          firstError = result.error
          fallback = result.retained[0]
        }
        const retiredFallbackResult =
          disposeFallbacks(retiredFallbacks)
        firstError ??= retiredFallbackResult.error
        retiredFallbacks = retiredFallbackResult.retained
        const entryResult = disposeEntries(entries)
        firstError ??= entryResult.error
        entries = entryResult.retained
        for (const entry of entries) {
          entry.active = true
        }
        const retiredEntryResult =
          disposeEntries(retiredEntries)
        firstError ??= retiredEntryResult.error
        retiredEntries = retiredEntryResult.retained
        try {
          scope.dispose()
        }
        catch (error) {
          firstError ??= error
        }
        if (
          fallback !== undefined ||
          retiredFallbacks.length > 0 ||
          entries.length > 0 ||
          retiredEntries.length > 0
        ) {
          if (firstError === undefined) {
            firstError = new Error(
              'Keyed list cleanup retained undisposed records.',
            )
          }
          throw firstError
        }
        if (firstError !== undefined) {
          throw firstError
        }
      },
    )

    const updateNodes = (
      propagateSynchronizationErrors = false,
      allowCachedCollectionFallback = false,
      skipNativeSynchronization = false,
    ) => {
      const apply = () => {
        if (fallback) {
          record.setNodes(fallback.nodes)
        }
        else {
          record.setNodes(collectEntryNodes(entries))
        }
      }
      if (propagateSynchronizationErrors) {
        runWithChildSynchronizationErrors(
          apply,
          allowCachedCollectionFallback,
          skipNativeSynchronization,
        )
      }
      else {
        apply()
      }
    }

    runInScope(scope, () => {
      effect(() => {
        const items = list.readItems()
        const seenKeys = new Set<Key>()
        const keyedItems = items.length === 0
          ? []
          : items.map((item, visibleIndex) => {
              const index = list.getSourceIndex(
                item,
                visibleIndex,
              )
              const key = list.getKey(item, index)
              if (seenKeys.has(key)) {
                throw new Error(
                  `Duplicate For key: ${String(key)}`,
                )
              }
              seenKeys.add(key)
              return { item, index, key }
            })
        const previousEntries = entries
        const previousFallback = fallback
        const oldEntries = new Map<Key, ListEntry<Item>>()
        for (const entry of previousEntries) {
          if (oldEntries.has(entry.key)) {
            throw new Error(
              `Duplicate existing For key: ${String(entry.key)}`,
            )
          }
          oldEntries.set(entry.key, entry)
        }

        let cleanupError: unknown
        const retiredEntryRetry =
          disposeEntries(retiredEntries)
        cleanupError = retiredEntryRetry.error
        retiredEntries = retiredEntryRetry.retained
        const retiredFallbackRetry =
          disposeFallbacks(retiredFallbacks)
        cleanupError ??= retiredFallbackRetry.error
        retiredFallbacks =
          retiredFallbackRetry.retained

        const nextEntries: ListEntry<Item>[] = []
        const createdEntries: ListEntry<Item>[] = []
        const previousRecordNodes = [...record.nodes]
        const reusedUpdates: Array<{
          readonly entry: ListEntry<Item>
          readonly previousItem: Item
          readonly nextItem: Item
          readonly previousIndex: number
          readonly nextIndex: number
        }> = []
        let nextFallback = previousFallback
        let createdFallback: MountedRecord | undefined
        for (const entry of previousEntries) {
          entry.active = false
        }

        const restoreReusedSignals = (): unknown => {
          if (reusedUpdates.length === 0) {
            return undefined
          }
          let restoreError: unknown
          untrack(() => {
            batch(() => {
              for (const update of reusedUpdates) {
                try {
                  update.entry.item.value = update.previousItem
                  update.entry.index.value = update.previousIndex
                }
                catch (failure) {
                  restoreError ??= failure
                }
              }
            })
          })
          return restoreError
        }

        try {
          if (items.length === 0) {
            if (
              !nextFallback &&
              list.fallback != null
            ) {
              let candidate: MountedRecord | undefined
              candidate = untrack(() =>
                this.host.mount(
                  list.fallback,
                  () => {
                    if (fallback === candidate) {
                      updateNodes()
                    }
                  },
                  scope,
                ),
              )
              createdFallback = candidate
              nextFallback = candidate
            }
          }
          else {
            nextFallback = undefined
          }

          keyedItems.forEach(({ item, index, key }) => {
            const previous = oldEntries.get(key)
            if (previous) {
              oldEntries.delete(key)
              const previousItem = previous.item.peek()
              const previousIndex = previous.index.peek()
              if (
                !Object.is(previousItem, item) ||
                previousIndex !== index
              ) {
                reusedUpdates.push({
                  entry: previous,
                  previousItem,
                  nextItem: item,
                  previousIndex,
                  nextIndex: index,
                })
              }
              this.host.markListEntryReused(scope)
              nextEntries.push(previous)
              return
            }

            const entry: ListEntry<Item> = {
              key,
              item: signal(item),
              index: signal(index),
              active: false,
              nodes: [],
              record:
                undefined as unknown as MountedRecord,
            }
            this.host.markListEntryCreated(scope)
            entry.record = untrack(() =>
              this.host.mountOwned(
                () => list.renderItem(entry.item, entry.index),
                (nodes) => {
                  entry.nodes = nodes
                  if (entry.active) {
                    updateNodes()
                  }
                },
                scope,
              ),
            )
            createdEntries.push(entry)
            nextEntries.push(entry)
          })

          if (reusedUpdates.length > 0) {
            untrack(() => {
              batch(() => {
                for (const update of reusedUpdates) {
                  update.entry.item.value = update.nextItem
                  update.entry.index.value = update.nextIndex
                }
              })
            })
          }
        }
        catch (error) {
          const stagedEntryCleanup =
            disposeEntries(createdEntries)
          cleanupError ??= stagedEntryCleanup.error
          retiredEntries.push(
            ...stagedEntryCleanup.retained,
          )
          if (createdFallback) {
            const stagedFallbackCleanup =
              disposeFallbacks([createdFallback])
            cleanupError ??= stagedFallbackCleanup.error
            retiredFallbacks.push(
              ...stagedFallbackCleanup.retained,
            )
          }
          cleanupError ??= restoreReusedSignals()
          for (const entry of previousEntries) {
            entry.active = true
          }
          if (cleanupError !== undefined) {
            throw new AggregateError(
              [error, cleanupError],
              'Keyed reconciliation and staged cleanup failed.',
            )
          }
          throw error
        }

        entries = nextEntries
        fallback = nextFallback
        let synchronizationError: unknown
        try {
          updateNodes(true)
        }
        catch (error) {
          synchronizationError = error
        }
        if (synchronizationError !== undefined) {
          const nativeStateRestored =
            synchronizationError instanceof
              ChildSyncRestoredError
          const reportedSynchronizationError =
            nativeStateRestored
              ? (
                  synchronizationError as
                    ChildSyncRestoredError
                ).originalError
              : synchronizationError
          entries = previousEntries
          fallback = previousFallback
          cleanupError ??= restoreReusedSignals()
          const restoredNodes = fallback
            ? fallback.nodes
            : collectEntryNodes(entries)
          const restoredNodesMatchPrevious =
            restoredNodes.length ===
              previousRecordNodes.length &&
            restoredNodes.every(
              (node, index) =>
                node === previousRecordNodes[index],
            )
          for (const entry of previousEntries) {
            entry.active = true
          }
          try {
            updateNodes(
              true,
              true,
              nativeStateRestored &&
                restoredNodesMatchPrevious,
            )
          }
          catch (error) {
            cleanupError ??= error
          }
          const stagedEntryCleanup =
            disposeEntries(createdEntries)
          cleanupError ??= stagedEntryCleanup.error
          retiredEntries.push(
            ...stagedEntryCleanup.retained,
          )
          if (createdFallback) {
            const stagedFallbackCleanup =
              disposeFallbacks([createdFallback])
            cleanupError ??= stagedFallbackCleanup.error
            retiredFallbacks.push(
              ...stagedFallbackCleanup.retained,
            )
          }
          if (cleanupError !== undefined) {
            throw new AggregateError(
              [
                reportedSynchronizationError,
                cleanupError,
              ],
              'Keyed native synchronization and rollback failed.',
            )
          }
          throw reportedSynchronizationError
        }

        for (const entry of entries) {
          entry.active = true
        }
        if (oldEntries.size > 0) {
          const removedEntryCleanup =
            disposeEntries(oldEntries.values())
          cleanupError ??= removedEntryCleanup.error
          retiredEntries.push(
            ...removedEntryCleanup.retained,
          )
        }
        if (
          previousFallback &&
          previousFallback !== fallback
        ) {
          const removedFallbackCleanup =
            disposeFallbacks([previousFallback])
          cleanupError ??=
            removedFallbackCleanup.error
          retiredFallbacks.push(
            ...removedFallbackCleanup.retained,
          )
        }
        if (cleanupError !== undefined) {
          throw cleanupError
        }
      }, {
        onError: (error) => {
          this.host.handleError(
            error,
            { phase: 'children' },
            scope,
          )
        },
      })
    })

    return record
  }

  mountPortal(
    portal: PortalNode,
    onNodesChanged: (nodes: readonly unknown[]) => void,
    parentScope: ReactiveScope,
  ): MountedRecord {
    const scope = createScope(parentScope)
    setReactiveScopeInspection(scope, {
      kind: 'portal',
    })
    let controller:
      | RendererChildController
      | undefined
    let target: object | null | undefined

    const record = new RecordState(
      onNodesChanged,
      () => {
        let firstError: unknown
        try {
          controller?.dispose()
          controller = undefined
          target = undefined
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
        if (firstError !== undefined) {
          throw firstError
        }
      },
    )
    record.setNodes([])

    runInScope(scope, () => {
      effect(() => {
        const nextTarget = portal.readTarget()
        if (nextTarget === target) {
          return
        }

        controller?.dispose()
        controller = undefined
        target = nextTarget

        if (!nextTarget) {
          return
        }

        const adapter = resolveChildAdapter(
          this.options,
          nextTarget,
        )
        if (!adapter) {
          throw new Error(
            `${nextTarget.constructor.name} cannot host portal children.`,
          )
        }

        controller =
          this.host.createChildrenController(
            adapter,
            scope,
            portal.children,
          )
      }, {
        onError: (error) => {
          this.host.handleError(
            error,
            { phase: 'portal', target },
            scope,
          )
        },
      })
    })

    return record
  }
}

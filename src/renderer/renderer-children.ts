import type { NativeSlotAdapter } from './adapters'

export interface NativeCollection {
  readonly length?: number
  readonly size?: number
  getAt?(index: number): unknown
  toArray?(): unknown[]
  insertAt(index: number, value: unknown): void
  removeAt(index: number): void
  append(value: unknown): void
  clear(): void
}

export interface ChildAdapter {
  snapshot(): unknown[]
  sync(
    current: unknown[],
    desired: readonly unknown[],
    allowCachedCollectionFallback?: boolean,
    earlyRemovalProtected?: ReadonlySet<unknown>,
  ): unknown[]
}

export interface ChildAdapterOptions {
  readonly asCollection?: (
    value: unknown,
    owner: object,
  ) => NativeCollection | null | undefined
}

export class ChildSyncHookError extends Error {
  constructor(
    readonly synchronized: unknown[],
    readonly originalError: unknown,
  ) {
    super('Child synchronization hook failed.')
  }
}

export class ChildSyncRestoredError extends Error {
  constructor(readonly originalError: unknown) {
    super(
      originalError instanceof Error
        ? originalError.message
        : String(originalError),
    )
    this.name = 'ChildSyncRestoredError'
  }
}

type AppliedCollectionOp =
  | { readonly kind: 'remove'; readonly index: number }
  | {
      readonly kind: 'insert'
      readonly index: number
      readonly value: unknown
    }
  | { readonly kind: 'append'; readonly value: unknown }

export function syncNativeCollection(
  collection: NativeCollection,
  current: unknown[],
  desired: readonly unknown[],
  options?: {
    readonly earlyRemovalProtected?: ReadonlySet<unknown>
    readonly trackCurrentOnFailure?: boolean
  },
): unknown[] {
  const earlyRemovalProtected = options?.earlyRemovalProtected
  const trackCurrentOnFailure =
    options?.trackCurrentOnFailure === true
  const appliedOps: AppliedCollectionOp[] | undefined =
    trackCurrentOnFailure ? [] : undefined

  const removeAt = (index: number) => {
    collection.removeAt(index)
    appliedOps?.push({ kind: 'remove', index })
  }
  const insertAt = (index: number, value: unknown) => {
    collection.insertAt(index, value)
    appliedOps?.push({ kind: 'insert', index, value })
  }
  const append = (value: unknown) => {
    collection.append(value)
    appliedOps?.push({ kind: 'append', value })
  }

  try {
    const oldLen = current.length
    const newLen = desired.length
    let prefix = 0
    while (
      prefix < oldLen &&
      prefix < newLen &&
      current[prefix] === desired[prefix]
    ) {
      prefix += 1
    }
    if (prefix === oldLen && prefix === newLen) {
      return current
    }

    let oldEnd = oldLen - 1
    let newEnd = newLen - 1
    while (
      oldEnd >= prefix &&
      newEnd >= prefix &&
      current[oldEnd] === desired[newEnd]
    ) {
      oldEnd -= 1
      newEnd -= 1
    }

    // Pure insertion (append, prepend, or middle insert)
    if (prefix > oldEnd) {
      const appendAtEnd = oldEnd + 1 === oldLen
      for (let index = prefix; index <= newEnd; index += 1) {
        if (appendAtEnd) {
          append(desired[index])
        }
        else {
          insertAt(index, desired[index])
        }
      }
      current.splice(0, current.length, ...desired)
      return current
    }

    // Pure removal
    if (prefix > newEnd) {
      for (let index = oldEnd; index >= prefix; index -= 1) {
        removeAt(index)
      }
      current.splice(0, current.length, ...desired)
      return current
    }

    // General middle reconciliation via key/identity Map + O(M log M) LIS
    const oldMidLen = oldEnd - prefix + 1
    const newMidLen = newEnd - prefix + 1

    const newIndexMap = new Map<unknown, number | number[]>()
    for (let j = 0; j < newMidLen; j += 1) {
      const value = desired[prefix + j]
      const existing = newIndexMap.get(value)
      if (existing === undefined) {
        newIndexMap.set(value, j)
      }
      else if (typeof existing === 'number') {
        newIndexMap.set(value, [existing, j])
      }
      else {
        existing.push(j)
      }
    }

    let duplicateCursors: Map<unknown, number> | undefined
    const oldToNew = new Int32Array(oldMidLen)
    const newToOld = new Int32Array(newMidLen)
    oldToNew.fill(-1)
    newToOld.fill(-1)

    for (let i = 0; i < oldMidLen; i += 1) {
      const value = current[prefix + i]
      const entry = newIndexMap.get(value)
      if (entry === undefined) {
        continue
      }
      let newRel: number
      if (typeof entry === 'number') {
        newRel = entry
        newIndexMap.delete(value)
      }
      else {
        duplicateCursors ??= new Map()
        const cursor = duplicateCursors.get(value) ?? 0
        if (cursor >= entry.length) {
          continue
        }
        newRel = entry[cursor]!
        duplicateCursors.set(value, cursor + 1)
      }
      oldToNew[i] = newRel
      newToOld[newRel] = i
    }

    // Patience sorting LIS on matched old indices in desired order
    const tails: number[] = []
    const prev = new Int32Array(newMidLen)
    prev.fill(-1)
    for (let j = 0; j < newMidLen; j += 1) {
      const oldIdx = newToOld[j]!
      if (oldIdx === -1) {
        continue
      }
      let lo = 0
      let hi = tails.length
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (newToOld[tails[mid]!]! < oldIdx) {
          lo = mid + 1
        }
        else {
          hi = mid
        }
      }
      if (lo > 0) {
        prev[j] = tails[lo - 1]!
      }
      tails[lo] = j
    }

    const inLIS = new Uint8Array(newMidLen)
    let lisCursor = tails.length > 0 ? tails[tails.length - 1]! : -1
    while (lisCursor !== -1) {
      inLIS[lisCursor] = 1
      lisCursor = prev[lisCursor]!
    }

    // Pass A: remove unmatched (non-protected) and non-LIS moved elements right-to-left
    let liveLength = oldLen
    let deferredProtectedCount = 0
    for (let i = oldMidLen - 1; i >= 0; i -= 1) {
      const newRel = oldToNew[i]!
      if (newRel !== -1 && inLIS[newRel] === 1) {
        continue
      }
      if (
        newRel === -1 &&
        earlyRemovalProtected?.has(current[prefix + i])
      ) {
        deferredProtectedCount += 1
        continue
      }
      removeAt(prefix + i)
      liveLength -= 1
    }

    // Pass B: insert new and moved elements around the in-place LIS anchor elements
    if (deferredProtectedCount === 0) {
      for (let j = 0; j < newMidLen; j += 1) {
        if (inLIS[j] === 1) {
          continue
        }
        const targetIndex = prefix + j
        if (targetIndex === liveLength) {
          append(desired[targetIndex])
        }
        else {
          insertAt(targetIndex, desired[targetIndex])
        }
        liveLength += 1
      }
    }
    else {
      // 1 = LIS anchor, 0 = deferred earlyRemovalProtected element
      const remainingKinds: number[] = []
      for (let i = 0; i < oldMidLen; i += 1) {
        const newRel = oldToNew[i]!
        if (newRel !== -1 && inLIS[newRel] === 1) {
          remainingKinds.push(1)
        }
        else if (
          newRel === -1 &&
          earlyRemovalProtected?.has(current[prefix + i])
        ) {
          remainingKinds.push(0)
        }
      }

      const protectedLiveIndices: number[] = []
      let liveCursor = prefix
      let slotIdx = 0
      for (let j = 0; j < newMidLen; j += 1) {
        if (inLIS[j] === 1) {
          while (
            slotIdx < remainingKinds.length &&
            remainingKinds[slotIdx] === 0
          ) {
            protectedLiveIndices.push(liveCursor)
            liveCursor += 1
            slotIdx += 1
          }
          liveCursor += 1
          slotIdx += 1
          continue
        }
        if (liveCursor === liveLength) {
          append(desired[prefix + j])
        }
        else {
          insertAt(liveCursor, desired[prefix + j])
        }
        liveCursor += 1
        liveLength += 1
      }
      while (slotIdx < remainingKinds.length) {
        if (remainingKinds[slotIdx] === 0) {
          protectedLiveIndices.push(liveCursor)
        }
        liveCursor += 1
        slotIdx += 1
      }
      for (
        let k = protectedLiveIndices.length - 1;
        k >= 0;
        k -= 1
      ) {
        removeAt(protectedLiveIndices[k]!)
        liveLength -= 1
      }
    }

    current.splice(0, current.length, ...desired)
    return current
  }
  catch (error) {
    if (appliedOps) {
      for (const op of appliedOps) {
        if (op.kind === 'remove') {
          current.splice(op.index, 1)
        }
        else if (op.kind === 'insert') {
          current.splice(op.index, 0, op.value)
        }
        else {
          current.push(op.value)
        }
      }
    }
    throw error
  }
}

class CollectionAdapter implements ChildAdapter {
  constructor(readonly collection: NativeCollection) {}

  snapshot(): unknown[] {
    if (typeof this.collection.toArray === 'function') {
      return [...this.collection.toArray()]
    }

    const length =
      this.collection.length ??
      this.collection.size ??
      0
    if (
      length === 0 ||
      typeof this.collection.getAt !== 'function'
    ) {
      return []
    }

    return Array.from(
      { length },
      (_, index) => this.collection.getAt?.(index),
    )
  }

  sync(
    current: unknown[],
    desired: readonly unknown[],
    _allowCachedCollectionFallback?: boolean,
    earlyRemovalProtected?: ReadonlySet<unknown>,
  ): unknown[] {
    const original = [...current]
    try {
      return syncNativeCollection(
        this.collection,
        current,
        desired,
        { earlyRemovalProtected },
      )
    }
    catch (error) {
      let rollbackError: unknown
      try {
        this.collection.clear()
        for (const node of original) {
          this.collection.append(node)
        }
        current.splice(0, current.length, ...original)
      }
      catch (failure) {
        rollbackError = failure
      }
      if (rollbackError !== undefined) {
        throw new AggregateError(
          [error, rollbackError],
          'Child collection synchronization and rollback failed.',
        )
      }
      throw new ChildSyncRestoredError(error)
    }
  }
}

class GetterCollectionAdapter implements ChildAdapter {
  private ownedCollections = new Set<NativeCollection>()
  private activeCollection: NativeCollection | undefined

  constructor(
    readonly options: ChildAdapterOptions,
    readonly get: (owner: object) => unknown,
    readonly owner: object,
  ) {}

  snapshot(): unknown[] {
    const adapter = this.resolve()
    this.activeCollection = adapter.collection
    this.ownedCollections.add(adapter.collection)
    return adapter.snapshot()
  }

  sync(
    current: unknown[],
    desired: readonly unknown[],
    allowCachedCollectionFallback = false,
    earlyRemovalProtected?: ReadonlySet<unknown>,
  ): unknown[] {
    let collection: NativeCollection
    let resolveError: unknown
    try {
      collection = this.resolve().collection
    }
    catch (error) {
      resolveError = error
      if (
        !allowCachedCollectionFallback ||
        this.ownedCollections.size === 0
      ) {
        throw error
      }
      collection = [...this.ownedCollections].at(-1)!
    }

    try {
      if (
        this.activeCollection === collection &&
        this.ownedCollections.size === 1
      ) {
        return new CollectionAdapter(collection).sync(
          current,
          desired,
          false,
          earlyRemovalProtected,
        )
      }
      return this.rebuild(collection, current, desired)
    }
    catch (syncError) {
      if (resolveError !== undefined) {
        throw new AggregateError(
          [resolveError, syncError],
          'Collection slot getter resolution and cached synchronization failed.',
        )
      }
      throw syncError
    }
  }

  private rebuild(
    collection: NativeCollection,
    current: readonly unknown[],
    desired: readonly unknown[],
  ): unknown[] {
    const candidates = new Set(this.ownedCollections)
    candidates.add(collection)
    const failedCollections = new Set<NativeCollection>()
    const clearErrors: unknown[] = []
    for (const candidate of candidates) {
      try {
        candidate.clear()
      }
      catch (error) {
        failedCollections.add(candidate)
        clearErrors.push(error)
      }
    }

    if (clearErrors.length > 0) {
      let rollbackError: unknown
      try {
        this.restore(collection, current)
      }
      catch (error) {
        rollbackError = error
      }
      this.activeCollection = undefined
      this.ownedCollections = new Set([
        ...failedCollections,
        collection,
      ])
      const clearError = clearErrors.length === 1
        ? clearErrors[0]
        : new AggregateError(
            clearErrors,
            'Clearing previous collection slots failed.',
          )
      if (rollbackError !== undefined) {
        throw new AggregateError(
          [clearError, rollbackError],
          'Collection slot synchronization and rollback failed.',
        )
      }
      throw new ChildSyncRestoredError(clearError)
    }

    try {
      for (const node of desired) {
        collection.append(node)
      }
    }
    catch (error) {
      try {
        this.restore(collection, current)
        this.activeCollection = collection
        this.ownedCollections = new Set([collection])
      }
      catch (rollbackError) {
        this.activeCollection = undefined
        this.ownedCollections.add(collection)
        throw new AggregateError(
          [error, rollbackError],
          'Collection slot synchronization and rollback failed.',
        )
      }
      throw new ChildSyncRestoredError(error)
    }

    this.activeCollection = collection
    this.ownedCollections = new Set([collection])
    return [...desired]
  }

  private restore(
    collection: NativeCollection,
    nodes: readonly unknown[],
  ): void {
    collection.clear()
    for (const node of nodes) {
      collection.append(node)
    }
  }

  private resolve(): CollectionAdapter {
    const collection = nativeCollection(
      this.options,
      this.get(this.owner),
      this.owner,
    )
    if (!collection) {
      throw new Error(
        `${this.owner.constructor.name} collection slot getter no longer resolves a mutable collection.`,
      )
    }
    return new CollectionAdapter(collection)
  }
}

class SinglePropertyAdapter implements ChildAdapter {
  constructor(
    readonly owner: Record<string, unknown>,
    readonly property: string,
  ) {}

  snapshot(): unknown[] {
    const value = this.owner[this.property]
    return value == null ? [] : [value]
  }

  sync(
    current: unknown[],
    desired: readonly unknown[],
    _allowCachedCollectionFallback?: boolean,
    _earlyRemovalProtected?: ReadonlySet<unknown>,
  ): unknown[] {
    if (desired.length > 1) {
      throw new Error(
        `${this.owner.constructor.name}.${this.property} accepts only one JSX child.`,
      )
    }

    const next = desired[0] ?? null
    if (
      current[0] !== next ||
      current.length !== desired.length
    ) {
      this.owner[this.property] = next
    }

    return next == null ? [] : [next]
  }
}

class SyncHookAdapter implements ChildAdapter {
  constructor(
    readonly inner: ChildAdapter,
    readonly beforeSync: (() => void) | undefined,
    readonly afterSync: (() => void) | undefined,
    readonly finallySync: (() => void) | undefined,
  ) {}

  snapshot(): unknown[] {
    return this.inner.snapshot()
  }

  sync(
    current: unknown[],
    desired: readonly unknown[],
    allowCachedCollectionFallback = false,
    earlyRemovalProtected?: ReadonlySet<unknown>,
  ): unknown[] {
    let next: unknown[] | undefined
    let failure: unknown
    try {
      this.beforeSync?.()
      next = this.inner.sync(
        current,
        desired,
        allowCachedCollectionFallback,
        earlyRemovalProtected,
      )
      this.afterSync?.()
    }
    catch (error) {
      failure = error
    }
    try {
      this.finallySync?.()
    }
    catch (error) {
      failure = failure === undefined
        ? error
        : new AggregateError(
            [failure, error],
            'Child synchronization and finalization failed.',
          )
    }
    if (failure !== undefined) {
      if (next) {
        throw new ChildSyncHookError(next, failure)
      }
      throw failure
    }
    return next!
  }
}

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function isNativeCollection(
  value: unknown,
): value is NativeCollection {
  if (!isRecord(value)) {
    return false
  }

  return (
    typeof value.insertAt === 'function' &&
    typeof value.removeAt === 'function' &&
    typeof value.append === 'function' &&
    typeof value.clear === 'function'
  )
}

function nativeCollection(
  options: ChildAdapterOptions,
  value: unknown,
  owner: object,
): NativeCollection | null {
  return (
    options.asCollection?.(value, owner) ??
    (isNativeCollection(value) ? value : null)
  )
}

function collectionAdapter(
  options: ChildAdapterOptions,
  value: unknown,
  owner: object,
): ChildAdapter | null {
  const projected = nativeCollection(options, value, owner)
  return projected
    ? new CollectionAdapter(projected)
    : null
}

export function resolveChildAdapter(
  options: ChildAdapterOptions,
  owner: object,
): ChildAdapter | null {
  const record = owner as Record<string, unknown>

  if ('children' in owner) {
    const adapter = collectionAdapter(
      options,
      record.children,
      owner,
    )
    if (adapter) {
      return adapter
    }
  }

  if ('child' in owner) {
    return new SinglePropertyAdapter(record, 'child')
  }

  if ('content' in owner) {
    return new SinglePropertyAdapter(record, 'content')
  }

  if ('items' in owner) {
    const adapter = collectionAdapter(
      options,
      record.items,
      owner,
    )
    if (adapter) {
      return adapter
    }
  }

  return null
}

export function resolveSlotAdapter(
  options: ChildAdapterOptions,
  owner: object,
  descriptor: NativeSlotAdapter<object>,
): ChildAdapter | null {
  const record = owner as Record<string, unknown>
  const resolved = descriptor.strategy === 'single'
    ? new SinglePropertyAdapter(
      record,
      descriptor.property,
    )
    : descriptor.get
      ? nativeCollection(
          options,
          descriptor.get(owner),
          owner,
        )
        ? new GetterCollectionAdapter(
            options,
            descriptor.get,
            owner,
          )
        : null
      : collectionAdapter(
          options,
          record[descriptor.property],
          owner,
        )
  if (
    !resolved ||
    (
      !descriptor.beforeSync &&
      !descriptor.afterSync &&
      !descriptor.finallySync
    )
  ) {
    return resolved
  }
  return new SyncHookAdapter(
    resolved,
    descriptor.beforeSync
      ? () => descriptor.beforeSync?.(owner)
      : undefined,
    descriptor.afterSync
      ? () => descriptor.afterSync?.(owner)
      : undefined,
    descriptor.finallySync
      ? () => descriptor.finallySync?.(owner)
      : undefined,
  )
}

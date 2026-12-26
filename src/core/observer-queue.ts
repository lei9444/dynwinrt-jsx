interface QueueEntry<Value> {
  readonly value: Value
  readonly order: number
  index: number
}

export interface IntrusiveQueueItem {
  readonly depth: number
  queueIndex: number
  queueOrder: number
}

export class IntrusiveConsumerQueue<Value extends IntrusiveQueueItem> {
  private readonly items: Array<Value | undefined> = []
  private head = 0
  private count = 0
  private nextOrder = 0
  private uniformDepth = -1
  private isHeap = false

  get size(): number {
    return this.count
  }

  has(value: Value): boolean {
    return value.queueIndex !== -1
  }

  add(value: Value): void {
    if (value.queueIndex !== -1) {
      return
    }
    value.queueOrder = this.nextOrder++
    if (this.count === 0) {
      this.items.length = 0
      this.head = 0
      this.uniformDepth = value.depth
      this.isHeap = false
      value.queueIndex = 0
      this.items.push(value)
      this.count = 1
      return
    }
    if (!this.isHeap && value.depth === this.uniformDepth) {
      value.queueIndex = this.items.length
      this.items.push(value)
      this.count += 1
      return
    }
    if (!this.isHeap) {
      this.promoteToHeap()
    }
    const index = this.items.length
    this.items.push(value)
    value.queueIndex = index
    this.count += 1
    this.moveUp(value)
  }

  delete(value: Value): boolean {
    const index = value.queueIndex
    if (index === -1) {
      return false
    }
    value.queueIndex = -1
    this.count -= 1
    if (!this.isHeap) {
      this.items[index] = undefined
      if (this.count === 0) {
        this.reset()
      }
      return true
    }
    const last = this.items.pop()!
    if (this.count === 0) {
      this.reset()
      return true
    }
    if (last !== value) {
      this.place(last, index)
      const parentIndex = (index - 1) >> 1
      const parent =
        parentIndex >= 0 ? this.items[parentIndex] : undefined
      if (parent && this.precedes(last, parent)) {
        this.moveUp(last)
      }
      else {
        this.moveDown(last)
      }
    }
    return true
  }

  take(): Value | undefined {
    if (this.count === 0) {
      return undefined
    }
    if (!this.isHeap) {
      while (this.items[this.head] === undefined) {
        this.head += 1
      }
      const value = this.items[this.head]!
      this.items[this.head] = undefined
      this.head += 1
      value.queueIndex = -1
      this.count -= 1
      if (this.count === 0) {
        this.reset()
      }
      else if (
        this.head >= 256 &&
        this.head * 2 >= this.items.length
      ) {
        this.compactFifo()
      }
      return value
    }
    const value = this.items[0]!
    this.delete(value)
    return value
  }

  private reset(): void {
    this.items.length = 0
    this.head = 0
    this.nextOrder = 0
    this.uniformDepth = -1
    this.isHeap = false
  }

  private compactFifo(): void {
    let write = 0
    for (let read = this.head; read < this.items.length; read += 1) {
      const item = this.items[read]
      if (item !== undefined) {
        item.queueIndex = write
        this.items[write] = item
        write += 1
      }
    }
    this.items.length = write
    this.head = 0
  }

  private promoteToHeap(): void {
    this.compactFifo()
    this.isHeap = true
  }

  private precedes(left: Value, right: Value): boolean {
    return (
      left.depth < right.depth ||
      (left.depth === right.depth &&
        left.queueOrder < right.queueOrder)
    )
  }

  private place(entry: Value, index: number): void {
    this.items[index] = entry
    entry.queueIndex = index
  }

  private moveUp(entry: Value): void {
    let index = entry.queueIndex
    while (index > 0) {
      const parentIndex = (index - 1) >> 1
      const parent = this.items[parentIndex]!
      if (!this.precedes(entry, parent)) {
        break
      }
      this.place(parent, index)
      index = parentIndex
    }
    this.place(entry, index)
  }

  private moveDown(entry: Value): void {
    let index = entry.queueIndex
    const length = this.items.length
    while ((index << 1) + 1 < length) {
      let childIndex = (index << 1) + 1
      const right = this.items[childIndex + 1]
      if (right && this.precedes(right, this.items[childIndex]!)) {
        childIndex += 1
      }
      const child = this.items[childIndex]!
      if (!this.precedes(child, entry)) {
        break
      }
      this.place(child, index)
      index = childIndex
    }
    this.place(entry, index)
  }
}

export class ComputedQueue<Value extends { readonly depth: number }> {
  private readonly heap: QueueEntry<Value>[] = []
  private readonly entries = new Map<Value, QueueEntry<Value>>()
  private nextOrder = 0

  get size(): number {
    return this.heap.length
  }

  has(value: Value): boolean {
    return this.entries.has(value)
  }

  add(value: Value): void {
    if (this.entries.has(value)) {
      return
    }
    const entry = {
      value,
      order: this.nextOrder++,
      index: this.heap.length,
    }
    this.entries.set(value, entry)
    this.heap.push(entry)
    this.moveUp(entry)
  }

  delete(value: Value): boolean {
    const entry = this.entries.get(value)
    if (!entry) {
      return false
    }
    this.entries.delete(value)
    const last = this.heap.pop()!
    if (entry !== last) {
      this.place(last, entry.index)
      const parent = this.heap[Math.floor((last.index - 1) / 2)]
      if (parent && this.precedes(last, parent)) {
        this.moveUp(last)
      }
      else {
        this.moveDown(last)
      }
    }
    if (this.heap.length === 0) {
      this.nextOrder = 0
    }
    return true
  }

  take(): Value | undefined {
    const entry = this.heap[0]
    if (!entry) {
      return undefined
    }
    this.delete(entry.value)
    return entry.value
  }

  private precedes(
    left: QueueEntry<Value>,
    right: QueueEntry<Value>,
  ): boolean {
    return left.value.depth < right.value.depth ||
      (
        left.value.depth === right.value.depth &&
        left.order < right.order
      )
  }

  private place(entry: QueueEntry<Value>, index: number): void {
    this.heap[index] = entry
    entry.index = index
  }

  private moveUp(entry: QueueEntry<Value>): void {
    let index = entry.index
    while (index > 0) {
      const parentIndex = Math.floor((index - 1) / 2)
      const parent = this.heap[parentIndex]!
      if (!this.precedes(entry, parent)) {
        break
      }
      this.place(parent, index)
      index = parentIndex
    }
    this.place(entry, index)
  }

  private moveDown(entry: QueueEntry<Value>): void {
    let index = entry.index
    while (index * 2 + 1 < this.heap.length) {
      let childIndex = index * 2 + 1
      const right = this.heap[childIndex + 1]
      if (right && this.precedes(right, this.heap[childIndex]!)) {
        childIndex += 1
      }
      const child = this.heap[childIndex]!
      if (!this.precedes(child, entry)) {
        break
      }
      this.place(child, index)
      index = childIndex
    }
    this.place(entry, index)
  }
}

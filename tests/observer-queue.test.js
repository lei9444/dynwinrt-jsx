'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const {
  ComputedQueue,
  IntrusiveConsumerQueue,
} = require('../dist/core/observer-queue')

test('computed queue preserves depth and insertion order through arbitrary removal', () => {
  const queue = new ComputedQueue()
  const values = Array.from({ length: 64 }, (_, id) => ({
    id,
    depth: id % 7,
  }))
  const expected = new Map()
  let order = 0
  let seed = 42
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed
  }
  const takeExpected = () => {
    const next = [...expected.keys()].sort((left, right) =>
      left.depth - right.depth || expected.get(left) - expected.get(right),
    )[0]
    expected.delete(next)
    return next
  }

  for (let step = 0; step < 4_000; step += 1) {
    const value = values[random() % values.length]
    switch (random() % 3) {
      case 0:
        if (!expected.has(value)) {
          value.depth = random() % 16
          expected.set(value, order++)
        }
        queue.add(value)
        break
      case 1:
        assert.equal(queue.delete(value), expected.delete(value))
        break
      case 2:
        assert.equal(queue.take(), takeExpected())
        break
    }
    assert.equal(queue.size, expected.size)
    assert.equal(queue.has(value), expected.has(value))
  }
  while (expected.size > 0) {
    assert.equal(queue.take(), takeExpected())
  }
  assert.equal(queue.take(), undefined)
  assert.equal(queue.size, 0)
})

test('computed queue avoids quadratic priority comparisons', () => {
  const queue = new ComputedQueue()
  const count = 1_024
  let reads = 0
  for (let depth = count; depth > 0; depth -= 1) {
    queue.add({
      get depth() {
        reads += 1
        return depth
      },
    })
  }
  for (let depth = 1; depth <= count; depth += 1) {
    assert.equal(queue.take().depth, depth)
  }
  assert.ok(reads < count * 100, `Read ${reads} priorities`)
})

test('intrusive consumer queue preserves uniform FIFO, head compaction, heap promotion, and arbitrary delete', () => {
  const makeItem = (id, depth) => ({
    id,
    depth,
    queueIndex: -1,
    queueOrder: 0,
  })
  const queue = new IntrusiveConsumerQueue()

  // Uniform-depth FIFO path including compaction past 256 shifts.
  const fifoItems = Array.from({ length: 600 }, (_, i) => makeItem(i, 3))
  for (const item of fifoItems) {
    queue.add(item)
  }
  // Duplicate add is a no-op and preserves FIFO order.
  queue.add(fifoItems[10])
  assert.equal(queue.size, 600)
  // Delete a middle item while in FIFO mode.
  assert.equal(queue.delete(fifoItems[5]), true)
  assert.equal(queue.delete(fifoItems[5]), false)
  assert.equal(queue.size, 599)

  const drainedFifo = []
  let next
  while ((next = queue.take()) !== undefined) {
    assert.equal(next.queueIndex, -1)
    drainedFifo.push(next.id)
  }
  assert.equal(drainedFifo.length, 599)
  assert.equal(drainedFifo[0], 0)
  assert.equal(drainedFifo[4], 4)
  assert.equal(drainedFifo[5], 6)
  assert.equal(drainedFifo[drainedFifo.length - 1], 599)
  assert.equal(queue.size, 0)

  // Randomized stress test mixing FIFO promotion to heap, deletions, and re-enqueues.
  const pool = Array.from({ length: 64 }, (_, id) => makeItem(id, id % 7))
  const expected = new Map()
  let order = 0
  let seed = 1337
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed
  }
  const takeExpected = () => {
    const picked = [...expected.keys()].sort((left, right) =>
      left.depth - right.depth || expected.get(left) - expected.get(right),
    )[0]
    expected.delete(picked)
    return picked
  }

  for (let step = 0; step < 4_000; step += 1) {
    const item = pool[random() % pool.length]
    switch (random() % 3) {
      case 0:
        if (!expected.has(item)) {
          item.depth = step % 200 < 50 ? 2 : random() % 16
          expected.set(item, order++)
        }
        queue.add(item)
        break
      case 1:
        assert.equal(queue.delete(item), expected.delete(item))
        break
      case 2:
        assert.equal(queue.take(), takeExpected())
        break
    }
    assert.equal(queue.size, expected.size)
    assert.equal(queue.has(item), expected.has(item))
  }
  while (expected.size > 0) {
    assert.equal(queue.take(), takeExpected())
  }
  assert.equal(queue.take(), undefined)
  assert.equal(queue.size, 0)
})

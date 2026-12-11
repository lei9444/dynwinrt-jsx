'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')

const {
  computed,
  createContext,
  createControls,
  onCleanup,
  signal,
  useContext,
} = require('../dist')
const {
  createItemsRepeaterControl,
  createRenderer,
  createVirtualizedItemsControl,
} = require('../dist/native')
const { jsx } = require('../dist/jsx-runtime')
const { FakeWindow } = require('./fakes')

class FakeItemsSource {
  failAtMutation = null
  mutationCount = 0

  constructor(items) {
    this.items = [...items]
  }

  mutate(action) {
    const mutation = this.mutationCount
    this.mutationCount += 1
    if (this.failAtMutation === mutation) {
      this.failAtMutation = null
      throw new Error('items source failed')
    }
    action()
  }

  insertAt(index, value) {
    this.mutate(() => {
      this.items.splice(index, 0, value)
    })
  }

  removeAt(index) {
    this.mutate(() => {
      this.items.splice(index, 1)
    })
  }

  append(value) {
    this.mutate(() => {
      this.items.push(value)
    })
  }

  clear() {
    this.mutate(() => {
      this.items.length = 0
    })
  }
}

class FakeContentControl {
  content = null
}

class FakeItemContainer {
  child = null
}

class FakeItemsRepeater {
  _itemsSource = null
  _itemTemplate = null
  active = new Map()

  get itemsSource() {
    return this._itemsSource
  }

  set itemsSource(value) {
    if (this._itemTemplate) {
      for (const element of this.active.values()) {
        this._itemTemplate.recycleElement({ element })
      }
    }
    this.active.clear()
    this._itemsSource = value
  }

  get itemTemplate() {
    return this._itemTemplate
  }

  set itemTemplate(value) {
    this._itemTemplate = value
  }

  realize(index) {
    const data = this._itemsSource.items[index]
    const element = this._itemTemplate.getElement({ data })
    this.active.set(index, element)
    return element
  }

  recycle(index) {
    const element = this.active.get(index)
    if (!element) {
      return
    }
    this.active.delete(index)
    this._itemTemplate.recycleElement({ element })
  }
}

class FakeTextBlock {
  text = ''
}

const UI = createControls({
  TextBlock: FakeTextBlock,
})

function createRepeater(
  ItemsRepeater = FakeItemsRepeater,
) {
  return createItemsRepeaterControl({
    ItemsRepeater,
    ContentControl: FakeContentControl,
    IElementFactory: {
      create(getElement, recycleElement) {
        let released = false
        return {
          getElement,
          recycleElement,
          get released() {
            return released
          },
          releaseCallbacks() {
            released = true
          },
        }

      },
    },
    IObservableVector_Object: {
      create(items) {
        return new FakeItemsSource(items)
      },
    },
    runtime: {
      PropertyType: { Int32: 4 },
      toWinrtObject(value) {
        return { value }
      },
      unboxObject(value) {
        return value.value
      },
    },
  })
}

function createItemsView() {
  return createVirtualizedItemsControl({
    Control: FakeItemsRepeater,
    ItemHost: FakeItemContainer,
    initializeItemHost(host) {
      host.child = new FakeContentControl()
    },
    getItemMountHost(host) {
      return host.child
    },
    IElementFactory: {
      create(getElement, recycleElement) {
        let released = false
        return {
          getElement,
          recycleElement,
          get released() {
            return released
          },
          releaseCallbacks() {
            released = true
          },
        }
      },
    },
    IObservableVector_Object: {
      create(items) {
        return new FakeItemsSource(items)
      },
    },
    runtime: {
      PropertyType: { Int32: 4 },
      toWinrtObject(value) {
        return { value }
      },
      unboxObject(value) {
        return value.value
      },
    },
  }, {
    displayName: 'ItemsView',
    ownsItemMountHost: true,
  })
}

function renderer(options = {}) {
  return createRenderer({
    ...options,
    onError(error) {
      throw error
    },
  })
}

test('ItemsRepeater setup failure releases synchronously realized entries', () => {
  class FailingItemsRepeater extends FakeItemsRepeater {
    failAssignment = true

    get itemsSource() {
      return super.itemsSource
    }

    set itemsSource(value) {
      super.itemsSource = value
      if (value && this.failAssignment) {
        this.failAssignment = false
        this.realize(0)
        throw new Error('assignment failed')
      }
    }
  }

  const ItemsRepeater =
    createRepeater(FailingItemsRepeater)
  const nativeRenderer = renderer()
  assert.throws(
    () => nativeRenderer.render(
      jsx(ItemsRepeater, {
        each: [{ id: 1, label: 'One' }],
        key: (item) => item.id,
        children: (item) =>
          jsx(UI.TextBlock, {
            text: computed(() => item.value.label),
          }),
      }),
      new FakeWindow(),
    ),
    /assignment failed/,
  )

  const snapshot = nativeRenderer.inspector.snapshot()
  assert.equal(snapshot.nodes.length, 0)
  assert.equal(snapshot.diagnostics.activeNative, 0)
})

test('ItemsRepeater realizes a bounded native working set', () => {
  const ItemsRepeater = createRepeater()
  const items = signal(
    Array.from({ length: 1000 }, (_, id) => ({
      id,
      label: `Item ${id}`,
    })),
  )
  const window = new FakeWindow()
  const released = []
  const nativeRenderer = renderer({
    releaseNative(value) {
      released.push(value)
    },
  })
  const handle = nativeRenderer.render(
    jsx(ItemsRepeater, {
      each: items,
      key: (item) => item.id,
      children: (item, index) =>
        jsx(UI.TextBlock, {
          text: computed(
            () => `${index.value}:${item.value.label}`,
          ),
        }),
    }),
    window,
  )
  const repeater = window.content

  assert.equal(nativeRenderer.diagnostics.activeNative, 1)
  const hosts = Array.from(
    { length: 5 },
    (_, index) => repeater.realize(index),
  )
  assert.equal(nativeRenderer.diagnostics.activeNative, 11)
  assert.deepEqual(
    hosts.map((host) => host.content.text),
    [
      '0:Item 0',
      '1:Item 1',
      '2:Item 2',
      '3:Item 3',
      '4:Item 4',
    ],
  )

  for (let index = 0; index < 5; index += 1) {
    repeater.recycle(index)
  }
  const scrolledHosts = Array.from(
    { length: 5 },
    (_, offset) => repeater.realize(100 + offset),
  )
  assert.equal(nativeRenderer.diagnostics.activeNative, 11)
  assert.equal(nativeRenderer.diagnostics.nativeCreated, 11)
  assert.ok(
    scrolledHosts.every((host) => hosts.includes(host)),
  )

  handle.dispose()
  assert.equal(nativeRenderer.diagnostics.activeNative, 0)
  assert.equal(repeater.itemsSource, null)
  assert.equal(repeater.itemTemplate.released, true)
  assert.ok(hosts.every((host) => host.content === null))
  assert.ok(released.includes(repeater))
  assert.ok(hosts.every((host) => released.includes(host)))
})

test('virtualized items controls support persistent element hosts', () => {
  const ItemsView = createItemsView()
  const window = new FakeWindow()
  const released = []
  const nativeRenderer = renderer({
    releaseNative(value) {
      released.push(value)
    },
  })
  const handle = nativeRenderer.render(
    jsx(ItemsView, {
      each: [{ id: 1, label: 'One' }],
      key: (item) => item.id,
      children: (item) =>
        jsx(UI.TextBlock, {
          text: computed(() => item.value.label),
        }),
    }),
    window,
  )
  const itemsView = window.content
  const host = itemsView.realize(0)

  assert.equal(host.child.content.text, 'One')
  handle.dispose()
  assert.ok(released.some((value) => value instanceof FakeItemContainer))
  assert.ok(released.some((value) => value instanceof FakeContentControl))
  assert.ok(host.child instanceof FakeContentControl)
  assert.equal(host.child.content, null)
  assert.equal(itemsView.itemsSource, null)
  assert.equal(itemsView.itemTemplate.released, true)
})

test('ItemsRepeater preserves keyed hosts and item scope across reorder', () => {
  const ItemsRepeater = createRepeater()
  const initial = Array.from({ length: 20 }, (_, id) => ({
    id,
    label: `Item ${id}`,
  }))
  const items = signal(initial)
  const window = new FakeWindow()
  const handle = renderer().render(
    jsx(ItemsRepeater, {
      each: items,
      key: (item) => item.id,
      children: (item, index) =>
        jsx(UI.TextBlock, {
          text: computed(
            () => `${index.value}:${item.value.label}`,
          ),
        }),
    }),
    window,
  )
  const repeater = window.content
  const host = repeater.realize(0)
  const content = host.content
  const source = repeater.itemsSource

  items.value = [...initial].reverse()
  repeater.recycle(0)
  repeater.realize(0)
  const moved = repeater.realize(initial.length - 1)

  assert.equal(repeater.itemsSource, source)
  assert.equal(moved, host)
  assert.equal(moved.content, content)
  assert.equal(content.text, '19:Item 0')
  handle.dispose()
})

test('ItemsRepeater updates item signals in place when the keyed item identity changes', () => {
  const ItemsRepeater = createRepeater()
  const items = signal([{ id: 1, label: 'Before' }])
  const window = new FakeWindow()
  const nativeRenderer = renderer()
  const handle = nativeRenderer.render(
    jsx(ItemsRepeater, {
      each: items,
      key: (item) => item.id,
      children: (item) =>
        jsx(UI.TextBlock, {
          text: computed(() => item.value.label),
        }),
    }),
    window,
  )
  const repeater = window.content
  const host = repeater.realize(0)
  const previousContent = host.content
  const createdBefore = nativeRenderer.diagnostics.nativeCreated

  items.value = [{ id: 1, label: 'After' }]
  const updated = repeater.realize(0)

  assert.equal(updated, host)
  assert.equal(updated.content, previousContent)
  assert.equal(updated.content.text, 'After')
  assert.equal(nativeRenderer.diagnostics.nativeCreated, createdBefore)
  handle.dispose()
})

test('ItemsRepeater rolls back content when an incremental source mutation fails', () => {
  const ItemsRepeater = createRepeater()
  const before = { id: 1, label: 'Before' }
  const second = { id: 2, label: 'Second' }
  const items = signal([before, second])
  const window = new FakeWindow()
  const handle = renderer().render(
    jsx(ItemsRepeater, {
      each: items,
      key: (item) => item.id,
      children: (item) =>
        jsx(UI.TextBlock, {
          text: computed(() => item.value.label),
        }),
    }),
    window,
  )
  const repeater = window.content
  const host = repeater.realize(0)
  const previousSource = repeater.itemsSource
  const previousValues = [...previousSource.items]
  previousSource.failAtMutation = 1

  assert.throws(() => {
    items.value = [
      second,
      { id: 1, label: 'After' },
    ]
  }, /items source failed/)
  assert.equal(repeater.itemsSource, previousSource)
  assert.deepEqual(previousSource.items, previousValues)
  assert.equal(host.content.text, 'Before')
  handle.dispose()
})

test('ItemsRepeater rejects duplicate keys before mutating the source', () => {
  const ItemsRepeater = createRepeater()
  const items = signal([{ id: 1 }, { id: 2 }])
  const window = new FakeWindow()
  const handle = renderer().render(
    jsx(ItemsRepeater, {
      each: items,
      key: (item) => item.id,
      children: (item) =>
        jsx(UI.TextBlock, {
          text: computed(() => String(item.value.id)),
        }),
    }),
    window,
  )
  const repeater = window.content
  const previousSource = repeater.itemsSource

  assert.throws(() => {
    items.value = [{ id: 1 }, { id: 1 }]
  }, /Duplicate ItemsRepeater key/)
  assert.equal(repeater.itemsSource, previousSource)
  handle.dispose()
})

test('ItemsRepeater supports Wave 5 toWinrtObject/unboxObject boxing without PropertyValue or IReference_Int32', () => {
  const boxedCalls = []
  const Repeater = createItemsRepeaterControl({
    ItemsRepeater: FakeItemsRepeater,
    ContentControl: FakeContentControl,
    IElementFactory: {
      create(getElement, recycleElement) {
        return {
          getElement,
          recycleElement,
          releaseCallbacks() {},
        }
      },
    },
    IObservableVector_Object: {
      create(values) {
        return new FakeItemsSource(values)
      },
    },
    boxing: {
      PropertyType: { Int32: 4 },
      toWinrtObject(value, propertyType) {
        boxedCalls.push([value, propertyType])
        return { boxed: value }
      },
      unboxObject(value) {
        return value.boxed
      },
    },
  })
  const items = signal([{ id: 'a', label: 'Alpha' }])
  const window = new FakeWindow()
  const handle = createRenderer({}).render(
    jsx(Repeater, {
      each: items,
      key: (item) => item.id,
      children: (item) =>
        jsx(UI.TextBlock, {
          text: computed(() => item.value.label),
        }),
    }),
    window,
  )
  const host = window.content.realize(0)
  assert.equal(host.content.text, 'Alpha')
  assert.deepEqual(boxedCalls, [[1, 4]])
  handle.dispose()
})

test('ItemsRepeater recycles inner native controls in place with atomic batched updates and scoped context/cleanup', () => {
  const PrefixContext = createContext('default')
  const ItemsRepeater = createRepeater()
  const items = signal(
    Array.from({ length: 100 }, (_, id) => ({
      id,
      label: `Row ${id}`,
    })),
  )
  const window = new FakeWindow()
  const nativeRenderer = renderer()
  const observed = []
  let templateMounts = 0
  let templateCleanups = 0

  const handle = nativeRenderer.render(
    jsx(PrefixContext.Provider, {
      value: 'ctx',
      children: jsx(ItemsRepeater, {
        each: items,
        key: (item) => item.id,
        children: (item, index) => {
          templateMounts += 1
          const prefix = useContext(PrefixContext)
          onCleanup(() => {
            templateCleanups += 1
          })
          return jsx(UI.TextBlock, {
            text: computed(() => {
              const formatted = `${prefix}:${index.value}:${item.value.label}`
              observed.push(formatted)
              return formatted
            }),
          })
        },
      }),
    }),
    window,
  )
  const repeater = window.content

  // Realize 3 hosts once
  const hosts = [0, 1, 2].map((i) => repeater.realize(i))
  const innerControls = hosts.map((h) => h.content)
  const createdAfterRealize = nativeRenderer.diagnostics.nativeCreated
  assert.equal(templateMounts, 3)
  assert.deepEqual(
    innerControls.map((c) => c.text),
    ['ctx:0:Row 0', 'ctx:1:Row 1', 'ctx:2:Row 2'],
  )

  // Recycle all 3 and realize 50, 51, 52 -> ZERO inner native recreations, atomic batch updates
  observed.length = 0
  for (let i = 0; i < 3; i += 1) {
    repeater.recycle(i)
  }
  const recycledHosts = [50, 51, 52].map((i) => repeater.realize(i))
  assert.equal(templateMounts, 3)
  assert.equal(nativeRenderer.diagnostics.nativeCreated, createdAfterRealize)
  assert.ok(recycledHosts.every((h) => hosts.includes(h)))
  assert.ok(recycledHosts.every((h) => innerControls.includes(h.content)))
  assert.deepEqual(
    recycledHosts.map((h) => h.content.text),
    ['ctx:50:Row 50', 'ctx:51:Row 51', 'ctx:52:Row 52'],
  )
  // Exactly 3 evaluations (1 per recycle, never a torn pair)
  assert.deepEqual(observed, [
    'ctx:50:Row 50',
    'ctx:51:Row 51',
    'ctx:52:Row 52',
  ])

  // Shrinking list to empty disposes orphaned pooled entries cleanly
  for (const i of [50, 51, 52]) {
    repeater.recycle(i)
  }
  items.value = []
  assert.equal(templateCleanups, 3)
  assert.equal(nativeRenderer.diagnostics.activeNative, 1)

  handle.dispose()
  assert.equal(nativeRenderer.diagnostics.activeNative, 0)
  assert.equal(nativeRenderer.inspector.snapshot().nodes.length, 0)
  assert.equal(nativeRenderer.inspector.snapshot().reactive.scopes.length, 0)
})

test('ItemsRepeater synchronizeSource uses LIS to perform minimal mutations on single-item move', () => {
  const ItemsRepeater = createRepeater()
  const base = Array.from({ length: 100 }, (_, id) => ({
    id,
    label: `Item ${id}`,
  }))
  const items = signal(base)
  const window = new FakeWindow()
  const handle = renderer().render(
    jsx(ItemsRepeater, {
      each: items,
      key: (item) => item.id,
      children: (item) =>
        jsx(UI.TextBlock, { text: computed(() => item.value.label) }),
    }),
    window,
  )
  const source = window.content.itemsSource
  source.mutationCount = 0

  // Move last item to front: only 1 removeAt + 1 insertAt = 2 mutations (not 99!)
  items.value = [base[99], ...base.slice(0, 99)]
  assert.equal(source.mutationCount, 2)

  handle.dispose()
})

test('ItemsRepeater releases source and removed/unmounted boxed sourceValues without double-release', () => {
  const allocated = new Set()
  const released = []
  const track = (value) => {
    allocated.add(value)
    return value
  }

  const ItemsRepeater = createItemsRepeaterControl({
    ItemsRepeater: FakeItemsRepeater,
    ContentControl: FakeContentControl,
    IElementFactory: {
      create(getElement, recycleElement) {
        let isReleased = false
        return {
          getElement,
          recycleElement,
          get released() {
            return isReleased
          },
          releaseCallbacks() {
            isReleased = true
          },
        }
      },
    },
    IObservableVector_Object: {
      create(items) {
        return track(new FakeItemsSource(items))
      },
    },
    runtime: {
      PropertyType: { Int32: 4 },
      toWinrtObject(value) {
        return track({ boxedInt32: value })
      },
      unboxObject(raw) {
        return raw.boxedInt32
      },
    },
  })

  const items = signal([
    { id: 'a', label: 'Alpha' },
    { id: 'b', label: 'Beta' },
    { id: 'c', label: 'Gamma' },
  ])
  const window = new FakeWindow()
  const nativeRenderer = renderer({
    releaseNative(value) {
      released.push(value)
    },
  })

  const handle = nativeRenderer.render(
    jsx(ItemsRepeater, {
      each: items,
      key: (item) => item.id,
      children: (item) =>
        jsx(UI.TextBlock, { text: computed(() => item.value.label) }),
    }),
    window,
  )

  const repeater = window.content
  const initialSource = repeater.itemsSource
  const initialValues = [...initialSource.items]

  // Realize uses Wave 6 unboxObject directly with zero temporary wrapper allocations.
  repeater.realize(0)
  assert.equal(released.length, 0)

  // Removing 'b' releases only 'b's sourceValue.
  items.value = [
    { id: 'a', label: 'Alpha' },
    { id: 'c', label: 'Gamma' },
  ]
  assert.ok(released.includes(initialValues[1]))
  assert.equal(released.includes(initialValues[0]), false)
  assert.equal(released.includes(initialValues[2]), false)

  // Duplicate key error rolls back and releases newly created sourceValue(s) for failed build.
  assert.throws(() => {
    items.value = [
      { id: 'd', label: 'Delta' },
      { id: 'd', label: 'Dup' },
    ]
  }, /Duplicate ItemsRepeater key/)

  handle.dispose()

  const releasedSet = new Set(released)
  assert.equal(released.length, releasedSet.size)
  assert.ok(releasedSet.has(initialSource))
  for (const item of allocated) {
    assert.ok(releasedSet.has(item), 'Expected ItemsRepeater projected object to be released')
  }
})

test('ItemsRepeater runs onBeforeCleanup while item native refs are still live', () => {
  const { onBeforeCleanup } = require('../dist')
  const ItemsRepeater = createRepeater()
  const items = signal([{ id: 1, label: 'One' }])
  const released = new Set()
  const observed = []
  const window = new FakeWindow()
  const nativeRenderer = renderer({
    releaseNative(value) {
      released.add(value)
    },
  })

  const handle = nativeRenderer.render(
    jsx(ItemsRepeater, {
      each: items,
      key: (item) => item.id,
      children: (item) => {
        const textRef = { current: null }
        onBeforeCleanup(() => {
          observed.push([
            textRef.current !== null,
            released.has(textRef.current),
          ])
        })
        return jsx(UI.TextBlock, {
          ref: textRef,
          text: computed(() => item.value.label),
        })
      },
    }),
    window,
  )

  window.content.realize(0)
  handle.dispose()

  assert.deepEqual(observed, [[true, false]])
})


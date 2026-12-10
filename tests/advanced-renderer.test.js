'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')

const {
  ErrorBoundary,
  For,
  Index,
  Match,
  Portal,
  Show,
  Switch,
  VirtualFor,
  computed,
  createContext,
  createControls,
  effect,
  onCleanup,
  onMount,
  signal,
  useContext,
} = require('../dist')
const {
  createHotRoot,
  createRenderer,
} = require('../dist/native')
const { Fragment, jsx } = require('../dist/jsx-runtime')
const {
  FakeButton,
  FakePanel,
  FakeTextBlock,
  FakeVector,
  FakeWindow,
} = require('./fakes')

class ExplodingTextBlock extends FakeTextBlock {
  get text() {
    return this._text ?? ''
  }

  set text(value) {
    if (value === 'explode') {
      throw new Error('text exploded')
    }
    this._text = value
  }
}

const UI = createControls({
  Button: FakeButton,
  Panel: FakePanel,
  TextBlock: FakeTextBlock,
})
const ErrorUI = createControls({
  Panel: FakePanel,
  TextBlock: ExplodingTextBlock,
})

function renderer() {
  return createRenderer({
    createText(value) {
      const text = new FakeTextBlock()
      text.text = value
      return text
    },
  })
}

test('moves keyed entries without recreating controls', () => {
  const nativeRenderer = renderer()
  const window = new FakeWindow()
  const first = { id: 1, title: 'One' }
  const second = { id: 2, title: 'Two' }
  const third = { id: 3, title: 'Three' }
  const items = signal([first, second, third])

  nativeRenderer.render(
    jsx(UI.Panel, {
      children: jsx(For, {
        each: items,
        key: (item) => item.id,
        children: (item, index) =>
          jsx(UI.TextBlock, {
            text: computed(() => `${index.value}:${item.value.title}`),
          }),
      }),
    }),
    window,
  )

  const panel = window.content
  const originals = panel.children.toArray()
  items.value = [third, first, second]

  assert.equal(panel.children.getAt(0), originals[2])
  assert.equal(panel.children.getAt(1), originals[0])
  assert.equal(panel.children.getAt(2), originals[1])
  assert.deepEqual(
    panel.children.toArray().map((item) => item.text),
    ['0:Three', '1:One', '2:Two'],
  )
  assert.equal(nativeRenderer.diagnostics.listEntriesCreated, 3)
  assert.equal(nativeRenderer.diagnostics.listEntriesReused, 3)
})

test('event signals swap handlers without resubscribing', () => {
  const nativeRenderer = renderer()
  const window = new FakeWindow()
  const calls = []
  const handler = signal(() => calls.push('first'))

  nativeRenderer.render(
    jsx(UI.Button, {
      onClick: handler,
      children: 'Run',
    }),
    window,
  )

  const button = window.content
  assert.equal(button.listeners.size, 1)
  button.click()

  handler.value = () => calls.push('second')
  assert.equal(button.listeners.size, 1)
  button.click()

  assert.deepEqual(calls, ['first', 'second'])
})

test('render handles support full-tree hot updates', () => {
  const nativeRenderer = renderer()
  const window = new FakeWindow()
  let version = 1
  const root = createHotRoot(
    nativeRenderer,
    window,
    () => jsx(UI.TextBlock, { text: `Version ${version}` }),
  )

  assert.equal(window.content.text, 'Version 1')
  version = 2
  root.refresh()
  assert.equal(window.content.text, 'Version 2')

  root.update(jsx(UI.TextBlock, { text: 'Manual' }))
  assert.equal(window.content.text, 'Manual')
  root.dispose()
  assert.equal(root.disposed, true)
  assert.throws(() => root.refresh(), /disposed render handle/)
})

test('context values flow through dynamic descendants', () => {
  const Theme = createContext('system')
  const visible = signal(true)
  const nativeRenderer = renderer()
  const window = new FakeWindow()

  function Label() {
    return jsx(UI.TextBlock, {
      text: useContext(Theme),
    })
  }

  nativeRenderer.render(
    jsx(Theme.Provider, {
      value: 'dark',
      children: jsx(UI.Panel, {
        children: computed(() =>
          visible.value ? jsx(Label, {}) : null,
        ),
      }),
    }),
    window,
  )

  const panel = window.content
  assert.equal(panel.children.getAt(0).text, 'dark')
  visible.value = false
  visible.value = true
  assert.equal(panel.children.getAt(0).text, 'dark')
})

test('onMount runs child-first and cleanup runs once', () => {
  const nativeRenderer = renderer()
  const window = new FakeWindow()
  const events = []

  function Child() {
    onMount(() => {
      events.push('child mounted')
      return () => events.push('child cleaned')
    })
    return jsx(UI.TextBlock, { text: 'Child' })
  }

  function Parent() {
    onCleanup(() => events.push('parent cleaned'))
    onMount(() => {
      events.push('parent mounted')
    })
    return jsx(UI.Panel, {
      children: jsx(Child, {}),
    })
  }

  const handle = nativeRenderer.render(jsx(Parent, {}), window)
  assert.deepEqual(events, ['child mounted', 'parent mounted'])
  handle.dispose()
  assert.deepEqual(events, [
    'child mounted',
    'parent mounted',
    'child cleaned',
    'parent cleaned',
  ])
})

test('ErrorBoundary catches mount and reactive property failures', () => {
  const nativeRenderer = renderer()
  const window = new FakeWindow()
  const source = signal('safe')
  const fontSize = signal(14)
  const reset = signal(0)

  function Broken() {
    throw new Error('mount failed')
  }

  nativeRenderer.render(
    jsx(ErrorBoundary, {
      fallback: (error, context) =>
        jsx(UI.TextBlock, {
          text: `${context.phase}:${error.message}`,
        }),
      children: jsx(Broken, {}),
    }),
    window,
  )
  assert.equal(window.content.text, 'component:mount failed')

  const reactiveWindow = new FakeWindow()
  nativeRenderer.render(
    jsx(ErrorBoundary, {
      reset,
      fallback: (error, context) =>
        jsx(UI.TextBlock, {
          text: `${context.phase}:${error.message}`,
        }),
      children: jsx(ErrorUI.TextBlock, {
        text: source,
        fontSize,
      }),
    }),
    reactiveWindow,
  )

  assert.equal(reactiveWindow.content.text, 'safe')
  source.value = 'explode'
  assert.equal(
    reactiveWindow.content.text,
    'property:text exploded',
  )

  source.value = 'recovered'
  reset.value += 1
  assert.equal(reactiveWindow.content.text, 'recovered')
})

test('Portal moves children between native hosts', () => {
  const nativeRenderer = renderer()
  const window = new FakeWindow()
  const first = new FakePanel()
  const second = new FakePanel()
  const target = signal(first)

  const handle = nativeRenderer.render(
    jsx(UI.Panel, {
      children: jsx(Portal, {
        mount: target,
        children: jsx(UI.TextBlock, { text: 'Overlay' }),
      }),
    }),
    window,
  )

  assert.equal(window.content.children.length, 0)
  assert.equal(first.children.getAt(0).text, 'Overlay')

  target.value = second
  assert.equal(first.children.length, 0)
  assert.equal(second.children.getAt(0).text, 'Overlay')

  target.value = null
  assert.equal(second.children.length, 0)
  handle.dispose()
})

test('VirtualFor renders a bounded overscanned window', () => {
  const nativeRenderer = renderer()
  const window = new FakeWindow()
  const start = signal(10)
  const items = Array.from({ length: 100 }, (_, id) => ({ id }))

  nativeRenderer.render(
    jsx(UI.Panel, {
      children: jsx(VirtualFor, {
        each: items,
        start,
        count: 3,
        overscan: 1,
        itemSize: 20,
        key: (item) => item.id,
        renderSpacer: (size, position) =>
          jsx(UI.TextBlock, {
            text: computed(() => `${position}:${size.value}`),
          }),
        children: (item, index) =>
          jsx(UI.TextBlock, {
            text: computed(() => `${index.value}:${item.value.id}`),
          }),
      }),
    }),
    window,
  )

  const panel = window.content
  assert.deepEqual(
    panel.children.toArray().map((item) => item.text),
    ['before:180', '9:9', '10:10', '11:11', '12:12', '13:13', 'after:1720'],
  )

  const overlap = panel.children.getAt(3)
  start.value = 12
  assert.equal(panel.children.getAt(0).text, 'before:220')
  assert.equal(panel.children.getAt(1), overlap)
  assert.equal(panel.children.length, 7)
})

test('renderer diagnostics return to zero after disposal', () => {
  const nativeRenderer = renderer()
  const window = new FakeWindow()
  const handle = nativeRenderer.render(
    jsx(UI.Panel, {
      children: [
        jsx(UI.TextBlock, { text: 'One' }),
        jsx(UI.Button, { children: 'Two' }),
      ],
    }),
    window,
  )

  assert.equal(nativeRenderer.diagnostics.activeNative, 4)
  handle.dispose()
  assert.equal(nativeRenderer.diagnostics.activeNative, 0)
  assert.equal(nativeRenderer.diagnostics.activeComponents, 0)
})

test('keyed lists preserve identity under large reorder and repeated disposal', () => {
  const nativeRenderer = renderer()
  const panel = new FakePanel()
  const original = Array.from({ length: 1_000 }, (_, id) => ({
    id,
    label: `Item ${id}`,
  }))
  const items = signal(original)
  const handle = nativeRenderer.render(
    jsx(For, {
      each: items,
      key: (item) => item.id,
      children: (item, index) =>
        jsx(UI.TextBlock, {
          text: computed(() => `${index.value}:${item.value.label}`),
        }),
    }),
    panel,
  )

  assert.equal(panel.children.size, 1_000)
  const identities = new Map(
    original.map((item, index) => [
      item.id,
      panel.children.getAt(index),
    ]),
  )

  items.value = [...original].reverse()
  assert.equal(panel.children.getAt(0), identities.get(999))
  assert.equal(panel.children.getAt(0).text, '0:Item 999')
  assert.equal(panel.children.getAt(999), identities.get(0))

  items.value = items.value.filter((item) => item.id % 2 === 0)
  assert.equal(panel.children.size, 500)
  assert.equal(panel.children.getAt(0), identities.get(998))
  assert.equal(panel.children.getAt(499), identities.get(0))

  handle.dispose()
  handle.dispose()
  assert.equal(panel.children.size, 0)
  assert.equal(nativeRenderer.diagnostics.activeNative, 0)
})

test('keyed removals detach before releasing native records', () => {
  class RetryVector extends FakeVector {
    failRemove = false

    removeAt(index) {
      if (this.failRemove) {
        this.failRemove = false
        throw new Error('keyed remove failed')
      }
      super.removeAt(index)
    }
  }
  class RetryPanel {
    children = new RetryVector()
  }

  const errors = []
  const released = []
  const nativeRenderer = createRenderer({
    onError(error) {
      errors.push(error.message)
    },
    releaseNative(value) {
      released.push(value)
    },
  })
  const first = { id: 1, label: 'First' }
  const second = { id: 2, label: 'Second' }
  const items = signal([first, second])
  const panel = new RetryPanel()
  const handle = nativeRenderer.render(
    jsx(For, {
      each: items,
      key: (item) => item.id,
      children: (item) =>
        jsx(UI.TextBlock, {
          text: computed(() => item.value.label),
        }),
    }),
    panel,
  )
  const firstControl = panel.children.getAt(0)
  const secondControl = panel.children.getAt(1)
  panel.children.failRemove = true

  items.value = [second]

  assert.deepEqual(errors, ['keyed remove failed'])
  assert.deepEqual(
    panel.children.toArray(),
    [firstControl, secondControl],
  )
  assert.equal(released.includes(firstControl), false)
  assert.equal(nativeRenderer.diagnostics.activeNative, 2)

  items.value = [second]

  assert.deepEqual(panel.children.toArray(), [secondControl])
  assert.equal(released.includes(firstControl), true)
  assert.equal(nativeRenderer.diagnostics.activeNative, 1)
  handle.dispose()
  assert.equal(nativeRenderer.diagnostics.activeNative, 0)
})

test('duplicate list keys fail before mutating the native collection', () => {
  const nativeRenderer = renderer()
  const panel = new FakePanel()
  const first = { id: 1, label: 'First' }
  const second = { id: 2, label: 'Second' }
  const items = signal([first, second])
  const handle = nativeRenderer.render(
    jsx(For, {
      each: items,
      key: (item) => item.id,
      children: (item) =>
        jsx(UI.TextBlock, {
          text: computed(() => item.value.label),
        }),
    }),
    panel,
  )
  const firstControl = panel.children.getAt(0)
  const secondControl = panel.children.getAt(1)

  assert.throws(
    () => {
      items.value = [first, first]
    },
    /Duplicate For key: 1/,
  )
  assert.equal(panel.children.getAt(0), firstControl)
  assert.equal(panel.children.getAt(1), secondControl)

  items.value = [second, first]
  assert.equal(panel.children.getAt(0), secondControl)
  assert.equal(panel.children.getAt(1), firstControl)
  handle.dispose()
})

test('computed equality prevents redundant native property writes', () => {
  class CountingTextBlock extends FakeTextBlock {
    textWrites = 0

    get text() {
      return this._text ?? ''
    }

    set text(value) {
      this.textWrites += 1
      this._text = value
    }
  }

  const CountingUI = createControls({ TextBlock: CountingTextBlock })
  const nativeRenderer = renderer()
  const count = signal(1)
  const label = computed(() => (count.value > 0 ? 'positive' : 'non-positive'))
  const window = new FakeWindow()

  const handle = nativeRenderer.render(
    jsx(CountingUI.TextBlock, { text: label }),
    window,
  )
  const textBlock = handle.roots[0]
  assert.equal(textBlock.text, 'positive')
  assert.equal(textBlock.textWrites, 1)

  count.value = 2
  count.value = 3
  assert.equal(textBlock.textWrites, 1)

  count.value = -1
  assert.equal(textBlock.text, 'non-positive')
  assert.equal(textBlock.textWrites, 2)

  handle.dispose()
})

test('Show disposes child effects before they run as zombies when the condition clears', () => {
  const nativeRenderer = renderer()
  const user = signal({ name: 'Alice' })
  const window = new FakeWindow()
  let childEffectRuns = 0

  function Profile() {
    effect(() => {
      childEffectRuns += 1
      assert.ok(user.value !== null)
      void user.value.name
    })
    return jsx(UI.TextBlock, {
      text: computed(() => user.value.name),
    })
  }

  const handle = nativeRenderer.render(
    jsx(Show, {
      when: user,
      fallback: jsx(UI.TextBlock, { text: 'Guest' }),
      children: () => jsx(Profile, {}),
    }),
    window,
  )

  assert.equal(window.content.text, 'Alice')
  assert.equal(childEffectRuns, 1)

  user.value = null

  assert.equal(window.content.text, 'Guest')
  assert.equal(childEffectRuns, 1)
  handle.dispose()
})

test('ErrorBoundary captures errors thrown by lazy computed property bindings and recovers on reset', () => {
  const nativeRenderer = renderer()
  const count = signal(0)
  const reset = signal(0)
  const window = new FakeWindow()

  function DerivedView() {
    const label = computed(() => {
      if (count.value === 1) {
        throw new Error('derived exploded')
      }
      return `Count: ${count.value}`
    })
    return jsx(UI.TextBlock, { text: label })
  }

  const handle = nativeRenderer.render(
    jsx(ErrorBoundary, {
      reset,
      fallback: (error) => jsx(UI.TextBlock, { text: `Caught: ${error.message}` }),
      children: jsx(DerivedView, {}),
    }),
    window,
  )

  assert.equal(window.content.text, 'Count: 0')

  count.value = 1
  assert.equal(window.content.text, 'Caught: derived exploded')

  count.value = 2
  reset.value = 1
  assert.equal(window.content.text, 'Count: 2')

  handle.dispose()
})

test('For immutable item updates preserve native identity and batch item/index signals', () => {
  const nativeRenderer = renderer()
  const panel = new FakePanel()
  const items = signal([
    { id: 1, label: 'A', checked: false },
    { id: 2, label: 'B', checked: false },
    { id: 3, label: 'C', checked: false },
  ])
  const observedPairs = new Map()
  let renderItemCalls = 0

  const handle = nativeRenderer.render(
    jsx(For, {
      each: items,
      key: (item) => item.id,
      children: (item, index) => {
        renderItemCalls += 1
        // Reading item.value directly during setup must not subscribe For's outer effect.
        const initialId = item.value.id
        const pairs = []
        observedPairs.set(initialId, pairs)
        return jsx(UI.TextBlock, {
          text: computed(() => {
            const pair = `${index.value}:${item.value.label}:${item.value.checked}`
            pairs.push(pair)
            return pair
          }),
        })
      },
    }),
    panel,
  )

  const originalNodes = panel.children.toArray()
  const createdAfterMount = nativeRenderer.diagnostics.nativeCreated
  assert.equal(renderItemCalls, 3)

  // Immutable single-row update: zero native recreations
  items.update((xs) =>
    xs.map((x) => (x.id === 2 ? { ...x, checked: true } : x)),
  )
  assert.deepEqual(panel.children.toArray(), originalNodes)
  assert.equal(nativeRenderer.diagnostics.nativeCreated, createdAfterMount)
  assert.equal(renderItemCalls, 3)
  assert.equal(originalNodes[1].text, '1:B:true')
  assert.deepEqual(observedPairs.get(1), ['0:A:false'])
  assert.deepEqual(observedPairs.get(2), ['1:B:false', '1:B:true'])
  assert.deepEqual(observedPairs.get(3), ['2:C:false'])

  // Simultaneous reorder + immutable payload update: atomic batch (1 recompute, no torn pair)
  items.value = [
    { id: 3, label: 'C2', checked: true },
    { id: 1, label: 'A2', checked: true },
    { id: 2, label: 'B', checked: true },
  ]
  assert.equal(panel.children.getAt(0), originalNodes[2])
  assert.equal(panel.children.getAt(1), originalNodes[0])
  assert.equal(panel.children.getAt(2), originalNodes[1])
  assert.equal(nativeRenderer.diagnostics.nativeCreated, createdAfterMount)
  assert.deepEqual(
    panel.children.toArray().map((node) => node.text),
    ['0:C2:true', '1:A2:true', '2:B:true'],
  )
  assert.deepEqual(observedPairs.get(1), ['0:A:false', '1:A2:true'])
  assert.deepEqual(observedPairs.get(3), ['2:C:false', '0:C2:true'])

  handle.dispose()
  assert.equal(nativeRenderer.diagnostics.activeNative, 0)
})

test('For rolls back both native collection and updated item/index signals on sync error', () => {
  class FailOnceVector extends FakeVector {
    failNext = false
    removeAt(index) {
      if (this.failNext) {
        this.failNext = false
        throw new Error('sync exploded')
      }
      super.removeAt(index)
    }
  }
  class FailOncePanel {
    children = new FailOnceVector()
  }

  const errors = []
  const nativeRenderer = createRenderer({
    onError(error) {
      errors.push(error.message)
    },
  })
  const items = signal([
    { id: 1, label: 'One' },
    { id: 2, label: 'Two' },
  ])
  const panel = new FailOncePanel()
  const handle = nativeRenderer.render(
    jsx(For, {
      each: items,
      key: (item) => item.id,
      children: (item, index) =>
        jsx(UI.TextBlock, {
          text: computed(() => `${index.value}:${item.value.label}`),
        }),
    }),
    panel,
  )
  const [first, second] = panel.children.toArray()
  panel.children.failNext = true

  items.value = [{ id: 2, label: 'Two updated' }]

  assert.deepEqual(errors, ['sync exploded'])
  assert.deepEqual(panel.children.toArray(), [first, second])
  assert.equal(first.text, '0:One')
  assert.equal(second.text, '1:Two')

  handle.dispose()
  assert.equal(nativeRenderer.diagnostics.activeNative, 0)
})

test('Index updates item signals in place without recreating controls and handles duplicates and fallback', () => {
  class CountingVector extends FakeVector {
    ops = { removeAt: 0, insertAt: 0, append: 0, clear: 0 }
    removeAt(index) {
      this.ops.removeAt += 1
      super.removeAt(index)
    }
    insertAt(index, value) {
      this.ops.insertAt += 1
      super.insertAt(index, value)
    }
    append(value) {
      this.ops.append += 1
      super.append(value)
    }
    clear() {
      this.ops.clear += 1
      super.clear()
    }
  }
  class CountingPanel {
    children = new CountingVector()
  }

  const nativeRenderer = renderer()
  const panel = new CountingPanel()
  const items = signal(['same', 'same', 'same'])
  const seenIndices = []

  const handle = nativeRenderer.render(
    jsx(Index, {
      each: items,
      fallback: jsx(UI.TextBlock, { text: 'Empty' }),
      children: (item, index) => {
        assert.equal(typeof index, 'number')
        seenIndices.push(index)
        return jsx(UI.TextBlock, {
          text: computed(() => `${index}:${item.value}`),
        })
      },
    }),
    panel,
  )

  assert.deepEqual(seenIndices, [0, 1, 2])
  const originalNodes = panel.children.toArray()
  const createdAfterMount = nativeRenderer.diagnostics.nativeCreated
  panel.children.ops = { removeAt: 0, insertAt: 0, append: 0, clear: 0 }

  // Same-length value update: zero native recreations and zero collection mutations
  items.value = ['alpha', 'same', 'gamma']
  assert.deepEqual(panel.children.toArray(), originalNodes)
  assert.deepEqual(
    originalNodes.map((n) => n.text),
    ['0:alpha', '1:same', '2:gamma'],
  )
  assert.equal(nativeRenderer.diagnostics.nativeCreated, createdAfterMount)
  assert.deepEqual(panel.children.ops, {
    removeAt: 0,
    insertAt: 0,
    append: 0,
    clear: 0,
  })

  // Grow by 1: only 1 append
  items.value = ['alpha', 'beta', 'gamma', 'delta']
  assert.equal(panel.children.size, 4)
  assert.equal(panel.children.getAt(0), originalNodes[0])
  assert.equal(panel.children.getAt(3).text, '3:delta')
  assert.deepEqual(panel.children.ops, {
    removeAt: 0,
    insertAt: 0,
    append: 1,
    clear: 0,
  })

  // Shrink to empty -> fallback
  items.value = []
  assert.equal(panel.children.size, 1)
  assert.equal(panel.children.getAt(0).text, 'Empty')

  // Repopulate
  items.value = ['reborn']
  assert.equal(panel.children.size, 1)
  assert.equal(panel.children.getAt(0).text, '0:reborn')

  handle.dispose()
  assert.equal(nativeRenderer.diagnostics.activeNative, 0)
})

test('Show memoizes truthy and falsy transitions by default and recreates only when keyed', () => {
  const nativeRenderer = renderer()
  const window = new FakeWindow()
  const user = signal({ name: 'Alice' })
  let renderCalls = 0
  let cleanupCalls = 0

  const handle = nativeRenderer.render(
    jsx(Show, {
      when: user,
      fallback: jsx(UI.TextBlock, { text: 'Guest' }),
      children: (currentUser) => {
        renderCalls += 1
        onCleanup(() => {
          cleanupCalls += 1
        })
        return jsx(UI.TextBlock, {
          text: computed(() => currentUser.value.name),
        })
      },
    }),
    window,
  )

  const originalControl = window.content
  const createdAfterMount = nativeRenderer.diagnostics.nativeCreated
  assert.equal(originalControl.text, 'Alice')
  assert.equal(renderCalls, 1)

  // Truthy -> Truthy: preserves native control identity, updates signal in place
  user.value = { name: 'Bob' }
  assert.equal(window.content, originalControl)
  assert.equal(window.content.text, 'Bob')
  assert.equal(nativeRenderer.diagnostics.nativeCreated, createdAfterMount)
  assert.equal(renderCalls, 1)
  assert.equal(cleanupCalls, 0)

  // Truthy -> Falsy -> Falsy: fallback created once and preserved across falsy values
  user.value = null
  const fallbackControl = window.content
  assert.equal(fallbackControl.text, 'Guest')
  assert.equal(cleanupCalls, 1)

  const createdAfterFallback = nativeRenderer.diagnostics.nativeCreated
  user.value = undefined
  user.value = false
  user.value = 0
  user.value = ''
  assert.equal(window.content, fallbackControl)
  assert.equal(nativeRenderer.diagnostics.nativeCreated, createdAfterFallback)

  handle.dispose()

  // Keyed Show: recreates subtree when Object.is changes, skips when Object.is equal
  const keyedWindow = new FakeWindow()
  const selected = signal({ id: 1, name: 'First' })
  let keyedRenders = 0
  const keyedHandle = nativeRenderer.render(
    jsx(Show, {
      when: selected,
      keyed: true,
      children: (value) => {
        keyedRenders += 1
        return jsx(UI.TextBlock, { text: value.name })
      },
    }),
    keyedWindow,
  )
  const firstKeyedControl = keyedWindow.content
  assert.equal(firstKeyedControl.text, 'First')
  assert.equal(keyedRenders, 1)

  selected.value = { id: 2, name: 'Second' }
  assert.notEqual(keyedWindow.content, firstKeyedControl)
  assert.equal(keyedWindow.content.text, 'Second')
  assert.equal(keyedRenders, 2)

  keyedHandle.dispose()
  assert.equal(nativeRenderer.diagnostics.activeNative, 0)
})

test('Show preserves multiple JSX children', () => {
  const nativeRenderer = renderer()
  const panel = new FakePanel()
  const visible = signal(true)
  const handle = nativeRenderer.render(
    jsx(Show, {
      when: visible,
      children: [
        jsx(UI.TextBlock, { text: 'First' }),
        jsx(UI.TextBlock, { text: 'Second' }),
      ],
    }),
    panel,
  )
  assert.deepEqual(
    panel.children.toArray().map((node) => node.text),
    ['First', 'Second'],
  )
  handle.dispose()
  assert.equal(nativeRenderer.diagnostics.activeNative, 0)
})

test('Switch and Match select first truthy branch, short-circuit, memoize same branch, and support keyed + fallback', () => {
  const nativeRenderer = renderer()
  const window = new FakeWindow()
  const first = signal(null)
  const second = signal(null)
  let secondReads = 0
  const secondComputed = computed(() => {
    secondReads += 1
    return second.value
  })
  const third = signal(null)
  let firstMounts = 0
  let thirdMounts = 0
  let activeCleanups = 0

  const handle = nativeRenderer.render(
    jsx(Switch, {
      fallback: jsx(UI.TextBlock, { text: 'Default' }),
      children: [
        jsx(Match, {
          when: first,
          children: (val) => {
            firstMounts += 1
            onCleanup(() => {
              activeCleanups += 1
            })
            return jsx(UI.TextBlock, {
              text: computed(() => `first:${val.value.name}`),
            })
          },
        }),
        jsx(Fragment, {
          children: jsx(Match, {
            when: secondComputed,
            children: jsx(UI.TextBlock, { text: 'second' }),
          }),
        }),
        false,
        jsx(Match, {
          when: third,
          keyed: true,
          children: (val) => {
            thirdMounts += 1
            return jsx(UI.TextBlock, { text: `third:${val}` })
          },
        }),
      ],
    }),
    window,
  )

  const fallbackNode = window.content
  assert.equal(fallbackNode.text, 'Default')
  assert.equal(secondReads, 1)

  // Activate first branch -> short-circuits second branch
  first.value = { name: 'Alpha' }
  const firstNode = window.content
  assert.equal(firstNode.text, 'first:Alpha')
  assert.equal(firstMounts, 1)
  const readsBeforeShortCircuit = secondReads

  // Updating second while first is active must not re-evaluate second
  second.value = 'ignored'
  assert.equal(secondReads, readsBeforeShortCircuit)
  assert.equal(window.content, firstNode)

  // Same branch truthy -> truthy preserves native node and updates signal in place
  first.value = { name: 'Beta' }
  assert.equal(window.content, firstNode)
  assert.equal(firstNode.text, 'first:Beta')
  assert.equal(firstMounts, 1)
  assert.equal(activeCleanups, 0)

  // Clear first -> activates second (which is already truthy)
  first.value = null
  assert.equal(activeCleanups, 1)
  assert.equal(window.content.text, 'second')

  // Clear second and activate keyed third
  second.value = null
  third.value = 'v1'
  const thirdNode1 = window.content
  assert.equal(thirdNode1.text, 'third:v1')
  assert.equal(thirdMounts, 1)

  // Keyed third with new value recreates native control
  third.value = 'v2'
  assert.notEqual(window.content, thirdNode1)
  assert.equal(window.content.text, 'third:v2')
  assert.equal(thirdMounts, 2)

  // Clear all -> fallback
  third.value = null
  assert.equal(window.content.text, 'Default')

  handle.dispose()
  assert.equal(nativeRenderer.diagnostics.activeNative, 0)
  assert.equal(nativeRenderer.inspector.snapshot().reactive.scopes.length, 0)

  // Reject invalid children in Switch and standalone Match
  assert.throws(
    () => nativeRenderer.render(
      jsx(Switch, { children: jsx(UI.TextBlock, { text: 'Invalid' }) }),
      new FakeWindow(),
    ),
    /Switch children must be Match elements/,
  )
  assert.throws(
    () => nativeRenderer.render(
      jsx(Match, { when: true, children: jsx(UI.TextBlock, { text: 'Orphan' }) }),
      new FakeWindow(),
    ),
    /Match must be rendered inside a Switch/,
  )
})

test('Show and Switch clear disposed nodes and retry mount cleanly when a branch throws', () => {
  // 1. Rethrowing error on non-keyed Show branch transition + retry on same branch
  const throwingRenderer = renderer()
  const showWindow = new FakeWindow()
  const payload = signal(null)
  const showHandle = throwingRenderer.render(
    jsx(Show, {
      when: payload,
      fallback: jsx(UI.TextBlock, { text: 'Fallback' }),
      children: (value) => {
        if (value.peek().broken) {
          throw new Error('branch mount failed')
        }
        return jsx(UI.TextBlock, {
          text: computed(() => value.value.label),
        })
      },
    }),
    showWindow,
  )
  assert.equal(showWindow.content.text, 'Fallback')

  assert.throws(() => {
    payload.value = { broken: true, label: 'Bad' }
  }, /branch mount failed/)
  assert.equal(showWindow.content, null)
  assert.deepEqual(showHandle.roots, [])
  assert.equal(throwingRenderer.diagnostics.activeNative, 0)

  // Staying on the truthy branch with a healthy value must mount instead of skipping
  payload.value = { broken: false, label: 'Recovered' }
  assert.equal(showWindow.content.text, 'Recovered')
  assert.equal(throwingRenderer.diagnostics.activeNative, 1)
  showHandle.dispose()
  assert.equal(throwingRenderer.diagnostics.activeNative, 0)

  // 2. Non-throwing onError handler on keyed Switch/Match + retry with exact same branch/value
  const capturedErrors = []
  const loggingRenderer = createRenderer({
    onError(error) {
      capturedErrors.push(error.message)
    },
  })
  const switchWindow = new FakeWindow()
  const firstBranch = signal('ok')
  const secondBranch = signal(null)
  let shouldFail = true
  const switchHandle = loggingRenderer.render(
    jsx(Switch, {
      fallback: jsx(UI.TextBlock, { text: 'None' }),
      children: [
        jsx(Match, {
          when: firstBranch,
          children: jsx(UI.TextBlock, { text: 'Initial' }),
        }),
        jsx(Match, {
          when: secondBranch,
          keyed: true,
          children: (val) => {
            if (shouldFail) {
              throw new Error('keyed branch failed')
            }
            return jsx(UI.TextBlock, { text: `Mounted:${val}` })
          },
        }),
      ],
    }),
    switchWindow,
  )
  assert.equal(switchWindow.content.text, 'Initial')

  firstBranch.value = null
  secondBranch.value = 'boom'
  assert.deepEqual(capturedErrors, ['keyed branch failed'])
  assert.equal(switchWindow.content, null)
  assert.deepEqual(switchHandle.roots, [])
  assert.equal(loggingRenderer.diagnostics.activeNative, 0)

  // Re-evaluating Switch while still matching the exact same keyed branch & value ('boom') must retry mount
  shouldFail = false
  firstBranch.value = false
  assert.equal(switchWindow.content.text, 'Mounted:boom')
  assert.equal(loggingRenderer.diagnostics.activeNative, 1)
  switchHandle.dispose()
  assert.equal(loggingRenderer.diagnostics.activeNative, 0)

  // 3. Outer ErrorBoundary catching a throwing Switch branch and recovering on reset
  const boundaryRenderer = renderer()
  const boundaryWindow = new FakeWindow()
  const mode = signal('safe')
  const reset = signal(0)
  let failUnsafe = true
  function UnsafeBranch() {
    onMount(() => {
      if (failUnsafe) {
        throw new Error('unsafe mount failed')
      }
    })
    return jsx(UI.TextBlock, { text: 'Unsafe' })
  }
  const boundaryHandle = boundaryRenderer.render(
    jsx(ErrorBoundary, {
      reset,
      fallback: (error) =>
        jsx(UI.TextBlock, { text: `Boundary:${error.message}` }),
      children: jsx(Switch, {
        children: [
          jsx(Match, {
            when: computed(() => mode.value === 'safe'),
            children: jsx(UI.TextBlock, { text: 'Safe' }),
          }),
          jsx(Match, {
            when: computed(() => mode.value === 'unsafe'),
            children: () => jsx(UnsafeBranch, {}),
          }),
        ],
      }),
    }),
    boundaryWindow,
  )
  assert.equal(boundaryWindow.content.text, 'Safe')

  mode.value = 'unsafe'
  assert.equal(boundaryWindow.content.text, 'Boundary:unsafe mount failed')
  assert.equal(boundaryRenderer.diagnostics.activeNative, 1)

  failUnsafe = false
  reset.value += 1
  assert.equal(boundaryWindow.content.text, 'Unsafe')
  assert.equal(boundaryRenderer.diagnostics.activeNative, 1)

  boundaryHandle.dispose()
  assert.equal(boundaryRenderer.diagnostics.activeNative, 0)
})

test('VirtualFor mutates spacer size signals in place with zero spacer recreations and single window evaluation', () => {
  const nativeRenderer = renderer()
  const panel = new FakePanel()
  const start = signal(10)
  const items = signal(
    Array.from({ length: 100 }, (_, id) => ({ id, label: `Row ${id}` })),
  )
  let spacerCreations = 0
  let startReads = 0
  const trackedStart = computed(() => {
    startReads += 1
    return start.value
  })

  const handle = nativeRenderer.render(
    jsx(VirtualFor, {
      each: items,
      start: trackedStart,
      count: 3,
      overscan: 1,
      itemSize: 20,
      key: (item) => item.id,
      renderSpacer: (size, position) => {
        spacerCreations += 1
        return jsx(UI.TextBlock, {
          text: computed(() => `${position}:${size.value}`),
        })
      },
      children: (item, index) =>
        jsx(UI.TextBlock, {
          text: computed(() => `${index.value}:${item.value.label}`),
        }),
    }),
    panel,
  )

  const beforeSpacer = panel.children.getAt(0)
  const afterSpacer = panel.children.getAt(6)
  assert.equal(spacerCreations, 2)
  assert.equal(startReads, 1)
  assert.equal(beforeSpacer.text, 'before:180')
  assert.equal(afterSpacer.text, 'after:1720')

  // Scroll through several windows: spacers must never be recreated
  start.value = 12
  assert.equal(panel.children.getAt(0), beforeSpacer)
  assert.equal(panel.children.getAt(6), afterSpacer)
  assert.equal(beforeSpacer.text, 'before:220')
  assert.equal(afterSpacer.text, 'after:1680')
  assert.equal(spacerCreations, 2)
  assert.equal(startReads, 2)

  start.value = 25
  assert.equal(panel.children.getAt(0), beforeSpacer)
  assert.equal(panel.children.getAt(6), afterSpacer)
  assert.equal(beforeSpacer.text, 'before:480')
  assert.equal(afterSpacer.text, 'after:1420')
  assert.equal(spacerCreations, 2)
  assert.equal(startReads, 3)

  // Immutable update of visible row preserves row & spacer identities
  const row25 = panel.children.getAt(2)
  const createdBeforeRowUpdate = nativeRenderer.diagnostics.nativeCreated
  items.update((xs) =>
    xs.map((x) => (x.id === 25 ? { ...x, label: 'Row 25 edited' } : x)),
  )
  assert.equal(panel.children.getAt(2), row25)
  assert.equal(row25.text, '25:Row 25 edited')
  assert.equal(nativeRenderer.diagnostics.nativeCreated, createdBeforeRowUpdate)

  // Scrolling to start removes leading spacer cleanly
  start.value = 0
  assert.equal(panel.children.getAt(0).text, '0:Row 0')
  assert.equal(panel.children.getAt(panel.children.length - 1), afterSpacer)

  handle.dispose()
  assert.equal(nativeRenderer.diagnostics.activeNative, 0)
})

test('CollectionAdapter.sync uses O(N log N) LIS to minimize native moves across prepend, append, single move, reverse, and duplicates', () => {
  class InstrumentedVector extends FakeVector {
    ops = { removeAt: 0, insertAt: 0, append: 0, clear: 0 }
    resetOps() {
      this.ops = { removeAt: 0, insertAt: 0, append: 0, clear: 0 }
    }
    removeAt(index) {
      this.ops.removeAt += 1
      super.removeAt(index)
    }
    insertAt(index, value) {
      this.ops.insertAt += 1
      super.insertAt(index, value)
    }
    append(value) {
      this.ops.append += 1
      super.append(value)
    }
    clear() {
      this.ops.clear += 1
      super.clear()
    }
  }
  class InstrumentedPanel {
    children = new InstrumentedVector()
  }

  const nativeRenderer = renderer()
  const panel = new InstrumentedPanel()
  const base = Array.from({ length: 100 }, (_, id) => ({ id }))
  const items = signal(base)
  const handle = nativeRenderer.render(
    jsx(For, {
      each: items,
      key: (item) => item.id,
      children: (item) =>
        jsx(UI.TextBlock, { text: computed(() => String(item.value.id)) }),
    }),
    panel,
  )

  const nodeById = new Map(
    base.map((item, idx) => [item.id, panel.children.getAt(idx)]),
  )

  // Move 1 element (last -> first) in 100 items: 1 removeAt + 1 insertAt (NOT 99 moves!)
  panel.children.resetOps()
  items.value = [base[99], ...base.slice(0, 99)]
  assert.deepEqual(panel.children.ops, {
    removeAt: 1,
    insertAt: 1,
    append: 0,
    clear: 0,
  })
  assert.equal(panel.children.getAt(0), nodeById.get(99))
  assert.equal(panel.children.getAt(99), nodeById.get(98))

  // Move 1 element (first -> last) in 100 items: 1 removeAt + 1 append
  panel.children.resetOps()
  items.value = [...base]
  assert.deepEqual(panel.children.ops, {
    removeAt: 1,
    insertAt: 0,
    append: 1,
    clear: 0,
  })
  assert.equal(panel.children.getAt(0), nodeById.get(0))
  assert.equal(panel.children.getAt(99), nodeById.get(99))

  // Append 1 item: 0 removes, 0 inserts, 1 append
  const appended = { id: 100 }
  panel.children.resetOps()
  items.value = [...base, appended]
  assert.deepEqual(panel.children.ops, {
    removeAt: 0,
    insertAt: 0,
    append: 1,
    clear: 0,
  })

  // Prepend 1 item: 0 removes, 1 insertAt(0), 0 appends
  const prepended = { id: -1 }
  panel.children.resetOps()
  items.value = [prepended, ...base, appended]
  assert.deepEqual(panel.children.ops, {
    removeAt: 0,
    insertAt: 1,
    append: 0,
    clear: 0,
  })
  assert.equal(panel.children.getAt(0).text, '-1')
  assert.equal(panel.children.getAt(101).text, '100')

  // Reverse 100 items: exact 99 removes + 99 inserts/appends, 0 clears
  items.value = [...base]
  panel.children.resetOps()
  items.value = [...base].reverse()
  assert.equal(panel.children.ops.clear, 0)
  assert.equal(panel.children.ops.removeAt, 99)
  assert.equal(panel.children.ops.insertAt + panel.children.ops.append, 99)
  assert.deepEqual(
    panel.children.toArray().map((n) => Number(n.text)),
    [...base].reverse().map((x) => x.id),
  )

  handle.dispose()
  assert.equal(nativeRenderer.diagnostics.activeNative, 0)

  // Duplicate primitive values in CollectionAdapter.sync (no createText)
  const dupRenderer = createRenderer()
  const dupPanel = new InstrumentedPanel()
  const dupList = signal(['x', 'a', 'b', 'a'])
  const dupHandle = dupRenderer.render(dupList, dupPanel)
  assert.deepEqual(dupPanel.children.toArray(), ['x', 'a', 'b', 'a'])

  dupList.value = ['a', 'a', 'b', 'y']
  assert.deepEqual(dupPanel.children.toArray(), ['a', 'a', 'b', 'y'])
  dupHandle.dispose()
})

test('ErrorBoundary resets mountingPrimary on unexpected mount throw and prevents fallback self-recursion', () => {
  // 1. Unexpected synchronous throw escaping host.mount on reset must reset mountingPrimary via finally.
  const { RendererBoundaryService } = require('../dist/renderer/renderer-boundary')
  const { captureScopeError, createScope } = require('../dist/core/reactive')
  const { RecordState } = require('../dist/renderer/renderer-lifecycle')

  let mountCount = 0
  let fallbackCount = 0
  const handledErrors = []
  let boundaryScope
  const service = new RendererBoundaryService({
    mount(_child, onNodesChanged, scope) {
      boundaryScope = scope
      mountCount += 1
      if (mountCount === 2) {
        throw new Error('unexpected reset mount escape')
      }
      const rec = new RecordState(onNodesChanged, () => {})
      rec.setNodes([`primary:${mountCount}`])
      return rec
    },
    mountOwned(read, onNodesChanged) {
      fallbackCount += 1
      const rec = new RecordState(onNodesChanged, () => {})
      rec.setNodes([read()])
      return rec
    },
    mountEmpty(onNodesChanged) {
      const rec = new RecordState(onNodesChanged, () => {})
      rec.setNodes([])
      return rec
    },
    handleError(error, context) {
      handledErrors.push([error, context])
    },
  })

  const parentScope = createScope()
  const reset = signal(0)
  const boundaryNode = ErrorBoundary({
    reset,
    fallback: () => 'fallback',
    children: 'primary',
  })
  const mounted = service.mount(boundaryNode, () => {}, parentScope)
  assert.equal(mountCount, 1)
  assert.equal(fallbackCount, 0)

  // Trigger fallback once so reset will invoke mountPrimary().
  assert.equal(
    captureScopeError(boundaryScope, new Error('first failure'), { phase: 'reactive' }),
    true,
  )
  assert.equal(fallbackCount, 1)

  // While showingFallback is true, errors in fallback must NOT recursively re-trigger the same boundary.
  assert.equal(
    captureScopeError(boundaryScope, new Error('fallback failure'), { phase: 'reactive' }),
    false,
  )
  assert.equal(fallbackCount, 1)

  // Trigger reset where host.mount throws unexpectedly (mountCount === 2).
  // Because mountingPrimary resets to false in finally, the boundary's reset effect routes the
  // escaping throw cleanly into mountFallback instead of swallowing it into pendingError forever.
  reset.value = 1
  assert.equal(mountCount, 2)
  assert.equal(fallbackCount, 2)

  // While showing the new fallback, errors inside fallback still must NOT recursively self-trigger.
  assert.equal(
    captureScopeError(boundaryScope, new Error('second fallback failure'), { phase: 'reactive' }),
    false,
  )
  assert.equal(fallbackCount, 2)

  mounted.dispose()
  parentScope.dispose()
  assert.deepEqual(handledErrors, [])

  // 2. End-to-end: reactive failure inside an ErrorBoundary fallback escalates to an outer ErrorBoundary instead of recursing.
  const nativeRenderer = renderer()
  const window = new FakeWindow()
  const fallbackText = signal('fallback-ok')
  let innerFallbackMounts = 0
  let outerFallbackMounts = 0

  function BrokenPrimary() {
    throw new Error('primary failed')
  }

  const handle = nativeRenderer.render(
    jsx(ErrorBoundary, {
      fallback: (error) => {
        outerFallbackMounts += 1
        return jsx(UI.TextBlock, { text: `outer:${error.message}` })
      },
      children: jsx(ErrorBoundary, {
        fallback: () => {
          innerFallbackMounts += 1
          return jsx(ErrorUI.TextBlock, { text: fallbackText })
        },
        children: jsx(BrokenPrimary, {}),
      }),
    }),
    window,
  )

  assert.equal(window.content.text, 'fallback-ok')
  assert.equal(innerFallbackMounts, 1)
  assert.equal(outerFallbackMounts, 0)

  fallbackText.value = 'explode'
  assert.equal(window.content.text, 'outer:text exploded')
  assert.equal(innerFallbackMounts, 1)
  assert.equal(outerFallbackMounts, 1)

  handle.dispose()
  assert.equal(nativeRenderer.diagnostics.activeNative, 0)
})

'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')

const {
  bind,
  createControls,
  signal,
} = require('../dist')
const { createRenderer } = require('../dist/native')
const { jsx } = require('../dist/jsx-runtime')
const { FakeWindow } = require('./fakes')

test('binding helpers produce reactive JSX property and event props', async () => {
  const name = signal('Ada')
  const oneWay = bind.oneWay(name, 'text')
  const twoWay = bind.twoWay(name, 'text', 'onTextChanged')

  assert.equal(oneWay.text, name)
  assert.equal(twoWay.text.value, 'Ada')
  await Promise.resolve()

  twoWay.onTextChanged({ text: 'Grace' })
  assert.equal(name.value, 'Grace')
})

test('two-way bindings can project values from event senders', () => {
  const count = signal(0)
  const binding = bind.twoWay(
    count,
    'value',
    'onChanged',
    (sender) => Number(sender.value),
  )

  binding.onChanged({ value: '42' })
  assert.equal(count.value, 42)
})

test('two-way bindings suppress synchronous boxed-value echoes', () => {
  class EchoControl {
    constructor() {
      this.current = { value: 0 }
      this.listeners = new Set()
      this.writes = 0
    }

    get selected() {
      return this.current
    }

    set selected(value) {
      this.writes += 1
      this.current = { value: value.value }
      for (const listener of this.listeners) {
        listener(this)
      }
    }

    onSelectedChanged(listener) {
      this.listeners.add(listener)
      return () => this.listeners.delete(listener)
    }

    select(value) {
      this.current = value
      for (const listener of this.listeners) {
        listener(this)
      }
    }
  }

  const UI = createControls({ EchoControl })
  const renderer = createRenderer()
  const window = new FakeWindow()
  const selected = signal({ value: 1 })
  renderer.render(
    jsx(UI.EchoControl, {
      ...bind.twoWay(
        selected,
        'selected',
        'onSelectedChanged',
      ),
    }),
    window,
  )
  const control = window.content
  const writesAfterMount = control.writes

  selected.value = { value: 2 }
  assert.equal(control.writes, writesAfterMount + 1)
  assert.equal(selected.value.value, 2)

  control.select({ value: 3 })
  assert.equal(selected.value.value, 3)
  assert.ok(control.writes <= writesAfterMount + 2)
})

test('two-way bindings suppress deferred boxed-value echoes', () => {
  class DeferredEchoControl {
    constructor() {
      this.current = { value: 0 }
      this.listeners = new Set()
      this.pendingEvents = []
      this.writes = 0
    }

    get selected() {
      return this.current
    }

    set selected(value) {
      this.writes += 1
      this.current = { value: value.value }
      this.pendingEvents.push(() => {
        for (const listener of this.listeners) {
          listener(this)
        }
      })
    }

    onSelectedChanged(listener) {
      this.listeners.add(listener)
      return () => this.listeners.delete(listener)
    }

    flushEvents() {
      let delivered = 0
      while (this.pendingEvents.length > 0) {
        delivered += 1
        assert.ok(delivered < 20, 'deferred binding echo did not settle')
        this.pendingEvents.shift()()
      }
    }
  }

  const UI = createControls({ DeferredEchoControl })
  const renderer = createRenderer()
  const window = new FakeWindow()
  const selected = signal({ value: 1 })
  renderer.render(
    jsx(UI.DeferredEchoControl, {
      ...bind.twoWay(
        selected,
        'selected',
        'onSelectedChanged',
      ),
    }),
    window,
  )
  const control = window.content
  control.flushEvents()

  selected.value = { value: 2 }
  control.flushEvents()

  assert.equal(selected.value.value, 2)
  assert.equal(control.selected.value, 2)
  assert.equal(control.writes, 2)
})

test('two-way bindings track bursts of deferred native echoes', () => {
  class BurstEchoControl {
    constructor() {
      this.current = { value: 0 }
      this.listeners = new Set()
      this.pendingEvents = []
      this.writes = 0
    }

    get selected() {
      return this.current
    }

    set selected(value) {
      this.writes += 1
      this.current = { value: value.value }
      this.pendingEvents.push(() => {
        for (const listener of this.listeners) {
          listener(this)
        }
      })
    }

    onSelectedChanged(listener) {
      this.listeners.add(listener)
      return () => this.listeners.delete(listener)
    }

    flushEvents() {
      let delivered = 0
      while (this.pendingEvents.length > 0) {
        delivered += 1
        assert.ok(delivered < 20, 'burst binding echo did not settle')
        this.pendingEvents.shift()()
      }
    }
  }

  const UI = createControls({ BurstEchoControl })
  const renderer = createRenderer()
  const window = new FakeWindow()
  const selected = signal({ value: 1 })
  renderer.render(
    jsx(UI.BurstEchoControl, {
      ...bind.twoWay(
        selected,
        'selected',
        'onSelectedChanged',
      ),
    }),
    window,
  )
  const control = window.content
  control.flushEvents()
  let notifications = 0
  selected.subscribe(() => {
    notifications += 1
  })

  selected.value = { value: 2 }
  selected.value = { value: 3 }
  selected.value = { value: 4 }
  control.flushEvents()

  assert.equal(selected.value.value, 4)
  assert.equal(control.selected.value, 4)
  assert.equal(control.writes, 4)
  assert.equal(notifications, 3)
})

test('two-way bindings discard superseded pending writes on out-of-order or mismatched echoes', () => {
  const selected = signal('a')
  const binding = bind.twoWay(
    selected,
    'text',
    'onTextChanged',
  )

  // Simulate queued native writes ['a', 'b', 'c'] without echoes arriving yet.
  assert.equal(binding.text.value, 'a')
  selected.value = 'b'
  assert.equal(binding.text.value, 'b')
  selected.value = 'c'
  assert.equal(binding.text.value, 'c')

  // Coalesced / out-of-order echo for 'c' must clear 'a', 'b', and 'c' (not just shift 'a').
  binding.onTextChanged({ text: 'c' })
  assert.equal(selected.value, 'c')

  // Immediately selecting 'b' afterward is a genuine user input and must NOT be swallowed.
  binding.onTextChanged({ text: 'b' })
  assert.equal(selected.value, 'b')

  // Mismatched user input while writes are pending must apply and clear stale pending writes.
  assert.equal(binding.text.value, 'b')
  selected.value = 'd'
  assert.equal(binding.text.value, 'd')
  binding.onTextChanged({ text: 'user-override' })
  assert.equal(selected.value, 'user-override')

  // Returning to 'd' afterward is a genuine user input, not a stale echo.
  binding.onTextChanged({ text: 'd' })
  assert.equal(selected.value, 'd')
})

test('two-way bindings do not leave stale pending echoes after non-echoing user write-back', () => {
  class NonEchoingControl {
    constructor() {
      this.current = 'init'
      this.listeners = new Set()
    }

    get text() {
      return this.current
    }

    set text(value) {
      if (this.current === value) {
        return
      }
      this.current = value
    }

    onTextChanged(listener) {
      this.listeners.add(listener)
      return () => this.listeners.delete(listener)
    }

    userType(value) {
      this.current = value
      for (const listener of this.listeners) {
        listener(this)
      }
    }
  }

  const UI = createControls({ NonEchoingControl })
  const renderer = createRenderer()
  const window = new FakeWindow()
  const text = signal('init')
  renderer.render(
    jsx(UI.NonEchoingControl, {
      ...bind.twoWay(text, 'text', 'onTextChanged'),
    }),
    window,
  )
  const control = window.content

  // User types 'alpha'; write-back to control is a no-op (no echo fired).
  control.userType('alpha')
  assert.equal(text.value, 'alpha')

  // Later, user types 'beta' then returns to 'alpha' — 'alpha' must NOT be swallowed as a stale echo!
  control.userType('beta')
  assert.equal(text.value, 'beta')
  control.userType('alpha')
  assert.equal(text.value, 'alpha')
})

test('two-way bindings still suppress echoes when a reactive validator clamps a user edit', () => {
  class ClampingControl {
    constructor() {
      this.current = 0
      this.listeners = new Set()
    }

    get value() {
      return this.current
    }

    set value(next) {
      this.current = next
      for (const listener of this.listeners) {
        listener(this)
      }
    }

    onValueChanged(listener) {
      this.listeners.add(listener)
      return () => this.listeners.delete(listener)
    }

    userInput(next) {
      this.current = next
      for (const listener of this.listeners) {
        listener(this)
      }
    }
  }

  const UI = createControls({ ClampingControl })
  const renderer = createRenderer()
  const window = new FakeWindow()
  const num = signal(0)
  const observed = []
  num.subscribe((v) => {
    observed.push(v)
    if (v > 10) {
      num.value = 10
    }
  })

  renderer.render(
    jsx(UI.ClampingControl, {
      ...bind.twoWay(num, 'value', 'onValueChanged'),
    }),
    window,
  )
  const control = window.content
  control.userInput(50)
  assert.equal(num.value, 10)
  assert.equal(control.value, 10)
  assert.deepEqual(observed, [50, 10])
})

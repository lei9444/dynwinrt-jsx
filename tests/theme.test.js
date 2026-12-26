'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')

const {
  createControls,
  resource,
  signal,
  theme,
  themeResource,
} = require('../dist/index.js')
const { createWinUIRenderer } = require('../dist/native.js')

class TestMap {
  constructor(entries = []) {
    this.values = new Map(entries)
    this.failKey = null
  }

  lookup(key) {
    if (!this.values.has(key)) {
      throw new Error(`Missing key: ${key}`)
    }
    return this.values.get(key)
  }

  hasKey(key) {
    return this.values.has(key)
  }

  insert(key, value) {
    if (key === this.failKey) {
      throw new Error(`Cannot insert ${key}`)
    }
    const replaced = this.values.has(key)
    this.values.set(key, value)
    return replaced
  }

  remove(key) {
    this.values.delete(key)
  }
}

class TestVector {
  constructor(values = []) {
    this.values = values
  }

  get size() {
    return this.values.length
  }

  getAt(index) {
    return this.values[index]
  }

  append(value) {
    this.values.push(value)
  }

  removeAt(index) {
    this.values.splice(index, 1)
  }
}

class TestResourceDictionary extends TestMap {
  constructor(entries = []) {
    super(entries)
    this.mergedDictionaries = new TestVector()
    this.themeDictionaries = new TestMap()
  }
}

class TestAccessibilitySettings {
  static current

  constructor() {
    TestAccessibilitySettings.current = this
    this.highContrast = false
  }
}

class TestUISettings {
  static current
  static instances = []

  constructor() {
    TestUISettings.current = this
    TestUISettings.instances.push(this)
    this.listeners = new Set()
  }

  onColorValuesChanged(callback) {
    this.listeners.add(callback)
    return () => {
      this.listeners.delete(callback)
    }
  }

  emitColorValuesChanged() {
    for (const listener of [...this.listeners]) {
      listener(this, {})
    }
  }
}

class TestWindow {
  constructor() {
    this.content = null
  }
}

class TestElement {
  static parent = null
  static initialResources = []
  static throwOnLoadedUnsubscribe = false
  static enqueueMode = 'immediate'
  static queuedCallbacks = []
  static current

  constructor() {
    TestElement.current = this
    this.parent = TestElement.parent
    this.resources = new TestResourceDictionary(
      TestElement.initialResources,
    )
    this.originalResources = this.resources
    this.requestedTheme = 'Default'
    this.actualTheme = 'Dark'
    this.foreground = null
    this.listeners = new Set()
    this.loadedListeners = new Set()
    this.dispatcherQueue = {
      tryEnqueue(callback) {
        if (TestElement.enqueueMode === 'defer') {
          TestElement.queuedCallbacks.push(callback)
          return true
        }
        callback()
        return true
      },
      createTimer() {
        throw new Error(
          'Polling DispatcherQueueTimer must not be created for High Contrast observation.',
        )
      },
    }
  }

  onActualThemeChanged(callback) {
    this.listeners.add(callback)
    return () => {
      this.listeners.delete(callback)
    }
  }

  onLoaded(callback) {
    this.loadedListeners.add(callback)
    return () => {
      if (TestElement.throwOnLoadedUnsubscribe) {
        throw new Error('loaded unsubscribe failed')
      }
      this.loadedListeners.delete(callback)
    }
  }

  emitLoaded() {
    for (const listener of [...this.loadedListeners]) {
      listener(this, {})
    }
  }

  emitThemeChanged() {
    for (const listener of [...this.listeners]) {
      listener(this, {})
    }
  }
}

function createThemeDictionary(light, dark, highContrast) {
  const resources = new TestResourceDictionary()
  resources.themeDictionaries.insert(
    'Light',
    new TestResourceDictionary(light),
  )
  resources.themeDictionaries.insert(
    'Default',
    new TestResourceDictionary(dark),
  )
  resources.themeDictionaries.insert(
    'HighContrast',
    new TestResourceDictionary(highContrast),
  )
  return resources
}

function createBindings(applicationResources, overrides = {}) {
  return {
    AccessibilitySettings: TestAccessibilitySettings,
    UISettings: TestUISettings,
    Application: {
      current: {
        resources: applicationResources,
        requestedTheme: 'Light',
      },
    },
    ApplicationTheme: {
      Dark: 'Dark',
      Light: 'Light',
    },
    ElementTheme: {
      Dark: 'Dark',
      Light: 'Light',
    },
    IMap_Object_Object: {},
    PropertyValue: {
      createString(value) {
        return value
      },
    },
    ResourceDictionary: TestResourceDictionary,
    ...overrides,
  }
}

test('typed theme resources resolve against the nearest effective theme', () => {
  const applicationResources = createThemeDictionary(
    [['AccentFillColorDefaultBrush', 'app-light']],
    [['AccentFillColorDefaultBrush', 'app-dark']],
    [['AccentFillColorDefaultBrush', 'app-high-contrast']],
  )
  const parent = new TestElement()
  parent.requestedTheme = 'Dark'
  parent.resources = createThemeDictionary(
    [['AccentFillColorDefaultBrush', 'parent-light']],
    [['AccentFillColorDefaultBrush', 'parent-dark']],
    [['AccentFillColorDefaultBrush', 'parent-high-contrast']],
  )
  TestElement.parent = parent
  const UI = createControls({ Element: TestElement })
  let element
  const handle = createWinUIRenderer(
    createBindings(applicationResources),
  ).render(
    UI.Element({
      ref(value) {
        element = value
      },
      foreground: theme.accent,
    }),
    new TestWindow(),
  )

  assert.equal(element.foreground, 'parent-dark')

  parent.requestedTheme = 'Light'
  element.emitThemeChanged()
  assert.equal(element.foreground, 'parent-light')

  TestAccessibilitySettings.current.highContrast = true
  TestUISettings.current.emitColorValuesChanged()
  assert.equal(element.foreground, 'parent-high-contrast')

  const mountedElement = element
  handle.dispose()
  assert.equal(mountedElement.listeners.size, 0)
  assert.equal(mountedElement.loadedListeners.size, 0)
  assert.equal(TestUISettings.current.listeners.size, 0)
  TestElement.parent = null
})

test('resource overrides update transactionally and restore on cleanup', () => {
  TestElement.parent = null
  const applicationResources = createThemeDictionary(
    [
      ['AccentFillColorDefaultBrush', 'light-accent'],
      ['TextFillColorSecondaryBrush', 'light-secondary'],
    ],
    [
      ['AccentFillColorDefaultBrush', 'dark-accent'],
      ['TextFillColorSecondaryBrush', 'dark-secondary'],
    ],
    [
      ['AccentFillColorDefaultBrush', 'hc-accent'],
      ['TextFillColorSecondaryBrush', 'hc-secondary'],
    ],
  )
  const overrides = signal({
    ButtonBackground: theme.accent,
    LocalValue: 1,
  })

  const errors = []
  TestElement.initialResources = [['ButtonBackground', 'original']]
  const UI = createControls({ Element: TestElement })
  let element
  const handle = createWinUIRenderer(
    createBindings(applicationResources),
    {
      onError(error) {
        errors.push(error)
      },
    },
  ).render(
    UI.Element({
      ref(value) {
        element = value
      },
      resourceOverrides: overrides,
    }),
    new TestWindow(),
  )

  assert.equal(element.resources.lookup('ButtonBackground'), 'dark-accent')
  assert.equal(element.resources.lookup('LocalValue'), 1)

  overrides.value = {
    ButtonBackground: theme.secondaryText,
  }
  assert.equal(
    element.resources.lookup('ButtonBackground'),
    'dark-secondary',
  )
  assert.equal(element.resources.hasKey('LocalValue'), false)

  element.resources.failKey = 'Broken'
  overrides.value = {
    ButtonBackground: theme.accent,
    Broken: 2,
  }
  assert.equal(errors.length, 1)
  assert.equal(
    element.resources.lookup('ButtonBackground'),
    'dark-secondary',
  )
  assert.equal(element.resources.hasKey('Broken'), false)

  element.resources.failKey = null
  overrides.value = {
    ButtonBackground: themeResource(
      'AccentFillColorDefaultBrush',
    ),
  }
  element.actualTheme = 'Light'
  element.emitThemeChanged()
  assert.equal(
    element.resources.lookup('ButtonBackground'),
    'light-accent',
  )

  const mountedElement = element
  handle.dispose()
  assert.equal(
    mountedElement.resources.lookup('ButtonBackground'),
    'original',
  )
  assert.equal(mountedElement.resources.hasKey('LocalValue'), false)
  TestElement.initialResources = []
})

test('theme resources resolve again after an element joins its parent', () => {
  const applicationResources = createThemeDictionary(
    [['TextFillColorPrimaryBrush', 'app-light']],
    [['TextFillColorPrimaryBrush', 'app-dark']],
    [['TextFillColorPrimaryBrush', 'app-hc']],
  )
  const parent = new TestElement()
  parent.resources = createThemeDictionary(
    [['TextFillColorPrimaryBrush', 'parent-light']],
    [['TextFillColorPrimaryBrush', 'parent-dark']],
    [['TextFillColorPrimaryBrush', 'parent-hc']],
  )
  TestElement.parent = null
  const UI = createControls({ Element: TestElement })
  let element
  const handle = createWinUIRenderer(
    createBindings(applicationResources),
  ).render(
    UI.Element({
      ref(value) {
        element = value
      },
      foreground: theme.primaryText,
    }),
    new TestWindow(),
  )

  assert.equal(element.foreground, 'app-dark')
  element.parent = parent
  element.emitLoaded()
  assert.equal(element.foreground, 'parent-dark')

  handle.dispose()
})

test('static resources resolve again after an element joins its parent', () => {
  const applicationResources = new TestResourceDictionary([
    ['LocalValue', 'application'],
  ])
  const parent = new TestElement()
  parent.resources = new TestResourceDictionary([
    ['LocalValue', 'parent'],
  ])
  TestElement.parent = null
  const UI = createControls({ Element: TestElement })
  let element
  const handle = createWinUIRenderer(
    createBindings(applicationResources),
  ).render(
    UI.Element({
      ref(value) {
        element = value
      },
      foreground: resource('LocalValue'),
    }),
    new TestWindow(),
  )

  assert.equal(element.foreground, 'application')
  element.parent = parent
  element.emitLoaded()
  assert.equal(element.foreground, 'parent')

  handle.dispose()
})

test('resource lookup prefers primary entries and later merged dictionaries', () => {
  const resources = new TestResourceDictionary([
    ['AccentFillColorDefaultBrush', 'primary'],
  ])
  const first = createThemeDictionary(
    [['AccentFillColorDefaultBrush', 'first-light']],
    [['AccentFillColorDefaultBrush', 'first-dark']],
    [['AccentFillColorDefaultBrush', 'first-hc']],
  )
  const second = createThemeDictionary(
    [['AccentFillColorDefaultBrush', 'second-light']],
    [['AccentFillColorDefaultBrush', 'second-dark']],
    [['AccentFillColorDefaultBrush', 'second-hc']],
  )
  resources.mergedDictionaries.append(first)
  resources.mergedDictionaries.append(second)
  const UI = createControls({ Element: TestElement })
  let element
  const handle = createWinUIRenderer(createBindings(resources)).render(
    UI.Element({
      ref(value) {
        element = value
      },
      foreground: theme.accent,
    }),
    new TestWindow(),
  )

  assert.equal(element.foreground, 'primary')
  resources.remove('AccentFillColorDefaultBrush')
  element.emitThemeChanged()
  assert.equal(element.foreground, 'second-dark')

  handle.dispose()
})

test('resource observers stop when a signal changes to a literal', () => {
  const resources = createThemeDictionary(
    [['TextFillColorPrimaryBrush', 'light']],
    [['TextFillColorPrimaryBrush', 'dark']],
    [['TextFillColorPrimaryBrush', 'hc']],
  )
  const foreground = signal(theme.primaryText)
  const UI = createControls({ Element: TestElement })
  let element
  const handle = createWinUIRenderer(createBindings(resources)).render(
    UI.Element({
      ref(value) {
        element = value
      },
      foreground,
    }),
    new TestWindow(),
  )

  assert.equal(TestUISettings.current.listeners.size, 1)
  assert.equal(element.listeners.size, 1)
  assert.equal(element.loadedListeners.size, 1)

  foreground.value = 'literal'
  assert.equal(element.foreground, 'literal')
  assert.equal(TestUISettings.current.listeners.size, 0)
  assert.equal(element.listeners.size, 0)
  assert.equal(element.loadedListeners.size, 0)

  handle.dispose()
})

test('failed native unsubscribe does not retain system theme observer or block literals', () => {
  const resources = createThemeDictionary(
    [['TextFillColorPrimaryBrush', 'light']],
    [['TextFillColorPrimaryBrush', 'dark']],
    [['TextFillColorPrimaryBrush', 'hc']],
  )
  const foreground = signal(theme.primaryText)
  const errors = []
  const UI = createControls({ Element: TestElement })
  let element
  const handle = createWinUIRenderer(createBindings(resources), {
    onError(error) {
      errors.push(error)
    },
  }).render(
    UI.Element({
      ref(value) {
        element = value
      },
      foreground,
    }),
    new TestWindow(),
  )

  try {
    TestElement.throwOnLoadedUnsubscribe = true
    foreground.value = 'literal'
    assert.equal(element.foreground, 'literal')
    assert.equal(TestUISettings.current.listeners.size, 0)
    assert.equal(errors.length, 1)
  }
  finally {
    TestElement.throwOnLoadedUnsubscribe = false
    handle.dispose()
  }
})

test('observer setup failure rolls back built-in subscriptions', () => {
  const resources = createThemeDictionary(
    [['TextFillColorPrimaryBrush', 'light']],
    [['TextFillColorPrimaryBrush', 'dark']],
    [['TextFillColorPrimaryBrush', 'hc']],
  )
  const errors = []
  const UI = createControls({ Element: TestElement })
  const handle = createWinUIRenderer(createBindings(resources), {
    observeResourceChanges() {
      throw new Error('custom observer failed')
    },
    onError(error) {
      errors.push(error)
    },
  }).render(
    UI.Element({
      foreground: theme.primaryText,
    }),
    new TestWindow(),
  )

  assert.equal(errors.length, 1)
  assert.equal(TestElement.current.listeners.size, 0)
  assert.equal(TestElement.current.loadedListeners.size, 0)
  assert.equal(TestUISettings.current.listeners.size, 0)

  handle.dispose()
})

test('theme resource fallbacks remain explicit', () => {
  const resources = new TestResourceDictionary()
  const UI = createControls({ Element: TestElement })
  let element
  const handle = createWinUIRenderer(createBindings(resources)).render(
    UI.Element({
      ref(value) {
        element = value
      },
      foreground: themeResource('MissingBrush', 'fallback'),
    }),
    new TestWindow(),
  )

  assert.equal(element.foreground, 'fallback')
  handle.dispose()
})

test('resource overrides use the configured custom resolver', () => {
  const UI = createControls({ Element: TestElement })
  let element
  let resolvedTarget
  const handle = createWinUIRenderer(
    createBindings(new TestResourceDictionary()),
    {
      resolveResource(key, _fallback, target, kind) {
        resolvedTarget = target
        return `${kind}:${key}`
      },
    },
  ).render(
    UI.Element({
      ref(value) {
        element = value
      },
      resourceOverrides: {
        CustomBrush: theme.ref('CustomBrushSource'),
      },
    }),
    new TestWindow(),
  )

  assert.equal(
    element.resources.lookup('CustomBrush'),
    'theme:CustomBrushSource',
  )
  assert.equal(resolvedTarget, element)
  handle.dispose()
})

test('empty resource overrides do not wrap the element dictionary', () => {
  const UI = createControls({ Element: TestElement })
  const handle = createWinUIRenderer(
    createBindings(new TestResourceDictionary()),
  ).render(
    UI.Element({
      resourceOverrides: {},
    }),
    new TestWindow(),
  )

  assert.equal(
    TestElement.current.resources,
    TestElement.current.originalResources,
  )
  handle.dispose()
})

test('winui-resources releases AccessibilitySettings, UISettings, dispatcherQueue, and override ResourceDictionary with direct Wave 6 string keys', () => {
  const allocated = new Set()
  const released = []
  const track = (value) => {
    allocated.add(value)
    return value
  }

  class DirectStringResourceDictionary {
    constructor(entries = []) {
      this.values = new Map(entries)
      this.mergedDictionaries = new TestVector()
      this.themeDictionaries = {
        values: new Map(),
        hasKey(key) {
          assert.equal(typeof key, 'string')
          return this.values.has(key)
        },
        lookup(key) {
          assert.equal(typeof key, 'string')
          return this.values.get(key)
        },
        insert(key, value) {
          assert.equal(typeof key, 'string')
          this.values.set(key, value)
          return false
        },
        remove(key) {
          assert.equal(typeof key, 'string')
          this.values.delete(key)
        },
      }
    }
    hasKey(key) {
      assert.equal(typeof key, 'string')
      return this.values.has(key)
    }
    lookup(key) {
      assert.equal(typeof key, 'string')
      return this.values.get(key)
    }
    insert(key, value) {
      assert.equal(typeof key, 'string')
      const existed = this.values.has(key)
      this.values.set(key, value)
      return existed
    }
    remove(key) {
      assert.equal(typeof key, 'string')
      this.values.delete(key)
    }
  }

  class TrackedResourceDictionary extends DirectStringResourceDictionary {
    constructor(entries = []) {
      super(entries)
      track(this)
    }
  }

  class TrackedAccessibilitySettings {
    highContrast = false
    constructor() {
      track(this)
    }
  }

  class TrackedUISettings extends TestUISettings {
    constructor() {
      super()
      track(this)
    }
  }

  class TrackedDispatcherQueue {
    constructor() {
      track(this)
    }
    tryEnqueue(callback) {
      callback()
      return true
    }
    createTimer() {
      throw new Error('Polling timer must not be created')
    }
  }

  class TrackedElement extends TestElement {
    constructor() {
      super()
      this.resources = new DirectStringResourceDictionary()
      this.originalResources = this.resources
      this.dispatcherQueue = new TrackedDispatcherQueue()
    }
  }

  const appResources = new DirectStringResourceDictionary()
  appResources.themeDictionaries.values.set(
    'Default',
    new DirectStringResourceDictionary([['AccentFillColorDefaultBrush', 'dark-brush']]),
  )

  const overrides = signal({ CustomKey: 'v1', ExtraKey: 'e1' })
  TestElement.parent = null
  const UI = createControls({ Element: TrackedElement })
  const renderer = createWinUIRenderer(
    {
      AccessibilitySettings: TrackedAccessibilitySettings,
      UISettings: TrackedUISettings,
      Application: {
        current: {
          resources: appResources,
          requestedTheme: 'Dark',
        },
      },
      ApplicationTheme: { Dark: 'Dark', Light: 'Light' },
      ElementTheme: { Dark: 'Dark', Light: 'Light' },
      ResourceDictionary: TrackedResourceDictionary,
      releaseProjected(value) {
        released.push(value)
      },
    },
  )

  const handle = renderer.render(
    UI.Element({
      foreground: theme.accent,
      resourceOverrides: overrides,
    }),
    new TestWindow(),
  )

  // Update overrides (removes ExtraKey and updates CustomKey)
  overrides.value = { CustomKey: 'v2' }

  handle.dispose()

  const releasedSet = new Set(released)
  assert.equal(released.length, releasedSet.size)
  for (const obj of allocated) {
    assert.ok(
      releasedSet.has(obj),
      `Expected ${obj.constructor.name} to be released on unmount`,
    )
  }
})

test('UISettings.onColorValuesChanged marshals through dispatcherQueue.tryEnqueue, coalesces bursts, and ignores stale callbacks after unmount', () => {
  const applicationResources = createThemeDictionary(
    [['AccentFillColorDefaultBrush', 'app-light']],
    [['AccentFillColorDefaultBrush', 'app-dark']],
    [['AccentFillColorDefaultBrush', 'app-hc']],
  )
  TestElement.parent = null
  TestElement.enqueueMode = 'defer'
  TestElement.queuedCallbacks = []
  const UI = createControls({ Element: TestElement })
  let element
  const handle = createWinUIRenderer(
    createBindings(applicationResources),
  ).render(
    UI.Element({
      ref(value) {
        element = value
      },
      foreground: theme.accent,
    }),
    new TestWindow(),
  )

  try {
    assert.equal(element.foreground, 'app-dark')

    TestAccessibilitySettings.current.highContrast = true
    TestUISettings.current.emitColorValuesChanged()
    TestUISettings.current.emitColorValuesChanged()
    // Queued on UI dispatcher, not applied synchronously on background thread, and coalesced to 1 task
    assert.equal(element.foreground, 'app-dark')
    assert.equal(TestElement.queuedCallbacks.length, 1)

    TestElement.queuedCallbacks.shift()()
    assert.equal(element.foreground, 'app-hc')

    // Queue another notification and dispose before the UI dispatcher drains it
    TestAccessibilitySettings.current.highContrast = false
    TestUISettings.current.emitColorValuesChanged()
    assert.equal(TestElement.queuedCallbacks.length, 1)
    const staleCallback = TestElement.queuedCallbacks.shift()

    const mountedElement = element
    handle.dispose()
    staleCallback()
    assert.equal(mountedElement.foreground, 'app-hc')
  }
  finally {
    TestElement.enqueueMode = 'immediate'
    TestElement.queuedCallbacks = []
    handle.dispose()
  }
})

test('bindings without UISettings work cleanly without polling timers and still release AccessibilitySettings', () => {
  const applicationResources = createThemeDictionary(
    [['AccentFillColorDefaultBrush', 'app-light']],
    [['AccentFillColorDefaultBrush', 'app-dark']],
    [['AccentFillColorDefaultBrush', 'app-hc']],
  )
  const released = []
  TestElement.parent = null
  const UI = createControls({ Element: TestElement })
  let element
  const handle = createWinUIRenderer(
    createBindings(applicationResources, {
      UISettings: undefined,
      releaseProjected(value) {
        released.push(value)
      },
    }),
  ).render(
    UI.Element({
      ref(value) {
        element = value
      },
      foreground: theme.accent,
    }),
    new TestWindow(),
  )

  assert.equal(element.foreground, 'app-dark')
  element.actualTheme = 'Light'
  element.emitThemeChanged()
  assert.equal(element.foreground, 'app-light')

  handle.dispose()
  assert.ok(
    released.includes(TestAccessibilitySettings.current),
    'Expected AccessibilitySettings to be released on unmount',
  )
})

test('resourceOverrides updates notify only the target element and its descendants, leaving unrelated sibling subtrees untouched', () => {
  const applicationResources = new TestResourceDictionary([
    ['CardTone', 'app-default'],
  ])
  let nextNativeId = 1
  class SubtreePanel extends TestElement {
    constructor() {
      super()
      this.nativeId = nextNativeId++
      this.children = new TestVector()
      const emitLoadedTree = (node) => {
        node.emitLoaded?.()
        if (node.children) {
          for (const child of node.children.values) {
            emitLoadedTree(child)
          }
        }
      }
      const originalAppend = this.children.append.bind(this.children)
      this.children.append = (child) => {
        child.parent = this
        originalAppend(child)
        emitLoadedTree(child)
      }
      this.children.insertAt = (index, child) => {
        child.parent = this
        this.children.values.splice(index, 0, child)
        emitLoadedTree(child)
      }
      this.children.clear = () => {
        for (const child of this.children.values) {
          child.parent = null
        }
        this.children.values.length = 0
      }
      const originalRemoveAt = this.children.removeAt.bind(this.children)
      this.children.removeAt = (index) => {
        const child = this.children.values[index]
        if (child) child.parent = null
        originalRemoveAt(index)
      }
    }
  }

  TestElement.parent = null
  const UI = createControls({
    Panel: SubtreePanel,
    Element: SubtreePanel,
  })
  const branchAOverrides = signal({ CardTone: 'branch-a-v1' })
  const resolveCounts = new Map()
  let branchA
  let childA
  let grandchildA
  let branchB
  let childB

  const baseBindings = createBindings(applicationResources)
  const renderer = createWinUIRenderer(baseBindings, {
    resolveResource(key, fallback, target, kind) {
      resolveCounts.set(target, (resolveCounts.get(target) ?? 0) + 1)
      let current = target
      while (current) {
        if (current.resources?.hasKey(key)) {
          return current.resources.lookup(key)
        }
        current = current.parent
      }
      if (applicationResources.hasKey(key)) {
        return applicationResources.lookup(key)
      }
      return fallback
    },
  })

  const handle = renderer.render(
    UI.Panel({
      children: [
        UI.Panel({
          ref(value) {
            branchA = value
          },
          resourceOverrides: branchAOverrides,
          foreground: resource('CardTone'),
          children: UI.Panel({
            ref(value) {
              childA = value
            },
            foreground: resource('CardTone'),
            children: UI.Element({
              ref(value) {
                grandchildA = value
              },
              foreground: resource('CardTone'),
            }),
          }),
        }),
        UI.Panel({
          ref(value) {
            branchB = value
          },
          foreground: resource('CardTone'),
          children: UI.Element({
            ref(value) {
              childB = value
            },
            foreground: resource('CardTone'),
          }),
        }),
      ],
    }),
    new TestWindow(),
  )

  // Initial resolution counts
  const initialCounts = {
    branchA: resolveCounts.get(branchA) ?? 0,
    childA: resolveCounts.get(childA) ?? 0,
    grandchildA: resolveCounts.get(grandchildA) ?? 0,
    branchB: resolveCounts.get(branchB) ?? 0,
    childB: resolveCounts.get(childB) ?? 0,
  }
  assert.equal(branchA.foreground, 'branch-a-v1')
  assert.equal(childA.foreground, 'branch-a-v1')
  assert.equal(grandchildA.foreground, 'branch-a-v1')
  assert.equal(branchB.foreground, 'app-default')
  assert.equal(childB.foreground, 'app-default')

  // Update resourceOverrides on branchA
  branchAOverrides.value = { CardTone: 'branch-a-v2' }

  assert.equal(branchA.foreground, 'branch-a-v2')
  assert.equal(childA.foreground, 'branch-a-v2')
  assert.equal(grandchildA.foreground, 'branch-a-v2')
  assert.equal(branchB.foreground, 'app-default')
  assert.equal(childB.foreground, 'app-default')

  // Branch A and its descendants re-resolved; Branch B and Child B had ZERO notifications!
  assert.ok((resolveCounts.get(branchA) ?? 0) > initialCounts.branchA)
  assert.ok((resolveCounts.get(childA) ?? 0) > initialCounts.childA)
  assert.ok((resolveCounts.get(grandchildA) ?? 0) > initialCounts.grandchildA)
  assert.equal(resolveCounts.get(branchB), initialCounts.branchB)
  assert.equal(resolveCounts.get(childB), initialCounts.childB)

  handle.dispose()
})

test('subtree resourceOverrides matching uses sameWinrtObject for distinct projected parent wrappers', () => {
  const applicationResources = new TestResourceDictionary([
    ['BadgeTone', 'app-badge'],
  ])
  const parentHandle = { nativePtr: 42 }
  const parentDictionary = new TestResourceDictionary()

  class WrappedParent extends TestElement {
    constructor() {
      super()
      this.nativePtr = parentHandle.nativePtr
      this.resources = parentDictionary
      this.originalResources = parentDictionary
      this.children = new TestVector()
      const attachChild = (child) => {
        // Simulate dynwinrt returning a distinct JS wrapper for `.parent` with the same COM pointer
        child.parent = {
          nativePtr: parentHandle.nativePtr,
          get resources() {
            return parentElement.resources
          },
          parent: null,
        }
        child.emitLoaded?.()
      }
      this.children.append = (child) => {
        this.children.values.push(child)
        attachChild(child)
      }
      this.children.insertAt = (index, child) => {
        this.children.values.splice(index, 0, child)
        attachChild(child)
      }
      this.children.clear = () => {
        this.children.values.length = 0
      }
    }
  }

  let parentElement
  let childElement
  const overrides = signal({ BadgeTone: 'wrapped-v1' })
  const UI = createControls({
    Parent: WrappedParent,
    Element: TestElement,
  })
  const renderer = createWinUIRenderer(
    createBindings(applicationResources, {
      sameWinrtObject(left, right) {
        return (
          typeof left === 'object' &&
          left !== null &&
          typeof right === 'object' &&
          right !== null &&
          left.nativePtr !== undefined &&
          left.nativePtr === right.nativePtr
        )
      },
    }),
  )

  const handle = renderer.render(
    UI.Parent({
      ref(value) {
        parentElement = value
      },
      resourceOverrides: overrides,
      children: UI.Element({
        ref(value) {
          childElement = value
        },
        foreground: resource('BadgeTone'),
      }),
    }),
    new TestWindow(),
  )

  assert.equal(childElement.foreground, 'wrapped-v1')
  overrides.value = { BadgeTone: 'wrapped-v2' }
  assert.equal(childElement.foreground, 'wrapped-v2')

  handle.dispose()
})

test('multiple theme resources on one element multiplex native events and share a single ancestor walk', () => {
  const resources = createThemeDictionary(
    [
      ['TextFillColorPrimaryBrush', 'light-fg'],
      ['CardBackgroundFillColorDefaultBrush', 'light-bg'],
      ['CardStrokeColorDefaultBrush', 'light-border'],
    ],
    [
      ['TextFillColorPrimaryBrush', 'dark-fg'],
      ['CardBackgroundFillColorDefaultBrush', 'dark-bg'],
      ['CardStrokeColorDefaultBrush', 'dark-border'],
    ],
    [
      ['TextFillColorPrimaryBrush', 'hc-fg'],
      ['CardBackgroundFillColorDefaultBrush', 'hc-bg'],
      ['CardStrokeColorDefaultBrush', 'hc-border'],
    ],
  )
  let parentReads = 0
  class CountingElement extends TestElement {
    constructor() {
      super()
      this._parent = null
      this.requestedTheme = 'Default'
      this.actualTheme = 'Light'
      this.background = null
      this.borderBrush = null
    }
    get parent() {
      parentReads += 1
      return this._parent
    }
    set parent(value) {
      this._parent = value
    }
  }

  const fg = signal(theme.primaryText)
  let element
  const UI = createControls({ Element: CountingElement })
  const handle = createWinUIRenderer(createBindings(resources)).render(
    UI.Element({
      ref(value) {
        element = value
      },
      foreground: fg,
      background: theme.cardBackground,
      borderBrush: themeResource('CardStrokeColorDefaultBrush'),
    }),
    new TestWindow(),
  )

  // Three theme resources share one onLoaded and one onActualThemeChanged native listener.
  assert.equal(element.loadedListeners.size, 1)
  assert.equal(element.listeners.size, 1)

  // Attach to a 4-level ancestor chain and trigger onLoaded once.
  let ancestor = new CountingElement()
  for (let i = 0; i < 3; i += 1) {
    const next = new CountingElement()
    next._parent = ancestor
    ancestor = next
  }
  element._parent = ancestor

  parentReads = 0
  element.emitLoaded()
  // Exactly one parent-chain walk (5 nodes: element + 4 ancestors), shared across all 3 theme properties.
  assert.equal(parentReads, 5)
  assert.equal(element.foreground, 'light-fg')
  assert.equal(element.background, 'light-bg')
  assert.equal(element.borderBrush, 'light-border')

  // Switching one property to a literal keeps the multiplexed listeners alive for the remaining two.
  fg.value = 'literal-fg'
  assert.equal(element.foreground, 'literal-fg')
  assert.equal(element.loadedListeners.size, 1)
  assert.equal(element.listeners.size, 1)

  element.requestedTheme = 'Dark'
  element.emitThemeChanged()
  assert.equal(element.foreground, 'literal-fg')
  assert.equal(element.background, 'dark-bg')
  assert.equal(element.borderBrush, 'dark-border')

  const mounted = element
  handle.dispose()
  assert.equal(mounted.loadedListeners.size, 0)
  assert.equal(mounted.listeners.size, 0)
})

test('resourceOverrides mutations during a batched theme refresh invalidate cached dictionary and ancestor lookups', () => {
  const resources = createThemeDictionary(
    [
      ['SysAccent', 'light-accent'],
      ['PanelAccent', 'app-light'],
    ],
    [
      ['SysAccent', 'dark-accent'],
      ['PanelAccent', 'app-dark'],
    ],
    [
      ['SysAccent', 'hc-accent'],
      ['PanelAccent', 'app-hc'],
    ],
  )
  class ContainerElement extends TestElement {
    constructor() {
      super()
      this._resources = this.resources
      Object.defineProperty(this, 'resources', {
        get() {
          // Simulate dynwinrt returning a distinct wrapper per `.resources` read.
          const underlying = this._resources
          return {
            mergedDictionaries: underlying.mergedDictionaries,
            themeDictionaries: underlying.themeDictionaries,
            hasKey: (key) => underlying.hasKey(key),
            lookup: (key) => underlying.lookup(key),
            insert: (key, val) => underlying.insert(key, val),
            remove: (key) => underlying.remove(key),
          }
        },
        set(value) {
          this._resources = value
        },
      })
      this.background = null
      this.children = new TestVector()
      const attach = (child) => {
        child.parent = this
        child.emitLoaded?.()
      }
      this.children.append = (child) => {
        this.children.values.push(child)
        attach(child)
      }
      this.children.insertAt = (index, child) => {
        this.children.values.splice(index, 0, child)
        attach(child)
      }
      this.children.clear = () => {
        this.children.values.length = 0
      }
    }
  }

  let child
  const overrides = signal({ PanelAccent: themeResource('SysAccent') })
  const UI = createControls({
    Panel: ContainerElement,
    Element: TestElement,
  })
  const handle = createWinUIRenderer(createBindings(resources)).render(
    UI.Panel({
      background: themeResource('PanelAccent'),
      resourceOverrides: overrides,
      children: UI.Element({
        ref(value) {
          child = value
        },
        foreground: themeResource('PanelAccent'),
      }),
    }),
    new TestWindow(),
  )

  assert.equal(child.foreground, 'dark-accent')

  // Switching High Contrast inside a single UISettings notification must not serve stale dictLookups.
  TestAccessibilitySettings.current.highContrast = true
  try {
    TestUISettings.current.emitColorValuesChanged()
    assert.equal(child.foreground, 'hc-accent')
  }
  finally {
    TestAccessibilitySettings.current.highContrast = false
  }

  // Replacing element.resources during a batched theme event must invalidate cached ancestorContexts.
  TestUISettings.current.emitColorValuesChanged()
  assert.equal(child.foreground, 'dark-accent')

  const emptyOverrides = signal({})
  let elem2
  const handle2 = createWinUIRenderer(createBindings(resources)).render(
    UI.Element({
      ref(value) {
        elem2 = value
      },
      resourceOverrides: emptyOverrides,
      foreground: themeResource('PanelAccent'),
    }),
    new TestWindow(),
  )
  assert.equal(elem2.foreground, 'app-dark')
  // Trigger an override transition from {} -> { PanelAccent: 'override-live' } inside an active theme batch.
  const origEmit = elem2.emitThemeChanged.bind(elem2)
  const trigger = () => {
    emptyOverrides.value = { PanelAccent: 'override-live' }
  }
  const unsub = elem2.onActualThemeChanged(trigger)
  origEmit()
  unsub()
  assert.equal(elem2.foreground, 'override-live')

  handle2.dispose()
  handle.dispose()
})


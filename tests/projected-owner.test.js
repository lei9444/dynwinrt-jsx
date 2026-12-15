'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')

const { createControls } = require('../dist/index.js')
const {
  createProjectedOwnership,
  createProjectedValueOwner,
  createRenderer,
  ownProjectedValue,
} = require('../dist/native.js')
const { jsx } = require('../dist/jsx-runtime.js')
const {
  FakeTextBlock,
  FakeWindow,
} = require('./fakes')

test('projected owners are idempotent and retry failures', () => {
  const value = {}
  let attempts = 0
  const owner = createProjectedValueOwner(value, () => {
    attempts += 1
    if (attempts === 1) {
      throw new Error('release failed')
    }
  })

  assert.equal(owner.value, value)
  assert.throws(() => owner.dispose(), /release failed/)
  assert.equal(owner.disposed, false)
  owner.dispose()
  owner.dispose()
  assert.equal(owner.disposed, true)
  assert.equal(attempts, 2)
})

test('projected owners reject asynchronous release', () => {
  const owner = createProjectedValueOwner(
    {},
    () => Promise.resolve(),
  )
  assert.throws(
    () => owner.dispose(),
    /must be synchronous/,
  )
  assert.equal(owner.disposed, false)
  assert.throws(
    () => owner.dispose(),
    /must be synchronous/,
  )
})

test('owned projected values release with component scope', () => {
  const UI = createControls({
    TextBlock: FakeTextBlock,
  })
  const released = []
  const projected = {}
  function App() {
    const value = ownProjectedValue(
      projected,
      (current) => released.push(current),
    )
    assert.equal(value, projected)
    return jsx(UI.TextBlock, { text: 'Owned' })
  }
  const renderer = createRenderer()
  const handle = renderer.render(
    jsx(App, {}),
    new FakeWindow(),
  )

  handle.dispose()
  handle.dispose()

  assert.deepEqual(released, [projected])
})

test('bound projected ownership creates and releases values', () => {
  const released = []
  const ownership = createProjectedOwnership(
    (value) => released.push(value),
  )
  const value = {}
  const owner =
    ownership.createProjectedOwner(value)

  owner.dispose()
  assert.deepEqual(released, [value])
})

test('scoped ownership releases when no scope is active', () => {
  const released = []
  const ownership = createProjectedOwnership(
    (value) => released.push(value),
  )
  const value = {}

  assert.throws(
    () => ownership.ownProjected(value),
    /onCleanup\(\) must be called/,
  )
  assert.deepEqual(released, [value])
})

test('ownProjected and useProjected automatically bind to renderer scope including Show and For unmount', () => {
  const {
    For,
    Show,
    signal,
  } = require('../dist/index.js')
  const {
    ownProjected,
    useProjected,
  } = require('../dist/native.js')
  const { FakePanel } = require('./fakes')
  const UI = createControls({
    Panel: FakePanel,
    TextBlock: FakeTextBlock,
  })
  const released = []
  const showVisible = signal(true)
  const items = signal([{ id: 'a' }, { id: 'b' }])
  const ownedObjects = []

  function App() {
    const rootOwned = ownProjected({ label: 'root' })
    ownedObjects.push(rootOwned)
    return jsx(UI.Panel, {
      children: [
        jsx(Show, {
          when: showVisible,
          children: () => {
            const branchObj = useProjected(() => ({ label: 'show' }))
            ownedObjects.push(branchObj)
            return jsx(UI.TextBlock, { text: 'Shown' })
          },
        }),
        jsx(For, {
          each: items,
          key: (item) => item.id,
          children: (item) => {
            const entryObj = ownProjected({ label: `item:${item.peek().id}` })
            ownedObjects.push(entryObj)
            return jsx(UI.TextBlock, { text: item.peek().id })
          },
        }),
      ],
    })
  }

  const renderer = createRenderer({
    releaseProjected(value) {
      released.push(value)
    },
  })
  const handle = renderer.render(jsx(App, {}), new FakeWindow())

  showVisible.value = false
  assert.deepEqual(released, [ownedObjects[1]])

  items.value = [{ id: 'a' }]
  assert.deepEqual(released, [ownedObjects[1], ownedObjects[3]])

  handle.dispose()
  assert.ok(released.includes(ownedObjects[0]))
  assert.ok(released.includes(ownedObjects[2]))
  assert.equal(released.length, 4)
})

test('ownProjected and useProjected feature-detect ProjectedLifetimeScope.createChildScope()/run() and sameWinrtObject without calling internal track()', () => {
  const { createRoot } = require('../dist/index.js')
  const {
    provideProjectedScope,
    ownProjected,
    sameProjectedObject,
    useProjected,
  } = require('../dist/native.js')

  const disposedScopes = []
  const runScopes = []
  const released = []
  let activeScope = null

  const createMockProjectionScope = (name) => {
    const scope = {
      name,
      disposed: false,
      createChildScope() {
        return createMockProjectionScope(`${name}.child`)
      },
      run(callback) {
        runScopes.push(name)
        const previous = activeScope
        activeScope = scope
        try {
          return callback()
        }
        finally {
          activeScope = previous
        }
      },
      dispose() {
        scope.disposed = true
        disposedScopes.push(name)
      },
    }
    return scope
  }

  const rootProjectionScope = createMockProjectionScope('root')
  let createdByUse
  let secondByUse
  let createdByOwn

  createRoot((dispose) => {
    provideProjectedScope({
      releaseProjected(value) {
        released.push(value)
      },
      projectionScope: rootProjectionScope,
      sameWinrtObject(left, right) {
        return left?.comPtr !== undefined && left.comPtr === right?.comPtr
      },
    })

    createdByUse = useProjected(() => {
      assert.equal(activeScope?.name, 'root.child')
      return { comPtr: 42 }
    })
    secondByUse = useProjected(() => ({ comPtr: 77 }))
    createdByOwn = ownProjected({ comPtr: 42 })

    assert.equal(sameProjectedObject(createdByUse, createdByOwn), true)
    assert.equal(sameProjectedObject(createdByUse, secondByUse), false)
    assert.equal(sameProjectedObject(createdByUse, { comPtr: 99 }), false)
    assert.equal(disposedScopes.length, 0)

    dispose()
  })

  assert.deepEqual(runScopes, ['root.child', 'root.child'])
  assert.deepEqual(disposedScopes, ['root.child'])
  assert.deepEqual(released, [createdByOwn, secondByUse, createdByUse])
})

test('ownProjected, useProjected, and createProjectedOwnership never pass projected wrappers to legacy dynwinrt internal track(raw)', () => {
  const { createRoot } = require('../dist/index.js')
  const {
    createProjectedOwnership,
    ownProjected,
    provideProjectedScope,
    useProjected,
  } = require('../dist/native.js')
  const { FakePanel } = require('./fakes')
  const UI = createControls({
    Panel: FakePanel,
    TextBlock: FakeTextBlock,
  })

  // Models dynwinrt preview.25 lifetime.js where internal scope.track(raw, typeName)
  // expects a raw DynWinRtValue with .release(), NOT a projected wrapper ({ _obj }).
  let activeScope = null
  const createDynWinRtLifetimeScope = () => {
    const rawEntries = new Set()
    const childScopes = new Set()
    const scope = {
      disposed: false,
      createChildScope() {
        const child = createDynWinRtLifetimeScope()
        childScopes.add(child)
        return child
      },
      run(callback) {
        const previous = activeScope
        activeScope = scope
        try {
          return callback()
        }
        finally {
          activeScope = previous
        }
      },
      track(rawValue) {
        // Internal dynwinrt method: accepts silently at mount, calls raw.release() at dispose.
        rawEntries.add(rawValue)
      },
      untrack(rawValue) {
        rawEntries.delete(rawValue)
      },
      dispose() {
        if (scope.disposed) {
          return
        }
        scope.disposed = true
        for (const child of [...childScopes].reverse()) {
          child.dispose()
        }
        childScopes.clear()
        for (const value of [...rawEntries].reverse()) {
          // Throws TypeError: value.release is not a function if a wrapper was tracked.
          value.release()
        }
        rawEntries.clear()
      },
    }
    return scope
  }

  const allRawHandles = []
  const createProjectedWrapper = (label) => {
    const raw = {
      label,
      releaseCount: 0,
      ownerScope: activeScope,
      release() {
        raw.releaseCount += 1
        raw.ownerScope?.untrack(raw)
      },
    }
    activeScope?.track(raw)
    allRawHandles.push(raw)
    // Projected JS wrapper has _obj but intentionally no .release() method.
    return { label, _obj: raw }
  }

  const releaseProjected = (wrapper) => {
    if (wrapper && typeof wrapper === 'object' && '_obj' in wrapper) {
      wrapper._obj.release()
    }
  }

  const rootProjectionScope = createDynWinRtLifetimeScope()
  const ownership = createProjectedOwnership(releaseProjected)

  function GalleryLikeApp() {
    // Matches Gallery Shell: ownProjected(new ImageIconSource()) / Uri / BitmapImage
    const appIcon = ownProjected(createProjectedWrapper('ImageIconSource'))
    const ownedUri = ownership.ownProjected(createProjectedWrapper('Uri'))
    // Matches Gallery ColorPage: useProjected(() => new MicaBackdrop()) with an intermediate temporary
    const backdrop = useProjected(() => {
      createProjectedWrapper('IntermediateTemp')
      return createProjectedWrapper('MicaBackdrop')
    })
    const bitmap = ownership.createProjected(() => {
      createProjectedWrapper('IntermediateUri')
      return createProjectedWrapper('BitmapImage')
    })
    void appIcon
    void ownedUri
    void backdrop
    void bitmap
    return jsx(UI.Panel, {
      children: jsx(UI.TextBlock, { text: 'Gallery' }),
    })
  }

  const renderer = createRenderer({
    releaseProjected,
    projectionScope: rootProjectionScope,
  })
  const handle = renderer.render(jsx(GalleryLikeApp, {}), new FakeWindow())

  // Simulate Window closing: renderer disposes component scopes, then root projection scope disposes.
  handle.dispose()
  rootProjectionScope.dispose()

  assert.equal(rootProjectionScope.disposed, true)
  assert.equal(allRawHandles.length, 6)
  for (const raw of allRawHandles) {
    assert.equal(
      raw.releaseCount,
      1,
      `Expected ${raw.label} to be released exactly once, got ${raw.releaseCount}`,
    )
  }

  // Also verify ownProjected() throws clearly when no releaseProjected is configured,
  // rather than falling back to an internal scope.track().
  const scopeOnly = createDynWinRtLifetimeScope()
  createRoot((dispose) => {
    provideProjectedScope({
      projectionScope: scopeOnly,
    })
    assert.throws(
      () => ownProjected(createProjectedWrapper('NoReleaseCallback')),
      /requires a projected release callback/,
    )
    dispose()
  })
  scopeOnly.dispose()
})

test('useProjected falls back to releaseProjected when childScope exposes run() without track()', () => {
  const { createRoot } = require('../dist/index.js')
  const {
    provideProjectedScope,
    useProjected,
  } = require('../dist/native.js')

  const released = []
  let childDisposed = false
  let runCalls = 0
  const rootScope = {
    disposed: false,
    dispose() {},
    createChildScope() {
      const child = {
        disposed: false,
        run(callback) {
          runCalls += 1
          return callback()
        },
        dispose() {
          child.disposed = true
          childDisposed = true
        },
      }
      return child
    },
  }

  let returned
  createRoot((dispose) => {
    provideProjectedScope({
      releaseProjected(value) {
        released.push(value)
      },
      projectionScope: rootScope,
    })

    returned = useProjected(() => ({ id: 'run-only' }))
    dispose()
  })

  assert.equal(runCalls, 1)
  assert.equal(childDisposed, true)
  assert.deepEqual(released, [returned])
})

test('createProjectedOwnership runs createProjected inside active child projection scope and releases via its own callback', () => {
  const { createRoot } = require('../dist/index.js')
  const {
    createProjectedOwnership,
    provideProjectedScope,
  } = require('../dist/native.js')

  const customReleased = []
  const scopeReleased = []
  let runCalls = 0
  let childDisposed = false
  const rootScope = {
    disposed: false,
    dispose() {},
    createChildScope() {
      const child = {
        disposed: false,
        run(callback) {
          runCalls += 1
          return callback()
        },
        dispose() {
          child.disposed = true
          childDisposed = true
        },
      }
      return child
    },
  }
  const ownership = createProjectedOwnership((value) => {
    customReleased.push(value)
  })

  let a
  let b
  createRoot((dispose) => {
    provideProjectedScope({
      releaseProjected(value) {
        scopeReleased.push(value)
      },
      projectionScope: rootScope,
    })
    a = ownership.ownProjected({ id: 'a' })
    b = ownership.createProjected(() => ({ id: 'b' }))
    dispose()
  })

  assert.equal(runCalls, 1)
  assert.equal(childDisposed, true)
  assert.deepEqual(customReleased, [b, a])
  assert.deepEqual(scopeReleased, [])
})

test('createProjectedOwnership preserves custom release when active scope lacks child-scope tracking', () => {
  const { createRoot } = require('../dist/index.js')
  const {
    createProjectedOwnership,
    provideProjectedScope,
  } = require('../dist/native.js')

  const customReleased = []
  const scopeReleased = []
  const ownership = createProjectedOwnership((value) => {
    customReleased.push(value)
  })

  let first
  let second
  createRoot((dispose) => {
    provideProjectedScope({
      sameWinrtObject: Object.is,
    })
    first = ownership.ownProjected({ id: 'same-only' })
    dispose()
  })

  createRoot((dispose) => {
    provideProjectedScope({
      releaseProjected(value) {
        scopeReleased.push(value)
      },
    })
    second = ownership.createProjected(() => ({ id: 'custom-release' }))
    dispose()
  })

  assert.deepEqual(customReleased, [first, second])
  assert.deepEqual(scopeReleased, [])
})

test('defineWinUIApp configureWindow runs inside a transient projected scope and releases in LIFO order', async () => {
  const {
    defineWinUIApp,
    ownProjected,
    useProjected,
  } = require('../dist/native.js')

  const released = []
  const appObj = { kind: 'Application' }
  const appWindowObj = {
    kind: 'AppWindow',
    onClosing(cb) {
      this._closing = cb
      return () => {}
    },
  }
  const titleBarObj = { kind: 'TitleBar' }
  let closedCallback

  class FakeWindow {
    constructor() {
      this.content = null
      this.appWindow = appWindowObj
    }
    onClosed(cb) {
      closedCallback = cb
      return () => {}
    }
    activate() {
      const args = { cancel: false }
      appWindowObj._closing?.(appWindowObj, args)
      if (!args.cancel) {
        closedCallback?.()
      }
    }
    close() {}
  }

  const bindings = {
    Application: {
      current: { ...appObj, exit() {} },
      async startScheduled(cb) {
        cb()
      },
      create(cb) {
        cb()
      },
    },
    Window: FakeWindow,
    createProjectedLifetimeScope() {
      return {
        disposed: false,
        dispose() {
          this.disposed = true
        },
      }
    },
    releaseProjected(value) {
      if (value) {
        released.push(value)
      }
    },
  }

  let configuredRef1
  let configuredRef2
  const app = defineWinUIApp({
    bindings,
    initializeRuntime: false,
    configureWindow({ bindings: b }) {
      configuredRef1 = ownProjected({ tag: 'first', app: b.Application.current })
      configuredRef2 = useProjected(() => ({ tag: 'second', tb: titleBarObj }))
    },
    mount() {
      // By the time mount() runs, configureWindow's transient scope has already disposed LIFO.
      assert.deepEqual(released.slice(0, 2), [configuredRef2, configuredRef1])
      return { child: null }
    },
    onError(error) {
      throw error
    },
  })

  const exitCode = await app.run()
  assert.equal(exitCode, 0)
})


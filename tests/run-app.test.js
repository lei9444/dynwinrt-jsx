'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')

const {
  hotReloadPlugin,
  persistencePlugin,
  runApp,
  signal,
  stateBridgePlugin,
} = require('dynwinrt-jsx')
const {
  createMessageTransport,
  createStateBridge,
  defineWinUIHost,
} = require('dynwinrt-jsx/host')
const { jsx } = require('../dist/jsx-runtime.js')

function createMockWinUIEnvironment(options = {}) {
  const events = []
  const released = []
  let createdWindow
  let projectionScope
  let apartmentDisposed = false

  class MicaBackdrop {
    constructor() {
      events.push('mica:created')
    }
  }

  class DesktopAcrylicBackdrop {
    constructor() {
      events.push('acrylic:created')
    }
  }

  class TextBlock {
    constructor() {
      this.text = ''
    }
  }

  class FakeWindow {
    constructor() {
      this.title = ''
      this.content = null
      this.systemBackdrop = null
      this.closedListeners = new Set()
      this.closingListeners = new Set()
      this.resizedTo = null
      this.dispatcherQueue = {
        tryEnqueue(callback) {
          callback()
          return true
        },
      }
      this.appWindow = {
        resize: (size) => {
          this.resizedTo = size
          events.push(`resize:${size.width}x${size.height}`)
        },
        onClosing: (listener) => {
          this.closingListeners.add(listener)
          return () => this.closingListeners.delete(listener)
        },
      }
      createdWindow = this
    }

    onClosed(listener) {
      this.closedListeners.add(listener)
      return () => this.closedListeners.delete(listener)
    }

    activate() {
      events.push('window:activate')
      options.onActivate?.(this)
    }

    close() {
      events.push('window:close')
      const args = { cancel: false }
      for (const listener of [...this.closingListeners]) {
        listener(this.appWindow, args)
      }
      if (!args.cancel) {
        for (const listener of [...this.closedListeners]) {
          listener(this)
        }
      }
    }
  }

  let resolveStart
  const applicationCurrent = {
    exit() {
      events.push('application:exit')
      resolveStart?.()
    },
  }

  const bindings = {
    Application: {
      current: applicationCurrent,
      startScheduled(callback) {
        events.push('application:start')
        return new Promise((resolve) => {
          resolveStart = resolve
          callback()
        })
      },
      create(callback) {
        events.push('application:create')
        callback()
      },
    },
    Window: FakeWindow,
    TextBlock,
    ...(options.includeMica !== false ? { MicaBackdrop } : {}),
    ...(options.includeAcrylic ? { DesktopAcrylicBackdrop } : {}),
    createProjectedLifetimeScope() {
      projectionScope = {
        disposed: false,
        dispose() {
          this.disposed = true
          events.push('projection:disposed')
        },
      }
      return projectionScope
    },
    releaseProjected(...values) {
      for (const value of values) {
        if (value) {
          released.push(value)
        }
      }
    },
  }

  const runtime = {
    enterRoApartment(type) {
      events.push(`apartment:enter:${type}`)
      return {
        get disposed() {
          return apartmentDisposed
        },
        dispose() {
          apartmentDisposed = true
          events.push('apartment:dispose')
        },
      }
    },
  }

  return {
    bindings,
    runtime,
    events,
    released,
    getWindow: () => createdWindow,
    getProjectionScope: () => projectionScope,
    isApartmentDisposed: () => apartmentDisposed,
  }
}

test('runApp launches with title, size, default Mica backdrop, ui controls, close helper, and full teardown', async () => {
  const diagnostics = []
  const errors = []
  const env = createMockWinUIEnvironment({
    onActivate(win) {
      assert.equal(win.title, 'Counter')
      assert.deepEqual(win.resizedTo, { width: 640, height: 480 })
      assert.equal(win.systemBackdrop.constructor.name, 'MicaBackdrop')
      assert.equal(win.content.text, 'Hello runApp')
      win.close()
    },
  })

  const exitCode = await runApp({
    bindings: env.bindings,
    runtime: env.runtime,
    title: 'Counter',
    size: { width: 640, height: 480 },
    root: ({ ui: UI, close }) => {
      assert.equal(typeof close, 'function')
      return jsx(UI.TextBlock, { text: 'Hello runApp' })
    },
    onDiagnostics(value) {
      diagnostics.push(value)
    },
    onError(error) {
      errors.push(error)
    },
  })

  assert.equal(exitCode, 0)
  assert.deepEqual(errors, [])
  assert.equal(diagnostics.length, 1)
  assert.equal(diagnostics[0].activeNative, 0)
  assert.equal(env.getProjectionScope().disposed, true)
  assert.equal(env.isApartmentDisposed(), true)
  assert.ok(env.events.includes('apartment:enter:0'))
  assert.ok(env.events.includes('apartment:dispose'))
})

test('runApp supports backdrop options (none, acrylic, custom)', async () => {
  const noneEnv = createMockWinUIEnvironment({
    onActivate(win) {
      assert.equal(win.systemBackdrop, null)
      win.close()
    },
  })
  assert.equal(
    await runApp({
      bindings: noneEnv.bindings,
      runtime: noneEnv.runtime,
      backdrop: 'none',
      root: ({ ui: UI }) => jsx(UI.TextBlock, { text: 'Plain' }),
      onError(error) {
        throw error
      },
    }),
    0,
  )

  const acrylicEnv = createMockWinUIEnvironment({
    includeAcrylic: true,
    onActivate(win) {
      assert.equal(
        win.systemBackdrop.constructor.name,
        'DesktopAcrylicBackdrop',
      )
      win.close()
    },
  })
  assert.equal(
    await runApp({
      bindings: acrylicEnv.bindings,
      runtime: acrylicEnv.runtime,
      backdrop: 'acrylic',
      root: ({ ui: UI }) => jsx(UI.TextBlock, { text: 'Acrylic' }),
      onError(error) {
        throw error
      },
    }),
    0,
  )
})

test('runApp composes hotReloadPlugin, stateBridgePlugin, and persistencePlugin cleanly', async (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-run-app-'),
  )
  t.after(() => {
    fs.rmSync(directory, { recursive: true, force: true })
  })
  const statePath = path.join(directory, 'counter.json')
  fs.writeFileSync(
    statePath,
    JSON.stringify({ version: 1, count: 7 }),
    'utf8',
  )

  const portListeners = new Set()
  const portPosted = []
  const fakePort = {
    on(_type, listener) {
      portListeners.add(listener)
    },
    off(_type, listener) {
      portListeners.delete(listener)
    },
    postMessage(message) {
      portPosted.push(message)
    },
  }

  const hostListeners = new Set()
  const clientListeners = new Set()
  const hostBridge = createStateBridge(
    createMessageTransport({
      postMessage(message) {
        for (const listener of [...clientListeners]) {
          listener(message)
        }
      },
      on(_type, listener) {
        hostListeners.add(listener)
      },
      off(_type, listener) {
        hostListeners.delete(listener)
      },
    }),
    {
      role: 'host',
      channel: 'counter',
      initial: { status: 'starting', count: 7 },
      validate: (value) =>
        typeof value === 'object' &&
        value !== null &&
        typeof value.status === 'string' &&
        Number.isInteger(value.count),
    },
  )
  const clientBridge = createStateBridge(
    createMessageTransport({
      postMessage(message) {
        for (const listener of [...hostListeners]) {
          listener(message)
        }
      },
      on(_type, listener) {
        clientListeners.add(listener)
      },
      off(_type, listener) {
        clientListeners.delete(listener)
      },
    }),
    {
      role: 'client',
      channel: 'counter',
      initial: { status: 'starting', count: 7 },
      validate: (value) =>
        typeof value === 'object' &&
        value !== null &&
        typeof value.status === 'string' &&
        Number.isInteger(value.count),
    },
  )

  const count = signal(0)
  const lifecycleLog = []

  const env = createMockWinUIEnvironment()

  const exitCode = await runApp({
    bindings: env.bindings,
    runtime: env.runtime,
    title: 'Plugin App',
    plugins: [
      persistencePlugin({
        path: statePath,
        defaultState: () => ({ version: 1, count: 0 }),
        validate: (value) =>
          typeof value === 'object' &&
          value !== null &&
          value.version === 1 &&
          Number.isInteger(value.count),
        onLoad(loaded) {
          count.value = loaded.state.count
          lifecycleLog.push(`loaded:${loaded.state.count}`)
        },
        getState: () => ({ version: 1, count: count.peek() }),
      }),
      stateBridgePlugin({
        bridge: clientBridge,
        afterActivate(bridge) {
          lifecycleLog.push('bridge:activated')
          bridge.set({ status: 'running', count: count.peek() })
        },
        beforeClose(bridge) {
          lifecycleLog.push('bridge:closing')
          bridge.set({ status: 'closed', count: count.peek() })
        },
      }),
      hotReloadPlugin({
        port: fakePort,
        load: (message, { ui: UI }) =>
          jsx(UI.TextBlock, { text: `v${message.version}:${count.peek()}` }),
        onReload(version) {
          lifecycleLog.push(`reloaded:${version}`)
        },
      }),
    ],
    root: ({ ui: UI }) =>
      jsx(UI.TextBlock, { text: `v0:${count.peek()}` }),
    afterActivate({ window, close }) {
      assert.equal(window.content.text, 'v0:7')
      count.value = 10
      for (const listener of [...portListeners]) {
        listener({ type: 'hot-reload', version: 1 })
      }
      assert.equal(window.content.text, 'v1:10')
      queueMicrotask(() => close())
    },
    onError(error) {
      throw error
    },
  })

  assert.equal(exitCode, 0)
  assert.equal(portListeners.size, 0)
  assert.deepEqual(portPosted, [
    { type: 'hot-reload', status: 'applied', version: 1 },
  ])
  assert.deepEqual(
    JSON.parse(fs.readFileSync(statePath, 'utf8')),
    { version: 1, count: 10 },
  )
  assert.deepEqual(hostBridge.state.peek(), {
    status: 'closed',
    count: 10,
  })
  assert.deepEqual(lifecycleLog, [
    'loaded:7',
    'bridge:activated',
    'reloaded:1',
    'bridge:closing',
  ])
  hostBridge.dispose()
})

test('runApp rolls back already-mounted plugins when root() throws', async () => {
  const rolledBack = []
  const errors = []
  const env = createMockWinUIEnvironment()

  const exitCode = await runApp({
    bindings: env.bindings,
    runtime: env.runtime,
    plugins: [
      {
        name: 'first',
        onMount() {
          return {
            disposeAfterRender() {
              rolledBack.push('first')
            },
          }
        },
      },
      {
        name: 'second',
        onMount() {
          return {
            disposeAfterRender() {
              rolledBack.push('second')
            },
          }
        },
      },
    ],
    root() {
      throw new Error('root exploded')
    },
    onError(error) {
      errors.push(error)
    },
  })

  assert.equal(exitCode, 1)
  assert.deepEqual(rolledBack, ['second', 'first'])
  assert.equal(errors.length, 1)
  assert.match(String(errors[0]), /root exploded/)
  assert.equal(env.isApartmentDisposed(), true)
})

test('defineWinUIHost works without state or JSON persistence for minimal runApp workers', async (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-stateless-host-'),
  )
  t.after(() => {
    fs.rmSync(directory, { recursive: true, force: true })
  })
  const messages = []
  const host = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(
      __dirname,
      'fixtures',
      'host-stateless-worker.js',
    ),
    bootstrap: false,
    logger: {
      log: (message) => messages.push(String(message)),
      warn: (message) => messages.push(String(message)),
      error: (message) => messages.push(String(message)),
    },
  })

  assert.equal(await host.run(), 0)
  assert.equal(host.bridge, null)
  assert.equal(host.disposed, true)
  assert.equal(fs.existsSync(host.statePath), false)
  assert.ok(messages.some((m) => m.includes('WinUI app is ready.')))
  assert.ok(messages.some((m) => m.includes('renderer disposed cleanly')))
})

test('runApp exits Worker threads cleanly even when refd event-loop handles remain', async (t) => {
  const { Worker } = require('node:worker_threads')
  const distIndex = JSON.stringify(
    path.join(__dirname, '..', 'dist', 'index.js'),
  )
  const distJsx = JSON.stringify(
    path.join(__dirname, '..', 'dist', 'jsx-runtime.js'),
  )

  const runWorker = (shouldFail) =>
    new Promise((resolve, reject) => {
      const worker = new Worker(
        `
        const { runApp } = require(${distIndex});
        const { jsx } = require(${distJsx});
        // Simulate a ref'd native libuv handle kept alive after startScheduled.
        const keepAlive = setInterval(() => {}, 60_000);
        void keepAlive;
        class TextBlock { constructor() { this.text = ''; } }
        let resolveStart;
        class FakeWindow {
          constructor() {
            this.title = '';
            this.content = null;
            this.closing = new Set();
            this.closed = new Set();
            this.dispatcherQueue = { tryEnqueue(cb) { cb(); return true; } };
            this.appWindow = {
              onClosing: (cb) => { this.closing.add(cb); return () => this.closing.delete(cb); },
            };
          }
          onClosed(cb) { this.closed.add(cb); return () => this.closed.delete(cb); }
          activate() { setImmediate(() => this.close()); }
          close() {
            const args = { cancel: false };
            for (const cb of [...this.closing]) cb(this.appWindow, args);
            if (!args.cancel) for (const cb of [...this.closed]) cb(this);
          }
        }
        const bindings = {
          Application: {
            current: { exit() { resolveStart?.(); } },
            startScheduled(cb) { return new Promise((r) => { resolveStart = r; cb(); }); },
            create(cb) { cb(); },
          },
          Window: FakeWindow,
          TextBlock,
          createProjectedLifetimeScope() {
            return { disposed: false, dispose() { this.disposed = true; } };
          },
          releaseProjected() {},
        };
        void runApp({
          bindings,
          initializeRuntime: false,
          root: ({ ui: UI }) => {
            if (${shouldFail ? 'true' : 'false'}) {
              throw new Error('worker root failure');
            }
            return jsx(UI.TextBlock, { text: 'ok' });
          },
        });
        `,
        { eval: true },
      )
      const messages = []
      const timer = setTimeout(() => {
        void worker.terminate()
        reject(new Error('runApp Worker hung instead of exiting'))
      }, 5000)
      t.after(() => clearTimeout(timer))
      worker.on('message', (msg) => messages.push(msg))
      worker.on('error', (err) => {
        clearTimeout(timer)
        reject(err)
      })
      worker.on('exit', (code) => {
        clearTimeout(timer)
        resolve({ code, messages })
      })
    })

  const ok = await runWorker(false)
  assert.equal(ok.code, 0)
  assert.ok(ok.messages.some((m) => m?.type === 'ready'))
  assert.ok(ok.messages.some((m) => m?.type === 'diagnostics'))

  const failed = await runWorker(true)
  assert.equal(failed.code, 1)
  assert.ok(
    failed.messages.some(
      (m) =>
        m?.type === 'error' &&
        String(m.message).includes('worker root failure'),
    ),
  )
})

test('runApp applies theme, extendsContentIntoTitleBar, and reuses provided controls', async () => {
  const { createWinUIControls } = require('dynwinrt-jsx')
  const env = createMockWinUIEnvironment()
  const titleBar = { preferredTheme: null }
  env.bindings.ApplicationTheme = { Light: 0, Dark: 1 }
  env.bindings.TitleBarTheme = { Light: 10, Dark: 11 }
  const OriginalWindow = env.bindings.Window
  env.bindings.Window = class ThemedFakeWindow extends OriginalWindow {
    constructor() {
      super()
      this.extendsContentIntoTitleBar = false
      this.appWindow.titleBar = titleBar
    }
  }
  const sharedUI = createWinUIControls(env.bindings, {
    runtime: env.runtime,
  })
  let receivedUI

  const exitCode = await runApp({
    bindings: env.bindings,
    runtime: env.runtime,
    controls: sharedUI,
    theme: 'dark',
    extendsContentIntoTitleBar: true,
    exitOnComplete: false,
    root({ ui }) {
      receivedUI = ui
      return jsx(ui.TextBlock, { text: 'themed' })
    },
    afterActivate({ window, close }) {
      assert.equal(window.extendsContentIntoTitleBar, true)
      assert.equal(env.bindings.Application.current.requestedTheme, 1)
      assert.equal(titleBar.preferredTheme, 11)
      close()
    },
    onError(error) {
      throw error
    },
  })

  assert.equal(exitCode, 0)
  assert.equal(receivedUI, sharedUI)
  assert.ok(env.released.includes(titleBar))
})

test('workerRuntimePlugin awaits bridge.ready, wires rendered hooks, and always disposes runtime', async () => {
  const {
    isWorkerHostStatusMessage,
    parseWorkerHostStatus,
    readWorkerHostStatus,
    resetWorkerExportStatus,
    workerRuntimePlugin,
  } = require('dynwinrt-jsx/host')
  const {
    createRendererHeartbeatSharedState,
    getRendererHeartbeatSharedState,
    rendererHeartbeatSharedStateIndex,
  } = require('dynwinrt-jsx/diagnostics')

  // Verify shared host-status protocol helpers
  const sab = createRendererHeartbeatSharedState()
  const view = getRendererHeartbeatSharedState(sab)
  Atomics.store(view, rendererHeartbeatSharedStateIndex.timeoutCount, 2n)
  Atomics.store(view, rendererHeartbeatSharedStateIndex.timeoutAt, 100n)
  Atomics.store(view, rendererHeartbeatSharedStateIndex.acknowledgedSequence, 5n)
  Atomics.store(view, rendererHeartbeatSharedStateIndex.acknowledgedAt, 200n)
  Atomics.store(view, rendererHeartbeatSharedStateIndex.exportRevision, 1n)
  Atomics.store(view, rendererHeartbeatSharedStateIndex.exportStatus, 1n)

  const read = readWorkerHostStatus(view)
  assert.deepEqual(read, {
    timeoutCount: 2n,
    timeoutAt: 100n,
    acknowledgedSequence: 5n,
    acknowledgedAt: 200n,
    exportRevision: 1n,
    exportStatus: 1n,
  })
  assert.deepEqual(parseWorkerHostStatus(read), read)
  assert.equal(parseWorkerHostStatus({ timeoutCount: 1 }), null)
  assert.equal(isWorkerHostStatusMessage({ type: 'host-status', value: read }), true)
  assert.equal(isWorkerHostStatusMessage({ type: 'other' }), false)
  resetWorkerExportStatus(view)
  assert.equal(readWorkerHostStatus(view).exportStatus, 0n)

  // Verify happy path with workerRuntimePlugin
  const log = []
  const env = createMockWinUIEnvironment()
  let hooksDisposed = false
  let runtimeDisposed = false
  const fakeRuntime = {
    bridge: {
      ready: Promise.resolve().then(() => {
        log.push('bridge:ready')
      }),
    },
    appCallbacks: {
      onDiagnostics() {
        log.push('runtime:diagnostics')
      },
      onError(error) {
        log.push(`runtime:error:${error instanceof Error ? error.message : String(error)}`)
      },
    },
    createRenderedHooks(opts) {
      log.push('runtime:renderedHooks')
      assert.equal(typeof opts.load, 'function')
      return {
        disposeBeforeRender() {
          hooksDisposed = true
          log.push('runtime:disposeBeforeRender')
        },
      }
    },
    dispose() {
      runtimeDisposed = true
      log.push('runtime:dispose')
    },
  }

  const exitCode = await runApp({
    bindings: env.bindings,
    runtime: env.runtime,
    exitOnComplete: false,
    plugins: [
      workerRuntimePlugin({
        runtime: fakeRuntime,
        load: (_msg, { ui }) => jsx(ui.TextBlock, { text: 'reloaded' }),
      }),
    ],
    root({ ui }) {
      log.push('root')
      return jsx(ui.TextBlock, { text: 'initial' })
    },
    afterActivate({ close }) {
      close()
    },
  })

  assert.equal(exitCode, 0)
  assert.equal(hooksDisposed, true)
  assert.equal(runtimeDisposed, true)
  assert.deepEqual(log, [
    'bridge:ready',
    'root',
    'runtime:renderedHooks',
    'runtime:disposeBeforeRender',
    'runtime:diagnostics',
    'runtime:dispose',
  ])

  // Verify failure in bridge.ready still disposes runtime and reports error
  const failLog = []
  const failingRuntime = {
    bridge: {
      ready: Promise.reject(new Error('bridge handshake failed')),
    },
    appCallbacks: {
      onDiagnostics() {},
      onError(error) {
        failLog.push(`error:${error instanceof Error ? error.message : String(error)}`)
      },
    },
    createRenderedHooks() {
      throw new Error('should not mount')
    },
    dispose() {
      failLog.push('disposed')
    },
  }

  const failCode = await runApp({
    bindings: env.bindings,
    runtime: env.runtime,
    exitOnComplete: false,
    plugins: [
      workerRuntimePlugin({
        runtime: failingRuntime,
        load: () => null,
      }),
    ],
    root() {
      throw new Error('root should not run')
    },
  })

  assert.equal(failCode, 1)
  assert.deepEqual(failLog, ['error:bridge handshake failed', 'disposed'])
})

test('runApp completes remaining plugin onDispose calls when an earlier plugin fails after workerRuntimePlugin disposes', async () => {
  const { workerRuntimePlugin } = require('dynwinrt-jsx/host')
  const env = createMockWinUIEnvironment()
  const order = []
  let runtimeDisposed = false
  const fakeRuntime = {
    bridge: { ready: Promise.resolve() },
    appCallbacks: {
      onDiagnostics() {},
      onError() {
        if (runtimeDisposed) {
          throw new Error('Cannot post through a disposed WinUI Worker runtime.')
        }
      },
    },
    createRenderedHooks() {
      return { disposeBeforeRender() {} }
    },
    dispose() {
      runtimeDisposed = true
      order.push('runtime:dispose')
    },
  }

  const exitCode = await runApp({
    bindings: env.bindings,
    runtime: env.runtime,
    exitOnComplete: false,
    plugins: [
      {
        name: 'outer',
        onDispose() {
          order.push('outer:dispose')
        },
      },
      {
        name: 'failing-middle',
        onDispose() {
          order.push('middle:dispose')
          throw new Error('middle dispose boom')
        },
      },
      workerRuntimePlugin({
        runtime: fakeRuntime,
        load: () => null,
      }),
    ],
    root({ ui }) {
      return jsx(ui.TextBlock, { text: 'ok' })
    },
    afterActivate({ close }) {
      close()
    },
  })

  assert.equal(exitCode, 1)
  assert.deepEqual(order, [
    'runtime:dispose',
    'middle:dispose',
    'outer:dispose',
  ])
})

test('runApp does not read Application.current when ApplicationTheme binding is absent', async () => {
  const env = createMockWinUIEnvironment()
  let currentReads = 0
  const originalCurrent = env.bindings.Application.current
  Object.defineProperty(env.bindings.Application, 'current', {
    get() {
      currentReads += 1
      return originalCurrent
    },
  })

  const exitCode = await runApp({
    bindings: env.bindings,
    runtime: env.runtime,
    theme: 'dark',
    exitOnComplete: false,
    root({ ui }) {
      return jsx(ui.TextBlock, { text: 'no-theme-enum' })
    },
    afterActivate({ close }) {
      close()
    },
  })

  assert.equal(exitCode, 0)
  // Only worker-host reads Application.current once for exit; applyWindowTheme must not leak a read.
  assert.equal(currentReads, 1)
})


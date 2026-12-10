'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')

test('host entry avoids renderer and WinUI modules', () => {
  const hostPath = require.resolve('../dist/host.js')
  assert.equal(require.resolve('dynwinrt-jsx/host'), hostPath)

  for (const modulePath of [
    hostPath,
    require.resolve('../dist/runtime/bridge.js'),
    require.resolve('../dist/runtime/capability.js'),
    require.resolve('../dist/runtime/diagnostics.js'),
    require.resolve('../dist/runtime/diagnostic-evidence.js'),
    require.resolve('../dist/runtime/persistence.js'),
    require.resolve('../dist/runtime/heartbeat.js'),
    require.resolve('../dist/runtime/host-app.js'),
    require.resolve('../dist/runtime/host-evidence.js'),
  ]) {
    delete require.cache[modulePath]
  }

  const host = require('dynwinrt-jsx/host')
  assert.equal(typeof host.createMessageTransport, 'function')
  assert.equal(typeof host.capabilityAvailable, 'function')
  assert.equal(typeof host.createStateBridge, 'function')
  assert.equal(typeof host.createDiagnosticChannel, 'function')
  assert.equal(typeof host.createDiagnosticBuffer, 'function')
  assert.equal(
    typeof host.createDiagnosticEvidenceBundle,
    'function',
  )
  assert.equal(typeof host.createDiagnosticRecord, 'function')
  assert.equal(
    typeof host.isDiagnosticProtocolRecord,
    'function',
  )
  assert.equal(typeof host.createJsonStateStore, 'function')
  assert.equal(typeof host.defineWinUIHost, 'function')

  for (const modulePath of [
    require.resolve('../dist/index.js'),
    require.resolve('../dist/renderer/renderer.js'),
    require.resolve('../dist/winui/winui.js'),
    require.resolve('../dist/core/control-flow.js'),
  ]) {
    assert.equal(require.cache[modulePath], undefined)
  }
})

test('defined WinUI Host owns state and Worker cleanup', async (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-jsx-host-'),
  )
  t.after(() => {
    fs.rmSync(directory, {
      recursive: true,
      force: true,
    })
  })
  const statePath = path.join(directory, 'state.json')
  const inspectorPath = path.join(
    directory,
    'evidence',
    'inspector.json',
  )
  const messages = []
  const { defineWinUIHost } =
    require('../dist/host.js')
  const host = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(
      __dirname,
      'fixtures',
      'host-worker.js',
    ),
    bootstrap: false,
    hotReload: {
      enabled: true,
      reloadFiles: [],
      restartFiles: [],
    },
    evidence: {
      heartbeat: {
        timeoutMs: 5_000,
      },
      inspector: {
        path: inspectorPath,
      },
    },
    logger: {
      log: (message) => messages.push(String(message)),
      warn: (message) => messages.push(String(message)),
      error: (message) => messages.push(String(message)),
    },
    state: {
      path: statePath,
      defaultState: () => ({
        version: 1,
        count: 3,
      }),
      validate(value) {
        return (
          typeof value === 'object' &&
          value !== null &&
          value.version === 1 &&
          Number.isInteger(value.count)
        )
      },
      initialize(loaded) {
        return {
          ...loaded.state,
          status: 'starting',
        }
      },
      validateState(value) {
        return (
          typeof value === 'object' &&
          value !== null &&
          value.version === 1 &&
          Number.isInteger(value.count) &&
          typeof value.status === 'string'
        )
      },
      persist(state) {
        return {
          version: 1,
          count: state.count,
        }
      },
      isReady: (state) => state.status === 'running',
      describe: (_state, persisted) => ({
        count: persisted.count,
      }),
    },
  })

  assert.equal(host.started, false)
  assert.equal(await host.run(), 0)
  assert.equal(host.started, true)
  assert.equal(host.disposed, true)
  assert.equal(host.worker, null)
  assert.equal(host.bridge, null)
  assert.equal(
    host.evidencePaths.inspector,
    inspectorPath,
  )
  assert.equal(
    JSON.parse(
      fs.readFileSync(inspectorPath, 'utf8'),
    ).type,
    'renderer-inspector',
  )
  assert.deepEqual(
    JSON.parse(fs.readFileSync(statePath, 'utf8')),
    {
      version: 1,
      count: 4,
    },
  )
  assert.ok(
    messages.some((message) =>
      message.includes('WinUI app is ready.'),
    ),
  )
  assert.ok(
    messages.some((message) =>
      message.includes('renderer disposed cleanly'),
    ),
  )
  assert.ok(
    messages.some((message) =>
      message.includes('hot reload is active'),
    ),
  )
})

test('defined WinUI Host forwards successful incremental builds via IPC push', async (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-jsx-host-hot-'),
  )
  t.after(() => {
    fs.rmSync(directory, {
      recursive: true,
      force: true,
    })
  })
  const logs = []
  const workerMessages = []
  const { defineWinUIHost } =
    require('../dist/host.js')
  const host = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(
      __dirname,
      'fixtures',
      'host-hot-worker.js',
    ),
    bootstrap: false,
    hotReload: {
      enabled: true,
      reloadFiles: [],
      restartFiles: [],
    },
    logger: {
      log: (message) => logs.push(String(message)),
      warn: (message) => logs.push(String(message)),
      error: (message) => logs.push(String(message)),
    },
    state: {
      path: path.join(directory, 'state.json'),
      defaultState: () => ({
        version: 1,
        status: 'starting',
      }),
      validate(value) {
        return (
          typeof value === 'object' &&
          value !== null &&
          value.version === 1 &&
          typeof value.status === 'string'
        )
      },
      initialize: (loaded) => loaded.state,
      validateState(value) {
        return (
          typeof value === 'object' &&
          value !== null &&
          value.version === 1 &&
          typeof value.status === 'string'
        )
      },
      persist: (state) => state,
    },
    onWorkerMessage(message) {
      workerMessages.push(message)
    },
  })

  const runPromise = host.run()
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (
      logs.some((message) =>
        message.includes('hot reload is active'),
      )
    ) {
      break
    }
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  assert.ok(
    logs.some((message) =>
      message.includes('hot reload is active'),
    ),
  )
  process.emit('message', {
    type: 'hot-build-complete',
    changedFiles: ['pages/all-controls.js'],
  })

  assert.equal(await runPromise, 0)
  assert.equal(
    workerMessages.find(
      (message) => message?.type === 'hot-reload-probe-ready',
    )?.hotReloadEnabled,
    true,
  )
  assert.deepEqual(
    workerMessages.find(
      (message) => message?.type === 'hot-reload-probe',
    )?.value,
    {
      type: 'hot-reload',
      version: 1,
      changedFiles: ['pages/all-controls.js'],
    },
  )
})

test('defined WinUI Host debounces fs.watch changes and pushes hot reload without temp files', async (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-jsx-host-watch-'),
  )
  t.after(() => {
    fs.rmSync(directory, {
      recursive: true,
      force: true,
    })
  })
  const distDirectory = path.join(directory, 'dist')
  fs.mkdirSync(distDirectory, { recursive: true })
  const appFile = path.join(distDirectory, 'app.js')
  fs.writeFileSync(appFile, 'module.exports = { v: 1 }\n')

  const workerMessages = []
  let probeReadyResolve
  const probeReady = new Promise((resolve) => {
    probeReadyResolve = resolve
  })
  const { defineWinUIHost } =
    require('../dist/host.js')
  const host = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(
      __dirname,
      'fixtures',
      'host-hot-worker.js',
    ),
    bootstrap: false,
    hotReload: {
      enabled: true,
      directory: distDirectory,
      reloadFiles: ['app.js'],
      restartFiles: [],
      debounceMs: 30,
    },
    logger: {
      log() {},
      warn() {},
      error() {},
    },
    state: {
      path: path.join(directory, 'state.json'),
      defaultState: () => ({
        version: 1,
        status: 'starting',
      }),
      validate: () => true,
      initialize: (loaded) => loaded.state,
      validateState: () => true,
      persist: (state) => state,
    },
    onWorkerMessage(message) {
      workerMessages.push(message)
      if (message?.type === 'hot-reload-probe-ready') {
        probeReadyResolve()
      }
    },
  })

  const runPromise = host.run()
  await probeReady
  // Rapidly update app.js multiple times inside the debounce window
  fs.writeFileSync(appFile, 'module.exports = { v: 2 }\n')
  fs.writeFileSync(appFile, 'module.exports = { v: 3 }\n')

  assert.equal(await runPromise, 0)
  const probes = workerMessages.filter(
    (message) => message?.type === 'hot-reload-probe',
  )
  assert.equal(probes.length, 1)
  assert.deepEqual(probes[0].value, {
    type: 'hot-reload',
    version: 1,
    changedFiles: ['app.js'],
  })
})

test('defined WinUI Host canonicalizes hotReload directory via realpathSync.native before fs.watch', async (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-jsx-host-realpath-'),
  )
  t.after(() => {
    fs.rmSync(directory, {
      recursive: true,
      force: true,
    })
  })
  const realDistDirectory = path.join(directory, 'real-dist')
  const junctionDirectory = path.join(directory, 'dist-junction')
  fs.mkdirSync(realDistDirectory, { recursive: true })
  const appFile = path.join(realDistDirectory, 'app.js')
  fs.writeFileSync(appFile, 'module.exports = { v: 1 }\n')
  fs.symlinkSync(realDistDirectory, junctionDirectory, 'junction')

  const expectedWatchDirectory = fs.realpathSync.native(junctionDirectory)
  assert.notEqual(junctionDirectory, expectedWatchDirectory)

  const watchedPaths = []
  const originalWatch = fs.watch
  fs.watch = function (...args) {
    watchedPaths.push(args[0])
    return originalWatch.apply(this, args)
  }
  t.after(() => {
    fs.watch = originalWatch
  })

  const workerMessages = []
  let probeReadyResolve
  const probeReady = new Promise((resolve) => {
    probeReadyResolve = resolve
  })
  const { defineWinUIHost } =
    require('../dist/host.js')
  const host = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(
      __dirname,
      'fixtures',
      'host-hot-worker.js',
    ),
    bootstrap: false,
    hotReload: {
      enabled: true,
      directory: junctionDirectory,
      reloadFiles: ['app.js'],
      restartFiles: [],
      debounceMs: 20,
    },
    logger: {
      log() {},
      warn() {},
      error() {},
    },
    state: {
      path: path.join(directory, 'state.json'),
      defaultState: () => ({
        version: 1,
        status: 'starting',
      }),
      validate: () => true,
      initialize: (loaded) => loaded.state,
      validateState: () => true,
      persist: (state) => state,
    },
    onWorkerMessage(message) {
      workerMessages.push(message)
      if (message?.type === 'hot-reload-probe-ready') {
        probeReadyResolve()
      }
    },
  })

  const runPromise = host.run()
  await probeReady
  fs.writeFileSync(appFile, 'module.exports = { v: 2 }\n')

  assert.equal(await runPromise, 0)
  assert.deepEqual(watchedPaths, [expectedWatchDirectory])
  const probes = workerMessages.filter(
    (message) => message?.type === 'hot-reload-probe',
  )
  assert.equal(probes.length, 1)
  assert.deepEqual(probes[0].value, {
    type: 'hot-reload',
    version: 1,
    changedFiles: ['app.js'],
  })
})

test('Worker runtime receives pushed host status via dispatcherQueue.tryEnqueue without polling timers when heartbeat is disabled', async (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-jsx-runtime-push-'),
  )
  t.after(() => {
    fs.rmSync(directory, {
      recursive: true,
      force: true,
    })
  })
  const messages = []
  fs.writeFileSync(
    path.join(directory, 'package.json'),
    JSON.stringify({ type: 'commonjs' }),
  )
  const distDirectory = path.join(directory, 'dist')
  fs.mkdirSync(distDirectory)
  fs.writeFileSync(
    path.join(distDirectory, 'app.js'),
    "'use strict'\nmodule.exports = { value: 99 }\n",
  )
  const inspectorPath = path.join(
    directory,
    'evidence',
    'inspector.json',
  )
  const { defineWinUIHost } =
    require('../dist/host.js')
  const host = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(
      __dirname,
      'fixtures',
      'worker-runtime-worker.js',
    ),
    bootstrap: false,
    evidence: {
      heartbeat: false,
      inspector: {
        path: inspectorPath,
      },
    },
    workerData: {
      runtimeModuleId: './dist/app.js',
      expectHostStatusPush: true,
    },
    logger: {
      log() {},
      warn() {},
      error() {},
    },
    state: {
      channel: 'runtime-state',
      path: path.join(directory, 'state.json'),
      defaultState: () => ({
        version: 1,
        count: 3,
      }),
      validate: (value) =>
        typeof value === 'object' &&
        value !== null &&
        value.version === 1 &&
        Number.isInteger(value.count),
      initialize: (loaded) => ({
        ...loaded.state,
        status: 'starting',
      }),
      validateState: (value) =>
        typeof value === 'object' &&
        value !== null &&
        value.version === 1 &&
        Number.isInteger(value.count) &&
        typeof value.status === 'string',
      persist: (state) => ({
        version: 1,
        count: state.count,
      }),
    },
    onWorkerMessage(message) {
      if (message?.type === 'runtime-test') {
        messages.push(message.value)
      }
    },
  })

  assert.equal(await host.run(), 0)
  assert.equal(fs.existsSync(inspectorPath), true)
  assert.equal(messages.length, 1)
  assert.deepEqual(messages[0].pushedStatus, {
    exportRevision: 1,
    exportStatus: 1,
  })
  assert.ok(messages[0].enqueueCalls >= 1)
})

test('defined WinUI Host terminates a failed startup Worker', async (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-jsx-host-failure-'),
  )
  t.after(() => {
    fs.rmSync(directory, {
      recursive: true,
      force: true,
    })
  })
  const { defineWinUIHost } =
    require('../dist/host.js')
  const host = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(
      __dirname,
      'fixtures',
      'host-worker.js',
    ),
    bootstrap: false,
    logger: {
      log() {},
      warn() {},
      error() {},
    },
    state: {
      path: path.join(directory, 'state.json'),
      defaultState: () => ({
        version: 1,
        count: 0,
      }),
      validate: () => true,
      initialize: (loaded) => loaded.state,
      validateState: () => true,
      persist: (state) => state,
    },
    onWorkerCreated() {
      throw new Error('startup hook failed')
    },
  })

  await assert.rejects(
    host.run(),
    /startup hook failed/,
  )
  assert.equal(host.disposed, true)
  assert.equal(host.worker, null)
  assert.equal(host.bridge, null)
})

test('defined WinUI Host rejects invalid initialized state before Worker startup', async (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-jsx-host-state-'),
  )
  t.after(() => {
    fs.rmSync(directory, {
      recursive: true,
      force: true,
    })
  })
  let workerCreated = false
  const { defineWinUIHost } =
    require('../dist/host.js')
  const host = defineWinUIHost({
    rootDirectory: directory,
    bootstrap: false,
    state: {
      path: path.join(directory, 'state.json'),
      defaultState: () => ({
        version: 1,
        count: 0,
      }),
      validate: () => true,
      initialize: () => ({
        version: 1,
        count: 'invalid',
      }),
      validateState(value) {
        return (
          typeof value === 'object' &&
          value !== null &&
          value.version === 1 &&
          Number.isInteger(value.count)
        )
      },
      persist: (state) => state,
    },
    onWorkerCreated() {
      workerCreated = true
    },
  })

  await assert.rejects(
    host.run(),
    /Initialized WinUI Host state failed schema validation/,
  )
  assert.equal(workerCreated, false)
  assert.equal(host.bridge, null)
  assert.equal(host.worker, null)
  assert.equal(host.disposed, true)
})

test('Worker runtime owns bridge, module loading, and exit', async (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-jsx-runtime-'),
  )
  t.after(() => {
    fs.rmSync(directory, {
      recursive: true,
      force: true,
    })
  })
  const messages = []
  let heartbeatSuspends = 0
  fs.writeFileSync(
    path.join(directory, 'package.json'),
    JSON.stringify({ type: 'commonjs' }),
  )
  const distDirectory = path.join(directory, 'dist')
  fs.mkdirSync(distDirectory)
  const childPath = path.join(distDirectory, 'child.js')
  fs.writeFileSync(
    childPath,
    "'use strict'\nmodule.exports = { value: 42 }\n",
  )
  fs.writeFileSync(
    path.join(distDirectory, 'app.js'),
    "'use strict'\nmodule.exports = require('./child.js')\n",
  )
  const { defineWinUIHost } =
    require('../dist/host.js')
  const host = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(
      __dirname,
      'fixtures',
      'worker-runtime-worker.js',
    ),
    bootstrap: false,
    workerData: {
      runtimeModuleId: './dist/app.js',
      runtimeReloadProbe: {
        childPath,
        source:
          "'use strict'\nmodule.exports = { value: 43 }\n",
      },
    },
    state: {
      channel: 'runtime-state',
      path: path.join(directory, 'state.json'),
      defaultState: () => ({
        version: 1,
        count: 3,
      }),
      validate(value) {
        return (
          typeof value === 'object' &&
          value !== null &&
          value.version === 1 &&
          Number.isInteger(value.count)
        )
      },
      initialize: (loaded) => ({
        ...loaded.state,
        status: 'starting',
      }),
      validateState(value) {
        return (
          typeof value === 'object' &&
          value !== null &&
          value.version === 1 &&
          Number.isInteger(value.count) &&
          typeof value.status === 'string'
        )
      },
      persist: (state) => ({
        version: 1,
        count: state.count,
      }),
    },
    onWorkerMessage(message) {
      if (message?.type === 'runtime-test') {
        messages.push(message.value)
      }
      else if (message?.type === 'heartbeat-suspend') {
        heartbeatSuspends += 1
      }
    },
  })

  assert.equal(await host.run(), 0)
  assert.deepEqual(messages, [{
    module: 42,
    reloadedModule: 43,
    cleanupAttempts: 2,
  }])
  assert.equal(heartbeatSuspends, 1)
  assert.deepEqual(
    JSON.parse(
      fs.readFileSync(
        path.join(directory, 'state.json'),
        'utf8',
      ),
    ),
    {
      version: 1,
      count: 4,
    },
  )
})

test('defined WinUI Host uses enterWinappsdk with OnPackageIdentityNoop and shuts down after Worker exit', async (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-jsx-host-sdk-'),
  )
  t.after(() => {
    fs.rmSync(directory, { recursive: true, force: true })
  })
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const dllDir = path.join(directory, '.winapp', 'bin', arch)
  fs.mkdirSync(dllDir, { recursive: true })
  const dllPath = path.join(
    dllDir,
    'Microsoft.WindowsAppRuntime.Bootstrap.dll',
  )
  fs.writeFileSync(dllPath, '')
  fs.writeFileSync(
    path.join(directory, 'package.json'),
    JSON.stringify({ name: 'host-sdk-test', private: true }),
  )
  const mockDynwinrtDir = path.join(
    directory,
    'node_modules',
    '@microsoft',
    'dynwinrt',
  )
  fs.mkdirSync(mockDynwinrtDir, { recursive: true })
  const eventsPath = path.join(directory, 'sdk-events.json')
  fs.writeFileSync(
    path.join(mockDynwinrtDir, 'package.json'),
    JSON.stringify({
      name: '@microsoft/dynwinrt',
      main: 'index.js',
    }),
  )
  fs.writeFileSync(
    path.join(mockDynwinrtDir, 'index.js'),
    `
const fs = require('node:fs');
const events = [];
const write = () => fs.writeFileSync(${JSON.stringify(eventsPath)}, JSON.stringify(events));
exports.WinAppSdkInitializeOptions = { OnPackageIdentityNoop: 16, OnNoMatchShowUi: 8 };
exports.enterWinappsdk = (options) => {
  events.push({ kind: 'enter', options, envSet: process.env.WINAPPSDK_BOOTSTRAP_DLL_PATH ?? null });
  write();
  return {
    disposed: false,
    shutdown() {
      this.disposed = true;
      events.push({ kind: 'shutdown' });
      write();
    },
  };
};
`,
  )

  const previousEnv = process.env.WINAPPSDK_BOOTSTRAP_DLL_PATH
  delete process.env.WINAPPSDK_BOOTSTRAP_DLL_PATH
  t.after(() => {
    if (previousEnv === undefined) {
      delete process.env.WINAPPSDK_BOOTSTRAP_DLL_PATH
    }
    else {
      process.env.WINAPPSDK_BOOTSTRAP_DLL_PATH = previousEnv
    }
  })

  const { defineWinUIHost } = require('../dist/host.js')
  const host = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(
      __dirname,
      'fixtures',
      'host-worker.js',
    ),
    bootstrap: {
      major: 2,
      minor: 2,
      versionTag: 'preview',
      options: 8,
    },
    logger: { log() {}, warn() {}, error() {} },
    state: {
      path: path.join(directory, 'state.json'),
      defaultState: () => ({ version: 1, count: 3 }),
      validate: (value) =>
        typeof value === 'object' &&
        value !== null &&
        value.version === 1 &&
        Number.isInteger(value.count),
      initialize: (loaded) => ({
        ...loaded.state,
        status: 'starting',
      }),
      validateState: (value) =>
        typeof value === 'object' &&
        value !== null &&
        value.version === 1 &&
        Number.isInteger(value.count) &&
        typeof value.status === 'string',
      persist: (state) => ({
        version: 1,
        count: state.count,
      }),
    },
  })

  assert.equal(await host.run(), 0)
  assert.equal(process.env.WINAPPSDK_BOOTSTRAP_DLL_PATH, undefined)
  const events = JSON.parse(fs.readFileSync(eventsPath, 'utf8'))
  assert.equal(events.length, 2)
  assert.equal(events[0].kind, 'enter')
  assert.equal(events[0].envSet, null)
  assert.deepEqual(events[0].options, {
    major: 2,
    minor: 2,
    bootstrapDllPath: dllPath,
    versionTag: 'preview',
    options: 24,
  })
  assert.equal(events[1].kind, 'shutdown')
})

test('defined WinUI Host keeps disposed false until failed WinAppSDK shutdown retry succeeds', async (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-jsx-host-sdk-retry-'),
  )
  t.after(() => {
    fs.rmSync(directory, { recursive: true, force: true })
  })
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const dllDir = path.join(directory, '.winapp', 'bin', arch)
  fs.mkdirSync(dllDir, { recursive: true })
  fs.writeFileSync(
    path.join(dllDir, 'Microsoft.WindowsAppRuntime.Bootstrap.dll'),
    '',
  )
  fs.writeFileSync(
    path.join(directory, 'package.json'),
    JSON.stringify({ name: 'host-sdk-retry-test', private: true }),
  )
  const mockDynwinrtDir = path.join(
    directory,
    'node_modules',
    '@microsoft',
    'dynwinrt',
  )
  fs.mkdirSync(mockDynwinrtDir, { recursive: true })
  const countPath = path.join(directory, 'shutdown-attempts.txt')
  fs.writeFileSync(
    path.join(mockDynwinrtDir, 'package.json'),
    JSON.stringify({ name: '@microsoft/dynwinrt', main: 'index.js' }),
  )
  fs.writeFileSync(
    path.join(mockDynwinrtDir, 'index.js'),
    `
const fs = require('node:fs');
let attempts = 0;
exports.enterWinappsdk = () => ({
  disposed: false,
  shutdown() {
    attempts += 1;
    fs.writeFileSync(${JSON.stringify(countPath)}, String(attempts));
    if (attempts === 1) {
      throw new Error('shutdown failed once');
    }
    this.disposed = true;
  },
});
`,
  )

  const { defineWinUIHost } = require('../dist/host.js')
  const host = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(__dirname, 'fixtures', 'host-worker.js'),
    logger: { log() {}, warn() {}, error() {} },
    state: {
      path: path.join(directory, 'state.json'),
      defaultState: () => ({ version: 1, count: 3 }),
      validate: (value) =>
        typeof value === 'object' &&
        value !== null &&
        value.version === 1 &&
        Number.isInteger(value.count),
      initialize() {
        throw new Error('startup init failure')
      },
      validateState: () => true,
      persist: (state) => state,
    },
  })

  await assert.rejects(() => host.run(), /startup and cleanup failed/)
  assert.equal(host.disposed, false)
  assert.equal(fs.readFileSync(countPath, 'utf8'), '1')

  await host.dispose()
  assert.equal(host.disposed, true)
  assert.equal(fs.readFileSync(countPath, 'utf8'), '2')
})

test('defined WinUI Host uses explicit runtime injection regardless of process.cwd() and without node_modules probing', async (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-jsx-host-explicit-rt-'),
  )
  const unrelatedCwd = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-jsx-host-unrelated-cwd-'),
  )
  const previousCwd = process.cwd()
  process.chdir(unrelatedCwd)
  t.after(() => {
    process.chdir(previousCwd)
    fs.rmSync(directory, { recursive: true, force: true })
    fs.rmSync(unrelatedCwd, { recursive: true, force: true })
  })

  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const dllDir = path.join(directory, '.winapp', 'bin', arch)
  fs.mkdirSync(dllDir, { recursive: true })
  const dllPath = path.join(
    dllDir,
    'Microsoft.WindowsAppRuntime.Bootstrap.dll',
  )
  fs.writeFileSync(dllPath, '')

  const events = []
  const explicitRuntime = {
    WinAppSdkInitializeOptions: { OnPackageIdentityNoop: 16 },
    enterWinappsdk(options) {
      events.push(['enter', options])
      return {
        disposed: false,
        shutdown() {
          this.disposed = true
          events.push(['shutdown'])
        },
      }
    },
  }

  const { defineWinUIHost } = require('../dist/host.js')
  const host = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(__dirname, 'fixtures', 'host-worker.js'),
    runtime: explicitRuntime,
    logger: { log() {}, warn() {}, error() {} },
    state: {
      path: path.join(directory, 'state.json'),
      defaultState: () => ({ version: 1, count: 3 }),
      validate: (value) =>
        typeof value === 'object' &&
        value !== null &&
        value.version === 1 &&
        Number.isInteger(value.count),
      initialize: (loaded) => ({
        ...loaded.state,
        status: 'starting',
      }),
      validateState: (value) =>
        typeof value === 'object' &&
        value !== null &&
        value.version === 1 &&
        Number.isInteger(value.count) &&
        typeof value.status === 'string',
      persist: (state) => ({
        version: 1,
        count: state.count,
      }),
    },
  })

  assert.equal(await host.run(), 0)
  assert.equal(events.length, 2)
  assert.equal(events[0][0], 'enter')
  assert.deepEqual(events[0][1], {
    major: 2,
    minor: 2,
    bootstrapDllPath: dllPath,
    options: 16,
  })
  assert.deepEqual(events[1], ['shutdown'])
})

test('defined WinUI Host rejects legacy runtime without enterWinappsdk()', async (t) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-jsx-host-legacy-rt-'),
  )
  t.after(() => {
    fs.rmSync(directory, { recursive: true, force: true })
  })
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const dllDir = path.join(directory, '.winapp', 'bin', arch)
  fs.mkdirSync(dllDir, { recursive: true })
  fs.writeFileSync(
    path.join(dllDir, 'Microsoft.WindowsAppRuntime.Bootstrap.dll'),
    '',
  )

  const { defineWinUIHost } = require('../dist/host.js')
  const host = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(__dirname, 'fixtures', 'host-worker.js'),
    runtime: {},
    logger: { log() {}, warn() {}, error() {} },
    state: {
      path: path.join(directory, 'state.json'),
      defaultState: () => ({ version: 1, count: 0 }),
      validate: () => true,
      initialize: (loaded) => loaded.state,
      validateState: () => true,
      persist: (state) => state,
    },
  })

  await assert.rejects(() => host.run(), /enterWinappsdk/)
})

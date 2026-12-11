'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')

test('package exports expose only the 4 consolidated public entrypoints plus JSX runtimes', () => {
  const manifest = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, '..', 'package.json'),
      'utf8',
    ),
  )
  assert.deepEqual(
    Object.keys(manifest.exports),
    [
      '.',
      './host',
      './native',
      './diagnostics',
      './jsx-runtime',
      './jsx-dev-runtime',
    ],
  )

  for (const removed of [
    'dynwinrt-jsx/core',
    'dynwinrt-jsx/controls',
    'dynwinrt-jsx/winui',
    'dynwinrt-jsx/worker',
  ]) {
    assert.throws(
      () => require.resolve(removed),
      { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' },
    )
  }
})

test('consolidated API entrypoints expose their clean v2 responsibilities', () => {
  const root = require('dynwinrt-jsx')
  const host = require('dynwinrt-jsx/host')
  const nativeLayer = require('dynwinrt-jsx/native')
  const diagnostics = require('dynwinrt-jsx/diagnostics')

  // 1. Root entrypoint: reactivity, control flow, WinUI controls, theming, router, runApp, defineWinUIApp
  assert.equal(typeof root.signal, 'function')
  assert.equal(typeof root.onBeforeCleanup, 'function')
  assert.equal(typeof root.For, 'function')
  assert.equal(typeof root.Index, 'function')
  assert.equal(typeof root.Show, 'function')
  assert.equal(typeof root.Switch, 'function')
  assert.equal(typeof root.Match, 'function')
  assert.equal(typeof root.createRouter, 'function')
  assert.equal(typeof root.createControls, 'function')
  assert.equal(typeof root.createWinUIControls, 'function')
  assert.equal(root.createListViewControl, undefined)
  assert.equal(root.createComboBoxControl, undefined)
  assert.equal(root.createGridControl, undefined)
  assert.equal(typeof nativeLayer.createListViewControl, 'function')
  assert.equal(typeof nativeLayer.createComboBoxControl, 'function')
  assert.equal(typeof nativeLayer.createGridControl, 'function')
  assert.equal(typeof nativeLayer.createItemsRepeaterControl, 'function')
  assert.equal(typeof root.thickness, 'function')
  assert.equal(typeof root.staticResource, 'function')
  assert.equal(typeof root.symbolIcon, 'function')
  assert.equal(typeof root.fontIcon, 'function')
  assert.equal(typeof root.styles, 'object')
  assert.equal(typeof root.runApp, 'function')
  assert.equal(typeof root.hotReloadPlugin, 'function')
  assert.equal(typeof root.stateBridgePlugin, 'function')
  assert.equal(typeof root.persistencePlugin, 'function')
  assert.equal(root.defineWinUIApp, undefined)
  assert.equal(root.createWinUIRendererPreset, undefined)
  assert.equal(root.createSecondaryWindowManager, undefined)
  assert.equal(root.createWinUICleanup, undefined)
  assert.equal(root.createRenderer, undefined)
  assert.equal(root.defineWinUIHost, undefined)
  assert.equal(root.inspectReactiveScopes, undefined)

  // 2. Host entrypoint: defineWinUIHost, StateBridge, persistence, worker host primitives
  assert.equal(typeof host.defineWinUIHost, 'function')
  assert.equal(typeof host.createStateBridge, 'function')
  assert.equal(typeof host.createMessageTransport, 'function')
  assert.equal(typeof host.createJsonStateStore, 'function')
  assert.equal(typeof host.createWinUIWorkerRuntime, 'function')
  assert.equal(typeof host.workerRuntimePlugin, 'function')
  assert.equal(typeof host.readWorkerHostStatus, 'function')
  assert.equal(typeof host.createWinUICleanup, 'function')
  assert.equal(typeof host.createHotReloadController, 'function')
  assert.equal(typeof host.installWinUIWindowLifecycle, 'function')
  assert.equal(typeof host.runWinUIWorkerApp, 'function')

  // 3. Native entrypoint: low-level Renderer, native(), adapter, projected ownership
  assert.equal(typeof nativeLayer.Renderer, 'function')
  assert.equal(typeof nativeLayer.createRenderer, 'function')
  assert.equal(typeof nativeLayer.createWinUIRendererPreset, 'function')
  assert.equal(typeof nativeLayer.defineWinUIApp, 'function')
  assert.equal(typeof nativeLayer.createSecondaryWindowManager, 'function')
  assert.equal(typeof nativeLayer.native, 'function')
  assert.equal(typeof nativeLayer.adapter, 'object')
  assert.equal(typeof nativeLayer.ownedPropertyValue, 'function')
  assert.equal(typeof nativeLayer.createProjectedOwnership, 'function')
  assert.equal(typeof nativeLayer.ownProjected, 'function')
  assert.equal(typeof nativeLayer.useProjected, 'function')

  // 4. Diagnostics entrypoint: inspectReactiveScopes, diagnostic channels/evidence, heartbeat
  assert.equal(typeof diagnostics.inspectReactiveScopes, 'function')
  assert.equal(typeof diagnostics.createDiagnosticChannel, 'function')
  assert.equal(typeof diagnostics.createDiagnosticBuffer, 'function')
  assert.equal(typeof diagnostics.createDiagnosticEvidenceBundle, 'function')
  assert.equal(typeof diagnostics.createRendererHeartbeatController, 'function')
  assert.equal(typeof diagnostics.createRendererHeartbeatMonitor, 'function')

  assert.equal(
    require.resolve('dynwinrt-jsx'),
    require.resolve('../dist/index.js'),
  )
  for (const name of ['host', 'native', 'diagnostics']) {
    assert.equal(
      require.resolve(`dynwinrt-jsx/${name}`),
      require.resolve(`../dist/${name}.js`),
    )
  }
})

test('WinUI controls resolve generated constructors lazily', async () => {
  const {
    createWinUIControls,
  } = require('dynwinrt-jsx')
  let reads = 0
  class TestButton {}
  const bindings = {
    get Button() {
      reads += 1
      return TestButton
    },
    NotAControl: 1,
  }

  const UI = createWinUIControls(bindings)

  assert.equal(reads, 0)
  assert.equal(UI.Button.displayName, 'Button')
  assert.equal(reads, 1)
  assert.equal(UI.Button.displayName, 'Button')
  assert.equal(reads, 1)
  assert.equal(await Promise.resolve(UI), UI)
  assert.equal(String(UI), '[object Object]')
  assert.equal(UI.Missing, undefined)
  assert.throws(
    () => UI.NotAControl,
    /is not a native constructor/,
  )
})

test('source modules preserve a strict unidirectional 4-layer DAG (core <- renderer <- winui <- runtime)', () => {
  const srcRoot = path.join(__dirname, '..', 'src')
  const layerOrder = {
    core: 0,
    renderer: 1,
    winui: 2,
    runtime: 3,
  }
  const importPattern =
    /(?:from\s+['"](\.[^'"]+)['"]|import\s+['"](\.[^'"]+)['"])/g
  const violations = []

  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(fullPath)
        continue
      }
      if (!entry.name.endsWith('.ts')) {
        continue
      }
      const relative = path
        .relative(srcRoot, fullPath)
        .replaceAll('\\', '/')
      if (!relative.includes('/')) {
        continue
      }
      const sourceLayer = relative.split('/')[0]
      const content = fs.readFileSync(fullPath, 'utf8')
      for (const match of content.matchAll(importPattern)) {
        const target = match[1] ?? match[2]
        const resolved = path.posix.normalize(
          path.posix.join(path.posix.dirname(relative), target),
        )
        const targetLayer = resolved.split('/')[0]
        if (
          sourceLayer in layerOrder &&
          targetLayer in layerOrder &&
          layerOrder[sourceLayer] < layerOrder[targetLayer]
        ) {
          violations.push(`${relative} -> ${resolved}`)
        }
      }
    }
  }

  walk(srcRoot)
  assert.deepEqual(violations, [])
})

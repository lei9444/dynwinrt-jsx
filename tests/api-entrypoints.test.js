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
  assert.equal(typeof root.createListViewControl, 'function')
  assert.equal(typeof root.thickness, 'function')
  assert.equal(typeof root.staticResource, 'function')
  assert.equal(typeof root.symbolIcon, 'function')
  assert.equal(typeof root.fontIcon, 'function')
  assert.equal(typeof root.styles, 'object')
  assert.equal(typeof root.runApp, 'function')
  assert.equal(typeof root.hotReloadPlugin, 'function')
  assert.equal(typeof root.stateBridgePlugin, 'function')
  assert.equal(typeof root.persistencePlugin, 'function')
  assert.equal(typeof root.defineWinUIApp, 'function')
  assert.equal(root.createRenderer, undefined)
  assert.equal(root.defineWinUIHost, undefined)
  assert.equal(root.inspectReactiveScopes, undefined)

  // 2. Host entrypoint: defineWinUIHost, StateBridge, persistence, worker host primitives
  assert.equal(typeof host.defineWinUIHost, 'function')
  assert.equal(typeof host.createStateBridge, 'function')
  assert.equal(typeof host.createMessageTransport, 'function')
  assert.equal(typeof host.createJsonStateStore, 'function')
  assert.equal(typeof host.createWinUIWorkerRuntime, 'function')
  assert.equal(typeof host.createHotReloadController, 'function')
  assert.equal(typeof host.installWinUIWindowLifecycle, 'function')
  assert.equal(typeof host.runWinUIWorkerApp, 'function')

  // 3. Native entrypoint: low-level Renderer, native(), adapter, projected ownership
  assert.equal(typeof nativeLayer.Renderer, 'function')
  assert.equal(typeof nativeLayer.createRenderer, 'function')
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

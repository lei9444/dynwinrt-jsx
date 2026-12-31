'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')

const pkgRoot = path.join(__dirname, '..', 'packages', 'winui-bindings')
const {
  collectDeclaredClassNames,
  loadManifest,
  renderWinappYaml,
  verifyGeneratedBindings,
  wrapGeneratedBindings,
} = require(path.join(pkgRoot, 'scripts', 'generate.js'))
const metadata = require(path.join(pkgRoot, 'metadata.js'))
const {
  WINUI_CONTROL_DESCRIPTORS,
} = require('../dist/winui/control-descriptors.js')

test('dynwinrt-jsx-winui manifest covers every built-in control descriptor and special builder', () => {
  const manifest = loadManifest()
  const declared = new Set(collectDeclaredClassNames(manifest))

  // Every control in WINUI_CONTROL_DESCRIPTORS plus special control builders must be included.
  const requiredControls = [
    ...Object.keys(WINUI_CONTROL_DESCRIPTORS),
    'Grid',
    'RowDefinition',
    'ColumnDefinition',
    'SelectorBar',
    'ItemsRepeater',
    'ItemsView',
    'ContentControl',
    'ItemContainer',
    'BreadcrumbBar',
    'Application',
    'Window',
    'AppWindow',
    'ResourceDictionary',
    'AutomationProperties',
    'MicaBackdrop',
    'DesktopAcrylicBackdrop',
    'SolidColorBrush',
    'FontFamily',
    'BitmapImage',
    'Uri',
    'AccessibilitySettings',
    'UISettings',
    'StackPanel',
    'Border',
    'ScrollViewer',
  ]

  const missing = requiredControls.filter((name) => !declared.has(name))
  assert.deepEqual(missing, [])

  // Cross-check every namespace/class pair against Gallery's verified WinMD manifest
  // so classes like RepeatButton/ToggleButton are never misplaced out of Primitives.
  const galleryPkg = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, '..', 'examples', 'gallery', 'package.json'),
      'utf8',
    ),
  )
  const galleryNamespaceByClass = new Map()
  for (const entry of galleryPkg.winapp.jsBindings.additionalWinmds) {
    for (const cls of entry.classes) {
      galleryNamespaceByClass.set(cls, entry.namespace)
    }
  }
  const misplaced = []
  for (const entry of manifest.additionalWinmds) {
    for (const cls of entry.classes) {
      const verifiedNs = galleryNamespaceByClass.get(cls)
      if (verifiedNs && verifiedNs !== entry.namespace) {
        misplaced.push(`${cls}: declared in ${entry.namespace}, expected ${verifiedNs}`)
      }
    }
  }
  assert.deepEqual(misplaced, [])
})

test('dynwinrt-jsx-winui metadata exports Host-compatible winAppSdk bootstrap options without loading WinUI', () => {
  const {
    DEFAULT_WINAPPSDK_BOOTSTRAP_PACKAGE,
    DEFAULT_WINAPPSDK_BOOTSTRAP_VERSION,
    DEFAULT_WINAPPSDK_MAJOR,
    DEFAULT_WINAPPSDK_MINOR,
  } = require('../dist/host.js')

  assert.equal(metadata.winAppSdk.major, DEFAULT_WINAPPSDK_MAJOR)
  assert.equal(metadata.winAppSdk.minor, DEFAULT_WINAPPSDK_MINOR)
  assert.equal(
    metadata.winAppSdk.packageId,
    DEFAULT_WINAPPSDK_BOOTSTRAP_PACKAGE,
  )
  assert.equal(
    metadata.winAppSdk.packageVersion,
    DEFAULT_WINAPPSDK_BOOTSTRAP_VERSION,
  )
  assert.equal(metadata.dynwinrtRuntimeVersion, '0.1.0-preview.28')

  const {
    DASHBOARD_ADDITIONAL_WINMDS,
    MINIMAL_ADDITIONAL_WINMDS,
    WINAPP_PACKAGES,
  } = require('../bin/create.js')
  assert.deepEqual(
    WINAPP_PACKAGES,
    metadata.bindingsManifest.winappPackages,
  )
  const declared = new Set(collectDeclaredClassNames(metadata.bindingsManifest))
  for (const list of [DASHBOARD_ADDITIONAL_WINMDS, MINIMAL_ADDITIONAL_WINMDS]) {
    for (const entry of list) {
      for (const className of entry.classes) {
        assert.ok(
          declared.has(className),
          `eject preset class ${entry.namespace}.${className} must be covered by bindings-manifest.json`,
        )
      }
    }
  }

  const yaml = renderWinappYaml(metadata.bindingsManifest)
  assert.match(yaml, /Microsoft\.WindowsAppSDK/)
  assert.match(yaml, /2\.7\.2/)
})

test('wrapGeneratedBindings injects winAppSdk metadata idempotently and rejects native binaries', (t) => {
  const manifest = loadManifest()
  const tempRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-winui-pkg-'),
  )
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }))

  const fakeGenerated = path.join(tempRoot, 'generated')
  const fakePkgRoot = path.join(tempRoot, 'pkg')
  const fakeDist = path.join(fakePkgRoot, 'dist')
  fs.mkdirSync(fakeGenerated, { recursive: true })
  fs.mkdirSync(fakePkgRoot, { recursive: true })
  fs.copyFileSync(
    path.join(pkgRoot, 'metadata.js'),
    path.join(fakePkgRoot, 'metadata.js'),
  )
  fs.copyFileSync(
    path.join(pkgRoot, 'bindings-manifest.json'),
    path.join(fakePkgRoot, 'bindings-manifest.json'),
  )

  const declared = collectDeclaredClassNames(manifest)
  const jsLines = [
    "'use strict';",
    ...declared.map((name) => `exports.${name} = class ${name} {};`),
    'exports.createProjectedLifetimeScope = () => ({ disposed: false, dispose() {} });',
    'exports.releaseProjected = () => {};',
    '',
  ]
  const dtsLines = [
    ...declared.map((name) => `export declare class ${name} {}`),
    'export declare function createProjectedLifetimeScope(): { readonly disposed: boolean; dispose(): void };',
    'export declare function releaseProjected(value: object | null | undefined): void;',
    '',
  ]
  fs.writeFileSync(path.join(fakeGenerated, 'index.js'), jsLines.join('\n'))
  fs.writeFileSync(path.join(fakeGenerated, 'index.d.ts'), dtsLines.join('\n'))

  const buildManifest = wrapGeneratedBindings(fakeGenerated, fakeDist, manifest)
  assert.equal(buildManifest.classCount, declared.length)
  assert.ok(fs.existsSync(path.join(fakeDist, 'build-manifest.json')))

  const loaded = require(path.join(fakeDist, 'index.js'))
  assert.equal(loaded.winAppSdk.major, 2)
  assert.equal(loaded.winAppSdk.minor, 7)
  assert.equal(typeof loaded.Button, 'function')
  assert.equal(typeof loaded.MicaBackdrop, 'function')

  // Idempotent re-wrap does not duplicate metadata markers.
  wrapGeneratedBindings(fakeDist, path.join(fakePkgRoot, 'dist2'), manifest)
  const indexJs2 = fs.readFileSync(
    path.join(fakePkgRoot, 'dist2', 'index.js'),
    'utf8',
  )
  assert.equal(
    (indexJs2.match(/dynwinrt-jsx-winui:metadata/g) ?? []).length,
    1,
  )

  // Verification must reject any proprietary DLL/WinMD copied into dist/.
  fs.writeFileSync(
    path.join(fakeDist, 'Microsoft.WindowsAppRuntime.Bootstrap.dll'),
    'MZ',
  )
  assert.throws(
    () => verifyGeneratedBindings(fakeDist, manifest),
    /must not contain native binaries/,
  )
  fs.rmSync(path.join(fakeDist, 'Microsoft.WindowsAppRuntime.Bootstrap.dll'))

  // Verification must reject path-substring false positives when a class is not actually exported.
  const brokenDist = path.join(fakePkgRoot, 'dist-broken')
  fs.cpSync(fakeDist, brokenDist, { recursive: true })
  const brokenDts = fs
    .readFileSync(path.join(brokenDist, 'index.d.ts'), 'utf8')
    .replace(
      'export declare class Button {}',
      "export type { ButtonWritableProps } from './microsoft/ui/xaml/controls/Button.js';",
    )
  fs.writeFileSync(path.join(brokenDist, 'index.d.ts'), brokenDts)
  assert.throws(
    () => verifyGeneratedBindings(brokenDist, manifest),
    /index\.d\.ts missing: Button/,
  )

  // ESM-generated bindings emit valid ESM metadata exports and Node16 .js declaration extension.
  const esmSource = path.join(tempRoot, 'esm-generated')
  const esmDist = path.join(fakePkgRoot, 'dist-esm')
  fs.mkdirSync(esmSource, { recursive: true })
  fs.writeFileSync(
    path.join(esmSource, 'package.json'),
    JSON.stringify({ type: 'module' }),
  )
  fs.writeFileSync(
    path.join(esmSource, 'index.js'),
    [
      ...declared.map((name) => `export class ${name} {}`),
      'export const createProjectedLifetimeScope = () => ({ disposed: false, dispose() {} });',
      'export const releaseProjected = () => {};',
      '',
    ].join('\n'),
  )
  fs.writeFileSync(path.join(esmSource, 'index.d.ts'), dtsLines.join('\n'))
  wrapGeneratedBindings(esmSource, esmDist, manifest)
  assert.match(
    fs.readFileSync(path.join(esmDist, 'index.js'), 'utf8'),
    /import __winuiMetadata from '\.\.\/metadata\.js'/,
  )
  assert.match(
    fs.readFileSync(path.join(esmDist, 'index.d.ts'), 'utf8'),
    /from '\.\.\/metadata\.js'/,
  )
})

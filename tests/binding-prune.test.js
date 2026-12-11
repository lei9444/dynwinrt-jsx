'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const test = require('node:test')

test('binding pruner keeps application and framework runtime closure', (t) => {
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-binding-prune-'),
  )
  t.after(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })
  const bindings = path.join(root, 'bindings')
  const source = path.join(root, 'src')
  const output = path.join(root, 'runtime')
  const report = path.join(root, 'report.json')
  fs.mkdirSync(bindings)
  fs.mkdirSync(source)
  fs.writeFileSync(
    path.join(bindings, 'index.js'),
    [
      "const __exportLazy = () => {};",
      "__exportLazy('A', './A.js');",
      "__exportLazy('B', './B.js');",
      "__exportLazy('Application', './Application.js');",
      "__exportLazy('Window', './Window.js');",
      "__exportLazy('createProjectedLifetimeScope', './lifetime.js');",
      "__exportLazy('releaseProjected', './lifetime.js');",
      '',
    ].join('\n'),
  )
  fs.writeFileSync(
    path.join(bindings, 'A.js'),
    "exports.A = require('./Shared.js').Shared;\n",
  )
  fs.writeFileSync(
    path.join(bindings, 'Shared.js'),
    'exports.Shared = class Shared {};\n',
  )
  fs.writeFileSync(
    path.join(bindings, 'B.js'),
    `exports.B = ${JSON.stringify('unused'.repeat(1_000))};\n`,
  )
  fs.writeFileSync(
    path.join(bindings, 'Application.js'),
    'exports.Application = class Application {};\n',
  )
  fs.writeFileSync(
    path.join(bindings, 'Window.js'),
    'exports.Window = class Window {};\n',
  )
  fs.writeFileSync(
    path.join(bindings, 'lifetime.js'),
    [
      'exports.createProjectedLifetimeScope = () => ({});',
      'exports.releaseProjected = () => {};',
      '',
    ].join('\n'),
  )
  fs.writeFileSync(
    path.join(bindings, 'B.d.ts'),
    'export declare class B {}\n',
  )
  fs.writeFileSync(
    path.join(source, 'app.ts'),
    [
      "import { A, type B } from '#winapp/bindings'",
      'void A',
      '',
    ].join('\n'),
  )

  const result = spawnSync(
    process.execPath,
    [
      path.join(
        __dirname,
        '..',
        'examples',
        'dashboard',
        'scripts',
        'prune-winrt-bindings.js',
      ),
      bindings,
      output,
      source,
      report,
    ],
    { encoding: 'utf8' },
  )
  assert.equal(result.status, 0, result.stderr)

  assert.deepEqual(
    fs.readdirSync(output).sort(),
    [
      'A.js',
      'Application.js',
      'Shared.js',
      'Window.js',
      'index.js',
      'lifetime.js',
    ],
  )
  const runtimeIndex = fs.readFileSync(
    path.join(output, 'index.js'),
    'utf8',
  )
  assert.match(runtimeIndex, /__exportLazy\("A",\s*\(\)\s*=>\s*require\("\.\/A\.js"\)\)/)
  assert.doesNotMatch(runtimeIndex, /__exportLazy\("B"/)
  const loaded = require(path.join(output, 'index.js'))
  assert.equal(typeof loaded.A, 'function')
  assert.equal(typeof loaded.Application, 'function')
  const summary = JSON.parse(fs.readFileSync(report, 'utf8'))
  assert.equal(summary.runtime.files, 6)
  assert.ok(summary.saved.files > 0)
  assert.ok(summary.saved.bytes > 0)
})

test('binding pruner parses Wave 5 static-getter barrels with nested namespaces', (t) => {
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-binding-prune-wave5-'),
  )
  t.after(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })
  const bindings = path.join(root, 'bindings')
  const source = path.join(root, 'src')
  const output = path.join(root, 'runtime')
  const report = path.join(root, 'report.json')
  const xamlDir = path.join(bindings, 'microsoft', 'ui', 'xaml')
  fs.mkdirSync(xamlDir, { recursive: true })
  fs.mkdirSync(source)
  fs.writeFileSync(
    path.join(bindings, 'index.js'),
    [
      "const __exportLazy = (name, load) => { let mod; Object.defineProperty(exports, name, { enumerable: true, configurable: true, get() { return (mod ??= load())[name]; } }); };",
      "__exportLazy('Button', () => require('./microsoft/ui/xaml/Button.js'));",
      "__exportLazy('UnusedControl', () => require('./microsoft/ui/xaml/UnusedControl.js'));",
      "__exportLazy('Application', () => require('./microsoft/ui/xaml/Application.js'));",
      "__exportLazy('Window', () => require('./microsoft/ui/xaml/Window.js'));",
      "__exportLazy('createProjectedLifetimeScope', () => require('./lifetime.js'));",
      "__exportLazy('releaseProjected', () => require('./lifetime.js'));",
      "__exportLazy('disposeComposition', () => require('./lifetime.js'));",
      '0 && (module.exports = { Button, UnusedControl, Application, Window, createProjectedLifetimeScope, releaseProjected, disposeComposition });',
      '',
    ].join('\n'),
  )
  fs.writeFileSync(
    path.join(xamlDir, 'Button.js'),
    "exports.Button = class Button {};\n",
  )
  fs.writeFileSync(
    path.join(xamlDir, 'UnusedControl.js'),
    "exports.UnusedControl = class UnusedControl {};\n",
  )
  fs.writeFileSync(
    path.join(xamlDir, 'Application.js'),
    "exports.Application = class Application {};\n",
  )
  fs.writeFileSync(
    path.join(xamlDir, 'Window.js'),
    "exports.Window = class Window {};\n",
  )
  fs.writeFileSync(
    path.join(bindings, 'lifetime.js'),
    [
      'exports.createProjectedLifetimeScope = () => ({ disposed: false, dispose() {} });',
      'exports.releaseProjected = () => {};',
      'exports.disposeComposition = () => {};',
      '',
    ].join('\n'),
  )
  fs.writeFileSync(
    path.join(source, 'app.tsx'),
    [
      "import { Button } from '#winapp/bindings'",
      'void Button',
      '',
    ].join('\n'),
  )

  const result = spawnSync(
    process.execPath,
    [
      path.join(
        __dirname,
        '..',
        'examples',
        'dashboard',
        'scripts',
        'prune-winrt-bindings.js',
      ),
      bindings,
      output,
      source,
      report,
    ],
    { encoding: 'utf8' },
  )
  assert.equal(result.status, 0, result.stderr)

  const runtimeIndex = fs.readFileSync(
    path.join(output, 'index.js'),
    'utf8',
  )
  assert.match(
    runtimeIndex,
    /__exportLazy\("Button",\s*\(\)\s*=>\s*require\("\.\/microsoft\/ui\/xaml\/Button\.js"\)\)/,
  )
  assert.match(runtimeIndex, /__exportLazy\("disposeComposition"/)
  assert.doesNotMatch(runtimeIndex, /UnusedControl/)
  assert.match(runtimeIndex, /0 && \(module\.exports = \{/)

  const loaded = require(path.join(output, 'index.js'))
  assert.equal(typeof loaded.Button, 'function')
  assert.equal(typeof loaded.disposeComposition, 'function')
  assert.equal(loaded.UnusedControl, undefined)
})

test('binding pruner prunes Wave 6 _runtime_classes.js registrations to reachable modules', (t) => {
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-binding-prune-wave6-'),
  )
  t.after(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })
  const bindings = path.join(root, 'bindings')
  const source = path.join(root, 'src')
  const output = path.join(root, 'runtime')
  const report = path.join(root, 'report.json')
  const xamlDir = path.join(bindings, 'microsoft', 'ui', 'xaml')
  fs.mkdirSync(xamlDir, { recursive: true })
  fs.mkdirSync(source)
  fs.writeFileSync(
    path.join(bindings, 'index.js'),
    [
      "const __exportLazy = (name, load) => { let mod; Object.defineProperty(exports, name, { enumerable: true, configurable: true, get() { return (mod ??= load())[name]; } }); };",
      "__exportLazy('Button', () => require('./microsoft/ui/xaml/Button.js'));",
      "__exportLazy('UnusedOAuth', () => require('./microsoft/ui/xaml/UnusedOAuth.js'));",
      "__exportLazy('Application', () => require('./microsoft/ui/xaml/Application.js'));",
      "__exportLazy('Window', () => require('./microsoft/ui/xaml/Window.js'));",
      "__exportLazy('createProjectedLifetimeScope', () => require('./lifetime.js'));",
      "__exportLazy('releaseProjected', () => require('./lifetime.js'));",
      '',
    ].join('\n'),
  )
  fs.writeFileSync(
    path.join(bindings, '_runtime_classes.js'),
    [
      "'use strict';",
      "const { releaseProjected } = require('./lifetime.js');",
      'const __classes = Object.create(null);',
      'const __register = (fullName, load, ancestors) => { __classes[fullName] = { load, ancestors: ancestors || null }; };',
      '__register("Microsoft.UI.Xaml.Button", () => require("./microsoft/ui/xaml/Button.js").Button, ["Microsoft.UI.Xaml.UIElement"]);',
      '__register("Microsoft.UI.Xaml.UnusedOAuth", () => require("./microsoft/ui/xaml/UnusedOAuth.js").UnusedOAuth);',
      'exports.registeredNames = () => Object.keys(__classes);',
      'exports.loadButton = () => __classes["Microsoft.UI.Xaml.Button"].load();',
      'exports.releaseProjected = releaseProjected;',
      '',
    ].join('\n'),
  )
  fs.writeFileSync(
    path.join(xamlDir, 'Button.js'),
    [
      "const rc = require('../../../_runtime_classes.js');",
      'exports.Button = class Button {};',
      'exports.rc = rc;',
      '',
    ].join('\n'),
  )
  fs.writeFileSync(
    path.join(xamlDir, 'UnusedOAuth.js'),
    `exports.UnusedOAuth = ${JSON.stringify('unused'.repeat(1_000))};\n`,
  )
  fs.writeFileSync(
    path.join(xamlDir, 'Application.js'),
    'exports.Application = class Application {};\n',
  )
  fs.writeFileSync(
    path.join(xamlDir, 'Window.js'),
    'exports.Window = class Window {};\n',
  )
  fs.writeFileSync(
    path.join(bindings, 'lifetime.js'),
    [
      'exports.createProjectedLifetimeScope = () => ({ disposed: false, dispose() {} });',
      'exports.releaseProjected = () => {};',
      '',
    ].join('\n'),
  )
  fs.writeFileSync(
    path.join(source, 'app.tsx'),
    [
      "import { Button } from '#winapp/bindings'",
      'void Button',
      '',
    ].join('\n'),
  )

  const result = spawnSync(
    process.execPath,
    [
      path.join(
        __dirname,
        '..',
        'examples',
        'dashboard',
        'scripts',
        'prune-winrt-bindings.js',
      ),
      bindings,
      output,
      source,
      report,
    ],
    { encoding: 'utf8' },
  )
  assert.equal(result.status, 0, result.stderr)

  assert.equal(
    fs.existsSync(
      path.join(output, 'microsoft', 'ui', 'xaml', 'UnusedOAuth.js'),
    ),
    false,
  )
  const prunedRc = fs.readFileSync(
    path.join(output, '_runtime_classes.js'),
    'utf8',
  )
  assert.match(prunedRc, /Microsoft\.UI\.Xaml\.Button/)
  assert.doesNotMatch(prunedRc, /UnusedOAuth/)

  const loadedRc = require(path.join(output, '_runtime_classes.js'))
  assert.deepEqual(loadedRc.registeredNames(), ['Microsoft.UI.Xaml.Button'])
  assert.equal(typeof loadedRc.loadButton(), 'function')
})

test('binding pruner retains controls accessed via createWinUIControls aliases, JSX member tags, cross-file UI exports, and companions', (t) => {
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-binding-prune-ui-proxy-'),
  )
  t.after(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })
  const bindings = path.join(root, 'bindings')
  const source = path.join(root, 'src')
  const output = path.join(root, 'runtime')
  const report = path.join(root, 'report.json')
  const xamlDir = path.join(bindings, 'microsoft', 'ui', 'xaml')
  fs.mkdirSync(xamlDir, { recursive: true })
  fs.mkdirSync(source)

  const controlNames = [
    'Button',
    'CheckBox',
    'ColumnDefinition',
    'DesktopAcrylicBackdrop',
    'Grid',
    'MicaBackdrop',
    'RowDefinition',
    'StackPanel',
    'TextBlock',
    'TitleBarTheme',
    'UnusedPicker',
  ]
  fs.writeFileSync(
    path.join(bindings, 'index.js'),
    [
      "const __exportLazy = (name, load) => { let mod; Object.defineProperty(exports, name, { enumerable: true, configurable: true, get() { return (mod ??= load())[name]; } }); };",
      ...controlNames.map(
        (name) =>
          `__exportLazy(${JSON.stringify(name)}, () => require(${JSON.stringify(`./microsoft/ui/xaml/${name}.js`)}));`,
      ),
      "__exportLazy('Application', () => require('./microsoft/ui/xaml/Application.js'));",
      "__exportLazy('Window', () => require('./microsoft/ui/xaml/Window.js'));",
      "__exportLazy('createProjectedLifetimeScope', () => require('./lifetime.js'));",
      "__exportLazy('releaseProjected', () => require('./lifetime.js'));",
      '',
    ].join('\n'),
  )
  for (const name of [...controlNames, 'Application', 'Window']) {
    fs.writeFileSync(
      path.join(xamlDir, `${name}.js`),
      `exports.${name} = class ${name} {};\n`,
    )
  }
  fs.writeFileSync(
    path.join(bindings, 'lifetime.js'),
    [
      'exports.createProjectedLifetimeScope = () => ({ disposed: false, dispose() {} });',
      'exports.releaseProjected = () => {};',
      '',
    ].join('\n'),
  )

  // Same-file createWinUIControls + <LocalUI.Button /> with custom override and NO WinUIBindings.Button reference
  fs.writeFileSync(
    path.join(source, 'local-button.tsx'),
    [
      "import { createWinUIControls } from 'dynwinrt-jsx'",
      "import * as WinUIBindings from '#winapp/bindings'",
      'const LocalUI = createWinUIControls(WinUIBindings, {',
      '  overrides: { CustomBadge: () => null },',
      '})',
      'export const LocalButton = () => (',
      '  <>',
      '    <LocalUI.Button content="Direct" />',
      '    <LocalUI.CustomBadge />',
      '  </>',
      ')',
      '',
    ].join('\n'),
  )
  // Shared UI module exporting createWinUIControls(WinUIBindings) with NO direct StackPanel/Grid imports
  fs.writeFileSync(
    path.join(source, 'ui.ts'),
    [
      "import { createWinUIControls } from 'dynwinrt-jsx'",
      "import * as WinUIBindings from '#winapp/bindings'",
      'export const UI = createWinUIControls(WinUIBindings)',
      '',
    ].join('\n'),
  )
  // Screen using cross-file <UI.Grid /> / destructured StackPanel / runApp ({ ui }) => <ui.CheckBox />
  fs.writeFileSync(
    path.join(source, 'app.tsx'),
    [
      "import { runApp } from 'dynwinrt-jsx'",
      "import * as WinUIBindings from '#winapp/bindings'",
      "import { UI } from './ui'",
      "import { LocalButton } from './local-button'",
      'const { StackPanel } = UI',
      'export function App() {',
      '  return (',
      '    <StackPanel>',
      '      <UI.Grid>',
      '        <LocalButton />',
      '      </UI.Grid>',
      '    </StackPanel>',
      '  )',
      '}',
      'void runApp({',
      '  bindings: WinUIBindings,',
      '  root: ({ ui }) => <ui.CheckBox />,',
      '})',
      '',
    ].join('\n'),
  )

  const result = spawnSync(
    process.execPath,
    [
      path.join(
        __dirname,
        '..',
        'examples',
        'dashboard',
        'scripts',
        'prune-winrt-bindings.js',
      ),
      bindings,
      output,
      source,
      report,
    ],
    { encoding: 'utf8' },
  )
  assert.equal(result.status, 0, result.stderr)

  const summary = JSON.parse(fs.readFileSync(report, 'utf8'))
  assert.equal(summary.mode, 'cjs-pruned')
  const loaded = require(path.join(output, 'index.js'))
  assert.equal(typeof loaded.Button, 'function')
  assert.equal(typeof loaded.StackPanel, 'function')
  assert.equal(typeof loaded.Grid, 'function')
  assert.equal(typeof loaded.RowDefinition, 'function')
  assert.equal(typeof loaded.ColumnDefinition, 'function')
  assert.equal(typeof loaded.CheckBox, 'function')
  assert.equal(typeof loaded.MicaBackdrop, 'function')
  assert.equal(typeof loaded.DesktopAcrylicBackdrop, 'function')
  assert.equal(typeof loaded.TitleBarTheme, 'function')
  assert.equal(loaded.UnusedPicker, undefined)
  assert.equal(
    fs.existsSync(
      path.join(output, 'microsoft', 'ui', 'xaml', 'UnusedPicker.js'),
    ),
    false,
  )
})

test('binding pruner skips manual regex pruning for native ESM bindings', (t) => {
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-binding-prune-esm-'),
  )
  t.after(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })
  const bindings = path.join(root, 'bindings')
  const source = path.join(root, 'src')
  const output = path.join(root, 'runtime')
  const report = path.join(root, 'report.json')
  fs.mkdirSync(bindings)
  fs.mkdirSync(source)

  fs.writeFileSync(
    path.join(bindings, 'package.json'),
    JSON.stringify({ type: 'module', sideEffects: false }),
  )
  fs.writeFileSync(
    path.join(bindings, 'index.js'),
    [
      "export { Button } from './Button.js';",
      "export { UnusedControl } from './UnusedControl.js';",
      '',
    ].join('\n'),
  )
  fs.writeFileSync(
    path.join(bindings, '_runtime_classes.js'),
    'export const resolveClass = () => null;\n',
  )
  fs.writeFileSync(
    path.join(bindings, 'Button.js'),
    'export class Button {}\n',
  )
  fs.writeFileSync(
    path.join(bindings, 'UnusedControl.js'),
    'export class UnusedControl {}\n',
  )
  fs.writeFileSync(
    path.join(bindings, 'index.d.ts'),
    'export declare class Button {}\nexport declare class UnusedControl {}\n',
  )
  fs.writeFileSync(
    path.join(source, 'app.tsx'),
    [
      "import { createWinUIControls } from 'dynwinrt-jsx'",
      "import * as WinUIBindings from '#winapp/bindings'",
      'const UI = createWinUIControls(WinUIBindings)',
      'export const view = () => <UI.Button />',
      '',
    ].join('\n'),
  )

  const result = spawnSync(
    process.execPath,
    [
      path.join(
        __dirname,
        '..',
        'examples',
        'dashboard',
        'scripts',
        'prune-winrt-bindings.js',
      ),
      bindings,
      output,
      source,
      report,
    ],
    { encoding: 'utf8' },
  )
  assert.equal(result.status, 0, result.stderr)

  const summary = JSON.parse(fs.readFileSync(report, 'utf8'))
  assert.equal(summary.mode, 'native-esm-passthrough')
  assert.deepEqual(summary.selectedExports, [
    'Button',
    'UnusedControl',
  ])
  assert.equal(
    fs.existsSync(path.join(output, 'package.json')),
    true,
  )
  assert.equal(
    fs.existsSync(path.join(output, '_runtime_classes.js')),
    true,
  )
  assert.equal(
    fs.existsSync(path.join(output, 'Button.js')),
    true,
  )
  assert.equal(
    fs.existsSync(path.join(output, 'index.d.ts')),
    false,
  )
})

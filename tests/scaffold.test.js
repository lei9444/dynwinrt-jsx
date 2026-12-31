'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const test = require('node:test')

const {
  createProject,
  ejectBindings,
} = require('../bin/create.js')

function createTempDirectory(t) {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-jsx-'),
  )
  t.after(() => {
    fs.rmSync(directory, { recursive: true, force: true })
  })
  return directory
}

function readManifest(directory) {
  return JSON.parse(
    fs.readFileSync(path.join(directory, 'package.json'), 'utf8'),
  )
}

function generatedClasses(manifest, namespace) {
  return manifest.winapp.jsBindings.additionalWinmds
    .find((entry) => entry.namespace === namespace)
    ?.classes ?? []
}

function assertLifetimeTeardownSource(workerSource) {
  if (/runApp\(/.test(workerSource)) {
    assert.match(workerSource, /bindings: WinUIBindings/)
    assert.match(workerSource, /beforeClose\(\)/)
    assert.match(workerSource, /disposeAfterRender/)
    if (/workerRuntimePlugin/.test(workerSource)) {
      assert.match(workerSource, /createWinUIWorkerRuntime/)
      assert.match(workerSource, /workerRuntimePlugin\(/)
      return
    }
    assert.match(
      workerSource,
      /disposeBeforeRender\(\) \{[\s\S]*hotReloadController\?\.dispose\(\)/s,
    )
    assert.match(
      workerSource,
      /onDiagnostics\(diagnostics\) \{[\s\S]*type: 'diagnostics'/s,
    )
    return
  }
  if (/defineWinUIApp/.test(workerSource)) {
    assert.match(workerSource, /bindings: WinUIBindings/)
    assert.match(workerSource, /beforeClose\(\)/)
    if (/createWinUIWorkerRuntime/.test(workerSource)) {
      assert.match(workerSource, /disposeAfterRender/)
      assert.match(
        workerSource,
        /runtime\.createRenderedHooks/,
      )
      assert.match(
        workerSource,
        /\.\.\.runtime\.appCallbacks/,
      )
      assert.match(workerSource, /runtime\.run\(app\)/)
      return
    }
    assert.match(workerSource, /disposeAfterRender\(\)/)
    assert.match(
      workerSource,
      /disposeBeforeRender\(\) \{[\s\S]*hotReloadController\?\.dispose\(\)/s,
    )
    assert.match(
      workerSource,
      /onDiagnostics\(diagnostics\) \{[\s\S]*type: 'diagnostics'/s,
    )
    return
  }
  assert.match(workerSource, /createProjectedLifetimeScope/)
  if (/runWinUIWorkerApp/.test(workerSource)) {
    assert.match(workerSource, /createProjectionScope\(\)/)
    assert.match(workerSource, /beforeClose\(\)/)
    assert.match(workerSource, /disposeAfterRender\(\)/)
    assert.match(
      workerSource,
      /disposeBeforeRender\(\) \{[\s\S]*hotReloadController\?\.dispose\(\)/s,
    )
    assert.match(
      workerSource,
      /onDiagnostics\(diagnostics\) \{[\s\S]*type: 'diagnostics'/s,
    )
    return
  }
  assert.match(workerSource, /installWinUIWindowLifecycle/)
  assert.match(
    workerSource,
    /disposeBeforeRender\(\) \{[\s\S]*hotReloadController\?\.dispose\(\)[\s\S]*hotReloadController = undefined/s,
  )
  assert.match(
    workerSource,
    /disposeRender\(\) \{[\s\S]*renderHandle\?\.dispose\(\)[\s\S]*renderHandle = undefined/s,
  )
  assert.match(
    workerSource,
    /disposeAfterRender\(\) \{[\s\S]*model\?\.dispose\(\)[\s\S]*model = undefined/s,
  )
  assert.match(
    workerSource,
    /disposeProjection\(\) \{[\s\S]*projectionLifetime\?\.dispose\(\)[\s\S]*projectionLifetime = undefined/s,
  )
  assert.match(
    workerSource,
    /onDiagnostics\(diagnostics\) \{[\s\S]*type: 'diagnostics'/s,
  )
  assert.match(
    workerSource,
    /setExitCode\(value\) \{\s*exitCode = value\s*\}/s,
  )
}

test('create scaffolds a WinUI project with pinned prebuilt bindings and zero winappcli dependency', (t) => {
  const temp = createTempDirectory(t)
  const target = path.join(temp, 'My Native App')
  createProject(target)

  const manifest = readManifest(target)
  assert.equal(manifest.name, 'my-native-app')
  assert.deepEqual(manifest.dependencies, {
    '@microsoft/dynwinrt': '0.1.0-preview.28',
    'dynwinrt-jsx': '1.0.0',
    'dynwinrt-jsx-winui': '1.0.0',
  })
  assert.deepEqual(manifest.devDependencies, {
    typescript: '5.9.2',
  })
  assert.equal(manifest.winapp, undefined)
  assert.equal(fs.existsSync(path.join(target, 'winapp.yaml')), false)
  assert.ok(fs.existsSync(path.join(target, '.gitignore')))
  assert.ok(
    fs.existsSync(path.join(target, 'src', 'winui-worker.tsx')),
  )
  assert.ok(fs.existsSync(path.join(target, 'src', 'app.tsx')))
  assert.ok(fs.existsSync(path.join(target, 'src', 'app-model.ts')))
  assert.ok(fs.existsSync(path.join(target, 'src', 'app-state.ts')))
  assert.ok(fs.existsSync(path.join(target, 'dev.js')))
  assert.equal(manifest.scripts.setup, 'dynwinrt-jsx setup')
  assert.equal(manifest.scripts.doctor, 'dynwinrt-jsx doctor')
  assert.equal(manifest.scripts['eject-bindings'], 'dynwinrt-jsx eject-bindings')
  assert.equal(manifest.scripts.dev, 'node dev.js')
  const devSource = fs.readFileSync(
    path.join(target, 'dev.js'),
    'utf8',
  )
  assert.match(devSource, /--listEmittedFiles/)
  assert.match(devSource, /hot-build-complete/)
  const generatedMainSource = fs.readFileSync(
    path.join(target, 'main.js'),
    'utf8',
  )
  assert.match(
    generatedMainSource,
    /hotReload:\s*\{\s*reloadFiles:\s*\[\]/s,
  )
  assert.match(generatedMainSource, /dynwinrt-jsx-winui\/metadata/)
  assert.match(generatedMainSource, /bootstrap:\s*winAppSdk/)
  assert.equal(
    manifest.imports['#winapp/bindings'],
    'dynwinrt-jsx-winui',
  )
  const workerSource = fs.readFileSync(
    path.join(target, 'src', 'winui-worker.tsx'),
    'utf8',
  )
  assertLifetimeTeardownSource(workerSource)
  assert.match(workerSource, /import \* as WinUIBindings/)
  assert.match(workerSource, /runApp\(/)
  assert.match(workerSource, /workerRuntimePlugin/)
  assert.match(workerSource, /bindings: WinUIBindings/)
  assert.match(workerSource, /runtime: WinUIRuntime/)
  assert.doesNotMatch(workerSource, /roInitialize/)
  assert.match(workerSource, /createDiagnosticChannel/)
  assert.match(workerSource, /createWinUIControls/)
  assert.match(workerSource, /createWinUIWorkerRuntime/)
  assert.match(workerSource, /diagnostics,/)
  assert.match(workerSource, /from 'dynwinrt-jsx'/)
  assert.match(workerSource, /from 'dynwinrt-jsx\/host'/)
  assert.match(
    workerSource,
    /from 'dynwinrt-jsx\/diagnostics'/,
  )
  assert.doesNotMatch(
    workerSource,
    /from 'dynwinrt-jsx\/(core|controls|winui|worker)'/,
  )
  assert.doesNotMatch(
    workerSource,
    /releaseNative: releaseProjected/,
  )
  const appSource = fs.readFileSync(
    path.join(target, 'src', 'app.tsx'),
    'utf8',
  )
  assert.match(appSource, /styles\.heading/)
  assert.match(appSource, /createRouter/)
  assert.match(appSource, /createRouterNavigationViewShell/)
  assert.match(appSource, /handle:\s*\{\s*navigation:/s)
  assert.match(appSource, /routes,/)
  assert.match(appSource, /<RouterProvider router=\{router\}>/)
  assert.match(appSource, /styles\.button/)
  assert.match(appSource, /tokens\.spacing/)
  assert.match(appSource, /createWinUIThemeController/)
  assert.match(appSource, /bindings: WinUIBindings/)
  assert.match(appSource, /showContentDialog\(\{/)
  assert.match(appSource, /createWinUIControls/)
  assert.match(appSource, /from 'dynwinrt-jsx'/)
  assert.doesNotMatch(appSource, /from 'dynwinrt-jsx\/native'/)
  assert.doesNotMatch(
    appSource,
    /from 'dynwinrt-jsx\/(core|controls|winui|worker)'/,
  )
  assert.match(
    appSource,
    /from 'dynwinrt-jsx\/diagnostics'/,
  )
  const shellSource = fs.readFileSync(
    path.join(target, 'src', 'app-shell.ts'),
    'utf8',
  )
  assert.match(shellSource, /from 'dynwinrt-jsx\/native'/)
  const modelSource = fs.readFileSync(
    path.join(target, 'src', 'app-model.ts'),
    'utf8',
  )
  assert.match(modelSource, /from 'dynwinrt-jsx'/)
  assert.match(
    modelSource,
    /from 'dynwinrt-jsx\/diagnostics'/,
  )
  const mainSource = fs.readFileSync(
    path.join(target, 'main.js'),
    'utf8',
  )
  assert.match(mainSource, /defineWinUIHost/)
  assert.match(mainSource, /runtime:\s*WinUIRuntime/)
  assert.doesNotMatch(mainSource, /new MessageChannel/)
  assert.doesNotMatch(mainSource, /initWinappsdk/)

  // Ejecting switches to local winappcli + dynwinrt-codegen without touching src/.
  const appBeforeEject = fs.readFileSync(
    path.join(target, 'src', 'app.tsx'),
    'utf8',
  )
  ejectBindings(target)
  assert.equal(
    fs.readFileSync(path.join(target, 'src', 'app.tsx'), 'utf8'),
    appBeforeEject,
  )
  const ejectedManifest = readManifest(target)
  assert.deepEqual(ejectedManifest.dependencies, {
    '@microsoft/dynwinrt': '0.1.0-preview.28',
    'dynwinrt-jsx': '1.0.0',
  })
  assert.deepEqual(ejectedManifest.devDependencies, {
    '@microsoft/dynwinrt-codegen': '0.1.0-preview.28',
    '@microsoft/winappcli': '1.0.0',
    typescript: '5.9.2',
  })
  assert.deepEqual(ejectedManifest.imports['#winapp/bindings'], {
    types: './.winapp/bindings/index.d.ts',
    require: './.winapp/bindings/index.js',
    default: './.winapp/bindings/index.js',
  })
  assert.equal(ejectedManifest.scripts.setup, 'winapp restore')
  assert.equal(
    ejectedManifest.scripts.generate,
    'winapp node generate-bindings',
  )
  assert.equal(ejectedManifest.scripts['eject-bindings'], undefined)
  assert.ok(fs.existsSync(path.join(target, 'winapp.yaml')))
  const ejectedMain = fs.readFileSync(path.join(target, 'main.js'), 'utf8')
  assert.doesNotMatch(ejectedMain, /dynwinrt-jsx-winui/)
  assert.doesNotMatch(ejectedMain, /bootstrap:\s*winAppSdk/)
  assert.equal(
    generatedClasses(ejectedManifest, 'Windows.Foundation').includes('PropertyValue'),
    false,
  )
  const controls = ejectedManifest.winapp.jsBindings.additionalWinmds
    .find((entry) =>
      entry.namespace === 'Microsoft.UI.Xaml.Controls'
    )
    .classes
  for (const control of [
    'BitmapIcon',
    'CheckBox',
    'ComboBox',
    'ContentControl',
    'ContentDialog',
    'Flyout',
    'Image',
    'ItemsRepeater',
    'ListView',
    'ListViewItem',
    'MenuFlyout',
    'MenuFlyoutItem',
    'MenuFlyoutSeparator',
    'NavigationView',
    'NavigationViewItem',
    'SymbolIcon',
    'StackLayout',
    'TeachingTip',
    'TextBox',
  ]) {
    assert.ok(controls.includes(control))
  }
  assert.ok(
    ejectedManifest.winapp.jsBindings.additionalWinmds.some(
      (entry) =>
        entry.namespace === 'Microsoft.UI.Xaml.Automation' &&
        entry.classes.includes('AutomationProperties'),
    ),
  )
  for (const [namespace, className] of [
    ['Windows.Foundation', 'Uri'],
    ['Windows.UI.ViewManagement', 'AccessibilitySettings'],
    ['Microsoft.UI.Xaml', 'ResourceDictionary'],
    ['Microsoft.UI.Xaml.Media', 'FontFamily'],
    ['Microsoft.UI.Xaml.Media', 'SolidColorBrush'],
    ['Microsoft.UI.Xaml.Media.Imaging', 'BitmapImage'],
  ]) {
    assert.ok(
      ejectedManifest.winapp.jsBindings.additionalWinmds.some(
        (entry) =>
          entry.namespace === namespace &&
          entry.classes.includes(className),
      ),
    )
  }
})

test('create offers a minimal Counter starter with zero winappcli and supports --custom-bindings', (t) => {
  const temp = createTempDirectory(t)
  const target = path.join(temp, 'minimal-app')
  createProject(target, { template: 'minimal' })

  const manifest = readManifest(target)
  assert.equal(
    manifest.description,
    'Minimal native WinUI 3 app built with dynwinrt-jsx.',
  )
  assert.deepEqual(manifest.dependencies, {
    '@microsoft/dynwinrt': '0.1.0-preview.28',
    'dynwinrt-jsx': '1.0.0',
    'dynwinrt-jsx-winui': '1.0.0',
  })
  assert.deepEqual(manifest.devDependencies, {
    typescript: '5.9.2',
  })
  assert.equal(manifest.imports['#winapp/bindings'], 'dynwinrt-jsx-winui')
  assert.equal(fs.existsSync(path.join(target, 'winapp.yaml')), false)
  assert.equal(
    fs.existsSync(path.join(target, 'dev.js')),
    false,
  )
  assert.equal(
    fs.existsSync(path.join(target, 'src', 'app-shell.ts')),
    false,
  )
  assert.equal(
    fs.existsSync(path.join(target, 'src', 'app-state.ts')),
    false,
  )
  assert.equal(
    fs.existsSync(path.join(target, 'src', 'app-model.ts')),
    false,
  )
  assert.equal(
    fs.existsSync(path.join(target, 'src', 'winui-worker.tsx')),
    false,
  )
  const mainSource = fs.readFileSync(
    path.join(target, 'main.js'),
    'utf8',
  )
  const appSource = fs.readFileSync(
    path.join(target, 'src', 'app.tsx'),
    'utf8',
  )
  assert.match(mainSource, /defineWinUIHost/)
  assert.match(mainSource, /dynwinrt-jsx-winui\/metadata/)
  assert.match(mainSource, /bootstrap:\s*winAppSdk/)
  assert.match(mainSource, /runtime:\s*WinUIRuntime/)
  assert.doesNotMatch(mainSource, /app-state|StateBridge|defaultState/)
  assert.match(appSource, /createWinUIControls/)
  assert.match(appSource, /runApp\(/)
  assert.match(appSource, /runtime: WinUIRuntime/)
  assert.match(appSource, /from 'dynwinrt-jsx'/)
  assert.doesNotMatch(appSource, /createRouter|diagnostics|native|roInitialize|StateBridge/)

  // --custom-bindings scaffolds directly in ejected winappcli mode.
  const customTarget = path.join(temp, 'minimal-custom-app')
  createProject(customTarget, {
    template: 'minimal',
    customBindings: true,
  })
  const customManifest = readManifest(customTarget)
  assert.deepEqual(
    generatedClasses(
      customManifest,
      'Microsoft.UI.Xaml.Controls',
    ),
    ['Button', 'StackPanel', 'TextBlock'],
  )
  assert.equal(
    generatedClasses(customManifest, 'Windows.Foundation').includes('PropertyValue'),
    false,
  )
  assert.ok(fs.existsSync(path.join(customTarget, 'winapp.yaml')))
  assert.equal(customManifest.dependencies['dynwinrt-jsx-winui'], undefined)
})

test('dashboard and template keep lifetime teardown retry-safe', () => {
  for (const workerPath of [
    path.join(
      __dirname,
      '..',
      'templates',
      'winui',
      'src',
      'winui-worker.tsx',
    ),
    path.join(
      __dirname,
      '..',
      'examples',
      'dashboard',
      'src',
      'worker',
      'application.tsx',
    ),
  ]) {
    assertLifetimeTeardownSource(fs.readFileSync(workerPath, 'utf8'))
  }
})

test('screen modules keep native shell context separate', () => {
  for (const [screenPath, shellPath] of [
    [
      path.join(
        __dirname,
        '..',
        'templates',
        'winui',
        'src',
        'app.tsx',
      ),
      path.join(
        __dirname,
        '..',
        'templates',
        'winui',
        'src',
        'app-shell.ts',
      ),
    ],
    [
      path.join(
        __dirname,
        '..',
        'examples',
        'dashboard',
        'src',
        'dashboard-app.tsx',
      ),
      path.join(
        __dirname,
        '..',
        'examples',
        'dashboard',
        'src',
        'dashboard-shell.ts',
      ),
    ],
  ]) {
    assert.doesNotMatch(
      fs.readFileSync(screenPath, 'utf8'),
      /from 'dynwinrt-jsx\/native'/,
    )
    assert.match(
      fs.readFileSync(shellPath, 'utf8'),
      /from 'dynwinrt-jsx\/native'/,
    )
  }
})

test('create configures sibling repositories in local mode', (t) => {
  const temp = createTempDirectory(t)
  const localRoot = path.join(temp, 'work')
  const target = path.join(temp, 'projects', 'local-app')
  for (const directory of [
    path.join(localRoot, 'dynwinrt', 'bindings', 'js'),
    path.join(localRoot, 'dynwinrt-jsx'),
    path.join(localRoot, 'winappCli', 'src', 'winapp-npm'),
  ]) {
    fs.mkdirSync(directory, { recursive: true })
  }

  createProject(target, { localRoot })
  const manifest = readManifest(target)
  for (const dependency of [
    ...Object.values(manifest.dependencies),
    ...Object.values(manifest.devDependencies),
  ]) {
    assert.doesNotMatch(dependency, /latest|\^|~/)
  }
  assert.match(
    manifest.dependencies['@microsoft/dynwinrt'],
    /^file:/,
  )
  assert.equal(
    manifest.devDependencies['@microsoft/dynwinrt-codegen'],
    'file:tools/local-codegen',
  )
  assert.match(manifest.scripts.setup, /build:dynwinrt/)
  assert.match(manifest.scripts.generate, /build:dynwinrt/)
  assert.match(manifest.scripts.dev, /build:dynwinrt/)
  assert.match(manifest.scripts.start, /build:dynwinrt/)
  const runtimeBuildScript = fs.readFileSync(
    path.join(
      target,
      'scripts',
      'build-local-dynwinrt.js',
    ),
    'utf8',
  )
  assert.match(
    runtimeBuildScript,
    /\[npmCli,\s*'run',\s*'build',\s*'--silent'\]/,
  )
  assert.match(runtimeBuildScript, /winrt\.js/)
  assert.match(runtimeBuildScript, /com\.js/)
  assert.ok(
    fs.existsSync(
      path.join(target, 'tools', 'local-codegen', 'cli.js'),
    ),
  )

  const minimalTarget = path.join(
    temp,
    'projects',
    'minimal-local-app',
  )
  createProject(minimalTarget, {
    localRoot,
    template: 'minimal',
  })
  const minimalManifest = readManifest(minimalTarget)
  assert.equal(
    minimalManifest.scripts.dev,
    'npm run build:dynwinrt && npm run build && node main.js',
  )
  assert.equal(
    minimalManifest.scripts.start,
    'npm run build:dynwinrt && npm run build && node main.js',
  )
})

test('release validation preserves normal-mode exact packages', () => {
  const root = path.join(__dirname, '..')
  const manifest = readManifest(root)
  const releasePack = fs.readFileSync(
    path.join(root, 'scripts', 'pack-release-set.ps1'),
    'utf8',
  )
  const releaseSmoke = fs.readFileSync(
    path.join(root, 'scripts', 'smoke-generated-app-release.ps1'),
    'utf8',
  )
  const validationSuite = fs.readFileSync(
    path.join(root, 'scripts', 'run-validation-suite.ps1'),
    'utf8',
  )

  assert.match(
    manifest.scripts['validate:release'],
    /smoke-generated-app-release\.ps1/,
  )
  for (const packageName of [
    '@microsoft/dynwinrt',
    '@microsoft/dynwinrt-codegen',
    '@microsoft/winappcli',
    'dynwinrt-jsx',
  ]) {
    assert.match(
      releasePack,
      new RegExp(packageName.replace('/', '\\/')),
    )
  }
  assert.match(releasePack, /dynwinrt-jsx\.release-set/)
  assert.match(releasePack, /Assert-ExactVersion/)
  assert.match(releasePack, /process\.arch/)
  assert.match(releaseSmoke, /--no-save/)
  assert.match(releaseSmoke, /--package-lock=false/)
  assert.match(releaseSmoke, /Assert-ReleaseArtifacts/)
  assert.match(releaseSmoke, /Assert-ExactProjectManifest/)
  assert.doesNotMatch(releaseSmoke, /--local-root/)
  assert.doesNotMatch(releaseSmoke, /Set-DirectoryJunction/)
  assert.match(
    validationSuite,
    /smoke-generated-app-release\.ps1/,
  )
})

test('dashboard and prebuilt winui-bindings include Phase 2 and theme WinMD roots', () => {
  const prebuiltManifest = JSON.parse(
    fs.readFileSync(
      path.join(
        __dirname,
        '..',
        'packages',
        'winui-bindings',
        'bindings-manifest.json',
      ),
      'utf8',
    ),
  )
  const dashboard = readManifest(
    path.join(__dirname, '..', 'examples', 'dashboard'),
  )
  const expected = new Map([
    ['Windows.Foundation', ['Uri']],
    ['Windows.UI.ViewManagement', ['AccessibilitySettings']],
    ['Microsoft.UI.Xaml', ['ResourceDictionary']],
    ['Microsoft.UI.Xaml.Controls', [
      'BitmapIcon',
      'Flyout',
      'Image',
      'ListView',
      'ListViewItem',
      'MenuFlyout',
      'MenuFlyoutItem',
      'MenuFlyoutSeparator',
      'TeachingTip',
    ]],
    ['Microsoft.UI.Xaml.Controls.Primitives', ['Selector']],
    ['Microsoft.UI.Xaml.Media', ['FontFamily', 'SolidColorBrush']],
    ['Microsoft.UI.Xaml.Media.Imaging', ['BitmapImage']],
  ])

  for (const [namespace, classNames] of expected) {
    const prebuiltClasses =
      prebuiltManifest.additionalWinmds.find(
        (entry) => entry.namespace === namespace,
      )?.classes ?? []
    const dashboardClasses = generatedClasses(dashboard, namespace)
    for (const className of classNames) {
      assert.ok(
        prebuiltClasses.includes(className),
        `prebuilt ${namespace}.${className} is missing`,
      )
      assert.ok(
        dashboardClasses.includes(className),
        `dashboard ${namespace}.${className} is missing`,
      )
    }
  }
})

test('repository keeps the real WinUI native selftest wired', () => {
  const mainSource = fs.readFileSync(
    path.join(__dirname, '..', 'examples', 'dashboard', 'main.js'),
    'utf8',
  )
  const workerSource = fs.readFileSync(
    path.join(
      __dirname,
      '..',
      'examples',
      'dashboard',
      'src',
      'winui-worker.tsx',
    ),
    'utf8',
  )
  const workerApplicationSource = fs.readFileSync(
    path.join(
      __dirname,
      '..',
      'examples',
      'dashboard',
      'src',
      'worker',
      'application.tsx',
    ),
    'utf8',
  )
  const workerSelfTestSource = fs.readFileSync(
    path.join(
      __dirname,
      '..',
      'examples',
      'dashboard',
      'src',
      'worker',
      'selftest.ts',
    ),
    'utf8',
  )
  const manifest = readManifest(
    path.join(__dirname, '..', 'examples', 'dashboard'),
  )

  assert.match(mainSource, /DYNWINRT_JSX_SELFTEST/)
  assert.match(mainSource, /DYNWINRT_JSX_NATIVE_SELFTEST/)
  assert.match(workerApplicationSource, /createNativeSelfTest/)
  assert.match(workerSelfTestSource, /nativeSelfTest\.run/)
  assert.match(workerSource, /Intentional native selftest Worker failure/)
  assert.ok(
    generatedClasses(
      manifest,
      'Windows.UI.ViewManagement',
    ).includes('UISettings'),
  )
  assert.ok(
    fs.existsSync(
      path.join(
        __dirname,
        '..',
        'scripts',
        'run-native-selftest.ps1',
      ),
    ),
  )
  assert.ok(
    fs.existsSync(
      path.join(
        __dirname,
        '..',
        'scripts',
        'run-accessibility-matrix.ps1',
      ),
    ),
  )
})

test('native selftest accepts both supported Node architectures and records evidence', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'scripts', 'run-native-selftest.ps1'),
    'utf8',
  )
  assert.match(source, /\$metadata\[0\] -in @\("x64", "arm64"\)/)
  assert.match(source, /\[int\]\$metadata\[1\] -ge 20/)
  assert.match(source, /architecture = \$nodeArchitecture/)
  assert.match(source, /osArchitecture = /)
})

test('repository keeps structured debug automation wired', () => {
  const capturePath = path.join(
    __dirname,
    '..',
    'scripts',
    'capture-process-hang.ps1',
  )
  const repeatSource = fs.readFileSync(
    path.join(
      __dirname,
      '..',
      'scripts',
      'repeat-dashboard-smoke.ps1',
    ),
    'utf8',
  )
  const smokeSource = fs.readFileSync(
    path.join(
      __dirname,
      '..',
      'scripts',
      'smoke-dashboard-ui.ps1',
    ),
    'utf8',
  )

  assert.ok(fs.existsSync(capturePath))
  assert.match(repeatSource, /capture-process-hang\.ps1/)
  assert.match(smokeSource, /dynwinrt-jsx\.route-smoke/)
  assert.match(smokeSource, /DiagnosticsEvidencePath/)
  assert.match(smokeSource, /Assert-SingleDashboardWindow/)
})

test('Gallery uses the signal-native router', () => {
  const galleryShell = fs.readFileSync(
    path.join(
      __dirname,
      '..',
      'examples',
      'gallery',
      'src',
      'gallery-shell.tsx',
    ),
    'utf8',
  )

  assert.match(galleryShell, /createRouter(?:<|\()/)
  assert.match(galleryShell, /createRouterNavigationViewShell/)
  assert.match(galleryShell, /<RouterProvider router=\{router\}>/)
  assert.match(galleryShell, /<Outlet \/>/)
  assert.match(galleryShell, /createGalleryRoutes/)
  assert.doesNotMatch(galleryShell, /createNavigationHost/)
  assert.doesNotMatch(galleryShell, /new Map<GalleryRoute/)
  assert.doesNotMatch(galleryShell, /renderSamplePage/)
  assert.doesNotMatch(
    galleryShell,
    /\.\/pages\/basic-input\/button/,
  )
  assert.doesNotMatch(
    galleryShell,
    /currentPage\?\.category ===/,
  )
  const galleryMain = fs.readFileSync(
    path.join(
      __dirname,
      '..',
      'examples',
      'gallery',
      'main.js',
    ),
    'utf8',
  )
  assert.match(galleryMain, /defineWinUIHost/)
  assert.match(galleryMain, /evidence:\s*\{/)
  assert.doesNotMatch(galleryMain, /new MessageChannel/)
  assert.doesNotMatch(galleryMain, /initWinappsdk/)
  const galleryWorker = fs.readFileSync(
    path.join(
      __dirname,
      '..',
      'examples',
      'gallery',
      'src',
      'winui-worker.tsx',
    ),
    'utf8',
  )
  assert.match(
    galleryWorker,
    /createWinUIWorkerRuntime/,
  )
  assert.match(
    galleryWorker,
    /createWinUIAsyncCleanup/,
  )
  assert.match(
    galleryWorker,
    /runApp\(/,
  )
  assert.match(
    galleryWorker,
    /workerRuntimePlugin\(/,
  )
  assert.doesNotMatch(
    galleryWorker,
    /createStateBridge/,
  )
  assert.doesNotMatch(
    galleryWorker,
    /createRendererHeartbeatController/,
  )
  const galleryUi = fs.readFileSync(
    path.join(
      __dirname,
      '..',
      'examples',
      'gallery',
      'src',
      'gallery-ui.ts',
    ),
    'utf8',
  )
  assert.doesNotMatch(galleryUi, /\.asVector\(\)/)
  assert.equal(
    fs.existsSync(path.join(
      __dirname,
      '..',
      'examples',
      'gallery',
      'src',
      'command-bar-collection.ts',
    )),
    false,
  )
  assert.equal(
    fs.existsSync(path.join(
      __dirname,
      '..',
      'examples',
      'gallery',
      'src',
      'gradient-stop-collection.ts',
    )),
    false,
  )
  for (const directory of [
    'basic-input',
    'collections',
    'fundamentals',
    'styles',
  ]) {
    assert.ok(fs.existsSync(path.join(
      __dirname,
      '..',
      'examples',
      'gallery',
      'src',
      'pages',
      directory,
      'routes.tsx',
    )))
  }
})

test('Gallery locks the published runtime and codegen to the same exact release', () => {
  const directory = path.join(__dirname, '..', 'examples', 'gallery')
  const manifest = readManifest(directory)
  const lock = JSON.parse(fs.readFileSync(path.join(directory, 'package-lock.json'), 'utf8'))
  const runtime = manifest.dependencies['@microsoft/dynwinrt']
  assert.match(runtime, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/)
  assert.equal(manifest.devDependencies['@microsoft/dynwinrt-codegen'], runtime)
  for (const name of ['@microsoft/dynwinrt', '@microsoft/dynwinrt-codegen']) {
    const entry = lock.packages[`node_modules/${name}`]
    assert.equal(entry.version, runtime)
    assert.ok(entry.integrity)
  }
})

test('CI covers pinned Windows and ARM64 source matrices', () => {
  const workflow = fs.readFileSync(
    path.join(__dirname, '..', '.github', 'workflows', 'ci.yml'),
    'utf8',
  )
  for (const expected of [
    'windows-2022',
    'windows-2025',
    'windows-11-arm',
    '22.23.1',
    '24.18.0',
    'architecture: arm64',
  ]) {
    assert.match(workflow, new RegExp(expected.replaceAll('.', '\\.')))
  }
})

test('WinUI comparison benchmark keeps three variants aligned', () => {
  const benchmarkRoot = path.join(
    __dirname,
    '..',
    'benchmarks',
    'winui-comparison',
  )
  const workload = fs.readFileSync(
    path.join(
      benchmarkRoot,
      'dynwinrt-jsx',
      'src',
      'workload.ts',
    ),
    'utf8',
  )
  const app = fs.readFileSync(
    path.join(
      benchmarkRoot,
      'dynwinrt-jsx',
      'src',
      'app.tsx',
    ),
    'utf8',
  )
  const runner = fs.readFileSync(
    path.join(
      benchmarkRoot,
      'run-comparison.ps1',
    ),
    'utf8',
  )
  const worker = fs.readFileSync(
    path.join(
      benchmarkRoot,
      'dynwinrt-jsx',
      'src',
      'winui-worker.tsx',
    ),
    'utf8',
  )

  assert.match(workload, /columns = 70/)
  assert.match(workload, /rows = 70/)
  assert.match(workload, /new DotNetRandom\(42\)/)
  assert.match(app, /batch\(\(\) =>/)
  assert.match(app, /duration: 330_000n/)
  assert.match(worker, /benchmark-result/)
  assert.match(runner, /StressPerf\.Direct/)
  assert.match(runner, /StressPerf\.ReactorOptimized/)
  assert.match(runner, /DynWinRTJsx/)
  assert.match(runner, /Get-MeanCi/)
  assert.match(runner, /externalPeakRssMB/)
  for (const runnerName of [
    'run-startup.ps1',
    'run-virtual-list.ps1',
    'run-micro.ps1',
  ]) {
    assert.ok(
      fs.existsSync(
        path.join(benchmarkRoot, runnerName),
      ),
    )
  }
  for (const scenarioSource of [
    'keyed-app.tsx',
    'startup-worker.tsx',
    'virtual-app.tsx',
    'micro-worker.tsx',
  ]) {
    assert.ok(
      fs.existsSync(path.join(
        benchmarkRoot,
        'dynwinrt-jsx',
        'src',
        scenarioSource,
      )),
    )
  }
})

test('create refuses to overwrite a non-empty directory', (t) => {
  const temp = createTempDirectory(t)
  fs.writeFileSync(path.join(temp, 'keep.txt'), 'keep')
  assert.throws(
    () => createProject(temp),
    /Target directory is not empty/,
  )
})

test('CLI exposes create usage', () => {
  const result = spawnSync(
    process.execPath,
    [path.join(__dirname, '..', 'bin', 'create.js'), '--help'],
    { encoding: 'utf8' },
  )
  assert.equal(result.status, 0)
  assert.match(result.stdout, /dynwinrt-jsx create <directory>/)
  assert.match(result.stdout, /--template/)
  assert.match(result.stdout, /dashboard\|minimal/)
})

test('templates/winui uses disambiguated DispatchingDispatcherQueuePriority import', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'templates', 'winui', 'src', 'app.tsx'),
    'utf8',
  )
  assert.match(
    source,
    /DispatchingDispatcherQueuePriority\s+as\s+DispatcherQueuePriority/,
  )
})


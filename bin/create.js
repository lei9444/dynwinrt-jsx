#!/usr/bin/env node
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const packageRoot = path.resolve(__dirname, '..')
const templateRoots = {
  dashboard: path.join(packageRoot, 'templates', 'winui'),
  minimal: path.join(packageRoot, 'templates', 'winui-minimal'),
}

function usage() {
  return [
    'Usage:',
    '  dynwinrt-jsx create <directory> [--template <dashboard|minimal>] [--local-root <work-directory>]',
    '  dynwinrt-jsx setup [--major <n>] [--minor <n>] [--package <id>] [--package-version <ver>] [--cache-dir <dir>]',
    '  dynwinrt-jsx doctor [directory] [--major <n>] [--minor <n>] [--package <id>] [--package-version <ver>] [--cache-dir <dir>]',
    '',
    'Options:',
    '  --template         Choose the full dashboard starter or minimal Counter starter.',
    '  --local-root       Use local dynwinrt, dynwinrt-jsx, and winappCli repositories.',
    '  --major / --minor  Windows App SDK major/minor version (default 2.2).',
    '  --package          NuGet package ID for Bootstrap.dll (default Microsoft.WindowsAppSDK.Foundation).',
    '  --package-version  NuGet package version (default 2.1.0).',
    '  --cache-dir        Override the shared Bootstrap.dll cache directory.',
    '  -h, --help         Show this help.',
  ].join('\n')
}

function projectName(target) {
  const name = path.basename(target)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '')
  return name || 'dynwinrt-jsx-app'
}

function asFileDependency(target, dependencyPath) {
  let relative = path.relative(target, dependencyPath).replaceAll('\\', '/')
  if (!relative.startsWith('.')) {
    relative = `./${relative}`
  }
  return `file:${relative}`
}

function requireDirectory(directory, label) {
  if (!fs.statSync(directory, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`${label} was not found at ${directory}.`)
  }
}

function localCodegenCli(target, dynwinrtRoot) {
  const wrapperDirectory = path.join(target, 'tools', 'local-codegen')
  const relativeRoot = path
    .relative(wrapperDirectory, dynwinrtRoot)
    .replaceAll('\\', '/')

  return `#!/usr/bin/env node
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const executable = path.resolve(
  __dirname,
  ${JSON.stringify(relativeRoot)},
  'target',
  'release',
  'dynwinrt-codegen.exe',
)

if (!fs.existsSync(executable)) {
  throw new Error(
    \`Local dynwinrt codegen was not found at \${executable}. Run npm run setup first.\`,
  )
}

const args = process.argv.slice(2)
if (args[0] === 'runtime-dependency') {
  console.log('@microsoft/dynwinrt@0.1.0')
  process.exit(0)
}

if (args[0] === 'capabilities') {
  const result = spawnSync(executable, ['capabilities'], { encoding: 'utf8' })
  if (result.status !== 0) {
    process.stderr.write(result.stderr)
    process.exit(result.status ?? 1)
  }
  const capabilities = new Set(
    result.stdout
      .split(/\\r?\\n/)
      .map((line) => line.trim())
      .filter(Boolean),
  )
  capabilities.add('runtime-dependency')
  console.log([...capabilities].join('\\n'))
  process.exit(0)
}

const forwarded = args.filter(
  (arg) =>
    arg !== '--source-map' &&
    arg !== '--declaration' &&
    arg !== '--no-declaration',
)
const result = spawnSync(executable, forwarded, { stdio: 'inherit' })
process.exit(result.status ?? 1)
`
}

function localDynwinrtBuildScript(target, dynwinrtRoot) {
  const scriptDirectory = path.join(target, 'scripts')
  const relativeRoot = path
    .relative(scriptDirectory, dynwinrtRoot)
    .replaceAll('\\', '/')

  return `#!/usr/bin/env node
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const dynwinrtRoot = path.resolve(
  __dirname,
  ${JSON.stringify(relativeRoot)},
)
const nativeName = {
  arm64: 'dynwinrt.win32-arm64-msvc.node',
  x64: 'dynwinrt.win32-x64-msvc.node',
}[process.arch]

if (!nativeName) {
  throw new Error(
    \`Unsupported Node.js architecture: \${process.arch}\`,
  )
}
if (!fs.existsSync(path.join(dynwinrtRoot, 'Cargo.toml'))) {
  throw new Error(
    \`The local dynwinrt repository was not found at \${dynwinrtRoot}.\`,
  )
}

const bindingsRoot = path.join(
  dynwinrtRoot,
  'bindings',
  'js',
)
const npmCli = [
  process.env.npm_execpath,
  path.join(
    path.dirname(process.execPath),
    'node_modules',
    'npm',
    'bin',
    'npm-cli.js',
  ),
].find((candidate) =>
  candidate && fs.existsSync(candidate))
if (!npmCli) {
  throw new Error(
    'npm-cli.js was not found beside the current Node.js executable.',
  )
}
const runtimeResult = spawnSync(
  process.execPath,
  [npmCli, 'run', 'build', '--silent'],
  {
    cwd: bindingsRoot,
    stdio: 'inherit',
  },
)
if (runtimeResult.status !== 0) {
  process.exit(runtimeResult.status ?? 1)
}

const codegenResult = spawnSync(
  'cargo.exe',
  [
    'build',
    '--release',
    '-p',
    'dynwinrt-codegen',
  ],
  {
    cwd: dynwinrtRoot,
    stdio: 'inherit',
  },
)
if (codegenResult.status !== 0) {
  process.exit(codegenResult.status ?? 1)
}

const runtimeDirectory = path.join(bindingsRoot, 'dist')
for (const filePath of [
  path.join(runtimeDirectory, nativeName),
  path.join(runtimeDirectory, 'index.js'),
  path.join(runtimeDirectory, 'index.d.ts'),
  path.join(runtimeDirectory, 'winrt.js'),
  path.join(runtimeDirectory, 'winrt.d.ts'),
  path.join(runtimeDirectory, 'com.js'),
  path.join(runtimeDirectory, 'com.d.ts'),
  path.join(
    dynwinrtRoot,
    'target',
    'release',
    'dynwinrt-codegen.exe',
  ),
]) {
  if (!fs.existsSync(filePath)) {
    throw new Error(
      \`The dynwinrt build did not produce \${filePath}.\`,
    )
  }
}

console.log(
  \`Prepared dynwinrt runtime and codegen for \${process.arch}.\`,
)
`
}

function configureLocalDependencies(target, manifest, localRoot) {
  const dynwinrtRoot = path.join(localRoot, 'dynwinrt')
  const jsxRoot = path.join(localRoot, 'dynwinrt-jsx')
  const winappCliRoot = path.join(localRoot, 'winappCli')
  requireDirectory(dynwinrtRoot, 'dynwinrt repository')
  requireDirectory(jsxRoot, 'dynwinrt-jsx repository')
  requireDirectory(winappCliRoot, 'winappCli repository')

  manifest.dependencies['@microsoft/dynwinrt'] = asFileDependency(
    target,
    path.join(dynwinrtRoot, 'bindings', 'js'),
  )
  manifest.dependencies['dynwinrt-jsx'] = asFileDependency(
    target,
    jsxRoot,
  )
  manifest.devDependencies['@microsoft/dynwinrt-codegen'] =
    'file:tools/local-codegen'
  manifest.devDependencies['@microsoft/winappcli'] = asFileDependency(
    target,
    path.join(winappCliRoot, 'src', 'winapp-npm'),
  )

  manifest.scripts['build:dynwinrt'] =
    'node scripts/build-local-dynwinrt.js'
  manifest.scripts['build:codegen'] =
    'npm run build:dynwinrt'
  manifest.scripts.setup =
    'npm run build:dynwinrt && winapp restore'
  manifest.scripts.generate =
    'npm run build:dynwinrt && winapp node generate-bindings'
  manifest.scripts.dev =
    `npm run build:dynwinrt && ${manifest.scripts.dev}`
  manifest.scripts.start =
    `npm run build:dynwinrt && ${manifest.scripts.start}`

  const scriptDirectory = path.join(target, 'scripts')
  fs.mkdirSync(scriptDirectory, { recursive: true })
  fs.writeFileSync(
    path.join(scriptDirectory, 'build-local-dynwinrt.js'),
    localDynwinrtBuildScript(target, dynwinrtRoot),
  )

  const wrapperDirectory = path.join(target, 'tools', 'local-codegen')
  fs.mkdirSync(wrapperDirectory, { recursive: true })
  fs.writeFileSync(
    path.join(wrapperDirectory, 'package.json'),
    `${JSON.stringify({
      name: '@microsoft/dynwinrt-codegen',
      version: '0.1.0',
      private: true,
      bin: {
        'dynwinrt-codegen': './cli.js',
      },
    }, null, 2)}\n`,
  )
  fs.writeFileSync(
    path.join(wrapperDirectory, 'cli.js'),
    localCodegenCli(target, dynwinrtRoot),
  )
}

function createProject(directory, options = {}) {
  const target = path.resolve(directory)
  const template = options.template ?? 'dashboard'
  const templateRoot = templateRoots[template]
  if (!templateRoot) {
    throw new Error(
      `Unknown template "${template}". Expected dashboard or minimal.`,
    )
  }
  const existing = fs.statSync(target, { throwIfNoEntry: false })
  if (existing && !existing.isDirectory()) {
    throw new Error(`Target exists and is not a directory: ${target}`)
  }
  if (existing && fs.readdirSync(target).length > 0) {
    throw new Error(`Target directory is not empty: ${target}`)
  }

  fs.mkdirSync(target, { recursive: true })
  fs.cpSync(templateRoot, target, { recursive: true })
  fs.renameSync(
    path.join(target, 'gitignore'),
    path.join(target, '.gitignore'),
  )

  const manifestPath = path.join(target, 'package.json')
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  manifest.name = projectName(target)

  if (options.localRoot) {
    configureLocalDependencies(
      target,
      manifest,
      path.resolve(options.localRoot),
    )
  }

  fs.writeFileSync(
    manifestPath,
    `${JSON.stringify(manifest, null, 2)}\n`,
  )
  return target
}

function loadBootstrapCacheModule() {
  const hostPath = path.join(packageRoot, 'dist', 'host.js')
  if (!fs.existsSync(hostPath)) {
    throw new Error(
      `Compiled host module was not found at ${hostPath}. Run npm run build first.`,
    )
  }
  return require(hostPath)
}

function parseIntegerFlag(name, raw) {
  if (raw === undefined) {
    throw new Error(`${name} requires an integer value.`)
  }
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer; received "${raw}".`)
  }
  return value
}

function parseBootstrapFlags(args, startIndex) {
  const options = {}
  for (let index = startIndex; index < args.length; index += 1) {
    const argument = args[index]
    if (argument === '--major') {
      options.major = parseIntegerFlag('--major', args[index + 1])
      index += 1
    } else if (argument === '--minor') {
      options.minor = parseIntegerFlag('--minor', args[index + 1])
      index += 1
    } else if (argument === '--package') {
      const value = args[index + 1]
      if (!value) throw new Error('--package requires a NuGet package ID.')
      options.packageId = value
      index += 1
    } else if (argument === '--package-version') {
      const value = args[index + 1]
      if (!value) throw new Error('--package-version requires a version string.')
      options.packageVersion = value
      index += 1
    } else if (argument === '--cache-dir') {
      const value = args[index + 1]
      if (!value) throw new Error('--cache-dir requires a directory.')
      options.cacheDirectory = path.resolve(value)
      index += 1
    } else if (argument === '--feed') {
      const value = args[index + 1]
      if (!value) throw new Error('--feed requires a NuGet v3 flat-container URL.')
      options.nugetFeedUrl = value
      index += 1
    } else {
      throw new Error(`Unknown option: ${argument}`)
    }
  }
  return options
}

function probeInstalledWindowsAppRuntimes(major, minor) {
  if (process.platform !== 'win32') {
    return { supported: false, packages: [], matched: false }
  }
  const expectedPrefix = `Microsoft.WindowsAppRuntime.${major}.${minor}`
  const command =
    `@(Get-AppxPackage -Name 'Microsoft.WindowsAppRuntime.*' -ErrorAction SilentlyContinue | ` +
    `Select-Object -ExpandProperty PackageFullName) -join "\`n"`
  const result = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', command],
    { encoding: 'utf8', timeout: 10_000 },
  )
  if (result.status !== 0) {
    return { supported: true, packages: [], matched: false, error: result.stderr?.trim() }
  }
  const packages = result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const matched = packages.some((name) =>
    name.toLowerCase().startsWith(`${expectedPrefix.toLowerCase()}_`),
  )
  return { supported: true, packages, matched }
}

async function runSetupCommand(options = {}) {
  const host = loadBootstrapCacheModule()
  const resolved = await host.resolveWindowsAppSdkBootstrap({
    ...options,
    autoDownload: true,
    logger: options.logger ?? console,
  })
  return resolved
}

function runDoctorCommand(options = {}) {
  const host = loadBootstrapCacheModule()
  const rootDirectory = path.resolve(options.directory ?? process.cwd())
  const major = options.major ?? host.DEFAULT_WINAPPSDK_MAJOR
  const minor = options.minor ?? host.DEFAULT_WINAPPSDK_MINOR
  const packageId =
    options.packageId ?? host.DEFAULT_WINAPPSDK_BOOTSTRAP_PACKAGE
  const packageVersion =
    options.packageVersion ?? host.DEFAULT_WINAPPSDK_BOOTSTRAP_VERSION

  const checks = []
  const nodeMajor = Number(process.versions.node.split('.')[0])
  checks.push({
    name: 'node',
    ok: nodeMajor >= 20,
    detail: `Node.js ${process.version} (${process.arch})`,
    remediation: nodeMajor >= 20 ? undefined : 'Upgrade to Node.js >= 20.',
  })

  let archOk = true
  try {
    host.normalizeBootstrapArchitecture(process.arch)
  } catch (error) {
    archOk = false
    checks.push({
      name: 'arch',
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
      remediation: 'Use Windows x64 or arm64 Node.js.',
    })
  }

  if (archOk) {
    const cached = host.findCachedWindowsAppSdkBootstrap({
      rootDirectory,
      major,
      minor,
      packageId,
      packageVersion,
      cacheDirectory: options.cacheDirectory,
    })
    const expectedCache = host.getCachedBootstrapDllPath({
      major,
      minor,
      packageId,
      packageVersion,
      cacheDirectory: options.cacheDirectory,
    })
    checks.push({
      name: 'bootstrap-dll',
      ok: cached !== null,
      detail: cached
        ? `Found (${cached.source}): ${cached.dllPath}`
        : `Not cached yet (expected at ${expectedCache})`,
      remediation: cached
        ? undefined
        : 'Run "npx dynwinrt-jsx setup" (or start the app to auto-download once).',
    })
  }

  const runtimeProbe =
    options.probeRuntimes?.(major, minor) ??
    probeInstalledWindowsAppRuntimes(major, minor)
  if (runtimeProbe.supported) {
    checks.push({
      name: 'windows-app-runtime',
      ok: runtimeProbe.matched,
      detail: runtimeProbe.matched
        ? `Windows App Runtime ${major}.${minor} installed (${runtimeProbe.packages.length} package(s) detected)`
        : `Windows App Runtime ${major}.${minor} not detected`,
      remediation: runtimeProbe.matched
        ? undefined
        : `Install with: winget install --id Microsoft.WindowsAppRuntime.${major}.${minor} -e (or https://aka.ms/windowsappsdk/latest-installer)`,
    })
  }

  const ok = checks.every((check) => check.ok)
  return {
    ok,
    rootDirectory,
    major,
    minor,
    checks,
  }
}

function parseArguments(args) {
  if (
    args.length === 0 ||
    args.includes('--help') ||
    args.includes('-h')
  ) {
    return { help: true }
  }
  if (args[0] === 'setup') {
    return {
      help: false,
      command: 'setup',
      ...parseBootstrapFlags(args, 1),
    }
  }
  if (args[0] === 'doctor') {
    const hasDir = args[1] && !args[1].startsWith('-')
    const directory = hasDir ? args[1] : undefined
    return {
      help: false,
      command: 'doctor',
      directory,
      ...parseBootstrapFlags(args, hasDir ? 2 : 1),
    }
  }
  if (args[0] !== 'create' || !args[1]) {
    throw new Error(usage())
  }

  let localRoot
  let template = 'dashboard'
  for (let index = 2; index < args.length; index += 1) {
    const argument = args[index]
    if (argument === '--template') {
      template = args[index + 1]
      if (!template) {
        throw new Error('--template requires dashboard or minimal.')
      }
      if (!(template in templateRoots)) {
        throw new Error(
          `Unknown template "${template}". Expected dashboard or minimal.`,
        )
      }
      index += 1
    } else if (argument === '--local-root') {
      localRoot = args[index + 1]
      if (!localRoot) {
        throw new Error('--local-root requires a directory.')
      }
      index += 1
    } else {
      throw new Error(`Unknown option: ${argument}`)
    }
  }
  return {
    help: false,
    command: 'create',
    directory: args[1],
    localRoot,
    template,
  }
}

async function main(args = process.argv.slice(2)) {
  const parsed = parseArguments(args)
  if (parsed.help) {
    console.log(usage())
    return
  }

  if (parsed.command === 'setup') {
    const resolved = await runSetupCommand(parsed)
    console.log(
      `Windows App SDK ${resolved.major}.${resolved.minor} bootstrap ready (${resolved.source}): ${resolved.dllPath}`,
    )
    if (resolved.sha256) {
      console.log(`SHA-256: ${resolved.sha256}`)
    }
    return
  }

  if (parsed.command === 'doctor') {
    const report = runDoctorCommand(parsed)
    for (const check of report.checks) {
      const icon = check.ok ? 'OK' : 'WARN'
      console.log(`[${icon}] ${check.name}: ${check.detail}`)
      if (check.remediation) {
        console.log(`       -> ${check.remediation}`)
      }
    }
    if (!report.ok) {
      process.exitCode = 1
    }
    return
  }

  const target = createProject(parsed.directory, {
    localRoot: parsed.localRoot,
    template: parsed.template,
  })
  console.log(`Created ${target}`)
  console.log('Next: npm install && npm run setup && npm start')
}

if (require.main === module) {
  Promise.resolve()
    .then(() => main())
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error))
      process.exitCode = 1
    })
}

module.exports = {
  createProject,
  main,
  parseArguments,
  projectName,
  runDoctorCommand,
  runSetupCommand,
}

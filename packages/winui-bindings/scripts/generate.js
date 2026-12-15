#!/usr/bin/env node
'use strict'

const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const packageRoot = path.resolve(__dirname, '..')
const defaultManifestPath = path.join(packageRoot, 'bindings-manifest.json')
const defaultDistDir = path.join(packageRoot, 'dist')

const METADATA_JS_MARKER = '// dynwinrt-jsx-winui:metadata'
const METADATA_DTS_MARKER = '// dynwinrt-jsx-winui:metadata'

function loadManifest(manifestPath = defaultManifestPath) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  if (
    manifest.schemaVersion !== 1 ||
    !manifest.winAppSdk ||
    !Array.isArray(manifest.additionalWinmds)
  ) {
    throw new Error(`Invalid bindings manifest at ${manifestPath}.`)
  }
  return manifest
}

function collectDeclaredClassNames(manifest) {
  const names = new Set()
  for (const entry of manifest.additionalWinmds) {
    for (const className of entry.classes ?? []) {
      names.add(className)
    }
  }
  return [...names].sort()
}

function renderWinappYaml(manifest) {
  const lines = ['packages:']
  for (const pkg of manifest.winappPackages ?? []) {
    lines.push(`  - name: ${pkg.name}`)
    lines.push(`    version: ${pkg.version}`)
  }
  return `${lines.join('\n')}\n`
}

function sha256File(filePath) {
  return crypto
    .createHash('sha256')
    .update(fs.readFileSync(filePath))
    .digest('hex')
}

function appendMetadataExports(distDir) {
  const indexJsPath = path.join(distDir, 'index.js')
  const indexDtsPath = path.join(distDir, 'index.d.ts')

  const jsSource = fs.readFileSync(indexJsPath, 'utf8')
  if (!jsSource.includes(METADATA_JS_MARKER)) {
    const snippet = [
      '',
      METADATA_JS_MARKER,
      "const __winuiMetadata = require('../metadata.js');",
      "Object.defineProperty(exports, 'winAppSdk', { enumerable: true, value: __winuiMetadata.winAppSdk });",
      "Object.defineProperty(exports, 'bindingsManifest', { enumerable: true, value: __winuiMetadata.bindingsManifest });",
      '',
    ].join('\n')
    fs.writeFileSync(indexJsPath, `${jsSource.trimEnd()}\n${snippet}`)
  }

  const dtsSource = fs.readFileSync(indexDtsPath, 'utf8')
  if (!dtsSource.includes(METADATA_DTS_MARKER)) {
    const dtsSnippet = [
      '',
      METADATA_DTS_MARKER,
      "export { winAppSdk, bindingsManifest, type WinUIWinAppSdkMetadata, type WinUIBindingsManifest } from '../metadata';",
      '',
    ].join('\n')
    fs.writeFileSync(indexDtsPath, `${dtsSource.trimEnd()}\n${dtsSnippet}`)
  }
}

function wrapGeneratedBindings(sourceDir, distDir, manifest) {
  const resolvedSource = path.resolve(sourceDir)
  const resolvedDist = path.resolve(distDir)
  if (!fs.existsSync(path.join(resolvedSource, 'index.js'))) {
    throw new Error(
      `Generated bindings index.js was not found in ${resolvedSource}.`,
    )
  }
  if (!fs.existsSync(path.join(resolvedSource, 'index.d.ts'))) {
    throw new Error(
      `Generated bindings index.d.ts was not found in ${resolvedSource}.`,
    )
  }

  fs.rmSync(resolvedDist, { recursive: true, force: true })
  fs.mkdirSync(resolvedDist, { recursive: true })
  fs.cpSync(resolvedSource, resolvedDist, { recursive: true })
  appendMetadataExports(resolvedDist)

  const verification = verifyGeneratedBindings(resolvedDist, manifest)
  const buildManifest = {
    schemaVersion: 1,
    packageName: manifest.packageName,
    dynwinrtRuntimeVersion: manifest.dynwinrtRuntimeVersion,
    winAppSdk: manifest.winAppSdk,
    classCount: verification.declaredClassCount,
    indexJsSha256: sha256File(path.join(resolvedDist, 'index.js')),
    indexDtsSha256: sha256File(path.join(resolvedDist, 'index.d.ts')),
    generatedAt: new Date().toISOString(),
  }
  fs.writeFileSync(
    path.join(resolvedDist, 'build-manifest.json'),
    `${JSON.stringify(buildManifest, null, 2)}\n`,
  )
  return buildManifest
}

function verifyGeneratedBindings(distDir, manifest) {
  const indexJsPath = path.join(distDir, 'index.js')
  const indexDtsPath = path.join(distDir, 'index.d.ts')
  if (!fs.existsSync(indexJsPath) || !fs.existsSync(indexDtsPath)) {
    throw new Error(
      `Prebuilt WinUI bindings are missing in ${distDir}. Run "npm run generate" inside packages/winui-bindings before packing.`,
    )
  }

  // Ensure no proprietary Microsoft binary DLLs were accidentally copied into dist/.
  const forbiddenBinaries = []
  const scanForBinaries = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        scanForBinaries(fullPath)
      } else if (/\.(dll|exe|winmd|node)$/i.test(entry.name)) {
        forbiddenBinaries.push(path.relative(distDir, fullPath))
      }
    }
  }
  scanForBinaries(distDir)
  if (forbiddenBinaries.length > 0) {
    throw new Error(
      `Prebuilt bindings package must not contain native binaries or WinMDs: ${forbiddenBinaries.join(', ')}`,
    )
  }

  const indexJs = fs.readFileSync(indexJsPath, 'utf8')
  const indexDts = fs.readFileSync(indexDtsPath, 'utf8')
  const requiredSymbols = [
    ...collectDeclaredClassNames(manifest),
    'createProjectedLifetimeScope',
    'releaseProjected',
    'winAppSdk',
  ]
  const missingJs = []
  const missingDts = []
  for (const symbol of requiredSymbols) {
    const jsRe = new RegExp(`['"]${symbol}['"]|\\b${symbol}\\b`)
    const dtsRe = new RegExp(`\\b${symbol}\\b`)
    if (!jsRe.test(indexJs)) {
      missingJs.push(symbol)
    }
    if (!dtsRe.test(indexDts)) {
      missingDts.push(symbol)
    }
  }
  if (missingJs.length > 0 || missingDts.length > 0) {
    const parts = []
    if (missingJs.length > 0) {
      parts.push(`index.js missing: ${missingJs.join(', ')}`)
    }
    if (missingDts.length > 0) {
      parts.push(`index.d.ts missing: ${missingDts.join(', ')}`)
    }
    throw new Error(
      `Prebuilt WinUI bindings verification failed (${parts.join('; ')}).`,
    )
  }

  return {
    ok: true,
    declaredClassCount: collectDeclaredClassNames(manifest).length,
    verifiedSymbols: requiredSymbols.length,
  }
}

function runChecked(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32' && /\.(cmd|bat)$/i.test(command),
  })
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} exited with code ${result.status ?? 1}.`,
    )
  }
}

function generateFromWinapp(options) {
  const manifest = loadManifest(options.manifestPath)
  const stagingDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'dynwinrt-jsx-winui-gen-'),
  )
  try {
    fs.writeFileSync(
      path.join(stagingDir, 'winapp.yaml'),
      renderWinappYaml(manifest),
    )
    const stagingPkg = {
      name: 'dynwinrt-jsx-winui-staging',
      version: '0.0.0',
      private: true,
      winapp: {
        jsBindings: {
          additionalWinmds: manifest.additionalWinmds,
        },
      },
    }
    if (options.localRoot) {
      const localRoot = path.resolve(options.localRoot)
      stagingPkg.dependencies = {
        '@microsoft/dynwinrt': `file:${path.join(localRoot, 'dynwinrt', 'bindings', 'js')}`,
      }
      stagingPkg.devDependencies = {
        '@microsoft/winappcli': `file:${path.join(localRoot, 'winappCli', 'src', 'winapp-npm')}`,
      }
    }
    fs.writeFileSync(
      path.join(stagingDir, 'package.json'),
      `${JSON.stringify(stagingPkg, null, 2)}\n`,
    )

    const winappBin = options.winapp ?? 'winapp'
    runChecked(winappBin, ['restore'], stagingDir)
    runChecked(winappBin, ['node', 'generate-bindings'], stagingDir)

    const generatedDir = path.join(stagingDir, '.winapp', 'bindings')
    return wrapGeneratedBindings(generatedDir, options.distDir, manifest)
  } finally {
    fs.rmSync(stagingDir, { recursive: true, force: true })
  }
}

function parseCliArgs(args) {
  const options = {
    manifestPath: defaultManifestPath,
    distDir: defaultDistDir,
    verifyOnly: false,
    fromGenerated: undefined,
    localRoot: undefined,
    winapp: undefined,
  }
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]
    if (arg === '--verify-only') {
      options.verifyOnly = true
    } else if (arg === '--from-generated') {
      options.fromGenerated = args[++i]
    } else if (arg === '--local-root') {
      options.localRoot = args[++i]
    } else if (arg === '--winapp') {
      options.winapp = args[++i]
    } else if (arg === '--dist') {
      options.distDir = path.resolve(args[++i])
    } else if (arg === '--manifest') {
      options.manifestPath = path.resolve(args[++i])
    } else {
      throw new Error(`Unknown option: ${arg}`)
    }
  }
  return options
}

function main(args = process.argv.slice(2)) {
  const options = parseCliArgs(args)
  const manifest = loadManifest(options.manifestPath)
  if (options.verifyOnly) {
    const result = verifyGeneratedBindings(options.distDir, manifest)
    console.log(
      `Verified prebuilt WinUI bindings in ${options.distDir} (${result.verifiedSymbols} symbols).`,
    )
    return
  }
  const buildManifest = options.fromGenerated
    ? wrapGeneratedBindings(options.fromGenerated, options.distDir, manifest)
    : generateFromWinapp(options)
  console.log(
    `Built ${buildManifest.packageName} for Windows App SDK ${buildManifest.winAppSdk.sdkVersion} (${buildManifest.classCount} classes).`,
  )
}

if (require.main === module) {
  try {
    main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}

module.exports = {
  collectDeclaredClassNames,
  loadManifest,
  renderWinappYaml,
  verifyGeneratedBindings,
  wrapGeneratedBindings,
}

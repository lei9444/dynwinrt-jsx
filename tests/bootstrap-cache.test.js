'use strict'

const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const zlib = require('node:zlib')

const {
  BOOTSTRAP_DLL_FILENAME,
  defineWinUIHost,
  extractBootstrapDllFromNupkg,
  findCachedWindowsAppSdkBootstrap,
  formatWindowsAppSdkBootstrapError,
  getCachedBootstrapDllPath,
  isMissingWindowsAppRuntimeError,
  resolveWindowsAppSdkBootstrap,
} = require('../dist/host.js')
const {
  parseArguments,
  runDoctorCommand,
  runSetupCommand,
} = require('../bin/create.js')

/**
 * Build a valid minimal ZIP/nupkg buffer in memory supporting Stored (0) and Deflate (8).
 */
function buildZipArchive(entries) {
  const localParts = []
  const centralParts = []
  let offset = 0

  for (const entry of entries) {
    const nameBytes = Buffer.from(entry.name, 'utf8')
    const rawData = Buffer.isBuffer(entry.data)
      ? entry.data
      : Buffer.from(entry.data, 'utf8')
    const method = entry.compress ? 8 : 0
    const payload = entry.compress
      ? zlib.deflateRawSync(rawData)
      : rawData

    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0)
    localHeader.writeUInt16LE(20, 4)
    localHeader.writeUInt16LE(0, 6)
    localHeader.writeUInt16LE(method, 8)
    localHeader.writeUInt32LE(0, 14) // CRC ignored by extractor
    localHeader.writeUInt32LE(payload.length, 18)
    localHeader.writeUInt32LE(rawData.length, 22)
    localHeader.writeUInt16LE(nameBytes.length, 26)
    localHeader.writeUInt16LE(0, 28)

    localParts.push(localHeader, nameBytes, payload)

    const centralHeader = Buffer.alloc(46)
    centralHeader.writeUInt32LE(0x02014b50, 0)
    centralHeader.writeUInt16LE(20, 4)
    centralHeader.writeUInt16LE(20, 6)
    centralHeader.writeUInt16LE(0, 8)
    centralHeader.writeUInt16LE(method, 10)
    centralHeader.writeUInt32LE(0, 16)
    centralHeader.writeUInt32LE(payload.length, 20)
    centralHeader.writeUInt32LE(rawData.length, 24)
    centralHeader.writeUInt16LE(nameBytes.length, 28)
    centralHeader.writeUInt16LE(0, 30)
    centralHeader.writeUInt16LE(0, 32)
    centralHeader.writeUInt32LE(offset, 42)

    centralParts.push(centralHeader, nameBytes)
    offset += localHeader.length + nameBytes.length + payload.length
  }

  const centralDir = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralDir.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...localParts, centralDir, eocd])
}

function makeTempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('extractBootstrapDllFromNupkg extracts stored and deflated DLL entries across win/win10 RIDs', () => {
  const x64Payload = Buffer.from('MZ-fake-x64-bootstrap-dll-bytes')
  const arm64Payload = Buffer.from('MZ-fake-arm64-bootstrap-dll-bytes')
  const nupkg = buildZipArchive([
    { name: 'README.md', data: 'hello', compress: true },
    {
      name: `runtimes/win-x64/native/${BOOTSTRAP_DLL_FILENAME}`,
      data: x64Payload,
      compress: true,
    },
    {
      name: `runtimes/win10-arm64/native/${BOOTSTRAP_DLL_FILENAME}`,
      data: arm64Payload,
      compress: false,
    },
  ])

  const x64 = extractBootstrapDllFromNupkg(nupkg, 'x64')
  assert.ok(x64)
  assert.equal(
    x64.entryName,
    `runtimes/win-x64/native/${BOOTSTRAP_DLL_FILENAME}`,
  )
  assert.deepEqual(Buffer.from(x64.bytes), x64Payload)

  const arm64 = extractBootstrapDllFromNupkg(nupkg, 'arm64')
  assert.ok(arm64)
  assert.equal(
    arm64.entryName,
    `runtimes/win10-arm64/native/${BOOTSTRAP_DLL_FILENAME}`,
  )
  assert.deepEqual(Buffer.from(arm64.bytes), arm64Payload)

  assert.throws(
    () => extractBootstrapDllFromNupkg(Buffer.from('not-a-zip'), 'x64'),
    /valid ZIP\/nupkg/,
  )
})

test('resolveWindowsAppSdkBootstrap enforces 4-tier precedence and caches downloaded DLL with SHA-256 metadata', async (t) => {
  const rootDir = makeTempDir(t, 'dynwinrt-bs-root-')
  const cacheDir = makeTempDir(t, 'dynwinrt-bs-cache-')
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const dllBytes = Buffer.from('MZ-verified-bootstrap-payload-v22')
  const expectedSha256 = crypto
    .createHash('sha256')
    .update(dllBytes)
    .digest('hex')
  const nupkg = buildZipArchive([
    {
      name: `runtimes/win-${arch}/native/${BOOTSTRAP_DLL_FILENAME}`,
      data: dllBytes,
      compress: true,
    },
  ])

  const fetchedUrls = []
  const fakeFetch = async (url) => {
    fetchedUrls.push(url)
    return {
      ok: true,
      status: 200,
      async arrayBuffer() {
        return nupkg.buffer.slice(
          nupkg.byteOffset,
          nupkg.byteOffset + nupkg.byteLength,
        )
      },
    }
  }

  // Tier 4: autoDownload disabled fails clearly when cache is empty.
  await assert.rejects(
    () =>
      resolveWindowsAppSdkBootstrap({
        rootDirectory: rootDir,
        cacheDirectory: cacheDir,
        autoDownload: false,
        fetch: fakeFetch,
      }),
    /npx dynwinrt-jsx setup/,
  )
  assert.equal(fetchedUrls.length, 0)

  // Tier 4: first run downloads once and persists atomically with metadata.json.
  const first = await resolveWindowsAppSdkBootstrap({
    rootDirectory: rootDir,
    cacheDirectory: cacheDir,
    expectedSha256,
    fetch: fakeFetch,
  })
  assert.equal(first.source, 'downloaded')
  assert.equal(first.sha256, expectedSha256)
  assert.equal(fetchedUrls.length, 1)
  assert.match(
    fetchedUrls[0],
    /microsoft\.windowsappsdk\.foundation\/2\.1\.0\/microsoft\.windowsappsdk\.foundation\.2\.1\.0\.nupkg$/,
  )
  assert.deepEqual(fs.readFileSync(first.dllPath), dllBytes)
  const metadata = JSON.parse(
    fs.readFileSync(
      path.join(path.dirname(first.dllPath), 'metadata.json'),
      'utf8',
    ),
  )
  assert.equal(metadata.sha256, expectedSha256)
  assert.equal(metadata.arch, arch)

  // Tier 3: second run hits global shared cache with zero network requests.
  const second = await resolveWindowsAppSdkBootstrap({
    rootDirectory: rootDir,
    cacheDirectory: cacheDir,
    expectedSha256,
    fetch: fakeFetch,
  })
  assert.equal(second.source, 'cache')
  assert.equal(second.dllPath, first.dllPath)
  assert.equal(fetchedUrls.length, 1)

  // SHA-256 mismatch rejects cached file.
  await assert.rejects(
    () =>
      resolveWindowsAppSdkBootstrap({
        rootDirectory: rootDir,
        cacheDirectory: cacheDir,
        expectedSha256: '0'.repeat(64),
        fetch: fakeFetch,
      }),
    /SHA-256 mismatch/,
  )

  // Tier 2: project-local .winapp/bin takes precedence over global cache.
  const localDir = path.join(rootDir, '.winapp', 'bin', arch)
  fs.mkdirSync(localDir, { recursive: true })
  const localDll = path.join(localDir, BOOTSTRAP_DLL_FILENAME)
  fs.writeFileSync(localDll, 'local-dll')
  const localHit = await resolveWindowsAppSdkBootstrap({
    rootDirectory: rootDir,
    cacheDirectory: cacheDir,
    fetch: fakeFetch,
  })
  assert.equal(localHit.source, 'local')
  assert.equal(localHit.dllPath, localDll)

  // Tier 1: explicit dllPath overrides local and cache.
  const explicitDll = path.join(rootDir, 'custom-bootstrap.dll')
  fs.writeFileSync(explicitDll, 'explicit-dll')
  const explicitHit = await resolveWindowsAppSdkBootstrap({
    rootDirectory: rootDir,
    dllPath: explicitDll,
    cacheDirectory: cacheDir,
    fetch: fakeFetch,
  })
  assert.equal(explicitHit.source, 'explicit')
  assert.equal(explicitHit.dllPath, explicitDll)
})

test('resolveWindowsAppSdkBootstrap follows metapackage nuspec dependency to Foundation sub-package', async (t) => {
  const cacheDir = makeTempDir(t, 'dynwinrt-bs-meta-')
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const dllBytes = Buffer.from('MZ-foundation-from-metapackage')
  const metaNupkg = buildZipArchive([
    {
      name: 'Microsoft.WindowsAppSDK.nuspec',
      data: `<package><metadata><dependencies><dependency id="Microsoft.WindowsAppSDK.Foundation" version="[2.1.0, 3.0.0)" /></dependencies></metadata></package>`,
      compress: true,
    },
  ])
  const foundationNupkg = buildZipArchive([
    {
      name: `runtimes/win-${arch}/native/${BOOTSTRAP_DLL_FILENAME}`,
      data: dllBytes,
      compress: true,
    },
  ])

  const urls = []
  const fakeFetch = async (url) => {
    urls.push(url)
    const buf = url.includes('foundation') ? foundationNupkg : metaNupkg
    return {
      ok: true,
      status: 200,
      async arrayBuffer() {
        return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
      },
    }
  }

  const resolved = await resolveWindowsAppSdkBootstrap({
    packageId: 'Microsoft.WindowsAppSDK',
    packageVersion: '2.2.0',
    cacheDirectory: cacheDir,
    fetch: fakeFetch,
  })

  assert.equal(resolved.source, 'downloaded')
  assert.equal(resolved.packageId, 'Microsoft.WindowsAppSDK.Foundation')
  assert.equal(resolved.packageVersion, '2.1.0')
  assert.equal(urls.length, 2)
  assert.deepEqual(fs.readFileSync(resolved.dllPath), dllBytes)
})

test('defineWinUIHost auto-resolves Bootstrap.dll from shared cache and formats missing Windows App Runtime errors', async (t) => {
  const directory = makeTempDir(t, 'dynwinrt-host-cache-')
  const cacheDir = makeTempDir(t, 'dynwinrt-host-shared-cache-')
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const dllBytes = Buffer.from('MZ-host-cached-bootstrap')
  const nupkg = buildZipArchive([
    {
      name: `runtimes/win-${arch}/native/${BOOTSTRAP_DLL_FILENAME}`,
      data: dllBytes,
      compress: true,
    },
  ])

  const entered = []
  const host = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(__dirname, 'fixtures', 'host-stateless-worker.js'),
    runtime: {
      WinAppSdkInitializeOptions: { OnPackageIdentityNoop: 16 },
      enterWinappsdk(opts) {
        entered.push(opts)
        return { disposed: false, shutdown() { this.disposed = true } }
      },
    },
    bootstrap: {
      cacheDirectory: cacheDir,
      fetch: async () => ({
        ok: true,
        status: 200,
        async arrayBuffer() {
          return nupkg.buffer.slice(
            nupkg.byteOffset,
            nupkg.byteOffset + nupkg.byteLength,
          )
        },
      }),
    },
    logger: { log() {}, warn() {}, error() {} },
  })

  assert.equal(await host.run(), 0)
  assert.equal(entered.length, 1)
  assert.equal(
    entered[0].bootstrapDllPath,
    getCachedBootstrapDllPath({ cacheDirectory: cacheDir }),
  )

  // Missing runtime HRESULT is translated into actionable install guidance.
  const failingHost = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(__dirname, 'fixtures', 'host-stateless-worker.js'),
    runtime: {
      enterWinappsdk() {
        const err = new Error('MddBootstrapInitialize2 failed (0x80040010)')
        err.hresult = '0x80040010'
        throw err
      },
    },
    bootstrap: {
      cacheDirectory: cacheDir,
      autoDownload: false,
    },
    logger: { log() {}, warn() {}, error() {} },
  })

  await assert.rejects(
    () => failingHost.run(),
    (error) => {
      assert.match(error.message, /Windows App Runtime 2\.2/)
      assert.match(error.message, /winget install --id Microsoft\.WindowsAppRuntime\.2\.2/)
      assert.match(error.message, /npx dynwinrt-jsx doctor/)
      return true
    },
  )

  assert.equal(
    isMissingWindowsAppRuntimeError(new Error('0x80040010')),
    true,
  )
  assert.equal(
    isMissingWindowsAppRuntimeError(new Error('unrelated syntax failure')),
    false,
  )
  const passthrough = new Error('custom non-runtime error')
  assert.equal(
    formatWindowsAppSdkBootstrapError(passthrough, {
      major: 2,
      minor: 2,
      arch: 'x64',
      dllPath: 'C:\\x.dll',
    }),
    passthrough,
  )
})

test('CLI setup and doctor commands parse flags, warm cache, and report status cleanly', async (t) => {
  const cacheDir = makeTempDir(t, 'dynwinrt-cli-cache-')
  const emptyProject = makeTempDir(t, 'dynwinrt-cli-proj-')
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const dllBytes = Buffer.from('MZ-cli-setup-dll')
  const nupkg = buildZipArchive([
    {
      name: `runtimes/win-${arch}/native/${BOOTSTRAP_DLL_FILENAME}`,
      data: dllBytes,
      compress: false,
    },
  ])

  const parsedSetup = parseArguments([
    'setup',
    '--major',
    '2',
    '--minor',
    '2',
    '--cache-dir',
    cacheDir,
  ])
  assert.equal(parsedSetup.command, 'setup')
  assert.equal(parsedSetup.major, 2)
  assert.equal(parsedSetup.minor, 2)

  const parsedDoctor = parseArguments([
    'doctor',
    emptyProject,
    '--cache-dir',
    cacheDir,
  ])
  assert.equal(parsedDoctor.command, 'doctor')
  assert.equal(parsedDoctor.directory, emptyProject)

  // Before setup, doctor reports bootstrap-dll missing.
  const beforeReport = runDoctorCommand({
    directory: emptyProject,
    cacheDirectory: cacheDir,
    probeRuntimes: () => ({ supported: true, packages: ['Microsoft.WindowsAppRuntime.2.2_x64'], matched: true }),
  })
  assert.equal(beforeReport.ok, false)
  assert.equal(
    beforeReport.checks.find((c) => c.name === 'bootstrap-dll').ok,
    false,
  )

  // After setup, cache exists and doctor passes.
  const setupResult = await runSetupCommand({
    cacheDirectory: cacheDir,
    logger: { log() {} },
    fetch: async () => ({
      ok: true,
      status: 200,
      async arrayBuffer() {
        return nupkg.buffer.slice(
          nupkg.byteOffset,
          nupkg.byteOffset + nupkg.byteLength,
        )
      },
    }),
  })
  assert.equal(setupResult.source, 'downloaded')
  assert.ok(findCachedWindowsAppSdkBootstrap({ cacheDirectory: cacheDir }))

  const afterReport = runDoctorCommand({
    directory: emptyProject,
    cacheDirectory: cacheDir,
    probeRuntimes: () => ({ supported: true, packages: ['Microsoft.WindowsAppRuntime.2.2_x64'], matched: true }),
  })
  assert.equal(afterReport.ok, true)
})

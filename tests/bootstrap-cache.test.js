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
  ejectBindings,
  matchesWindowsAppRuntimePackageName,
  parseArguments,
  runDoctorCommand,
  runSetupCommand,
} = require('../bin/create.js')

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let c = i
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(bytes) {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

/**
 * Build a valid minimal ZIP/nupkg buffer in memory supporting Stored (0) and Deflate (8).
 */
function buildZipArchive(entries, archiveComment = '') {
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
    const entryCrc = entry.crcOverride ?? crc32(rawData)

    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0)
    localHeader.writeUInt16LE(20, 4)
    localHeader.writeUInt16LE(0, 6)
    localHeader.writeUInt16LE(method, 8)
    localHeader.writeUInt32LE(entryCrc, 14)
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
    centralHeader.writeUInt32LE(entryCrc, 16)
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
  const commentBytes = Buffer.isBuffer(archiveComment)
    ? archiveComment
    : Buffer.from(archiveComment, 'utf8')
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralDir.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(commentBytes.length, 20)

  return Buffer.concat([...localParts, centralDir, eocd, commentBytes])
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
    /microsoft\.windowsappsdk\.foundation\/2\.7\.2\/microsoft\.windowsappsdk\.foundation\.2\.7\.2\.nupkg$/,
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
      assert.match(error.message, /Windows App Runtime 2\.7/)
      assert.match(error.message, /winget install --id Microsoft\.WindowsAppRuntime\.2 -e/)
      assert.match(error.message, /npx dynwinrt-jsx doctor/)
      return true
    },
  )

  assert.equal(
    isMissingWindowsAppRuntimeError(new Error('0x80040010')),
    true,
  )
  // DLL load/access errors echoing the DLL filename must NOT be misclassified as missing runtime.
  assert.equal(
    isMissingWindowsAppRuntimeError(
      new Error('Cannot resolve Bootstrap DLL C:\\cache\\Microsoft.WindowsAppRuntime.Bootstrap.dll: Access is denied'),
    ),
    false,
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
    probeRuntimes: () => ({ supported: true, packages: ['Microsoft.WindowsAppRuntime.2_2.7.2.0_x64__8wekyb3d8bbwe'], matched: true }),
  })
  assert.equal(afterReport.ok, true)
})

test('ZIP extractor validates CRC-32 and EOCD comment signatures', () => {
  const payload = Buffer.from('MZ-crc-checked-bytes')
  const badCrcArchive = buildZipArchive([
    {
      name: `runtimes/win-x64/native/${BOOTSTRAP_DLL_FILENAME}`,
      data: payload,
      compress: true,
      crcOverride: 0xdeadbeef,
    },
  ])
  assert.throws(
    () => extractBootstrapDllFromNupkg(badCrcArchive, 'x64'),
    /CRC-32 mismatch/,
  )

  // Archive comment containing a fake PK\x05\x06 signature must still resolve the real EOCD.
  const commentWithSignature = Buffer.from([
    0x50, 0x4b, 0x05, 0x06, 0x00, 0x00, 0x00, 0x00, 0x99, 0x99,
  ])
  const archiveWithTrickyComment = buildZipArchive(
    [
      {
        name: `runtimes/win-x64/native/${BOOTSTRAP_DLL_FILENAME}`,
        data: payload,
        compress: false,
      },
    ],
    commentWithSignature,
  )
  const extracted = extractBootstrapDllFromNupkg(archiveWithTrickyComment, 'x64')
  assert.ok(extracted)
  assert.deepEqual(Buffer.from(extracted.bytes), payload)
})

test('defineWinUIHost dispose() during async bootstrap prevents orphaned Worker and WinAppSDK lease', async (t) => {
  const directory = makeTempDir(t, 'dynwinrt-host-race-')
  const cacheDir = makeTempDir(t, 'dynwinrt-host-race-cache-')
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const nupkg = buildZipArchive([
    {
      name: `runtimes/win-${arch}/native/${BOOTSTRAP_DLL_FILENAME}`,
      data: Buffer.from('MZ-race-test'),
      compress: false,
    },
  ])

  let releaseFetch
  const fetchStarted = new Promise((resolve) => {
    releaseFetch = resolve
  })
  let resolveDownload
  const downloadGate = new Promise((resolve) => {
    resolveDownload = resolve
  })

  let enteredCount = 0
  let workerCreatedCount = 0
  const host = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(__dirname, 'fixtures', 'host-stateless-worker.js'),
    runtime: {
      enterWinappsdk() {
        enteredCount += 1
        return { disposed: false, shutdown() { this.disposed = true } }
      },
    },
    bootstrap: {
      cacheDirectory: cacheDir,
      fetch: async () => {
        releaseFetch()
        await downloadGate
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
      },
    },
    onWorkerCreated() {
      workerCreatedCount += 1
    },
    logger: { log() {}, warn() {}, error() {} },
  })

  const runPromise = host.run()
  await fetchStarted
  const disposePromise = host.dispose()
  resolveDownload()
  const [exitCode] = await Promise.all([runPromise, disposePromise])

  assert.equal(exitCode, 1)
  assert.equal(host.disposed, true)
  assert.equal(host.worker, null)
  assert.equal(enteredCount, 0)
  assert.equal(workerCreatedCount, 0)
})

test('defineWinUIHost skips external global bootstrap cache when packaged', async (t) => {
  const directory = makeTempDir(t, 'dynwinrt-host-pkg-')
  const cacheDir = makeTempDir(t, 'dynwinrt-host-pkg-cache-')
  const cachedPath = getCachedBootstrapDllPath({ cacheDirectory: cacheDir })
  fs.mkdirSync(path.dirname(cachedPath), { recursive: true })
  fs.writeFileSync(cachedPath, 'external-unpackaged-dll')

  const previousPackaged = process.env.DYNWINRT_JSX_PACKAGED
  process.env.DYNWINRT_JSX_PACKAGED = '1'
  t.after(() => {
    if (previousPackaged === undefined) {
      delete process.env.DYNWINRT_JSX_PACKAGED
    } else {
      process.env.DYNWINRT_JSX_PACKAGED = previousPackaged
    }
  })

  let entered = 0
  let fetched = 0
  const host = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(__dirname, 'fixtures', 'host-stateless-worker.js'),
    runtime: {
      enterWinappsdk() {
        entered += 1
        return { disposed: false, shutdown() {} }
      },
    },
    bootstrap: {
      cacheDirectory: cacheDir,
      expectedSha256: '0'.repeat(64),
      fetch: async () => {
        fetched += 1
        throw new Error('packaged app must not download')
      },
    },
    logger: { log() {}, warn() {}, error() {} },
  })

  assert.equal(await host.run(), 0)
  assert.equal(entered, 0)
  assert.equal(fetched, 0)
})

test('defineWinUIHost skips bootstrap automatically when runtime.hasPackageIdentity() is true unless skipWhenPackaged is false', async (t) => {
  const directory = makeTempDir(t, 'dynwinrt-host-identity-')
  const cacheDir = makeTempDir(t, 'dynwinrt-host-identity-cache-')
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const localDll = path.join(directory, '.winapp', 'bin', arch, BOOTSTRAP_DLL_FILENAME)
  fs.mkdirSync(path.dirname(localDll), { recursive: true })
  fs.writeFileSync(localDll, 'MZ-local-bootstrap')

  const previousPackaged = process.env.DYNWINRT_JSX_PACKAGED
  delete process.env.DYNWINRT_JSX_PACKAGED
  t.after(() => {
    if (previousPackaged === undefined) {
      delete process.env.DYNWINRT_JSX_PACKAGED
    } else {
      process.env.DYNWINRT_JSX_PACKAGED = previousPackaged
    }
  })

  let identityCalls = 0
  let discoveryCalls = 0
  let entered = 0
  let fetched = 0
  const packagedHost = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(__dirname, 'fixtures', 'host-stateless-worker.js'),
    runtime: {
      hasPackageIdentity() {
        identityCalls += 1
        return true
      },
      findWinappsdkBootstrapDll() {
        discoveryCalls += 1
        return localDll
      },
      enterWinappsdk() {
        entered += 1
        return { disposed: false, shutdown() {} }
      },
    },
    bootstrap: {
      cacheDirectory: cacheDir,
      fetch: async () => {
        fetched += 1
        throw new Error('packaged identity process must not download')
      },
    },
    logger: { log() {}, warn() {}, error() {} },
  })

  assert.equal(await packagedHost.run(), 0)
  assert.equal(identityCalls, 1)
  assert.equal(discoveryCalls, 0)
  assert.equal(entered, 0)
  assert.equal(fetched, 0)

  // Explicit skipWhenPackaged: false still opts into bootstrap even with package identity.
  let forcedEntered = 0
  const forcedHost = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(__dirname, 'fixtures', 'host-stateless-worker.js'),
    runtime: {
      hasPackageIdentity() {
        return true
      },
      enterWinappsdk() {
        forcedEntered += 1
        return { disposed: false, shutdown() {} }
      },
    },
    bootstrap: {
      cacheDirectory: cacheDir,
      skipWhenPackaged: false,
    },
    logger: { log() {}, warn() {}, error() {} },
  })

  assert.equal(await forcedHost.run(), 0)
  assert.equal(forcedEntered, 1)

  // Throwing hasPackageIdentity() probe logs a warning and falls back to bootstrap.
  let fallbackEntered = 0
  const warnings = []
  const fallbackHost = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(__dirname, 'fixtures', 'host-stateless-worker.js'),
    runtime: {
      hasPackageIdentity() {
        throw new Error('simulated AppModel error')
      },
      enterWinappsdk() {
        fallbackEntered += 1
        return { disposed: false, shutdown() {} }
      },
    },
    bootstrap: {
      cacheDirectory: cacheDir,
    },
    logger: {
      log() {},
      warn(message) {
        warnings.push(message)
      },
      error() {},
    },
  })

  assert.equal(await fallbackHost.run(), 0)
  assert.equal(fallbackEntered, 1)
  assert.equal(warnings.length, 1)
})

test('matchesWindowsAppRuntimePackageName handles WinAppSDK 2.x unified family, 1.x family, and arch filtering', () => {
  assert.equal(
    matchesWindowsAppRuntimePackageName(
      'Microsoft.WindowsAppRuntime.2_2.7.2.0_x64__8wekyb3d8bbwe',
      2,
      2,
      'x64',
    ),
    true,
  )
  assert.equal(
    matchesWindowsAppRuntimePackageName(
      'Microsoft.WindowsAppRuntime.2_2.1.0.0_x64__8wekyb3d8bbwe',
      2,
      2,
      'x64',
    ),
    false,
  )
  assert.equal(
    matchesWindowsAppRuntimePackageName(
      'Microsoft.WindowsAppRuntime.2_2.7.2.0_x86__8wekyb3d8bbwe',
      2,
      2,
      'x64',
    ),
    false,
  )
  assert.equal(
    matchesWindowsAppRuntimePackageName(
      'Microsoft.WindowsAppRuntime.1.8_8000.500.1.0_arm64__8wekyb3d8bbwe',
      1,
      8,
      'arm64',
    ),
    true,
  )
})

test('ejectBindings handles Prettier-formatted main.js with semicolons and trailing commas', (t) => {
  const dir = makeTempDir(t, 'dynwinrt-eject-fmt-')
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({
      name: 'fmt-app',
      dependencies: {
        '@microsoft/dynwinrt': '0.1.0-preview.28',
        'dynwinrt-jsx': '1.0.0',
        'dynwinrt-jsx-winui': '1.0.0',
      },
      devDependencies: { typescript: '5.9.2' },
      imports: { '#winapp/bindings': 'dynwinrt-jsx-winui' },
      scripts: { setup: 'dynwinrt-jsx setup', 'eject-bindings': 'dynwinrt-jsx eject-bindings' },
    }),
  )
  fs.writeFileSync(
    path.join(dir, 'main.js'),
    [
      "const { defineWinUIHost } = require('dynwinrt-jsx/host');",
      "const { winAppSdk, } = require(\"dynwinrt-jsx-winui/metadata\");  ",
      'const host = defineWinUIHost({',
      '  rootDirectory: __dirname,',
      '  bootstrap: winAppSdk  ',
      '});',
      '',
    ].join('\n'),
  )
  ejectBindings(dir, { template: 'minimal' })
  const updatedMain = fs.readFileSync(path.join(dir, 'main.js'), 'utf8')
  assert.doesNotMatch(updatedMain, /dynwinrt-jsx-winui/)
  assert.doesNotMatch(updatedMain, /bootstrap:\s*winAppSdk/)
})

test('defineWinUIHost uses runtime.findWinappsdkBootstrapDll before downloading and respects packaged isolation', async (t) => {
  const directory = makeTempDir(t, 'dynwinrt-host-rt-discover-')
  const cacheDir = makeTempDir(t, 'dynwinrt-host-rt-cache-')
  const discoveredDll = path.join(directory, 'external-winapp', BOOTSTRAP_DLL_FILENAME)
  fs.mkdirSync(path.dirname(discoveredDll), { recursive: true })
  fs.writeFileSync(discoveredDll, 'MZ-discovered-by-dynwinrt')

  const discoveryCalls = []
  let enteredOptions = null
  let fetchCalls = 0
  const host = defineWinUIHost({
    rootDirectory: directory,
    workerPath: path.join(__dirname, 'fixtures', 'host-stateless-worker.js'),
    runtime: {
      findWinappsdkBootstrapDll(options) {
        discoveryCalls.push(options)
        return discoveredDll
      },
      enterWinappsdk(options) {
        enteredOptions = options
        return { disposed: false, shutdown() { this.disposed = true } }
      },
    },
    bootstrap: {
      major: 2,
      minor: 3,
      cacheDirectory: cacheDir,
      fetch: async () => {
        fetchCalls += 1
        throw new Error('must not download when runtime discovery finds Bootstrap.dll')
      },
    },
    logger: { log() {}, warn() {}, error() {} },
  })

  assert.equal(await host.run(), 0)
  assert.equal(fetchCalls, 0)
  assert.equal(discoveryCalls.length, 1)
  assert.equal(discoveryCalls[0].major, 2)
  assert.equal(discoveryCalls[0].minor, 3)
  assert.deepEqual(discoveryCalls[0].searchRoots, [directory])
  assert.equal(enteredOptions.bootstrapDllPath, discoveredDll)

  // Verify findCachedWindowsAppSdkBootstrap skips runtime discovery when includeGlobalCache is false.
  let skippedCalls = 0
  const packagedHit = findCachedWindowsAppSdkBootstrap({
    rootDirectory: directory,
    cacheDirectory: cacheDir,
    includeGlobalCache: false,
    findRuntimeBootstrapDll() {
      skippedCalls += 1
      return discoveredDll
    },
  })
  assert.equal(packagedHit, null)
  assert.equal(skippedCalls, 0)

  // SHA-256 mismatch or error from ambient runtime discovery must fall back to Tier 4 download.
  const pinnedPayload = Buffer.from('MZ-pinned-tier4')
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const pinnedNupkg = buildZipArchive([
    {
      name: `runtimes/win-${arch}/native/${BOOTSTRAP_DLL_FILENAME}`,
      data: pinnedPayload,
      compress: false,
    },
  ])
  const pinnedHash = crypto.createHash('sha256').update(pinnedPayload).digest('hex')
  const tier4CacheDir = makeTempDir(t, 'dynwinrt-host-rt-tier4-')
  let fallbackFetches = 0
  const fallbackResult = await resolveWindowsAppSdkBootstrap({
    rootDirectory: directory,
    cacheDirectory: tier4CacheDir,
    expectedSha256: pinnedHash,
    logger: { log() {}, warn() {} },
    findRuntimeBootstrapDll() {
      return discoveredDll
    },
    fetch: async () => {
      fallbackFetches += 1
      return {
        ok: true,
        status: 200,
        async arrayBuffer() {
          return pinnedNupkg.buffer.slice(
            pinnedNupkg.byteOffset,
            pinnedNupkg.byteOffset + pinnedNupkg.byteLength,
          )
        },
      }
    },
  })
  assert.equal(fallbackResult.source, 'downloaded')
  assert.equal(fallbackFetches, 1)

  const throwCacheDir = makeTempDir(t, 'dynwinrt-host-rt-throw-')
  const recovered = await resolveWindowsAppSdkBootstrap({
    rootDirectory: directory,
    cacheDirectory: throwCacheDir,
    logger: { log() {}, warn() {} },
    findRuntimeBootstrapDll() {
      throw new Error('simulated EIO during scan')
    },
    fetch: async () => ({
      ok: true,
      status: 200,
      async arrayBuffer() {
        return pinnedNupkg.buffer.slice(
          pinnedNupkg.byteOffset,
          pinnedNupkg.byteOffset + pinnedNupkg.byteLength,
        )
      },
    }),
  })
  assert.equal(recovered.source, 'downloaded')
})

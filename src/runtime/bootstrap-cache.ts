export type WinAppSdkBootstrapArch = 'x64' | 'arm64'

export type WinAppSdkBootstrapSource =
  | 'explicit'
  | 'env'
  | 'local'
  | 'cache'
  | 'runtime'
  | 'downloaded'

export interface WinAppSdkBootstrapResponse {
  readonly ok: boolean
  readonly status: number
  readonly statusText?: string
  arrayBuffer(): Promise<ArrayBuffer>
}

export type WinAppSdkBootstrapFetch = (
  url: string,
) => Promise<WinAppSdkBootstrapResponse>

export interface WinAppSdkBootstrapLogger {
  log(message: string): void
  warn?(message: string): void
}

export interface WinAppSdkBootstrapResolutionOptions {
  readonly rootDirectory?: string
  readonly dllPath?: string
  readonly major?: number
  readonly minor?: number
  readonly packageId?: string
  readonly packageVersion?: string
  readonly cacheDirectory?: string
  readonly nugetFeedUrl?: string
  readonly expectedSha256?: string
  readonly autoDownload?: boolean
  readonly includeGlobalCache?: boolean
  readonly arch?: string
  readonly fetch?: WinAppSdkBootstrapFetch
  readonly logger?: WinAppSdkBootstrapLogger
  readonly findRuntimeBootstrapDll?: (options: {
    readonly major: number
    readonly minor: number
    readonly arch: WinAppSdkBootstrapArch
    readonly searchRoots?: readonly string[]
  }) => string | null
}

export interface ResolvedWinAppSdkBootstrap {
  readonly dllPath: string
  readonly source: WinAppSdkBootstrapSource
  readonly arch: WinAppSdkBootstrapArch
  readonly major: number
  readonly minor: number
  readonly packageId: string
  readonly packageVersion: string
  readonly sha256?: string
}

export interface WinAppSdkBootstrapMetadata {
  readonly packageId: string
  readonly packageVersion: string
  readonly major: number
  readonly minor: number
  readonly arch: WinAppSdkBootstrapArch
  readonly sha256: string
  readonly sourceUrl: string
  readonly cachedAt: string
}

export const DEFAULT_WINAPPSDK_MAJOR = 2
export const DEFAULT_WINAPPSDK_MINOR = 2
export const DEFAULT_WINAPPSDK_BOOTSTRAP_PACKAGE =
  'Microsoft.WindowsAppSDK.Foundation'
export const DEFAULT_WINAPPSDK_BOOTSTRAP_VERSION = '2.1.0'
export const DEFAULT_NUGET_FLAT_CONTAINER_URL =
  'https://api.nuget.org/v3-flatcontainer'
export const BOOTSTRAP_DLL_FILENAME =
  'Microsoft.WindowsAppRuntime.Bootstrap.dll'

interface NodeFs {
  existsSync(path: string): boolean
  mkdirSync(
    path: string,
    options?: { readonly recursive?: boolean },
  ): void
  readFileSync(path: string): Uint8Array
  readFileSync(path: string, encoding: 'utf8'): string
  writeFileSync(path: string, data: Uint8Array | string): void
  renameSync(oldPath: string, newPath: string): void
  rmSync(
    path: string,
    options?: { readonly force?: boolean },
  ): void
  statSync(path: string): {
    readonly size: number
    isFile(): boolean
  }
}

interface NodeOs {
  homedir(): string
}

interface NodePath {
  dirname(path: string): string
  join(...parts: string[]): string
}

interface NodeCrypto {
  createHash(algorithm: string): {
    update(data: Uint8Array): { digest(encoding: 'hex'): string }
  }
  randomBytes(size: number): { toString(encoding: 'hex'): string }
}

interface NodeZlib {
  inflateRawSync(buffer: Uint8Array): Uint8Array
}

interface NodeProcessLike {
  readonly arch: string
  readonly pid: number
  readonly env: Record<string, string | undefined>
}

declare const process: NodeProcessLike
declare function require(id: string): unknown

function loadNodeModules(): {
  readonly fs: NodeFs
  readonly os: NodeOs
  readonly path: NodePath
  readonly crypto: NodeCrypto
  readonly zlib: NodeZlib
} {
  return {
    fs: require('node:fs') as NodeFs,
    os: require('node:os') as NodeOs,
    path: require('node:path') as NodePath,
    crypto: require('node:crypto') as NodeCrypto,
    zlib: require('node:zlib') as NodeZlib,
  }
}

export function normalizeBootstrapArchitecture(
  architecture: string = process.arch,
): WinAppSdkBootstrapArch {
  if (architecture === 'x64' || architecture === 'arm64') {
    return architecture
  }
  throw new Error(
    `Unsupported Node.js architecture for Windows App SDK bootstrap: ${architecture}. Expected x64 or arm64.`,
  )
}

export function getDefaultBootstrapCacheDirectory(): string {
  const { os, path } = loadNodeModules()
  const override = process.env.DYNWINRT_JSX_BOOTSTRAP_CACHE_DIR
  if (typeof override === 'string' && override.trim().length > 0) {
    return override.trim()
  }
  const base = process.env.LOCALAPPDATA ?? os.homedir()
  return path.join(base, 'dynwinrt-jsx', 'bootstrap')
}

function sanitizeSegment(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9._-]+/g, '-')
}

export function getCachedBootstrapDllPath(
  options: {
    readonly major?: number
    readonly minor?: number
    readonly packageId?: string
    readonly packageVersion?: string
    readonly cacheDirectory?: string
    readonly arch?: string
  } = {},
): string {
  const { path } = loadNodeModules()
  const major = options.major ?? DEFAULT_WINAPPSDK_MAJOR
  const minor = options.minor ?? DEFAULT_WINAPPSDK_MINOR
  const packageId =
    options.packageId ?? DEFAULT_WINAPPSDK_BOOTSTRAP_PACKAGE
  const packageVersion =
    options.packageVersion ?? DEFAULT_WINAPPSDK_BOOTSTRAP_VERSION
  const arch = normalizeBootstrapArchitecture(options.arch)
  const cacheRoot =
    options.cacheDirectory ?? getDefaultBootstrapCacheDirectory()
  return path.join(
    cacheRoot,
    `${major}.${minor}`,
    `${sanitizeSegment(packageId)}-${sanitizeSegment(packageVersion)}`,
    arch,
    BOOTSTRAP_DLL_FILENAME,
  )
}

function computeSha256Hex(data: Uint8Array): string {
  const { crypto } = loadNodeModules()
  return crypto.createHash('sha256').update(data).digest('hex')
}

function verifyExpectedSha256(
  actualHex: string,
  expectedHex: string | undefined,
  label: string,
): void {
  if (!expectedHex) {
    return
  }
  const normalizedExpected = expectedHex.trim().toLowerCase()
  if (actualHex.toLowerCase() !== normalizedExpected) {
    throw new Error(
      `SHA-256 mismatch for ${label}: expected ${normalizedExpected}, got ${actualHex.toLowerCase()}.`,
    )
  }
}

interface ZipCentralDirectoryEntry {
  readonly fileName: string
  readonly compressionMethod: number
  readonly crc32: number
  readonly compressedSize: number
  readonly uncompressedSize: number
  readonly localHeaderOffset: number
}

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

function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.byteLength; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset]! | (bytes[offset + 1]! << 8)
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset]! |
      (bytes[offset + 1]! << 8) |
      (bytes[offset + 2]! << 16) |
      (bytes[offset + 3]! << 24)) >>>
    0
  )
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes)
}

function listZipEntries(
  zipBytes: Uint8Array,
): ZipCentralDirectoryEntry[] {
  const minEocdSize = 22
  if (zipBytes.byteLength < minEocdSize) {
    throw new Error('Archive is too small to be a valid ZIP/nupkg.')
  }
  const maxCommentLength = 65_535
  const searchStart = Math.max(
    0,
    zipBytes.byteLength - minEocdSize - maxCommentLength,
  )
  let eocdOffset = -1
  for (
    let offset = zipBytes.byteLength - minEocdSize;
    offset >= searchStart;
    offset -= 1
  ) {
    if (readUint32LE(zipBytes, offset) === 0x06054b50) {
      const commentLength = readUint16LE(zipBytes, offset + 20)
      if (offset + minEocdSize + commentLength === zipBytes.byteLength) {
        eocdOffset = offset
        break
      }
    }
  }
  if (eocdOffset < 0) {
    throw new Error(
      'Invalid NuGet package archive: missing ZIP end-of-central-directory record.',
    )
  }

  const totalEntries = readUint16LE(zipBytes, eocdOffset + 10)
  const centralDirSize = readUint32LE(zipBytes, eocdOffset + 12)
  const centralDirOffset = readUint32LE(zipBytes, eocdOffset + 16)
  if (
    centralDirOffset + centralDirSize > zipBytes.byteLength
  ) {
    throw new Error(
      'Invalid NuGet package archive: central directory exceeds archive bounds.',
    )
  }

  const entries: ZipCentralDirectoryEntry[] = []
  let cursor = centralDirOffset
  for (let index = 0; index < totalEntries; index += 1) {
    if (
      cursor + 46 > zipBytes.byteLength ||
      readUint32LE(zipBytes, cursor) !== 0x02014b50
    ) {
      throw new Error(
        'Invalid NuGet package archive: corrupt ZIP central directory entry.',
      )
    }
    const compressionMethod = readUint16LE(zipBytes, cursor + 10)
    const crc32 = readUint32LE(zipBytes, cursor + 16)
    const compressedSize = readUint32LE(zipBytes, cursor + 20)
    const uncompressedSize = readUint32LE(zipBytes, cursor + 24)
    const fileNameLength = readUint16LE(zipBytes, cursor + 28)
    const extraLength = readUint16LE(zipBytes, cursor + 30)
    const commentLength = readUint16LE(zipBytes, cursor + 32)
    const localHeaderOffset = readUint32LE(zipBytes, cursor + 42)
    const nameStart = cursor + 46
    const nameEnd = nameStart + fileNameLength
    if (nameEnd > zipBytes.byteLength) {
      throw new Error(
        'Invalid NuGet package archive: truncated entry filename.',
      )
    }
    const fileName = decodeUtf8(
      zipBytes.subarray(nameStart, nameEnd),
    ).replaceAll('\\', '/')
    entries.push({
      fileName,
      compressionMethod,
      crc32,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    })
    cursor = nameEnd + extraLength + commentLength
  }
  return entries
}

function readZipEntryData(
  zipBytes: Uint8Array,
  entry: ZipCentralDirectoryEntry,
): Uint8Array {
  const offset = entry.localHeaderOffset
  if (
    offset + 30 > zipBytes.byteLength ||
    readUint32LE(zipBytes, offset) !== 0x04034b50
  ) {
    throw new Error(
      `Invalid NuGet package archive: corrupt local file header for "${entry.fileName}".`,
    )
  }
  const fileNameLength = readUint16LE(zipBytes, offset + 26)
  const extraLength = readUint16LE(zipBytes, offset + 28)
  const dataStart = offset + 30 + fileNameLength + extraLength
  const dataEnd = dataStart + entry.compressedSize
  if (dataEnd > zipBytes.byteLength) {
    throw new Error(
      `Invalid NuGet package archive: truncated payload for "${entry.fileName}".`,
    )
  }
  const compressed = zipBytes.subarray(dataStart, dataEnd)
  let output: Uint8Array
  if (entry.compressionMethod === 0) {
    if (entry.compressedSize !== entry.uncompressedSize) {
      throw new Error(
        `Invalid NuGet package archive: stored size mismatch for "${entry.fileName}".`,
      )
    }
    output = new Uint8Array(compressed)
  }
  else if (entry.compressionMethod === 8) {
    const { zlib } = loadNodeModules()
    output = zlib.inflateRawSync(compressed)
    if (output.byteLength !== entry.uncompressedSize) {
      throw new Error(
        `Invalid NuGet package archive: decompressed size mismatch for "${entry.fileName}".`,
      )
    }
  }
  else {
    throw new Error(
      `Unsupported ZIP compression method ${entry.compressionMethod} for "${entry.fileName}".`,
    )
  }

  const actualCrc32 = computeCrc32(output)
  if (actualCrc32 !== entry.crc32) {
    throw new Error(
      `Invalid NuGet package archive: CRC-32 mismatch for "${entry.fileName}" (expected 0x${entry.crc32.toString(16)}, got 0x${actualCrc32.toString(16)}).`,
    )
  }
  return output
}

export function extractBootstrapDllFromNupkg(
  nupkgBytes: Uint8Array,
  arch: WinAppSdkBootstrapArch,
): {
  readonly entryName: string
  readonly bytes: Uint8Array
} | null {
  const entries = listZipEntries(nupkgBytes)
  const targetNames = new Set([
    `runtimes/win-${arch}/native/${BOOTSTRAP_DLL_FILENAME.toLowerCase()}`,
    `runtimes/win10-${arch}/native/${BOOTSTRAP_DLL_FILENAME.toLowerCase()}`,
  ])
  const match =
    entries.find((entry) =>
      targetNames.has(entry.fileName.toLowerCase()),
    ) ??
    entries.find((entry) => {
      const lower = entry.fileName.toLowerCase()
      return (
        lower.endsWith(`/${BOOTSTRAP_DLL_FILENAME.toLowerCase()}`) &&
        (lower.includes(`win-${arch}/`) ||
          lower.includes(`win10-${arch}/`) ||
          lower.includes(`/${arch}/`))
      )
    })
  if (!match) {
    return null
  }
  return {
    entryName: match.fileName,
    bytes: readZipEntryData(nupkgBytes, match),
  }
}

function findFoundationDependencyFromNupkg(
  nupkgBytes: Uint8Array,
): {
  readonly packageId: string
  readonly packageVersion: string
} | null {
  const entries = listZipEntries(nupkgBytes)
  const nuspecEntry = entries.find((entry) =>
    entry.fileName.toLowerCase().endsWith('.nuspec'),
  )
  if (!nuspecEntry) {
    return null
  }
  const xml = decodeUtf8(readZipEntryData(nupkgBytes, nuspecEntry))
  const depPattern =
    /<dependency\b[^>]*\bid=["']Microsoft\.WindowsAppSDK\.Foundation["'][^>]*>/i
  const match = depPattern.exec(xml)
  if (!match) {
    return null
  }
  const versionMatch = /\bversion=["']([^"']+)["']/i.exec(match[0])
  if (!versionMatch?.[1]) {
    return null
  }
  // Normalize NuGet version range syntax such as "[2.1.0]", "[2.1.0, 3.0.0)", or "2.1.0".
  const rawRange = versionMatch[1].trim()
  const cleaned = rawRange
    .replace(/^[\[(]/, '')
    .split(',')[0]!
    .replace(/[\])]$/, '')
    .trim()
  if (!cleaned) {
    return null
  }
  return {
    packageId: 'Microsoft.WindowsAppSDK.Foundation',
    packageVersion: cleaned,
  }
}

function buildNupkgUrl(
  feedUrl: string,
  packageId: string,
  packageVersion: string,
): string {
  const base = feedUrl.replace(/\/+$/, '')
  const lowerId = packageId.toLowerCase()
  const lowerVersion = packageVersion.toLowerCase()
  return `${base}/${lowerId}/${lowerVersion}/${lowerId}.${lowerVersion}.nupkg`
}

function atomicWriteFile(targetPath: string, data: Uint8Array | string): void {
  const { fs, path, crypto } = loadNodeModules()
  const expectedBytes =
    typeof data === 'string'
      ? new TextEncoder().encode(data)
      : data
  const expectedHash = computeSha256Hex(expectedBytes)
  fs.mkdirSync(path.dirname(targetPath), { recursive: true })
  const tempPath = `${targetPath}.${process.pid}.${crypto
    .randomBytes(6)
    .toString('hex')}.tmp`
  try {
    fs.writeFileSync(tempPath, expectedBytes)
    try {
      fs.renameSync(tempPath, targetPath)
    }
    catch (error) {
      let concurrentMatch = false
      try {
        if (
          fs.existsSync(targetPath) &&
          fs.statSync(targetPath).isFile()
        ) {
          const existingHash = computeSha256Hex(
            fs.readFileSync(targetPath),
          )
          concurrentMatch = existingHash === expectedHash
        }
      }
      catch {
        concurrentMatch = false
      }
      if (concurrentMatch) {
        fs.rmSync(tempPath, { force: true })
        return
      }
      throw error
    }
  }
  catch (error) {
    fs.rmSync(tempPath, { force: true })
    throw error
  }
}

function resolveFetch(
  explicitFetch: WinAppSdkBootstrapFetch | undefined,
): WinAppSdkBootstrapFetch {
  if (explicitFetch) {
    return explicitFetch
  }
  const globalFetch = (
    globalThis as {
      readonly fetch?: WinAppSdkBootstrapFetch
    }
  ).fetch
  if (typeof globalFetch !== 'function') {
    throw new Error(
      'Global fetch() is unavailable; Node.js >= 20 is required to download Windows App SDK bootstrap packages.',
    )
  }
  return globalFetch
}

export function findCachedWindowsAppSdkBootstrap(
  options: WinAppSdkBootstrapResolutionOptions = {},
): ResolvedWinAppSdkBootstrap | null {
  const { fs, path } = loadNodeModules()
  const arch = normalizeBootstrapArchitecture(options.arch)
  const major = options.major ?? DEFAULT_WINAPPSDK_MAJOR
  const minor = options.minor ?? DEFAULT_WINAPPSDK_MINOR
  const packageId =
    options.packageId ?? DEFAULT_WINAPPSDK_BOOTSTRAP_PACKAGE
  const packageVersion =
    options.packageVersion ?? DEFAULT_WINAPPSDK_BOOTSTRAP_VERSION

  if (options.dllPath) {
    if (!fs.existsSync(options.dllPath)) {
      return null
    }
    return {
      dllPath: options.dllPath,
      source: 'explicit',
      arch,
      major,
      minor,
      packageId,
      packageVersion,
    }
  }

  const envDll = process.env.WINAPPSDK_BOOTSTRAP_DLL_PATH
  if (typeof envDll === 'string' && envDll.trim().length > 0) {
    if (!fs.existsSync(envDll)) {
      return null
    }
    return {
      dllPath: envDll,
      source: 'env',
      arch,
      major,
      minor,
      packageId,
      packageVersion,
    }
  }

  if (options.rootDirectory) {
    const localDll = path.join(
      options.rootDirectory,
      '.winapp',
      'bin',
      arch,
      BOOTSTRAP_DLL_FILENAME,
    )
    if (fs.existsSync(localDll)) {
      return {
        dllPath: localDll,
        source: 'local',
        arch,
        major,
        minor,
        packageId,
        packageVersion,
      }
    }
  }

  if (options.includeGlobalCache === false) {
    return null
  }

  const cachedDll = getCachedBootstrapDllPath({
    major,
    minor,
    packageId,
    packageVersion,
    cacheDirectory: options.cacheDirectory,
    arch,
  })
  if (
    fs.existsSync(cachedDll) &&
    fs.statSync(cachedDll).isFile() &&
    fs.statSync(cachedDll).size > 0
  ) {
    let sha256: string | undefined
    if (options.expectedSha256) {
      sha256 = computeSha256Hex(fs.readFileSync(cachedDll))
      verifyExpectedSha256(
        sha256,
        options.expectedSha256,
        cachedDll,
      )
    }
    return {
      dllPath: cachedDll,
      source: 'cache',
      arch,
      major,
      minor,
      packageId,
      packageVersion,
      ...(sha256 ? { sha256 } : {}),
    }
  }

  if (typeof options.findRuntimeBootstrapDll === 'function') {
    const trimmedRoot =
      typeof options.rootDirectory === 'string'
        ? options.rootDirectory.trim()
        : ''
    let discovered: string | null = null
    try {
      discovered = options.findRuntimeBootstrapDll({
        major,
        minor,
        arch,
        ...(trimmedRoot.length > 0
          ? { searchRoots: [trimmedRoot] }
          : {}),
      })
    }
    catch (error) {
      const reason =
        error instanceof Error ? error.message : String(error)
      options.logger?.warn?.(
        `Skipping runtime Bootstrap.dll discovery after error: ${reason}`,
      )
      discovered = null
    }
    if (
      typeof discovered === 'string' &&
      discovered.trim().length > 0 &&
      fs.existsSync(discovered) &&
      fs.statSync(discovered).isFile() &&
      fs.statSync(discovered).size > 0
    ) {
      let sha256: string | undefined
      if (options.expectedSha256) {
        sha256 = computeSha256Hex(fs.readFileSync(discovered))
        const normalizedExpected =
          options.expectedSha256.trim().toLowerCase()
        if (sha256.toLowerCase() !== normalizedExpected) {
          options.logger?.warn?.(
            `Skipping runtime-discovered Bootstrap.dll (${discovered}) because its SHA-256 did not match expectedSha256.`,
          )
          return null
        }
      }
      return {
        dllPath: discovered,
        source: 'runtime',
        arch,
        major,
        minor,
        packageId,
        packageVersion,
        ...(sha256 ? { sha256 } : {}),
      }
    }
  }

  return null
}

export async function resolveWindowsAppSdkBootstrap(
  options: WinAppSdkBootstrapResolutionOptions = {},
): Promise<ResolvedWinAppSdkBootstrap> {
  const { fs, path } = loadNodeModules()
  const arch = normalizeBootstrapArchitecture(options.arch)
  const major = options.major ?? DEFAULT_WINAPPSDK_MAJOR
  const minor = options.minor ?? DEFAULT_WINAPPSDK_MINOR
  const packageId =
    options.packageId ?? DEFAULT_WINAPPSDK_BOOTSTRAP_PACKAGE
  const packageVersion =
    options.packageVersion ?? DEFAULT_WINAPPSDK_BOOTSTRAP_VERSION

  // Tier 1: Explicit dllPath or WINAPPSDK_BOOTSTRAP_DLL_PATH must exist if set.
  if (options.dllPath) {
    if (!fs.existsSync(options.dllPath)) {
      throw new Error(
        `Windows App SDK bootstrap DLL was not found at configured dllPath: ${options.dllPath}.`,
      )
    }
    return {
      dllPath: options.dllPath,
      source: 'explicit',
      arch,
      major,
      minor,
      packageId,
      packageVersion,
    }
  }

  const envDll = process.env.WINAPPSDK_BOOTSTRAP_DLL_PATH
  if (typeof envDll === 'string' && envDll.trim().length > 0) {
    if (!fs.existsSync(envDll)) {
      throw new Error(
        `Windows App SDK bootstrap DLL specified by WINAPPSDK_BOOTSTRAP_DLL_PATH was not found: ${envDll}.`,
      )
    }
    return {
      dllPath: envDll,
      source: 'env',
      arch,
      major,
      minor,
      packageId,
      packageVersion,
    }
  }

  // Tier 2 (project-local .winapp/bin) and Tier 3 (global shared cache).
  const existing = findCachedWindowsAppSdkBootstrap({
    ...options,
    arch,
    major,
    minor,
    packageId,
    packageVersion,
  })
  if (existing) {
    return existing
  }

  const autoDownload =
    options.autoDownload ??
    process.env.DYNWINRT_JSX_BOOTSTRAP_AUTO_DOWNLOAD !== '0'
  const cachedDll = getCachedBootstrapDllPath({
    major,
    minor,
    packageId,
    packageVersion,
    cacheDirectory: options.cacheDirectory,
    arch,
  })
  if (!autoDownload) {
    throw new Error(
      `Windows App SDK bootstrap DLL (${BOOTSTRAP_DLL_FILENAME}) was not found locally or in cache (${cachedDll}). Run "npx dynwinrt-jsx setup" (or "npm run setup" for winapp projects), or set WINAPPSDK_BOOTSTRAP_DLL_PATH.`,
    )
  }

  // Tier 4: Download single NuGet package from official feed and extract only Bootstrap.dll.
  const feedUrl =
    options.nugetFeedUrl ??
    process.env.DYNWINRT_JSX_NUGET_FEED_URL ??
    DEFAULT_NUGET_FLAT_CONTAINER_URL
  const fetchFn = resolveFetch(options.fetch)

  const downloadNupkg = async (
    targetId: string,
    targetVersion: string,
  ): Promise<{ readonly url: string; readonly bytes: Uint8Array }> => {
    const url = buildNupkgUrl(feedUrl, targetId, targetVersion)
    options.logger?.log(
      `Downloading Windows App SDK bootstrap from ${targetId} ${targetVersion}...`,
    )
    const response = await fetchFn(url)
    if (!response.ok) {
      throw new Error(
        `Failed to download ${targetId} ${targetVersion} from ${url} (HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}).`,
      )
    }
    const arrayBuffer = await response.arrayBuffer()
    return {
      url,
      bytes: new Uint8Array(arrayBuffer),
    }
  }

  let effectivePackageId = packageId
  let effectivePackageVersion = packageVersion
  let downloaded = await downloadNupkg(
    effectivePackageId,
    effectivePackageVersion,
  )
  let extracted = extractBootstrapDllFromNupkg(
    downloaded.bytes,
    arch,
  )

  if (!extracted) {
    const foundationDep = findFoundationDependencyFromNupkg(
      downloaded.bytes,
    )
    if (
      foundationDep &&
      foundationDep.packageId.toLowerCase() !==
        effectivePackageId.toLowerCase()
    ) {
      effectivePackageId = foundationDep.packageId
      effectivePackageVersion = foundationDep.packageVersion
      downloaded = await downloadNupkg(
        effectivePackageId,
        effectivePackageVersion,
      )
      extracted = extractBootstrapDllFromNupkg(
        downloaded.bytes,
        arch,
      )
    }
  }

  if (!extracted) {
    throw new Error(
      `NuGet package ${effectivePackageId} ${effectivePackageVersion} did not contain ${BOOTSTRAP_DLL_FILENAME} for architecture ${arch}.`,
    )
  }

  const sha256 = computeSha256Hex(extracted.bytes)
  verifyExpectedSha256(
    sha256,
    options.expectedSha256,
    `${effectivePackageId} ${effectivePackageVersion} (${extracted.entryName})`,
  )

  const targetDllPath = cachedDll
  atomicWriteFile(targetDllPath, extracted.bytes)
  const metadata: WinAppSdkBootstrapMetadata = {
    packageId: effectivePackageId,
    packageVersion: effectivePackageVersion,
    major,
    minor,
    arch,
    sha256,
    sourceUrl: downloaded.url,
    cachedAt: new Date().toISOString(),
  }
  atomicWriteFile(
    path.join(path.dirname(targetDllPath), 'metadata.json'),
    `${JSON.stringify(metadata, null, 2)}\n`,
  )

  return {
    dllPath: targetDllPath,
    source: 'downloaded',
    arch,
    major,
    minor,
    packageId: effectivePackageId,
    packageVersion: effectivePackageVersion,
    sha256,
  }
}

const MISSING_RUNTIME_HRESULTS = [
  '0x80040010',
  '-2147221488',
  '0x80070490',
  '-2147023728',
  '0x80073d54',
  '-2147009196',
  '0x80670002',
  '-2140733438',
  'staterepository_e_dependency_not_found',
  'no matching windows app runtime',
  'ddlm',
]

export function getWindowsAppRuntimeWingetId(
  major: number,
  minor: number,
): string {
  return major >= 2
    ? `Microsoft.WindowsAppRuntime.${major}`
    : `Microsoft.WindowsAppRuntime.${major}.${minor}`
}

export function isMissingWindowsAppRuntimeError(
  error: unknown,
): boolean {
  const text = (
    error instanceof Error
      ? `${error.name} ${error.message}`
      : String(error)
  ).toLowerCase()
  const hresult =
    typeof error === 'object' &&
    error !== null &&
    'hresult' in error
      ? String((error as { readonly hresult?: unknown }).hresult).toLowerCase()
      : ''
  const combined = `${text} ${hresult}`
  return MISSING_RUNTIME_HRESULTS.some((marker) =>
    combined.includes(marker),
  )
}

export function formatWindowsAppSdkBootstrapError(
  error: unknown,
  context: {
    readonly major: number
    readonly minor: number
    readonly arch: WinAppSdkBootstrapArch
    readonly dllPath: string
  },
): Error {
  const baseMessage =
    error instanceof Error ? error.message : String(error)
  if (!isMissingWindowsAppRuntimeError(error)) {
    return error instanceof Error
      ? error
      : new Error(baseMessage)
  }
  const versionLabel = `${context.major}.${context.minor}`
  const wingetId = getWindowsAppRuntimeWingetId(
    context.major,
    context.minor,
  )
  const guidance = [
    `Windows App Runtime ${versionLabel} (${context.arch}) was not found on this machine.`,
    `Install it once with:`,
    `  winget install --id ${wingetId} -e`,
    `or download the official Windows App Runtime installer from:`,
    `  https://aka.ms/windowsappsdk/latest-installer`,
    `Then verify your environment with: npx dynwinrt-jsx doctor`,
    `Bootstrap DLL: ${context.dllPath}`,
    `Original error: ${baseMessage}`,
  ].join('\n')
  return new Error(guidance, { cause: error })
}

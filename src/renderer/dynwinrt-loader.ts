interface NodeModuleApi {
  createRequire(filename: string): (id: string) => unknown
}

interface NodePathApi {
  join(...parts: string[]): string
}

interface NodeRequireWithMain {
  (id: string): unknown
  readonly main?: {
    readonly filename?: string
  }
}

declare const require: NodeRequireWithMain

export interface WinAppSdkContextLike {
  readonly disposed?: boolean
  shutdown?(): void
  dispose?(): void
}

export interface RoApartmentContextLike {
  readonly disposed?: boolean
  dispose(): void
}

export interface WinAppSdkInitializeOptionsLike {
  readonly OnPackageIdentityNoop?: number
}

export interface WinAppSdkEnterOptions {
  readonly major: number
  readonly minor: number
  readonly bootstrapDllPath: string
  readonly versionTag?: string
  readonly minVersion?:
    | bigint
    | number
    | string
    | readonly [number, number, number, number]
  readonly options?: number
}

export interface DynWinRTRuntime {
  enterWinappsdk?(
    options: WinAppSdkEnterOptions,
  ): WinAppSdkContextLike
  readonly WinAppSdkInitializeOptions?: WinAppSdkInitializeOptionsLike
  enterRoApartment?(
    apartmentType?: number,
  ): RoApartmentContextLike
  sameWinrtObject?(
    left: unknown,
    right: unknown,
  ): boolean
  toWinrtObject?(
    value: unknown,
    propertyType?: number,
  ): unknown
  unboxObject?(value: unknown): unknown
  typedPropertyValue?(
    propertyType: number,
    value: unknown,
  ): unknown
  readonly PropertyType?: {
    readonly Int32?: number
  }
  getWindowFromWindowId?(
    windowId: { readonly value: bigint } | bigint | number,
  ): bigint
  initializeWithWindow?(
    target: object,
    hwnd: bigint | number | Uint8Array,
  ): void
}

export function loadConsumerDynWinRT(
  resolveFromDirectory?: string,
): DynWinRTRuntime {
  const { createRequire } = require('node:module') as NodeModuleApi
  const path = require('node:path') as NodePathApi
  const candidates: Array<() => unknown> = []

  if (
    typeof resolveFromDirectory === 'string' &&
    resolveFromDirectory.length > 0
  ) {
    candidates.push(() =>
      createRequire(
        path.join(resolveFromDirectory, 'package.json'),
      )('@microsoft/dynwinrt'),
    )
  }
  else {
    if (typeof require.main?.filename === 'string') {
      const mainFilename = require.main.filename
      candidates.push(() =>
        createRequire(mainFilename)('@microsoft/dynwinrt'),
      )
    }
    candidates.push(() => require('@microsoft/dynwinrt'))
  }

  let lastError: unknown
  for (const load of candidates) {
    try {
      const loaded = load()
      if (typeof loaded === 'object' && loaded !== null) {
        return loaded as DynWinRTRuntime
      }
    }
    catch (error) {
      const code =
        typeof error === 'object' && error !== null
          ? (error as { readonly code?: unknown }).code
          : undefined
      const message =
        error instanceof Error ? error.message : String(error)
      if (
        code !== 'MODULE_NOT_FOUND' ||
        !message.includes("'@microsoft/dynwinrt'")
      ) {
        throw error
      }
      lastError = error
    }
  }

  const hint =
    'Unable to resolve @microsoft/dynwinrt. Pass the runtime explicitly via the "runtime" option (for example, from "@microsoft/dynwinrt" or "#winapp/bindings/runtime").'
  if (lastError instanceof Error) {
    throw new Error(hint, { cause: lastError })
  }
  throw new Error(hint)
}

export function resolveDynWinRTRuntime(
  explicitRuntime: DynWinRTRuntime | undefined,
  resolveFromDirectory?: string,
): DynWinRTRuntime {
  if (explicitRuntime !== undefined) {
    if (
      typeof explicitRuntime !== 'object' ||
      explicitRuntime === null
    ) {
      throw new TypeError(
        'runtime option must be an object exporting @microsoft/dynwinrt runtime helpers.',
      )
    }
    return explicitRuntime
  }
  return loadConsumerDynWinRT(resolveFromDirectory)
}

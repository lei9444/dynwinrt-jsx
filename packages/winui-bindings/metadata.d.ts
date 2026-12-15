export interface WinUIWinAppSdkMetadata {
  readonly major: number
  readonly minor: number
  readonly packageId: string
  readonly packageVersion: string
  readonly sdkPackage: string
  readonly sdkVersion: string
}

export interface WinUIBindingsManifestNamespace {
  readonly namespace: string
  readonly classes: readonly string[]
}

export interface WinUIBindingsManifest {
  readonly schemaVersion: number
  readonly packageName: string
  readonly dynwinrtRuntimeVersion: string
  readonly winAppSdk: {
    readonly major: number
    readonly minor: number
    readonly sdkPackage: string
    readonly sdkVersion: string
    readonly bootstrapPackage: string
    readonly bootstrapVersion: string
  }
  readonly winappPackages: readonly {
    readonly name: string
    readonly version: string
  }[]
  readonly additionalWinmds: readonly WinUIBindingsManifestNamespace[]
}

export declare const winAppSdk: WinUIWinAppSdkMetadata
export declare const dynwinrtRuntimeVersion: string
export declare const bindingsManifest: WinUIBindingsManifest

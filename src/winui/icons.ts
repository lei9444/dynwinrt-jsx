import type { NativeConstructor } from '../renderer/native'

export interface SymbolIconDescriptor {
  readonly __dynwinrtIcon: 'symbol'
  readonly symbol: number
}

export interface FontIconDescriptor {
  readonly __dynwinrtIcon: 'font'
  readonly glyph: string
  readonly fontFamily?: string | object
  readonly fontSize?: number
}

export type WinUIIconDescriptor =
  | SymbolIconDescriptor
  | FontIconDescriptor

export interface FontIconDescriptorOptions {
  readonly fontFamily?: string | object
  readonly fontSize?: number
}

export function symbolIcon(
  symbol: number,
): SymbolIconDescriptor {
  return Object.freeze({
    __dynwinrtIcon: 'symbol',
    symbol,
  })
}

export function fontIcon(
  glyph: string,
  options: FontIconDescriptorOptions = {},
): FontIconDescriptor {
  if (glyph.length === 0) {
    throw new RangeError('Font icon glyph cannot be empty.')
  }
  if (
    options.fontSize !== undefined &&
    (!Number.isFinite(options.fontSize) || options.fontSize <= 0)
  ) {
    throw new RangeError('Font icon size must be a positive number.')
  }
  return Object.freeze({
    __dynwinrtIcon: 'font',
    glyph,
    ...(options.fontFamily !== undefined
      ? { fontFamily: options.fontFamily }
      : {}),
    ...(options.fontSize !== undefined
      ? { fontSize: options.fontSize }
      : {}),
  })
}

export function isIconDescriptor(
  value: unknown,
): value is WinUIIconDescriptor {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const kind = (
    value as Partial<WinUIIconDescriptor>
  ).__dynwinrtIcon
  return kind === 'symbol' || kind === 'font'
}

export function createSymbolIcon<Icon>(
  constructorType: new (symbol: number) => Icon,
  symbol: number,
): Icon {
  return new constructorType(symbol)
}

interface FontIconInstance<FontFamily> {
  glyph: string
  fontFamily: FontFamily
  fontSize: number
}

export interface FontIconOptions<FontFamily> {
  readonly fontFamily?: FontFamily
  readonly fontSize?: number
}

export function createFontIcon<
  Icon extends FontIconInstance<FontFamily>,
  FontFamily,
>(
  constructorType: NativeConstructor<Icon>,
  glyph: string,
  options: FontIconOptions<FontFamily> = {},
): Icon {
  if (glyph.length === 0) {
    throw new RangeError('Font icon glyph cannot be empty.')
  }
  const icon = new constructorType()
  icon.glyph = glyph
  if (options.fontFamily !== undefined) {
    icon.fontFamily = options.fontFamily
  }
  if (options.fontSize !== undefined) {
    if (!Number.isFinite(options.fontSize) || options.fontSize <= 0) {
      throw new RangeError('Font icon size must be a positive number.')
    }
    icon.fontSize = options.fontSize
  }
  return icon
}

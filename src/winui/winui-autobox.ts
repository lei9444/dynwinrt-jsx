import { loadConsumerDynWinRT } from '../runtime/dynwinrt-loader'

export function hasConsumerWave6AutoBoxing(): boolean {
  try {
    const dynwinrt = loadConsumerDynWinRT()
    return (
      typeof dynwinrt.toWinrtObject === 'function' &&
      typeof dynwinrt.typedPropertyValue === 'function'
    )
  }
  catch {
    return false
  }
}

export function hasDirectResourceMapPrototype(bindings: {
  readonly ResourceDictionary?: unknown
}): boolean {
  const ctor = bindings.ResourceDictionary as
    | { readonly prototype?: unknown }
    | undefined
  const proto = ctor?.prototype as
    | Record<string, unknown>
    | undefined
  return (
    typeof proto?.lookup === 'function' &&
    typeof proto?.hasKey === 'function'
  )
}

export function supportsDirectResourceKeys(bindings: {
  readonly ResourceDictionary?: unknown
}): boolean {
  return (
    hasDirectResourceMapPrototype(bindings) &&
    hasConsumerWave6AutoBoxing()
  )
}

export function supportsDirectNullableBoxing(bindings: {
  readonly ResourceDictionary?: unknown
  readonly releaseProjected?: unknown
}): boolean {
  if (!hasConsumerWave6AutoBoxing()) {
    return false
  }
  return (
    typeof bindings.releaseProjected === 'function' ||
    hasDirectResourceMapPrototype(bindings)
  )
}

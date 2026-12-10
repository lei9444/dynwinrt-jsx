import {
  isResourceReference,
  isThemeResourceReference,
} from './resource'
import {
  supportsDirectResourceKeys,
} from './winui-autobox'
import {
  onCleanup,
  runInScope,
} from '../core/reactive'
import {
  sameProjectedObject,
} from '../runtime/projected-owner'
import type {
  NativePropertySetter,
  RendererOptions,
} from '../renderer/renderer'

interface ResourceMap {
  lookup(key: unknown): unknown
  hasKey(key: unknown): boolean
  insert(key: unknown, value: unknown): boolean
  remove(key: unknown): void
}

interface ResourceDictionaryVector {
  readonly size: number
  getAt(index: number): ResourceDictionary
  append?(value: ResourceDictionary): void
  removeAt?(index: number): void
}

interface ResourceDictionary extends ResourceMap {
  readonly mergedDictionaries?: ResourceDictionaryVector | null
  readonly themeDictionaries?: ResourceMap | null
  as?(interfaceType: unknown): ResourceMap
}

interface FrameworkElement {
  resources?: ResourceDictionary | null
  parent?: unknown
  requestedTheme?: unknown
  actualTheme?: unknown
  dispatcherQueue?: {
    tryEnqueue?(callback: () => void): boolean
  }
  onLoaded?(
    callback: (sender: unknown, args: unknown) => void,
  ): (() => void) | void
  onActualThemeChanged?(
    callback: (sender: unknown, args: unknown) => void,
  ): (() => void) | void
}

interface AccessibilitySettings {
  readonly highContrast: boolean
}

interface AccessibilitySettingsConstructor {
  new (): AccessibilitySettings
}

interface UISettings {
  onColorValuesChanged(
    callback: (sender: unknown, args: unknown) => void,
  ): (() => void) | void
}

interface UISettingsConstructor {
  new (): UISettings
}

interface ResourceDictionaryConstructor {
  new (): ResourceDictionary
}

interface PropertyValueType {
  createString(value: string): unknown
}

interface ApplicationType {
  readonly current: {
    readonly resources: ResourceDictionary
    readonly requestedTheme: unknown
  } | null
}

interface EnumType {
  readonly Dark?: unknown
  readonly Light?: unknown
}

export interface WinUIResourceBindings {
  readonly AccessibilitySettings?: AccessibilitySettingsConstructor
  readonly UISettings?: UISettingsConstructor
  readonly Application?: ApplicationType
  readonly ApplicationTheme?: EnumType
  readonly ElementTheme?: EnumType
  readonly IMap_Object_Object?: unknown
  readonly PropertyValue?: PropertyValueType
  readonly ResourceDictionary?: ResourceDictionaryConstructor
}

export type WinUIResourceOverrides = Readonly<Record<string, unknown>>

interface ResourceSnapshot {
  readonly exists: boolean
  readonly value?: unknown
}

interface OverrideState {
  readonly target: FrameworkElement
  readonly originalDictionary: ResourceDictionary
  readonly dictionary: ResourceDictionary
  currentValues: Map<string, unknown>
  source: WinUIResourceOverrides | undefined
}

export interface WinUIResourceRuntime {
  readonly resolveResource: NonNullable<RendererOptions['resolveResource']>
  readonly observeResourceChanges:
    NonNullable<RendererOptions['observeResourceChanges']>
  readonly getResourceObservationKind:
    NonNullable<RendererOptions['getResourceObservationKind']>
  readonly resourceOverridesSetter: NativePropertySetter
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function enumMatches(
  value: unknown,
  expected: unknown,
  name: string,
): boolean {
  return (
    (expected !== undefined && value === expected) ||
    (
      typeof value === 'string' &&
      value.toLowerCase() === name.toLowerCase()
    )
  )
}

type ResourceKeyFactory = (key: string) => unknown
type ResourceReleaseCallback = (value: object) => void
type SameWinrtObjectComparator = (
  left: unknown,
  right: unknown,
) => boolean

function releaseResourceObject(
  value: unknown,
  release: ResourceReleaseCallback | undefined,
): unknown {
  if (!release || typeof value !== 'object' || value === null) {
    return undefined
  }
  try {
    release(value)
    return undefined
  }
  catch (error) {
    return error
  }
}

function hasVisitedObject(
  visited: readonly object[],
  candidate: object,
  sameWinrtObject: SameWinrtObjectComparator | undefined,
): boolean {
  return visited.some((existing) =>
    sameProjectedObject(existing, candidate, sameWinrtObject),
  )
}

function withResourceKey<T>(
  createKey: ResourceKeyFactory,
  key: string,
  release: ResourceReleaseCallback | undefined,
  use: (resourceKey: unknown) => T,
): T {
  const resourceKey = createKey(key)
  let result: T
  let useError: unknown
  let hasUseError = false
  try {
    result = use(resourceKey)
  }
  catch (error) {
    useError = error
    hasUseError = true
    result = undefined as T
  }
  const releaseError = releaseResourceObject(resourceKey, release)
  if (hasUseError) {
    if (releaseError !== undefined) {
      throw new AggregateError(
        [useError, releaseError],
        `Resource key "${key}" operation and release failed.`,
      )
    }
    throw useError
  }
  if (releaseError !== undefined) {
    throw releaseError
  }
  return result
}

function withResourceMap<T>(
  dictionary: ResourceDictionary,
  bindings: WinUIResourceBindings,
  release: ResourceReleaseCallback | undefined,
  use: (map: ResourceMap) => T,
): T {
  const map = asResourceMap(dictionary, bindings)
  const owned = !Object.is(map, dictionary)
  let result: T
  let useError: unknown
  let hasUseError = false
  try {
    result = use(map)
  }
  catch (error) {
    useError = error
    hasUseError = true
    result = undefined as T
  }
  const releaseError = owned
    ? releaseResourceObject(map, release)
    : undefined
  if (hasUseError) {
    if (releaseError !== undefined) {
      throw new AggregateError(
        [useError, releaseError],
        'Resource map operation and release failed.',
      )
    }
    throw useError
  }
  if (releaseError !== undefined) {
    throw releaseError
  }
  return result
}

function asResourceMap(
  dictionary: ResourceDictionary,
  bindings: WinUIResourceBindings,
): ResourceMap {
  if (
    typeof dictionary.lookup === 'function' &&
    typeof dictionary.hasKey === 'function' &&
    typeof dictionary.insert === 'function' &&
    typeof dictionary.remove === 'function'
  ) {
    return dictionary
  }
  if (dictionary.as && bindings.IMap_Object_Object) {
    return dictionary.as(bindings.IMap_Object_Object)
  }
  throw new TypeError('The projected ResourceDictionary is not map-compatible.')
}

function readEntry(
  dictionary: ResourceDictionary,
  bindings: WinUIResourceBindings,
  createKey: ResourceKeyFactory,
  key: string,
  release: ResourceReleaseCallback | undefined,
): ResourceSnapshot {
  return withResourceMap(dictionary, bindings, release, (map) =>
    withResourceKey(createKey, key, release, (resourceKey) => {
      if (!map.hasKey(resourceKey)) {
        return { exists: false }
      }
      return {
        exists: true,
        value: map.lookup(resourceKey),
      }
    }),
  )
}

function writeEntry(
  dictionary: ResourceDictionary,
  bindings: WinUIResourceBindings,
  createKey: ResourceKeyFactory,
  key: string,
  value: unknown,
  release: ResourceReleaseCallback | undefined,
): void {
  withResourceMap(dictionary, bindings, release, (map) => {
    withResourceKey(createKey, key, release, (resourceKey) => {
      map.insert(resourceKey, value)
    })
  })
}

function removeEntry(
  dictionary: ResourceDictionary,
  bindings: WinUIResourceBindings,
  createKey: ResourceKeyFactory,
  key: string,
  release: ResourceReleaseCallback | undefined,
): void {
  withResourceMap(dictionary, bindings, release, (map) => {
    withResourceKey(createKey, key, release, (resourceKey) => {
      if (map.hasKey(resourceKey)) {
        map.remove(resourceKey)
      }
    })
  })
}

function getMergedDictionaries(
  dictionary: ResourceDictionary,
): ResourceDictionary[] {
  const merged = dictionary.mergedDictionaries
  if (!merged) {
    return []
  }
  const values: ResourceDictionary[] = []
  for (let index = merged.size - 1; index >= 0; index -= 1) {
    values.push(merged.getAt(index))
  }
  return values
}

function lookupMapValue(
  map: ResourceMap,
  createKey: ResourceKeyFactory,
  key: string,
  release: ResourceReleaseCallback | undefined,
): ResourceSnapshot {
  return withResourceKey(createKey, key, release, (resourceKey) => {
    if (!map.hasKey(resourceKey)) {
      return { exists: false }
    }
    return {
      exists: true,
      value: map.lookup(resourceKey),
    }
  })
}

function resolveStaticResource(
  dictionary: ResourceDictionary,
  bindings: WinUIResourceBindings,
  createKey: ResourceKeyFactory,
  key: string,
  release: ResourceReleaseCallback | undefined,
  sameWinrtObject: SameWinrtObjectComparator | undefined,
  visited: ResourceDictionary[] = [],
): ResourceSnapshot {
  if (hasVisitedObject(visited, dictionary, sameWinrtObject)) {
    return { exists: false }
  }
  visited.push(dictionary)

  const direct = readEntry(
    dictionary,
    bindings,
    createKey,
    key,
    release,
  )
  if (direct.exists) {
    return direct
  }
  for (const merged of getMergedDictionaries(dictionary)) {
    const resolved = resolveStaticResource(
      merged,
      bindings,
      createKey,
      key,
      release,
      sameWinrtObject,
      visited,
    )
    if (resolved.exists) {
      return resolved
    }
  }
  return { exists: false }
}

function resolveThemeResource(
  dictionary: ResourceDictionary,
  bindings: WinUIResourceBindings,
  createKey: ResourceKeyFactory,
  key: string,
  themeName: string,
  release: ResourceReleaseCallback | undefined,
  sameWinrtObject: SameWinrtObjectComparator | undefined,
  visited: ResourceDictionary[] = [],
): ResourceSnapshot {
  if (hasVisitedObject(visited, dictionary, sameWinrtObject)) {
    return { exists: false }
  }
  visited.push(dictionary)

  const themeDictionaries = dictionary.themeDictionaries
  if (themeDictionaries) {
    for (const candidate of [...new Set([themeName, 'Default'])]) {
      const theme = lookupMapValue(
        themeDictionaries,
        createKey,
        candidate,
        release,
      )
      if (
        theme.exists &&
        isObject(theme.value) &&
        typeof (theme.value as Partial<ResourceDictionary>).lookup ===
          'function'
      ) {
        const resolved = resolveStaticResource(
          theme.value as unknown as ResourceDictionary,
          bindings,
          createKey,
          key,
          release,
          sameWinrtObject,
        )
        if (resolved.exists) {
          return resolved
        }
      }
    }
  }

  const direct = readEntry(
    dictionary,
    bindings,
    createKey,
    key,
    release,
  )
  if (direct.exists) {
    return direct
  }

  for (const merged of getMergedDictionaries(dictionary)) {
    const resolved = resolveThemeResource(
      merged,
      bindings,
      createKey,
      key,
      themeName,
      release,
      sameWinrtObject,
      visited,
    )
    if (resolved.exists) {
      return resolved
    }
  }

  return { exists: false }
}

function getResourceDictionaries(
  target: object,
  sameWinrtObject: SameWinrtObjectComparator | undefined,
): ResourceDictionary[] {
  const dictionaries: ResourceDictionary[] = []
  const visited: object[] = []
  let current: unknown = target
  while (
    isObject(current) &&
    !hasVisitedObject(visited, current, sameWinrtObject)
  ) {
    visited.push(current)
    const resources = (current as FrameworkElement).resources
    if (resources) {
      dictionaries.push(resources)
    }
    current = (current as FrameworkElement).parent
  }
  return dictionaries
}

function isInSubtree(
  candidate: object,
  ancestor: object,
  sameWinrtObject: SameWinrtObjectComparator | undefined,
): boolean {
  const visited: object[] = []
  let current: unknown = candidate
  while (
    isObject(current) &&
    !hasVisitedObject(visited, current, sameWinrtObject)
  ) {
    if (sameProjectedObject(current, ancestor, sameWinrtObject)) {
      return true
    }
    visited.push(current)
    current = (current as FrameworkElement).parent
  }
  return false
}

interface ResourceListenerEntry {
  readonly target: object
  readonly callback: () => void
}

function normalizeOverrides(value: unknown): WinUIResourceOverrides {
  if (!isObject(value) || Array.isArray(value) || isResourceReference(value)) {
    throw new TypeError('resourceOverrides must be an object keyed by resource name.')
  }
  for (const [key, entry] of Object.entries(value)) {
    if (!key.trim()) {
      throw new TypeError('resourceOverrides keys cannot be empty.')
    }
    if (entry === undefined) {
      throw new TypeError(
        `resourceOverrides.${key} cannot be undefined; omit the key instead.`,
      )
    }
  }
  return value
}

export function createWinUIResourceRuntime(
  bindings: WinUIResourceBindings,
  customResolver?: RendererOptions['resolveResource'],
  releaseProjected?: ResourceReleaseCallback,
  sameWinrtObject?: SameWinrtObjectComparator,
): WinUIResourceRuntime | undefined {
  const directKeys =
    !bindings.PropertyValue?.createString &&
    supportsDirectResourceKeys(bindings)
  if (
    !bindings.Application ||
    (!bindings.IMap_Object_Object && !directKeys) ||
    (!bindings.PropertyValue?.createString && !directKeys)
  ) {
    return undefined
  }
  const createKey: ResourceKeyFactory =
    bindings.PropertyValue?.createString
      ? (key) => bindings.PropertyValue!.createString(key)
      : (key) => key

  let accessibilitySettings: AccessibilitySettings | undefined
  let uiSettings: UISettings | undefined
  let uiSettingsSubscription: (() => void) | undefined
  let observationDispatcherQueue:
    | NonNullable<FrameworkElement['dispatcherQueue']>
    | undefined
  let observationGeneration = 0
  let colorValuesChangeQueued = false
  const allListeners = new Set<ResourceListenerEntry>()
  const themeListeners = new Set<ResourceListenerEntry>()

  const notifySubtree = (rootTarget: object) => {
    for (const entry of [...allListeners]) {
      if (
        allListeners.has(entry) &&
        isInSubtree(entry.target, rootTarget, sameWinrtObject)
      ) {
        entry.callback()
      }
    }
  }

  const notifyThemeListeners = () => {
    for (const entry of [...themeListeners]) {
      if (themeListeners.has(entry)) {
        entry.callback()
      }
    }
  }

  const getAccessibilitySettings = () => {
    if (!accessibilitySettings && bindings.AccessibilitySettings) {
      accessibilitySettings = new bindings.AccessibilitySettings()
    }
    return accessibilitySettings
  }

  const ensureSystemThemeObservation = (target: object) => {
    if (themeListeners.size === 0 || !bindings.UISettings) {
      return
    }
    let capturedDispatcherQueue:
      | NonNullable<FrameworkElement['dispatcherQueue']>
      | undefined
    if (!observationDispatcherQueue) {
      const dispatcherQueue =
        (target as FrameworkElement).dispatcherQueue
      if (typeof dispatcherQueue?.tryEnqueue === 'function') {
        observationDispatcherQueue = dispatcherQueue
        capturedDispatcherQueue = dispatcherQueue
      }
    }
    if (uiSettings) {
      return
    }
    let createdUiSettings: UISettings | undefined
    const generation = observationGeneration
    const handleColorValuesChanged = () => {
      if (
        generation !== observationGeneration ||
        !uiSettings ||
        themeListeners.size === 0
      ) {
        return
      }
      getAccessibilitySettings()?.highContrast
      notifyThemeListeners()
    }
    let subscription: (() => void) | undefined
    try {
      createdUiSettings = new bindings.UISettings()
      const unsubscribe = createdUiSettings.onColorValuesChanged(() => {
        if (
          generation !== observationGeneration ||
          !uiSettings ||
          themeListeners.size === 0
        ) {
          return
        }
        const dispatcherQueue = observationDispatcherQueue
        if (dispatcherQueue?.tryEnqueue) {
          if (colorValuesChangeQueued) {
            return
          }
          colorValuesChangeQueued = true
          let queued = false
          try {
            queued = dispatcherQueue.tryEnqueue(() => {
              if (generation !== observationGeneration) {
                return
              }
              colorValuesChangeQueued = false
              handleColorValuesChanged()
            })
          }
          catch {
            if (generation === observationGeneration) {
              colorValuesChangeQueued = false
            }
            return
          }
          if (!queued && generation === observationGeneration) {
            colorValuesChangeQueued = false
          }
          return
        }
        handleColorValuesChanged()
      })
      if (typeof unsubscribe === 'function') {
        subscription = unsubscribe
      }
      uiSettings = createdUiSettings
      uiSettingsSubscription = subscription
    }
    catch (error) {
      let rollbackError: unknown
      try {
        subscription?.()
      }
      catch (failure) {
        rollbackError = failure
      }
      const uiSettingsReleaseError = releaseResourceObject(
        createdUiSettings,
        releaseProjected,
      )
      rollbackError ??= uiSettingsReleaseError
      if (capturedDispatcherQueue) {
        observationDispatcherQueue = undefined
        const dqReleaseError = releaseResourceObject(
          capturedDispatcherQueue,
          releaseProjected,
        )
        rollbackError ??= dqReleaseError
      }
      if (rollbackError !== undefined) {
        throw new AggregateError(
          [error, rollbackError],
          'System theme observer setup and rollback both failed.',
        )
      }
      throw error
    }
  }

  const releaseSystemThemeObservation = () => {
    if (themeListeners.size !== 0) {
      return
    }
    observationGeneration += 1
    colorValuesChangeQueued = false
    const currentUiSettings = uiSettings
    const subscription = uiSettingsSubscription
    const dispatcherQueue = observationDispatcherQueue
    const settings = accessibilitySettings
    uiSettings = undefined
    uiSettingsSubscription = undefined
    observationDispatcherQueue = undefined
    accessibilitySettings = undefined
    let firstError: unknown
    try {
      subscription?.()
    }
    catch (error) {
      firstError = error
    }
    const uiSettingsReleaseError = releaseResourceObject(
      currentUiSettings,
      releaseProjected,
    )
    firstError ??= uiSettingsReleaseError
    const dispatcherQueueReleaseError = releaseResourceObject(
      dispatcherQueue,
      releaseProjected,
    )
    firstError ??= dispatcherQueueReleaseError
    const settingsReleaseError = releaseResourceObject(
      settings,
      releaseProjected,
    )
    firstError ??= settingsReleaseError
    if (firstError !== undefined) {
      throw firstError
    }
  }

  const getThemeName = (target: object): string => {
    if (bindings.AccessibilitySettings) {
      if (themeListeners.size > 0) {
        if (getAccessibilitySettings()?.highContrast) {
          return 'HighContrast'
        }
      }
      else {
        const transient = new bindings.AccessibilitySettings()
        let highContrast = false
        let readError: unknown
        try {
          highContrast = transient.highContrast
        }
        catch (error) {
          readError = error
        }
        const releaseError = releaseResourceObject(
          transient,
          releaseProjected,
        )
        if (readError !== undefined && releaseError !== undefined) {
          throw new AggregateError(
            [readError, releaseError],
            'AccessibilitySettings read and release failed.',
          )
        }
        if (readError !== undefined) {
          throw readError
        }
        if (releaseError !== undefined) {
          throw releaseError
        }
        if (highContrast) {
          return 'HighContrast'
        }
      }
    }

    const visited: object[] = []
    let current: unknown = target
    while (
      isObject(current) &&
      !hasVisitedObject(visited, current, sameWinrtObject)
    ) {
      visited.push(current)
      const requestedTheme = (current as FrameworkElement).requestedTheme
      if (
        enumMatches(
          requestedTheme,
          bindings.ElementTheme?.Dark,
          'Dark',
        )
      ) {
        return 'Dark'
      }
      if (
        enumMatches(
          requestedTheme,
          bindings.ElementTheme?.Light,
          'Light',
        )
      ) {
        return 'Light'
      }
      current = (current as FrameworkElement).parent
    }

    const actualTheme = (target as FrameworkElement).actualTheme
    if (
      enumMatches(actualTheme, bindings.ElementTheme?.Dark, 'Dark')
    ) {
      return 'Dark'
    }
    if (
      enumMatches(actualTheme, bindings.ElementTheme?.Light, 'Light')
    ) {
      return 'Light'
    }

    const applicationTheme = bindings.Application?.current?.requestedTheme
    return enumMatches(
        applicationTheme,
        bindings.ApplicationTheme?.Dark,
        'Dark',
      )
      ? 'Dark'
      : 'Light'
  }

  const resolveResource: WinUIResourceRuntime['resolveResource'] = (
    key,
    fallback,
    target,
    kind,
  ) => {
    const dictionaries = getResourceDictionaries(
      target,
      sameWinrtObject,
    )
    const application = bindings.Application?.current
    if (
      application &&
      !hasVisitedObject(
        dictionaries,
        application.resources,
        sameWinrtObject,
      )
    ) {
      dictionaries.push(application.resources)
    }

    if (dictionaries.length === 0) {
      if (fallback !== undefined) {
        return fallback
      }
      throw new Error(
        `No resource dictionaries are available while resolving "${key}".`,
      )
    }

    const themeName = kind === 'theme'
      ? getThemeName(target)
      : undefined
    for (const dictionary of dictionaries) {
      const resolved = themeName
        ? resolveThemeResource(
            dictionary,
            bindings,
            createKey,
            key,
            themeName,
            releaseProjected,
            sameWinrtObject,
          )
        : resolveStaticResource(
            dictionary,
            bindings,
            createKey,
            key,
            releaseProjected,
            sameWinrtObject,
          )
      if (resolved.exists) {
        return resolved.value
      }
    }

    if (fallback !== undefined) {
      return fallback
    }
    throw new Error(`Resource "${key}" was not found.`)
  }

  const observeResourceChanges:
    WinUIResourceRuntime['observeResourceChanges'] = (
      target,
      callback,
      kind,
    ) => {
      const entry: ResourceListenerEntry = {
        target,
        callback,
      }
      allListeners.add(entry)
      if (kind === 'theme') {
        themeListeners.add(entry)
      }
      const unsubscribes: Array<() => void> = []
      let active = true
      const cleanup = () => {
        if (!active) {
          return
        }
        active = false
        allListeners.delete(entry)
        themeListeners.delete(entry)
        let firstError: unknown
        for (const unsubscribe of unsubscribes.reverse()) {
          try {
            unsubscribe()
          }
          catch (error) {
            firstError ??= error
          }
        }
        try {
          releaseSystemThemeObservation()
        }
        catch (error) {
          firstError ??= error
        }
        if (firstError !== undefined) {
          throw firstError
        }
      }
      try {
        const loaded = (target as FrameworkElement).onLoaded?.(
          callback,
        )
        if (typeof loaded === 'function') {
          unsubscribes.push(loaded)
        }
        if (kind === 'theme') {
          const actualThemeChanged =
            (target as FrameworkElement).onActualThemeChanged?.(
              callback,
            )
          if (typeof actualThemeChanged === 'function') {
            unsubscribes.push(actualThemeChanged)
          }
          ensureSystemThemeObservation(target)
        }
      }
      catch (error) {
        let cleanupError: unknown
        try {
          cleanup()
        }
        catch (failure) {
          cleanupError = failure
        }
        if (cleanupError !== undefined) {
          throw new AggregateError(
            [error, cleanupError],
            'Resource observer setup and rollback both failed.',
          )
        }
        throw error
      }
      return cleanup
    }

  const overrideStates = new WeakMap<object, OverrideState>()

  const createOverrideState = (
    target: object,
  ): OverrideState => {
    const element = target as FrameworkElement
    if (!bindings.ResourceDictionary) {
      throw new TypeError(
        'ResourceDictionary is required for resourceOverrides.',
      )
    }
    const originalDictionary = element.resources
    if (!originalDictionary) {
      throw new TypeError(
        `${target.constructor.name} does not expose a ResourceDictionary.`,
      )
    }
    const dictionary = new bindings.ResourceDictionary()
    const merged = dictionary.mergedDictionaries
    if (!merged?.append || !merged.removeAt) {
      const releaseError = releaseResourceObject(
        dictionary,
        releaseProjected,
      )
      const typeError = new TypeError(
        'ResourceDictionary.mergedDictionaries must support append() and removeAt().',
      )
      if (releaseError !== undefined) {
        throw new AggregateError(
          [typeError, releaseError],
          'Invalid ResourceDictionary and cleanup both failed.',
        )
      }
      throw typeError
    }
    element.resources = dictionary
    try {
      merged.append(originalDictionary)
    }
    catch (error) {
      element.resources = originalDictionary
      const releaseError = releaseResourceObject(
        dictionary,
        releaseProjected,
      )
      const attachError = new Error(
        'Failed to attach the previous element resources to the override dictionary.',
        { cause: error },
      )
      if (releaseError !== undefined) {
        throw new AggregateError(
          [attachError, releaseError],
          'Override dictionary rollback and release both failed.',
        )
      }
      throw attachError
    }
    return {
      target: element,
      originalDictionary,
      dictionary,
      currentValues: new Map(),
      source: undefined,
    }
  }

  const resolveOverrideValue = (
    target: object,
    value: unknown,
  ): unknown => {
    if (!isResourceReference(value)) {
      return value
    }
    return (customResolver ?? resolveResource)(
      value.key,
      value.fallback,
      target,
      value.kind,
    )
  }

  const resourceOverridesSetter: NativePropertySetter = (
    target,
    value,
    scope,
  ) => {
    const overrides = normalizeOverrides(value)
    let state = overrideStates.get(target)
    if (Object.keys(overrides).length === 0 && !state) {
      return
    }
    if (!state) {
      state = createOverrideState(target)
      overrideStates.set(target, state)
      runInScope(scope, () => {
        onCleanup(() => {
          let firstError: unknown
          try {
            const merged = state!.dictionary.mergedDictionaries
            if (!merged?.removeAt || merged.size === 0) {
              throw new Error(
                'The override dictionary lost its original resource dictionary.',
              )
            }
            merged.removeAt(merged.size - 1)
          }
          catch (error) {
            firstError = error
          }
          try {
            state!.target.resources = state!.originalDictionary
          }
          catch (error) {
            firstError ??= error
          }
          finally {
            overrideStates.delete(target)
          }
          const dictionaryReleaseError = releaseResourceObject(
            state!.dictionary,
            releaseProjected,
          )
          firstError ??= dictionaryReleaseError
          if (firstError !== undefined) {
            throw firstError
          }
        })
      })
    }

    const inputChanged = state.source !== overrides
    const resolved = new Map<string, unknown>()
    for (const [key, entry] of Object.entries(overrides)) {
      resolved.set(key, resolveOverrideValue(target, entry))
    }

    const nextKeys = new Set(resolved.keys())
    const affectedKeys = new Set([
      ...state.currentValues.keys(),
      ...nextKeys,
    ])

    try {
      for (const key of state.currentValues.keys()) {
        if (!nextKeys.has(key)) {
          removeEntry(
            state.dictionary,
            bindings,
            createKey,
            key,
            releaseProjected,
          )
        }
      }
      for (const [key, entry] of resolved) {
        writeEntry(
          state.dictionary,
          bindings,
          createKey,
          key,
          entry,
          releaseProjected,
        )
      }
    }
    catch (error) {
      let rollbackError: unknown
      for (const key of affectedKeys) {
        try {
          removeEntry(
            state.dictionary,
            bindings,
            createKey,
            key,
            releaseProjected,
          )
        }
        catch (rollbackFailure) {
          rollbackError ??= rollbackFailure
        }
      }
      for (const [key, entry] of state.currentValues) {
        try {
          writeEntry(
            state.dictionary,
            bindings,
            createKey,
            key,
            entry,
            releaseProjected,
          )
        }
        catch (rollbackFailure) {
          rollbackError ??= rollbackFailure
        }
      }
      if (rollbackError !== undefined) {
        throw new AggregateError(
          [error, rollbackError],
          'resourceOverrides update and rollback both failed.',
        )
      }
      throw error
    }

    state.currentValues = resolved
    state.source = overrides
    if (inputChanged) {
      notifySubtree(target)
    }
  }

  return {
    resolveResource,
    observeResourceChanges,
    getResourceObservationKind(property, value) {
      if (isResourceReference(value)) {
        return value.kind
      }
      if (property !== 'resourceOverrides' || !isObject(value)) {
        return undefined
      }
      const entries = Object.values(value)
      if (entries.some(isThemeResourceReference)) {
        return 'theme'
      }
      return entries.some(isResourceReference)
        ? 'static'
        : undefined
    },
    resourceOverridesSetter,
  }
}

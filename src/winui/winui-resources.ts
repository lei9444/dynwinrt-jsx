import {
  isResourceReference,
  isThemeResourceReference,
} from '../renderer/resource'
import {
  batch,
  onCleanup,
  runInScope,
} from '../core/reactive'
import {
  getProjectedScopeRuntime,
  sameProjectedObject,
} from '../renderer/projected-owner'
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
  visitedSet?: ReadonlySet<object>,
): boolean {
  if (visitedSet?.has(candidate)) {
    return true
  }
  const effectiveCompare =
    sameWinrtObject ?? getProjectedScopeRuntime()?.sameWinrtObject
  if (!effectiveCompare && !('_obj' in candidate)) {
    return visitedSet !== undefined
      ? false
      : visited.includes(candidate)
  }
  for (let i = 0; i < visited.length; i += 1) {
    if (sameProjectedObject(visited[i]!, candidate, effectiveCompare)) {
      return true
    }
  }
  return false
}

function asResourceMap(
  dictionary: ResourceDictionary,
): ResourceMap {
  if (
    typeof dictionary.lookup === 'function' &&
    typeof dictionary.hasKey === 'function' &&
    typeof dictionary.insert === 'function' &&
    typeof dictionary.remove === 'function'
  ) {
    return dictionary
  }
  throw new TypeError('The projected ResourceDictionary is not map-compatible.')
}

function readEntry(
  dictionary: ResourceDictionary,
  key: string,
): ResourceSnapshot {
  const map = asResourceMap(dictionary)
  if (!map.hasKey(key)) {
    return { exists: false }
  }
  return {
    exists: true,
    value: map.lookup(key),
  }
}

function writeEntry(
  dictionary: ResourceDictionary,
  key: string,
  value: unknown,
): void {
  asResourceMap(dictionary).insert(key, value)
}

function removeEntry(
  dictionary: ResourceDictionary,
  key: string,
): void {
  const map = asResourceMap(dictionary)
  if (map.hasKey(key)) {
    map.remove(key)
  }
}

function lookupMapValue(
  map: ResourceMap,
  key: string,
): ResourceSnapshot {
  if (!map.hasKey(key)) {
    return { exists: false }
  }
  return {
    exists: true,
    value: map.lookup(key),
  }
}

function resolveStaticResource(
  dictionary: ResourceDictionary,
  key: string,
  sameWinrtObject: SameWinrtObjectComparator | undefined,
  visited?: ResourceDictionary[],
  visitedSet?: Set<object>,
): ResourceSnapshot {
  if (
    visited !== undefined &&
    hasVisitedObject(visited, dictionary, sameWinrtObject, visitedSet)
  ) {
    return { exists: false }
  }

  const direct = readEntry(dictionary, key)
  if (direct.exists) {
    return direct
  }

  const merged = dictionary.mergedDictionaries
  if (!merged || merged.size === 0) {
    return { exists: false }
  }

  const nextVisited = visited ?? []
  const nextVisitedSet = visitedSet ?? new Set<object>()
  nextVisited.push(dictionary)
  nextVisitedSet.add(dictionary)

  for (let index = merged.size - 1; index >= 0; index -= 1) {
    const resolved = resolveStaticResource(
      merged.getAt(index),
      key,
      sameWinrtObject,
      nextVisited,
      nextVisitedSet,
    )
    if (resolved.exists) {
      return resolved
    }
  }
  return { exists: false }
}

function lookupThemeInDictionary(
  themeDictionaries: ResourceMap,
  candidate: string,
  key: string,
  sameWinrtObject: SameWinrtObjectComparator | undefined,
): ResourceSnapshot {
  const theme = lookupMapValue(themeDictionaries, candidate)
  if (
    theme.exists &&
    isObject(theme.value) &&
    typeof (theme.value as Partial<ResourceDictionary>).lookup ===
      'function'
  ) {
    return resolveStaticResource(
      theme.value as unknown as ResourceDictionary,
      key,
      sameWinrtObject,
    )
  }
  return { exists: false }
}

function resolveThemeResource(
  dictionary: ResourceDictionary,
  key: string,
  themeName: string,
  sameWinrtObject: SameWinrtObjectComparator | undefined,
  visited?: ResourceDictionary[],
  visitedSet?: Set<object>,
): ResourceSnapshot {
  if (
    visited !== undefined &&
    hasVisitedObject(visited, dictionary, sameWinrtObject, visitedSet)
  ) {
    return { exists: false }
  }

  const themeDictionaries = dictionary.themeDictionaries
  if (themeDictionaries) {
    const primary = lookupThemeInDictionary(
      themeDictionaries,
      themeName,
      key,
      sameWinrtObject,
    )
    if (primary.exists) {
      return primary
    }
    if (themeName !== 'Default') {
      const fallbackDefault = lookupThemeInDictionary(
        themeDictionaries,
        'Default',
        key,
        sameWinrtObject,
      )
      if (fallbackDefault.exists) {
        return fallbackDefault
      }
    }
  }

  const direct = readEntry(dictionary, key)
  if (direct.exists) {
    return direct
  }

  const merged = dictionary.mergedDictionaries
  if (!merged || merged.size === 0) {
    return { exists: false }
  }

  const nextVisited = visited ?? []
  const nextVisitedSet = visitedSet ?? new Set<object>()
  nextVisited.push(dictionary)
  nextVisitedSet.add(dictionary)

  for (let index = merged.size - 1; index >= 0; index -= 1) {
    const resolved = resolveThemeResource(
      merged.getAt(index),
      key,
      themeName,
      sameWinrtObject,
      nextVisited,
      nextVisitedSet,
    )
    if (resolved.exists) {
      return resolved
    }
  }

  return { exists: false }
}

interface ElementAncestorContext {
  readonly dictionaries: readonly ResourceDictionary[]
  readonly explicitTheme: 'Dark' | 'Light' | undefined
  readonly hasTheme: boolean
  readonly includesAppResources: boolean
}

function matchElementTheme(
  value: unknown,
  elementTheme: EnumType | undefined,
): 'Dark' | 'Light' | undefined {
  if (enumMatches(value, elementTheme?.Dark, 'Dark')) {
    return 'Dark'
  }
  if (enumMatches(value, elementTheme?.Light, 'Light')) {
    return 'Light'
  }
  return undefined
}

function collectElementAncestorContext(
  target: object,
  readTheme: boolean,
  elementTheme: EnumType | undefined,
  appResources: ResourceDictionary | undefined,
  sameWinrtObject: SameWinrtObjectComparator | undefined,
  cache?: Map<object, ElementAncestorContext>,
): ElementAncestorContext {
  if (cache) {
    const cached = cache.get(target)
    if (cached && (!readTheme || cached.hasTheme)) {
      return cached
    }
  }
  const dictionaries: ResourceDictionary[] = []
  let explicitTheme: 'Dark' | 'Light' | undefined
  let includesAppResources = false
  let targetHadResources = false
  let targetMatchedAppResources = false
  let targetHadTheme = false
  const visited: object[] = []
  const visitedSet = new Set<object>()
  let current: unknown = target
  while (
    isObject(current) &&
    !hasVisitedObject(visited, current, sameWinrtObject, visitedSet)
  ) {
    const isTarget = visited.length === 0
    if (cache && !isTarget) {
      const ancestorCached = cache.get(current)
      if (ancestorCached && (!readTheme || ancestorCached.hasTheme)) {
        for (let i = 0; i < ancestorCached.dictionaries.length; i += 1) {
          dictionaries.push(ancestorCached.dictionaries[i]!)
        }
        if (explicitTheme === undefined) {
          explicitTheme = ancestorCached.explicitTheme
        }
        if (ancestorCached.includesAppResources) {
          includesAppResources = true
        }
        break
      }
    }
    visited.push(current)
    visitedSet.add(current)
    const element = current as FrameworkElement
    const resources = element.resources
    if (resources) {
      if (isTarget) {
        targetHadResources = true
      }
      dictionaries.push(resources)
      if (
        !includesAppResources &&
        appResources !== undefined &&
        sameProjectedObject(resources, appResources, sameWinrtObject)
      ) {
        includesAppResources = true
        if (isTarget) {
          targetMatchedAppResources = true
        }
      }
    }
    if (readTheme && explicitTheme === undefined) {
      const matched = matchElementTheme(
        element.requestedTheme,
        elementTheme,
      )
      if (matched !== undefined) {
        if (isTarget) {
          targetHadTheme = true
        }
        explicitTheme = matched
      }
    }
    current = element.parent
  }
  const result: ElementAncestorContext = {
    dictionaries,
    explicitTheme,
    hasTheme: readTheme,
    includesAppResources,
  }
  if (cache) {
    cache.set(target, result)
    // Cache direct parent so sibling elements under the same container hit O(1).
    if (visited.length > 1) {
      const parentObj = visited[1]!
      const existingParent = cache.get(parentObj)
      if (
        (!existingParent || (readTheme && !existingParent.hasTheme)) &&
        !targetHadTheme &&
        !targetMatchedAppResources
      ) {
        cache.set(parentObj, {
          dictionaries: targetHadResources
            ? dictionaries.slice(1)
            : dictionaries,
          explicitTheme,
          hasTheme: readTheme,
          includesAppResources,
        })
      }
    }
  }
  return result
}

function isInSubtree(
  candidate: object,
  ancestor: object,
  sameWinrtObject: SameWinrtObjectComparator | undefined,
): boolean {
  const visited: object[] = []
  const visitedSet = new Set<object>()
  let current: unknown = candidate
  while (
    isObject(current) &&
    !hasVisitedObject(visited, current, sameWinrtObject, visitedSet)
  ) {
    if (sameProjectedObject(current, ancestor, sameWinrtObject)) {
      return true
    }
    visited.push(current)
    visitedSet.add(current)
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
  if (!bindings.Application) {
    return undefined
  }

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

  interface ResolutionBatchCache {
    applicationResolved: boolean
    application: ApplicationType['current']
    highContrastResolved: boolean
    highContrast: boolean
    readonly ancestorContexts: Map<object, ElementAncestorContext>
    readonly dictLookups: Map<
      ResourceDictionary,
      Map<string, ResourceSnapshot>
    >
  }

  interface ElementObserverGroup {
    readonly loadedEntries: Set<ResourceListenerEntry>
    readonly themeEntries: Set<ResourceListenerEntry>
    unsubscribeLoaded: (() => void) | undefined
    unsubscribeTheme: (() => void) | undefined
  }

  let activeBatchCache: ResolutionBatchCache | undefined
  const elementObserverGroups = new WeakMap<
    object,
    ElementObserverGroup
  >()

  const runWithBatchCache = (callback: () => void) => {
    if (activeBatchCache !== undefined) {
      batch(callback)
      return
    }
    activeBatchCache = {
      applicationResolved: false,
      application: null,
      highContrastResolved: false,
      highContrast: false,
      ancestorContexts: new Map(),
      dictLookups: new Map(),
    }
    try {
      batch(callback)
    }
    finally {
      activeBatchCache = undefined
    }
  }

  const notifySubtree = (rootTarget: object) => {
    runWithBatchCache(() => {
      for (const entry of [...allListeners]) {
        if (
          allListeners.has(entry) &&
          isInSubtree(entry.target, rootTarget, sameWinrtObject)
        ) {
          entry.callback()
        }
      }
    })
  }

  const notifyThemeListeners = () => {
    runWithBatchCache(() => {
      for (const entry of [...themeListeners]) {
        if (themeListeners.has(entry)) {
          entry.callback()
        }
      }
    })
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

  const isHighContrast = (
    batchCache: ResolutionBatchCache | undefined,
  ): boolean => {
    if (batchCache?.highContrastResolved) {
      return batchCache.highContrast
    }
    let result = false
    if (bindings.AccessibilitySettings) {
      if (themeListeners.size > 0) {
        result = Boolean(getAccessibilitySettings()?.highContrast)
      }
      else {
        const transient = new bindings.AccessibilitySettings()
        let readError: unknown
        try {
          result = transient.highContrast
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
      }
    }
    if (batchCache) {
      batchCache.highContrastResolved = true
      batchCache.highContrast = result
    }
    return result
  }

  const getCurrentApplication = (
    batchCache: ResolutionBatchCache | undefined,
  ): ApplicationType['current'] => {
    if (batchCache?.applicationResolved) {
      return batchCache.application
    }
    const application = bindings.Application?.current ?? null
    if (batchCache) {
      batchCache.applicationResolved = true
      batchCache.application = application
    }
    return application
  }

  const lookupInDictionary = (
    dictionary: ResourceDictionary,
    key: string,
    themeName: string | undefined,
    batchCache: ResolutionBatchCache | undefined,
    lookupKey: string | undefined,
  ): ResourceSnapshot => {
    if (batchCache && lookupKey !== undefined) {
      let perDict = batchCache.dictLookups.get(dictionary)
      if (perDict) {
        const cached = perDict.get(lookupKey)
        if (cached !== undefined) {
          return cached
        }
      }
      else {
        perDict = new Map()
        batchCache.dictLookups.set(dictionary, perDict)
      }
      const resolved = themeName
        ? resolveThemeResource(
            dictionary,
            key,
            themeName,
            sameWinrtObject,
          )
        : resolveStaticResource(
            dictionary,
            key,
            sameWinrtObject,
          )
      perDict.set(lookupKey, resolved)
      return resolved
    }
    return themeName
      ? resolveThemeResource(
          dictionary,
          key,
          themeName,
          sameWinrtObject,
        )
      : resolveStaticResource(
          dictionary,
          key,
          sameWinrtObject,
        )
  }

  const resolveResource: WinUIResourceRuntime['resolveResource'] = (
    key,
    fallback,
    target,
    kind,
  ) => {
    const batchCache = activeBatchCache
    const highContrast =
      kind === 'theme' && isHighContrast(batchCache)
    const needElementTheme = kind === 'theme' && !highContrast
    const application = getCurrentApplication(batchCache)
    const appResources = application?.resources
    const ancestorContext = collectElementAncestorContext(
      target,
      needElementTheme,
      bindings.ElementTheme,
      appResources,
      sameWinrtObject,
      batchCache?.ancestorContexts,
    )
    const elementDictionaries = ancestorContext.dictionaries
    const includeAppResources =
      appResources !== undefined && !ancestorContext.includesAppResources

    if (elementDictionaries.length === 0 && !includeAppResources) {
      if (fallback !== undefined) {
        return fallback
      }
      throw new Error(
        `No resource dictionaries are available while resolving "${key}".`,
      )
    }

    let themeName: string | undefined
    if (kind === 'theme') {
      if (highContrast) {
        themeName = 'HighContrast'
      }
      else if (ancestorContext.explicitTheme !== undefined) {
        themeName = ancestorContext.explicitTheme
      }
      else {
        const actual = matchElementTheme(
          (target as FrameworkElement).actualTheme,
          bindings.ElementTheme,
        )
        if (actual !== undefined) {
          themeName = actual
        }
        else {
          themeName = enumMatches(
            application?.requestedTheme,
            bindings.ApplicationTheme?.Dark,
            'Dark',
          )
            ? 'Dark'
            : 'Light'
        }
      }
    }

    const lookupKey = batchCache
      ? `${themeName ?? ''}\0${key}`
      : undefined

    for (let i = 0; i < elementDictionaries.length; i += 1) {
      const resolved = lookupInDictionary(
        elementDictionaries[i]!,
        key,
        themeName,
        batchCache,
        lookupKey,
      )
      if (resolved.exists) {
        return resolved.value
      }
    }

    if (includeAppResources && appResources) {
      const resolved = lookupInDictionary(
        appResources,
        key,
        themeName,
        batchCache,
        lookupKey,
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
      let group = elementObserverGroups.get(target)
      if (!group) {
        group = {
          loadedEntries: new Set(),
          themeEntries: new Set(),
          unsubscribeLoaded: undefined,
          unsubscribeTheme: undefined,
        }
        elementObserverGroups.set(target, group)
      }
      const activeGroup = group
      let addedLoaded = false
      let addedTheme = false
      let active = true

      const cleanup = () => {
        if (!active) {
          return
        }
        active = false
        allListeners.delete(entry)
        themeListeners.delete(entry)
        let firstError: unknown
        if (addedTheme) {
          addedTheme = false
          activeGroup.themeEntries.delete(entry)
          if (
            activeGroup.themeEntries.size === 0 &&
            activeGroup.unsubscribeTheme
          ) {
            const unsub = activeGroup.unsubscribeTheme
            activeGroup.unsubscribeTheme = undefined
            try {
              unsub()
            }
            catch (error) {
              firstError ??= error
            }
          }
        }
        if (addedLoaded) {
          addedLoaded = false
          activeGroup.loadedEntries.delete(entry)
          if (
            activeGroup.loadedEntries.size === 0 &&
            activeGroup.unsubscribeLoaded
          ) {
            const unsub = activeGroup.unsubscribeLoaded
            activeGroup.unsubscribeLoaded = undefined
            try {
              unsub()
            }
            catch (error) {
              firstError ??= error
            }
          }
        }
        if (
          activeGroup.loadedEntries.size === 0 &&
          activeGroup.themeEntries.size === 0
        ) {
          elementObserverGroups.delete(target)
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
        activeGroup.loadedEntries.add(entry)
        addedLoaded = true
        if (
          activeGroup.loadedEntries.size === 1 &&
          !activeGroup.unsubscribeLoaded
        ) {
          const loaded = (target as FrameworkElement).onLoaded?.(
            () => {
              runWithBatchCache(() => {
                for (const listener of [...activeGroup.loadedEntries]) {
                  if (activeGroup.loadedEntries.has(listener)) {
                    listener.callback()
                  }
                }
              })
            },
          )
          if (typeof loaded === 'function') {
            activeGroup.unsubscribeLoaded = loaded
          }
        }
        if (kind === 'theme') {
          activeGroup.themeEntries.add(entry)
          addedTheme = true
          if (
            activeGroup.themeEntries.size === 1 &&
            !activeGroup.unsubscribeTheme
          ) {
            const actualThemeChanged =
              (target as FrameworkElement).onActualThemeChanged?.(
                () => {
                  runWithBatchCache(() => {
                    for (const listener of [...activeGroup.themeEntries]) {
                      if (activeGroup.themeEntries.has(listener)) {
                        listener.callback()
                      }
                    }
                  })
                },
              )
            if (typeof actualThemeChanged === 'function') {
              activeGroup.unsubscribeTheme = actualThemeChanged
            }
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

  const invalidateBatchCache = (clearAncestors: boolean) => {
    if (!activeBatchCache) {
      return
    }
    activeBatchCache.dictLookups.clear()
    if (clearAncestors) {
      activeBatchCache.ancestorContexts.clear()
    }
  }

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
    invalidateBatchCache(true)
    try {
      merged.append(originalDictionary)
    }
    catch (error) {
      element.resources = originalDictionary
      invalidateBatchCache(true)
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
            invalidateBatchCache(true)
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
          removeEntry(state.dictionary, key)
        }
      }
      for (const [key, entry] of resolved) {
        writeEntry(state.dictionary, key, entry)
      }
    }
    catch (error) {
      let rollbackError: unknown
      for (const key of affectedKeys) {
        try {
          removeEntry(state.dictionary, key)
        }
        catch (rollbackFailure) {
          rollbackError ??= rollbackFailure
        }
      }
      for (const [key, entry] of state.currentValues) {
        try {
          writeEntry(state.dictionary, key, entry)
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
    finally {
      invalidateBatchCache(false)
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

import {
  createRenderer,
  isNativeCollection,
  ownedPropertyValue,
  type NativeCollection,
  type NativePropertyConverter,
  type NativePropertySetter,
  type Renderer,
  type RendererOptions,
} from '../renderer/renderer'
import './native-extensions'
import type { DynWinRTRuntime } from '../renderer/dynwinrt-loader'
import type { ProjectedReleaseCallback } from '../renderer/projected-owner'
import {
  createSymbolIcon,
  isIconDescriptor,
} from './icons'
import {
  createFontFamily,
  createSolidColorBrush,
  type FontFamilyConstructor,
  type SolidColorBrushConstructor,
} from './values'
import {
  createWinUIResourceRuntime,
  type WinUIResourceBindings,
} from './winui-resources'

interface ProjectedCollection {
  as(interfaceType: unknown): NativeCollection
}

interface TextBlockInstance {
  text: string
}

interface TextBlockConstructor {
  new (): TextBlockInstance
}

export interface WinUIBindings extends WinUIResourceBindings {
  readonly IVector_UIElement?: unknown
  readonly TextBlock?: TextBlockConstructor
  readonly Grid?: object
  readonly Canvas?: object
  readonly RelativePanel?: object
  readonly VariableSizedWrapGrid?: object
  readonly ToolTipService?: object
  readonly AutomationProperties?: object
  readonly SolidColorBrush?: SolidColorBrushConstructor<object>
  readonly FontFamily?: FontFamilyConstructor<object>
  readonly SymbolIcon?: new (symbol: number) => object
  readonly FontIcon?: new () => {
    glyph: string
    fontSize: number
  }
  readonly releaseProjected?: ProjectedReleaseCallback
  readonly sameWinrtObject?: (
    left: unknown,
    right: unknown,
  ) => boolean
}

export interface AttachedPropertyRegistration {
  readonly owner?: object
  readonly method: string
  readonly optional?: boolean
}

export type AttachedPropertyRegistrations = Record<
  string,
  AttachedPropertyRegistration
>

export type WinUIRendererCapability =
  | 'text'
  | 'uiElementCollections'
  | 'resources'
  | 'resourceOverrides'
  | 'grid'
  | 'canvas'
  | 'relativePanel'
  | 'variableSizedWrapGrid'
  | 'toolTip'
  | 'automation'

export type WinUIRendererCapabilities = Readonly<
  Record<WinUIRendererCapability, boolean>
>

export interface WinUIRendererOptions<
  ReleaseValue = object | null | undefined,
> extends RendererOptions<ReleaseValue> {
  readonly runtime?: DynWinRTRuntime
  readonly attachedProperties?: AttachedPropertyRegistrations
}

export interface WinUIRendererPresetOptions {
  readonly runtime?: DynWinRTRuntime
}

export interface WinUIRendererPreset {
  readonly capabilities: WinUIRendererCapabilities
  createRenderer<ReleaseValue = object>(
    options?: WinUIRendererOptions<ReleaseValue>,
  ): Renderer
}

function hasStaticMethods(
  owner: object | undefined,
  methods: readonly string[],
): boolean {
  const record = owner as Record<string, unknown> | undefined
  return methods.every(
    (method) => typeof record?.[method] === 'function',
  )
}

function createCapabilities(
  bindings: WinUIBindings,
): WinUIRendererCapabilities {
  const resources = Boolean(bindings.Application)
  return Object.freeze({
    text: typeof bindings.TextBlock === 'function',
    uiElementCollections:
      bindings.IVector_UIElement !== undefined,
    resources,
    resourceOverrides:
      resources &&
      typeof bindings.ResourceDictionary === 'function',
    grid: hasStaticMethods(bindings.Grid, [
      'setRow',
      'setColumn',
      'setRowSpan',
      'setColumnSpan',
    ]),
    canvas: hasStaticMethods(bindings.Canvas, [
      'setLeft',
      'setTop',
      'setZIndex',
    ]),
    relativePanel: hasStaticMethods(bindings.RelativePanel, [
      'setAbove',
      'setBelow',
      'setLeftOf',
      'setRightOf',
      'setAlignHorizontalCenterWith',
      'setAlignVerticalCenterWith',
      'setAlignLeftWith',
      'setAlignTopWith',
      'setAlignRightWith',
      'setAlignBottomWith',
      'setAlignLeftWithPanel',
      'setAlignTopWithPanel',
      'setAlignRightWithPanel',
      'setAlignBottomWithPanel',
      'setAlignHorizontalCenterWithPanel',
      'setAlignVerticalCenterWithPanel',
    ]),
    variableSizedWrapGrid: hasStaticMethods(
      bindings.VariableSizedWrapGrid,
      [
        'setRowSpan',
        'setColumnSpan',
      ],
    ),
    toolTip: hasStaticMethods(bindings.ToolTipService, [
      'setToolTip',
      'setPlacement',
      'setPlacementTarget',
    ]),
    automation: hasStaticMethods(
      bindings.AutomationProperties,
      [
        'setAutomationId',
        'setName',
        'setHelpText',
        'setAcceleratorKey',
        'setFullDescription',
        'setAccessibilityView',
        'setLabeledBy',
        'setHeadingLevel',
        'setPositionInSet',
        'setSizeOfSet',
        'setLiveSetting',
        'setIsDialog',
        'setAutomationControlType',
      ],
    ),
  })
}

function missingCapability(
  feature: string,
  bindings: readonly string[],
): Error {
  return new Error(
    `${feature} requires generated WinUI bindings for ${bindings.join(
      ' and ',
    )}. Pass the full generated binding namespace to createWinUIRendererPreset() or createWinUIRenderer().`,
  )
}

export function createWinUIRendererPreset(
  bindings: WinUIBindings,
  presetOptions: WinUIRendererPresetOptions = {},
): WinUIRendererPreset {
  const capabilities = createCapabilities(bindings)
  return Object.freeze({
    capabilities,
    createRenderer<ReleaseValue = object>(
      options: WinUIRendererOptions<ReleaseValue> = {},
    ) {
      const runtime = options.runtime ?? presetOptions.runtime
      return createWinUIRenderer(bindings, {
        ...options,
        ...(runtime !== undefined ? { runtime } : {}),
      })
    },
  })
}

export function createAttachedPropertySetters(
  registrations: AttachedPropertyRegistrations,
): Record<string, NativePropertySetter> {
  const setters: Record<string, NativePropertySetter> = {}
  for (const [property, registration] of Object.entries(registrations)) {
    addStaticSetter(
      setters,
      property,
      registration.owner,
      registration.method,
      registration.optional ?? false,
    )
  }
  return setters
}

function addStaticSetter(
  setters: Record<string, NativePropertySetter>,
  property: string,
  type: object | undefined,
  method: string,
  optional: boolean,
): void {
  const setter = (type as Record<string, unknown> | undefined)?.[method]
  if (typeof setter !== 'function') {
    if (optional) {
      return
    }
    throw new Error(
      `Attached property ${property} requires static method ${method}.`,
    )
  }

  setters[property] = (target, value) => {
    ;(setter as (element: object, value: unknown) => void).call(
      type,
      target,
      value,
    )
  }
}

export function createWinUIAttachedPropertyRegistrations(
  bindings: WinUIBindings,
): AttachedPropertyRegistrations {
  return {
    gridRow: { owner: bindings.Grid, method: 'setRow', optional: true },
    gridColumn: { owner: bindings.Grid, method: 'setColumn', optional: true },
    gridRowSpan: {
      owner: bindings.Grid,
      method: 'setRowSpan',
      optional: true,
    },
    gridColumnSpan: {
      owner: bindings.Grid,
      method: 'setColumnSpan',
      optional: true,
    },
    canvasLeft: {
      owner: bindings.Canvas,
      method: 'setLeft',
      optional: true,
    },
    canvasTop: {
      owner: bindings.Canvas,
      method: 'setTop',
      optional: true,
    },
    canvasZIndex: {
      owner: bindings.Canvas,
      method: 'setZIndex',
      optional: true,
    },
    relativePanelAbove: {
      owner: bindings.RelativePanel,
      method: 'setAbove',
      optional: true,
    },
    relativePanelBelow: {
      owner: bindings.RelativePanel,
      method: 'setBelow',
      optional: true,
    },
    relativePanelLeftOf: {
      owner: bindings.RelativePanel,
      method: 'setLeftOf',
      optional: true,
    },
    relativePanelRightOf: {
      owner: bindings.RelativePanel,
      method: 'setRightOf',
      optional: true,
    },
    relativePanelAlignHorizontalCenterWith: {
      owner: bindings.RelativePanel,
      method: 'setAlignHorizontalCenterWith',
      optional: true,
    },
    relativePanelAlignVerticalCenterWith: {
      owner: bindings.RelativePanel,
      method: 'setAlignVerticalCenterWith',
      optional: true,
    },
    relativePanelAlignLeftWith: {
      owner: bindings.RelativePanel,
      method: 'setAlignLeftWith',
      optional: true,
    },
    relativePanelAlignTopWith: {
      owner: bindings.RelativePanel,
      method: 'setAlignTopWith',
      optional: true,
    },
    relativePanelAlignRightWith: {
      owner: bindings.RelativePanel,
      method: 'setAlignRightWith',
      optional: true,
    },
    relativePanelAlignBottomWith: {
      owner: bindings.RelativePanel,
      method: 'setAlignBottomWith',
      optional: true,
    },
    relativePanelAlignLeftWithPanel: {
      owner: bindings.RelativePanel,
      method: 'setAlignLeftWithPanel',
      optional: true,
    },
    relativePanelAlignTopWithPanel: {
      owner: bindings.RelativePanel,
      method: 'setAlignTopWithPanel',
      optional: true,
    },
    relativePanelAlignRightWithPanel: {
      owner: bindings.RelativePanel,
      method: 'setAlignRightWithPanel',
      optional: true,
    },
    relativePanelAlignBottomWithPanel: {
      owner: bindings.RelativePanel,
      method: 'setAlignBottomWithPanel',
      optional: true,
    },
    relativePanelAlignHorizontalCenterWithPanel: {
      owner: bindings.RelativePanel,
      method: 'setAlignHorizontalCenterWithPanel',
      optional: true,
    },
    relativePanelAlignVerticalCenterWithPanel: {
      owner: bindings.RelativePanel,
      method: 'setAlignVerticalCenterWithPanel',
      optional: true,
    },
    variableSizedWrapGridRowSpan: {
      owner: bindings.VariableSizedWrapGrid,
      method: 'setRowSpan',
      optional: true,
    },
    variableSizedWrapGridColumnSpan: {
      owner: bindings.VariableSizedWrapGrid,
      method: 'setColumnSpan',
      optional: true,
    },
    toolTip: {
      owner: bindings.ToolTipService,
      method: 'setToolTip',
      optional: true,
    },
    toolTipPlacement: {
      owner: bindings.ToolTipService,
      method: 'setPlacement',
      optional: true,
    },
    toolTipPlacementTarget: {
      owner: bindings.ToolTipService,
      method: 'setPlacementTarget',
      optional: true,
    },
    automationId: {
      owner: bindings.AutomationProperties,
      method: 'setAutomationId',
      optional: true,
    },
    automationName: {
      owner: bindings.AutomationProperties,
      method: 'setName',
      optional: true,
    },
    automationHelpText: {
      owner: bindings.AutomationProperties,
      method: 'setHelpText',
      optional: true,
    },
    automationAcceleratorKey: {
      owner: bindings.AutomationProperties,
      method: 'setAcceleratorKey',
      optional: true,
    },
    automationFullDescription: {
      owner: bindings.AutomationProperties,
      method: 'setFullDescription',
      optional: true,
    },
    automationAccessibilityView: {
      owner: bindings.AutomationProperties,
      method: 'setAccessibilityView',
      optional: true,
    },
    automationLabeledBy: {
      owner: bindings.AutomationProperties,
      method: 'setLabeledBy',
      optional: true,
    },
    automationHeadingLevel: {
      owner: bindings.AutomationProperties,
      method: 'setHeadingLevel',
      optional: true,
    },
    automationPositionInSet: {
      owner: bindings.AutomationProperties,
      method: 'setPositionInSet',
      optional: true,
    },
    automationSizeOfSet: {
      owner: bindings.AutomationProperties,
      method: 'setSizeOfSet',
      optional: true,
    },
    automationLiveSetting: {
      owner: bindings.AutomationProperties,
      method: 'setLiveSetting',
      optional: true,
    },
    automationIsDialog: {
      owner: bindings.AutomationProperties,
      method: 'setIsDialog',
      optional: true,
    },
    automationControlType: {
      owner: bindings.AutomationProperties,
      method: 'setAutomationControlType',
      optional: true,
    },
  }
}

function isWinUIColor(value: unknown): value is WinUIColor {
  if (
    typeof value !== 'object' ||
    value === null ||
    '_obj' in value ||
    Array.isArray(value)
  ) {
    return false
  }
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.a === 'number' &&
    typeof candidate.r === 'number' &&
    typeof candidate.g === 'number' &&
    typeof candidate.b === 'number'
  )
}

export function createWinUIPropertyConverters(
  bindings: WinUIBindings,
): Record<string, NativePropertyConverter> {
  const resolveRelease = (
    contextRelease?: (value: object) => void,
  ): ((value: object) => void) | undefined =>
    contextRelease ??
    (bindings.releaseProjected as
      | ((value: object) => void)
      | undefined)
  const primitiveText = (
    property: string,
  ): NativePropertyConverter => (
    _target,
    value,
    _property,
    context,
  ) => {
    if (
      typeof value !== 'string' &&
      typeof value !== 'number' &&
      typeof value !== 'bigint'
    ) {
      return value
    }
    if (!bindings.TextBlock) {
      throw missingCapability(
        `Primitive ${property} conversion`,
        ['TextBlock'],
      )
    }
    const text = String(value)
    if (context?.previousOwned instanceof bindings.TextBlock) {
      context.previousOwned.text = text
      return ownedPropertyValue(context.previousOwned)
    }
    const textBlock = new bindings.TextBlock()
    try {
      textBlock.text = text
    }
    catch (error) {
      const release = resolveRelease(context?.releaseProjected)
      if (release) {
        let releaseError: unknown
        try {
          release(textBlock)
        }
        catch (failure) {
          releaseError = failure
        }
        if (releaseError !== undefined) {
          throw new AggregateError(
            [error, releaseError],
            `Primitive ${property} TextBlock setup and cleanup failed.`,
          )
        }
      }
      throw error
    }
    return ownedPropertyValue(textBlock)
  }
  const brushConverter = (
    property: string,
  ): NativePropertyConverter => (_target, value) => {
    if (
      !isWinUIColor(value) ||
      (bindings.SolidColorBrush &&
        value instanceof bindings.SolidColorBrush)
    ) {
      return value
    }
    if (!bindings.SolidColorBrush) {
      throw missingCapability(
        `Color ${property} conversion`,
        ['SolidColorBrush'],
      )
    }
    const brush = createSolidColorBrush(
      bindings.SolidColorBrush,
      value,
    )
    return ownedPropertyValue(brush)
  }
  const iconConverter = (
    property: string,
  ): NativePropertyConverter => (
    _target,
    value,
    _property,
    context,
  ) => {
    if (!isIconDescriptor(value)) {
      return value
    }
    if (value.__dynwinrtIcon === 'symbol') {
      if (!bindings.SymbolIcon) {
        throw missingCapability(
          `SymbolIcon ${property} conversion`,
          ['SymbolIcon'],
        )
      }
      const icon = createSymbolIcon(
        bindings.SymbolIcon,
        value.symbol,
      )
      return ownedPropertyValue(icon)
    }
    if (!bindings.FontIcon) {
      throw missingCapability(
        `FontIcon ${property} conversion`,
        ['FontIcon'],
      )
    }
    const release = resolveRelease(context?.releaseProjected)
    let ownedFontFamily: object | undefined
    let resolvedFontFamily: unknown = value.fontFamily
    if (typeof value.fontFamily === 'string') {
      if (!bindings.FontFamily) {
        throw missingCapability(
          `FontIcon ${property} fontFamily conversion`,
          ['FontFamily'],
        )
      }
      ownedFontFamily = createFontFamily(
        bindings.FontFamily,
        value.fontFamily,
      )
      resolvedFontFamily = ownedFontFamily
    }
    let icon: object
    try {
      const created = new bindings.FontIcon()
      created.glyph = value.glyph
      if (resolvedFontFamily !== undefined) {
        ;(created as Record<string, unknown>).fontFamily =
          resolvedFontFamily
      }
      if (value.fontSize !== undefined) {
        created.fontSize = value.fontSize
      }
      icon = created
    }
    catch (error) {
      if (ownedFontFamily && release) {
        let releaseError: unknown
        try {
          release(ownedFontFamily)
        }
        catch (failure) {
          releaseError = failure
        }
        if (releaseError !== undefined) {
          throw new AggregateError(
            [error, releaseError],
            `FontIcon ${property} creation and FontFamily cleanup failed.`,
          )
        }
      }
      throw error
    }
    if (!ownedFontFamily) {
      return ownedPropertyValue(icon)
    }
    return ownedPropertyValue(icon, () => {
      if (!release) {
        return
      }
      let firstError: unknown
      try {
        release(icon)
      }
      catch (error) {
        firstError = error
      }
      try {
        release(ownedFontFamily)
      }
      catch (error) {
        firstError ??= error
      }
      if (firstError !== undefined) {
        throw firstError
      }
    })
  }
  const converters: Record<string, NativePropertyConverter> = {
    content: primitiveText('content'),
    header: primitiveText('header'),
    onContent: primitiveText('onContent'),
    offContent: primitiveText('offContent'),
    toolTip: primitiveText('toolTip'),
    background: brushConverter('background'),
    foreground: brushConverter('foreground'),
    borderBrush: brushConverter('borderBrush'),
    fill: brushConverter('fill'),
    stroke: brushConverter('stroke'),
    fontFamily: (_target, value) => {
      if (typeof value !== 'string') {
        return value
      }
      if (!bindings.FontFamily) {
        throw missingCapability(
          'FontFamily conversion',
          ['FontFamily'],
        )
      }
      const fontFamily = createFontFamily(
        bindings.FontFamily,
        value,
      )
      return ownedPropertyValue(fontFamily)
    },
    icon: iconConverter('icon'),
    queryIcon: iconConverter('queryIcon'),
  }

  return converters
}

export interface WinUIThickness {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

export interface WinUICornerRadius {
  readonly topLeft: number
  readonly topRight: number
  readonly bottomRight: number
  readonly bottomLeft: number
}

export interface WinUIColor {
  readonly a: number
  readonly r: number
  readonly g: number
  readonly b: number
}

export interface WinUIDateTime {
  readonly universalTime: bigint
}

export interface WinUITimeSpan {
  readonly duration: bigint
}

export function thickness(
  value: number,
): WinUIThickness
export function thickness(
  horizontal: number,
  vertical: number,
): WinUIThickness
export function thickness(
  left: number,
  top: number,
  right: number,
  bottom: number,
): WinUIThickness
export function thickness(
  first: number,
  second = first,
  third = first,
  fourth = second,
): WinUIThickness {
  if (arguments.length === 2) {
    return {
      left: first,
      top: second,
      right: first,
      bottom: second,
    }
  }

  return {
    left: first,
    top: second,
    right: third,
    bottom: fourth,
  }
}

export function cornerRadius(
  value: number,
): WinUICornerRadius {
  return {
    topLeft: value,
    topRight: value,
    bottomRight: value,
    bottomLeft: value,
  }
}

export function color(
  r: number,
  g: number,
  b: number,
  a = 255,
): WinUIColor {
  return { a, r, g, b }
}

export function createWinUIRenderer<
  ReleaseValue = object,
>(
  bindings: WinUIBindings,
  options: WinUIRendererOptions<ReleaseValue> = {},
): Renderer {
  const releaseProjected =
    (options.releaseProjected ??
      bindings.releaseProjected ??
      options.releaseNative) as
      | ((value: object) => void)
      | undefined
  const sameWinrtObject =
    options.sameWinrtObject ??
    options.runtime?.sameWinrtObject ??
    bindings.sameWinrtObject
  const resourceRuntime = createWinUIResourceRuntime(
    bindings,
    options.resolveResource,
    releaseProjected,
    sameWinrtObject,
  )
  const observeResourceChanges =
    resourceRuntime || options.observeResourceChanges
      ? (
          target: object,
          callback: () => void,
          kind: 'static' | 'theme',
        ) => {
          const cleanups: Array<() => void> = []
          try {
            for (const observe of [
              resourceRuntime?.observeResourceChanges,
              options.observeResourceChanges,
            ]) {
              const cleanup = observe?.(target, callback, kind)
              if (typeof cleanup === 'function') {
                cleanups.push(cleanup)
              }
            }
          }
          catch (error) {
            let cleanupError: unknown
            for (const cleanup of cleanups.reverse()) {
              try {
                cleanup()
              }
              catch (failure) {
                cleanupError ??= failure
              }
            }
            if (cleanupError !== undefined) {
              throw new AggregateError(
                [error, cleanupError],
                'Resource observers failed to initialize and roll back.',
              )
            }
            throw error
          }
          return () => {
            let firstError: unknown
            for (const cleanup of cleanups.reverse()) {
              try {
                cleanup()
              }
              catch (error) {
                firstError ??= error
              }
            }
            if (firstError !== undefined) {
              throw firstError
            }
          }
        }
      : undefined
  const propertySetters = {
    ...createAttachedPropertySetters({
      ...createWinUIAttachedPropertyRegistrations(bindings),
      ...options.attachedProperties,
    }),
    ...(resourceRuntime
      ? { resourceOverrides: resourceRuntime.resourceOverridesSetter }
      : {}),
    ...options.propertySetters,
  }
  const propertyConverters = {
    ...createWinUIPropertyConverters(bindings),
    ...options.propertyConverters,
  }

  return createRenderer({
    ...(options as WinUIRendererOptions),
    ...(releaseProjected !== undefined
      ? { releaseProjected }
      : {}),
    ...(sameWinrtObject !== undefined
      ? { sameWinrtObject }
      : {}),
    propertySetters,
    propertyConverters,
    asCollection:
      options.asCollection ??
      ((value) => {
        if (isNativeCollection(value)) {
          return value
        }
        const projected =
          value as Partial<ProjectedCollection> | null
        if (typeof projected?.as !== 'function') {
          return null
        }
        if (!bindings.IVector_UIElement) {
          throw missingCapability(
            'Projected UIElement collection conversion',
            ['IVector_UIElement'],
          )
        }
        return projected.as(
          bindings.IVector_UIElement,
        )
      }),
    createText:
      options.createText ??
      ((value) => {
        if (!bindings.TextBlock) {
          throw missingCapability(
            'Primitive JSX child conversion',
            ['TextBlock'],
          )
        }
        const textBlock = new bindings.TextBlock()
        textBlock.text = value
        return textBlock
      }),
    resolveResource:
      options.resolveResource ??
      resourceRuntime?.resolveResource,
    observeResourceChanges:
      observeResourceChanges,
    getResourceObservationKind:
      resourceRuntime || options.getResourceObservationKind
        ? (property, value, target) =>
            resourceRuntime?.getResourceObservationKind(
              property,
              value,
              target,
            ) ??
            options.getResourceObservationKind?.(
              property,
              value,
              target,
            )
        : undefined,
  })
}

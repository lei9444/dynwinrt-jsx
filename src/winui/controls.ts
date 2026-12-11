import {
  effect,
  onBeforeCleanup,
  onCleanup,
  readSignal,
  signal,
  untrack,
  type MaybeSignal,
} from '../core/reactive'
import {
  createVNode,
  type Child,
  type Component,
  type Key,
} from '../core/vnode'
import {
  adapter,
  type NativePropertyAdapter,
  type NativePropertyPhase,
} from '../renderer/adapters'
import {
  getNativeComponentMetadata,
  native,
  setRef,
  type NativeComponent,
  type NativeComponentOptions,
  type NativeComponentProps,
  type NativeConstructor,
  type NativeConstructorKeys,
  type Ref,
} from '../renderer/native'
import {
  replaceNativeCollection,
  requireNativeArray,
  requireNativeCollection,
} from '../renderer/native-collection'
import type { NativeCollection } from '../renderer/renderer'
import {
  createGridControl,
  type GridLayoutProps,
} from './grid'
import {
  createItemsRepeaterControl,
  createVirtualizedItemsControl,
  type VirtualizedItemsInstance,
  type VirtualizedItemsProps,
} from './items-repeater'
import {
  coerceSelectedIndex,
} from './selector'
import {
  createSelectorBarControl,
  type SelectorBarProps,
} from './selector-bar'
import type {
  WinUIColor,
  WinUIDateTime,
  WinUITimeSpan,
} from './winui'
import type { DynWinRTRuntime } from '../runtime/dynwinrt-loader'

interface RowDefinitionLike {
  height: { readonly value: number; readonly gridUnitType: number }
  minHeight: number
  maxHeight: number
}

interface ColumnDefinitionLike {
  width: { readonly value: number; readonly gridUnitType: number }
  minWidth: number
  maxWidth: number
}

interface GridLike {
  readonly rowDefinitions: unknown
  readonly columnDefinitions: unknown
}

interface SelectorLike {
  readonly items: unknown
  selectedIndex: number
}

interface SelectorBarLike<Item extends object = object> {
  readonly items: NativeCollection | null
  selectedItem: Item | null
  onSelectionChanged(callback: (...args: unknown[]) => void): () => void
}

interface NavigationViewLike {
  readonly menuItems: unknown
  readonly footerMenuItems: unknown
}

interface TabViewLike {
  readonly tabItems: unknown
  selectedIndex: number
}

interface TreeViewLike {
  readonly rootNodes: unknown
}

interface CommandBarLike {
  readonly primaryCommands: unknown
  readonly secondaryCommands: unknown
}

interface AnnotatedScrollBarLike {
  readonly labels: unknown
}

interface ObservableVectorLike extends NativeCollection {
  readonly _obj?: unknown
}

interface ObservableVectorFactoryLike {
  create(items: unknown[]): ObservableVectorLike & object
}

interface ElementFactoryLike {
  create(
    getElement: (args: { readonly data: unknown }) => object,
    recycleElement: (args: {
      readonly element: object | null | undefined
    }) => void,
  ): {
    releaseCallbacks(): void
  }
}

interface ContentControlHostLike {
  content: unknown
}

interface ItemContainerHostLike {
  isEnabled: boolean
  child: unknown
}

interface PropertyChangedTarget {
  registerPropertyChangedCallback?(
    property: unknown,
    callback: (sender: unknown, property: unknown) => void,
  ): bigint
  unregisterPropertyChangedCallback?(
    property: unknown,
    token: bigint,
  ): void
}

export interface WinUIHeaderSlotProps {
  readonly header?: Child
}

export interface WinUIHeaderFooterSlotProps {
  readonly header?: Child
  readonly footer?: Child
}

export interface WinUISelectedIndexProps<Instance> {
  readonly selectedIndex?: MaybeSignal<number>
  readonly onSelectedIndexChange?: MaybeSignal<
    (index: number, sender: Instance) => void
  >
}

export interface WinUINavigationViewProps<Instance> {
  readonly menuItems?: MaybeSignal<readonly object[]>
  readonly footerMenuItems?: MaybeSignal<readonly object[]>
  readonly header?: Child
  readonly onIsPaneOpenChange?: MaybeSignal<
    (isPaneOpen: boolean, sender: Instance) => void
  >
}

export interface WinUITabViewProps<Instance>
  extends WinUISelectedIndexProps<Instance> {
  readonly tabStripHeaderContent?: MaybeSignal<Child>
  readonly tabStripFooterContent?: MaybeSignal<Child>
}

export interface WinUITreeViewProps<Node = object> {
  readonly rootNodes?: MaybeSignal<readonly Node[]>
}

export interface WinUIAnnotatedScrollBarProps<Label = object> {
  readonly labelItems?: MaybeSignal<readonly Label[]>
}

export interface WinUICommandBarProps<Instance> {
  readonly secondaryCommands?: MaybeSignal<Child>
  readonly onIsOpenChange?: MaybeSignal<
    (isOpen: boolean, sender: Instance) => void
  >
}

export interface WinUICommandBarFlyoutProps {
  readonly secondaryCommands?: MaybeSignal<Child>
}

export interface WinUISplitViewProps<Instance> {
  readonly paneContent?: MaybeSignal<Child>
  readonly onIsPaneOpenChange?: MaybeSignal<
    (isPaneOpen: boolean, sender: Instance) => void
  >
}

export interface WinUISwipeControlProps {
  readonly leftItemsContent?: MaybeSignal<Child>
  readonly rightItemsContent?: MaybeSignal<Child>
}

export interface WinUISwipeItemsProps {
  readonly children?: Child
}

export interface WinUISemanticZoomProps<Instance> {
  readonly zoomedInContent?: MaybeSignal<Child>
  readonly zoomedOutContent?: MaybeSignal<Child>
  readonly onIsZoomedInViewActiveChange?: MaybeSignal<
    (isZoomedInViewActive: boolean, sender: Instance) => void
  >
}

export interface WinUITitleBarProps {
  readonly leftHeaderContent?: MaybeSignal<Child>
  readonly rightHeaderContent?: MaybeSignal<Child>
}

export interface WinUIInfoBarProps<Instance> {
  readonly action?: MaybeSignal<Child>
  readonly onIsOpenChange?: MaybeSignal<
    (isOpen: boolean, sender: Instance) => void
  >
}

export interface WinUITeachingTipProps<Instance> {
  readonly onIsOpenChange?: MaybeSignal<
    (isOpen: boolean, sender: Instance) => void
  >
}

export interface WinUIContentDialogProps {
  readonly title?: Child
}

export interface WinUIExpanderProps<Instance> {
  readonly header?: Child
  readonly onIsExpandedChange?: MaybeSignal<
    (isExpanded: boolean, sender: Instance) => void
  >
}

export interface WinUISliderProps<Instance> {
  readonly header?: Child
  readonly onValueChange?: MaybeSignal<
    (value: number, sender: Instance) => void
  >
}

export interface WinUINumberBoxProps<Instance> {
  readonly header?: Child
  readonly onValueChange?: MaybeSignal<
    (value: number, sender: Instance) => void
  >
}

export interface WinUICheckBoxProps<Instance> {
  readonly onIsCheckedChange?: MaybeSignal<
    (value: boolean | null, sender: Instance) => void
  >
}

export interface WinUIToggleSplitButtonProps<Instance> {
  readonly onIsCheckedChange?: MaybeSignal<
    (value: boolean, sender: Instance) => void
  >
}

export interface WinUIToggleSwitchProps<Instance> {
  readonly header?: Child
  readonly onIsOnChange?: MaybeSignal<
    (isOn: boolean, sender: Instance) => void
  >
}

export interface WinUITextBoxProps<Instance> {
  readonly header?: Child
  readonly onTextChange?: MaybeSignal<
    (text: string, sender: Instance) => void
  >
}

export interface WinUIPasswordBoxProps<Instance> {
  readonly header?: Child
  readonly onPasswordChange?: MaybeSignal<
    (password: string, sender: Instance) => void
  >
}

export interface WinUIBreadcrumbBarProps {
  readonly items?: MaybeSignal<readonly unknown[]>
}

export interface WinUIRatingControlProps<Instance> {
  readonly onValueChange?: MaybeSignal<
    (value: number, sender: Instance) => void
  >
}

export interface WinUIColorPickerProps<Instance> {
  readonly onColorChange?: MaybeSignal<
    (color: WinUIColor, sender: Instance) => void
  >
}

export interface WinUIPipsPagerProps<Instance> {
  readonly onSelectedPageIndexChange?: MaybeSignal<
    (index: number, sender: Instance) => void
  >
}

export interface WinUICalendarDatePickerProps<Instance> {
  readonly header?: Child
  readonly onDateChange?: MaybeSignal<
    (date: WinUIDateTime | null, sender: Instance) => void
  >
}

export interface WinUIDatePickerProps<Instance> {
  readonly header?: Child
  readonly onDateChange?: MaybeSignal<
    (date: WinUIDateTime, sender: Instance) => void
  >
  readonly onSelectedDateChange?: MaybeSignal<
    (date: WinUIDateTime | null, sender: Instance) => void
  >
}

export interface WinUITimePickerProps<Instance> {
  readonly header?: Child
  readonly onTimeChange?: MaybeSignal<
    (time: WinUITimeSpan, sender: Instance) => void
  >
  readonly onSelectedTimeChange?: MaybeSignal<
    (time: WinUITimeSpan | null, sender: Instance) => void
  >
}

export type WinUIComboBoxProps<Instance extends object> =
  & Omit<
      NativeComponentProps<
        Instance,
        WinUIHeaderSlotProps & WinUISelectedIndexProps<Instance>
      >,
      'selectedItem'
    >

export type WinUIPivotProps<Instance extends object> =
  & Omit<
      NativeComponentProps<
        Instance,
        {
          readonly leftHeader?: Child
          readonly rightHeader?: Child
        } & WinUISelectedIndexProps<Instance>
      >,
      'selectedItem'
    >

export interface WinUIVirtualizedControlComponent<
  Instance extends VirtualizedItemsInstance,
> {
  <Item>(props: VirtualizedItemsProps<Instance, Item>): Child
  readonly displayName: string
}

export interface WinUIComponentWithDisplayName<Props>
  extends Component<Props> {
  readonly displayName: string
}

type ProjectedPublicInstance<Constructor extends NativeConstructor<object>> =
  Constructor extends { from(obj: never): infer Public extends object }
    ? Public
    : Constructor extends NativeConstructor<infer Instance extends object>
      ? Instance extends { dispose(): void }
        ? {
            [Key in Exclude<keyof Instance, 'dispose' | symbol>]:
              Instance[Key]
          }
        : Instance
      : object

type BuiltInGridComponent<
  Instance extends object,
  Bindings extends object,
> =
  Bindings extends {
    readonly RowDefinition: NativeConstructor<RowDefinitionLike>
    readonly ColumnDefinition: NativeConstructor<ColumnDefinitionLike>
  }
    ? Instance extends GridLike
      ? NativeComponent<
          Instance,
          GridLayoutProps<
            ProjectedPublicInstance<Bindings['RowDefinition']>,
            ProjectedPublicInstance<Bindings['ColumnDefinition']>
          >
        >
      : NativeComponent<Instance>
    : NativeComponent<Instance>

type BuiltInItemsRepeaterComponent<
  Instance extends object,
  Bindings extends object,
> =
  Instance extends VirtualizedItemsInstance
    ? Bindings extends {
        readonly ContentControl: NativeConstructor<ContentControlHostLike>
        readonly IElementFactory: ElementFactoryLike
        readonly IObservableVector_Object: ObservableVectorFactoryLike
      }
      ? WinUIVirtualizedControlComponent<Instance>
      : NativeComponent<Instance>
    : NativeComponent<Instance>

type BuiltInItemsViewComponent<
  Instance extends object,
  Bindings extends object,
> =
  Instance extends VirtualizedItemsInstance
    ? Bindings extends {
        readonly ItemContainer: NativeConstructor<ItemContainerHostLike>
        readonly ContentControl: NativeConstructor<ContentControlHostLike>
        readonly IElementFactory: ElementFactoryLike
        readonly IObservableVector_Object: ObservableVectorFactoryLike
      }
      ? WinUIVirtualizedControlComponent<Instance>
      : NativeComponent<Instance>
    : NativeComponent<Instance>

type BuiltInSelectorBarComponent<Instance extends object> =
  Instance extends SelectorBarLike<infer Item>
    ? WinUIComponentWithDisplayName<SelectorBarProps<Instance, Item>>
    : NativeComponent<Instance>

type BuiltInTreeViewComponent<
  Instance extends object,
  Bindings extends object,
> =
  Instance extends TreeViewLike
    ? Bindings extends {
        readonly TreeViewNode: NativeConstructor<object>
      }
      ? NativeComponent<
          Instance,
          WinUITreeViewProps<
            ProjectedPublicInstance<Bindings['TreeViewNode']>
          >
        >
      : NativeComponent<Instance, WinUITreeViewProps<object>>
    : NativeComponent<Instance>

type BuiltInAnnotatedScrollBarComponent<
  Instance extends object,
  Bindings extends object,
> =
  Instance extends AnnotatedScrollBarLike
    ? Bindings extends {
        readonly AnnotatedScrollBarLabel: NativeConstructor<object>
      }
      ? NativeComponent<
          Instance,
          WinUIAnnotatedScrollBarProps<
            ProjectedPublicInstance<Bindings['AnnotatedScrollBarLabel']>
          >
        >
      : NativeComponent<Instance, WinUIAnnotatedScrollBarProps<object>>
    : NativeComponent<Instance>

type BuiltInBreadcrumbBarComponent<
  Instance extends object,
  Bindings extends object,
> =
  Instance extends { itemsSource: unknown }
    ? Bindings extends {
        readonly IObservableVector_Object: ObservableVectorFactoryLike
      }
      ? WinUIComponentWithDisplayName<
          NativeComponentProps<Instance, WinUIBreadcrumbBarProps>
        >
      : NativeComponent<Instance>
    : NativeComponent<Instance>

type BuiltInWinUIControl<
  Name extends PropertyKey,
  Instance extends object,
  Bindings extends object,
> =
  Name extends 'Grid'
    ? BuiltInGridComponent<Instance, Bindings>
  : Name extends 'ComboBox'
    ? Instance extends SelectorLike
      ? WinUIComponentWithDisplayName<WinUIComboBoxProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'ListView'
    ? Instance extends SelectorLike
      ? NativeComponent<
          Instance,
          WinUIHeaderFooterSlotProps & WinUISelectedIndexProps<Instance>
        >
      : NativeComponent<Instance>
  : Name extends 'GridView'
    ? Instance extends SelectorLike
      ? NativeComponent<
          Instance,
          WinUIHeaderFooterSlotProps & WinUISelectedIndexProps<Instance>
        >
      : NativeComponent<Instance>
  : Name extends 'FlipView'
    ? Instance extends SelectorLike
      ? NativeComponent<Instance, WinUISelectedIndexProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'Pivot'
    ? Instance extends SelectorLike
      ? WinUIComponentWithDisplayName<WinUIPivotProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'RadioButtons'
    ? Instance extends SelectorLike
      ? NativeComponent<
          Instance,
          WinUIHeaderSlotProps & WinUISelectedIndexProps<Instance>
        >
      : NativeComponent<Instance>
  : Name extends 'SelectorBar'
    ? BuiltInSelectorBarComponent<Instance>
  : Name extends 'NavigationView'
    ? Instance extends NavigationViewLike
      ? NativeComponent<Instance, WinUINavigationViewProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'TabView'
    ? Instance extends TabViewLike
      ? NativeComponent<Instance, WinUITabViewProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'TreeView'
    ? BuiltInTreeViewComponent<Instance, Bindings>
  : Name extends 'ItemsRepeater'
    ? BuiltInItemsRepeaterComponent<Instance, Bindings>
  : Name extends 'ItemsView'
    ? BuiltInItemsViewComponent<Instance, Bindings>
  : Name extends 'BreadcrumbBar'
    ? BuiltInBreadcrumbBarComponent<Instance, Bindings>
  : Name extends 'Slider'
    ? Instance extends { value: number }
      ? NativeComponent<Instance, WinUISliderProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'NumberBox'
    ? Instance extends { value: number }
      ? NativeComponent<Instance, WinUINumberBoxProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'CheckBox' | 'ToggleButton' | 'RadioButton'
    ? Instance extends { isChecked: unknown }
      ? NativeComponent<Instance, WinUICheckBoxProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'ToggleSplitButton'
    ? Instance extends { isChecked: boolean }
      ? NativeComponent<Instance, WinUIToggleSplitButtonProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'ToggleSwitch'
    ? Instance extends { isOn: boolean }
      ? NativeComponent<Instance, WinUIToggleSwitchProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'TextBox' | 'AutoSuggestBox'
    ? Instance extends { text: string }
      ? NativeComponent<Instance, WinUITextBoxProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'PasswordBox'
    ? Instance extends { password: string }
      ? NativeComponent<Instance, WinUIPasswordBoxProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'RatingControl'
    ? Instance extends { value: number }
      ? NativeComponent<Instance, WinUIRatingControlProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'ColorPicker'
    ? Instance extends { color: WinUIColor }
      ? NativeComponent<Instance, WinUIColorPickerProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'PipsPager'
    ? Instance extends { selectedPageIndex: number }
      ? NativeComponent<Instance, WinUIPipsPagerProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'CalendarDatePicker'
    ? Instance extends { date: unknown }
      ? NativeComponent<Instance, WinUICalendarDatePickerProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'DatePicker'
    ? Instance extends { date: unknown; selectedDate: unknown }
      ? NativeComponent<Instance, WinUIDatePickerProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'TimePicker'
    ? Instance extends { time: unknown; selectedTime: unknown }
      ? NativeComponent<Instance, WinUITimePickerProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'Expander'
    ? Instance extends { isExpanded: boolean }
      ? NativeComponent<Instance, WinUIExpanderProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'SplitView'
    ? Instance extends { pane: unknown }
      ? NativeComponent<Instance, WinUISplitViewProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'CommandBar'
    ? Instance extends CommandBarLike
      ? NativeComponent<Instance, WinUICommandBarProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'CommandBarFlyout'
    ? Instance extends CommandBarLike
      ? NativeComponent<Instance, WinUICommandBarFlyoutProps>
      : NativeComponent<Instance>
  : Name extends 'TeachingTip'
    ? Instance extends { isOpen: boolean }
      ? NativeComponent<Instance, WinUITeachingTipProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'ContentDialog'
    ? Instance extends { title: unknown }
      ? NativeComponent<Instance, WinUIContentDialogProps>
      : NativeComponent<Instance>
  : Name extends 'InfoBar'
    ? Instance extends { actionButton: unknown }
      ? NativeComponent<Instance, WinUIInfoBarProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'TitleBar'
    ? Instance extends { leftHeader: unknown; rightHeader: unknown }
      ? NativeComponent<Instance, WinUITitleBarProps>
      : NativeComponent<Instance>
  : Name extends 'SwipeItems'
    ? NativeComponent<Instance, WinUISwipeItemsProps>
  : Name extends 'SwipeControl'
    ? Instance extends { leftItems: unknown; rightItems: unknown }
      ? NativeComponent<Instance, WinUISwipeControlProps>
      : NativeComponent<Instance>
  : Name extends 'SemanticZoom'
    ? Instance extends { zoomedInView: unknown; zoomedOutView: unknown }
      ? NativeComponent<Instance, WinUISemanticZoomProps<Instance>>
      : NativeComponent<Instance>
  : Name extends 'AnnotatedScrollBar'
    ? BuiltInAnnotatedScrollBarComponent<Instance, Bindings>
  : NativeComponent<Instance>

export type WinUIControlAdapterOverrides<Bindings extends object> = {
  readonly [Name in NativeConstructorKeys<Bindings>]?:
    Bindings[Name] extends NativeConstructor<infer Instance extends object>
      ? NativeComponentOptions<Instance>
      : never
}

export interface WinUIControlsOptions<
  Bindings extends object,
  Overrides extends Record<string, unknown> = {},
> {
  readonly overrides?: Overrides
  readonly adapters?: WinUIControlAdapterOverrides<Bindings>
  readonly runtime?: DynWinRTRuntime
}

export type WinUIControls<
  Bindings extends object,
  Overrides extends Record<string, unknown> = {},
> =
  & {
      readonly [Name in Exclude<
        NativeConstructorKeys<Bindings>,
        keyof Overrides
      >]:
        Bindings[Name] extends NativeConstructor<
          infer Instance extends object
        >
          ? BuiltInWinUIControl<Name, Instance, Bindings>
          : never
    }
  & {
      readonly [Name in keyof Overrides]: Overrides[Name]
    }

function unwrapBoxedValue(value: unknown): unknown {
  if (
    typeof value === 'object' &&
    value !== null &&
    'value' in value &&
    !('universalTime' in value) &&
    !('duration' in value)
  ) {
    return (value as { readonly value: unknown }).value
  }
  return value
}

function equalsBoxedValue(
  expected: unknown,
  actual: unknown,
): boolean {
  return Object.is(
    unwrapBoxedValue(expected),
    unwrapBoxedValue(actual),
  )
}

function unwrapDateTime(value: unknown): unknown {
  if (value == null) {
    return null
  }
  if (typeof value === 'object') {
    if ('universalTime' in value) {
      return value
    }
    if ('value' in value) {
      const inner = (value as { readonly value: unknown }).value
      if (
        typeof inner === 'object' &&
        inner !== null &&
        'universalTime' in inner
      ) {
        return inner
      }
    }
  }
  return value
}

function equalsDateTime(
  expected: unknown,
  actual: unknown,
): boolean {
  const left = unwrapDateTime(expected)
  const right = unwrapDateTime(actual)
  if (left === right) {
    return true
  }
  if (
    typeof left === 'object' &&
    left !== null &&
    typeof right === 'object' &&
    right !== null &&
    'universalTime' in left &&
    'universalTime' in right
  ) {
    return (
      (left as WinUIDateTime).universalTime ===
      (right as WinUIDateTime).universalTime
    )
  }
  return Object.is(left, right)
}

function unwrapTimeSpan(value: unknown): unknown {
  if (value == null) {
    return null
  }
  if (typeof value === 'object') {
    if ('duration' in value) {
      return value
    }
    if ('value' in value) {
      const inner = (value as { readonly value: unknown }).value
      if (
        typeof inner === 'object' &&
        inner !== null &&
        'duration' in inner
      ) {
        return inner
      }
    }
  }
  return value
}

function equalsTimeSpan(
  expected: unknown,
  actual: unknown,
): boolean {
  const left = unwrapTimeSpan(expected)
  const right = unwrapTimeSpan(actual)
  if (left === right) {
    return true
  }
  if (
    typeof left === 'object' &&
    left !== null &&
    typeof right === 'object' &&
    right !== null &&
    'duration' in left &&
    'duration' in right
  ) {
    return (
      (left as WinUITimeSpan).duration ===
      (right as WinUITimeSpan).duration
    )
  }
  return Object.is(left, right)
}

function equalsColor(
  expected: unknown,
  actual: unknown,
): boolean {
  if (expected === actual) {
    return true
  }
  if (
    typeof expected === 'object' &&
    expected !== null &&
    typeof actual === 'object' &&
    actual !== null &&
    'a' in expected &&
    'r' in expected &&
    'g' in expected &&
    'b' in expected &&
    'a' in actual &&
    'r' in actual &&
    'g' in actual &&
    'b' in actual
  ) {
    const left = expected as WinUIColor
    const right = actual as WinUIColor
    return (
      left.a === right.a &&
      left.r === right.r &&
      left.g === right.g &&
      left.b === right.b
    )
  }
  return Object.is(expected, actual)
}

function subscribeDependencyOrEvents(
  instance: object,
  dependencyProperty: unknown,
  events: readonly string[],
  callback: () => void,
): () => void {
  const target = instance as PropertyChangedTarget &
    Record<string, unknown>
  if (
    dependencyProperty !== undefined &&
    typeof target.registerPropertyChangedCallback === 'function' &&
    typeof target.unregisterPropertyChangedCallback === 'function'
  ) {
    const token = target.registerPropertyChangedCallback(
      dependencyProperty,
      callback,
    )
    return () => {
      target.unregisterPropertyChangedCallback?.(
        dependencyProperty,
        token,
      )
    }
  }

  const cleanups: Array<() => void> = []
  try {
    for (const eventName of events) {
      const subscribe = target[eventName]
      if (typeof subscribe === 'function') {
        const unsubscribe = (
          subscribe as (cb: () => void) => unknown
        ).call(instance, callback)
        if (typeof unsubscribe === 'function') {
          cleanups.push(unsubscribe as () => void)
        }
      }
    }
  }
  catch (error) {
    for (const cleanup of cleanups.reverse()) {
      try {
        cleanup()
      }
      catch {
        // Best-effort rollback of partial subscriptions.
      }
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

function createControlledAdapter(options: {
  readonly property: string
  readonly changeProperty: string
  readonly dependencyProperty?: unknown
  readonly events?: readonly string[]
  readonly phase?: NativePropertyPhase
  readonly read?: (instance: object) => unknown
  readonly write?: (instance: object, value: unknown) => void
  readonly equals?: (expected: unknown, actual: unknown) => boolean
  readonly coerce?: (value: unknown, instance: object) => unknown
  readonly maxPendingWrites?: number
}): NativePropertyAdapter<object> {
  const controlled = adapter.controlled<object>(
    {
      changeProperty: options.changeProperty,
      read:
        options.read ??
        ((instance) =>
          (instance as Record<string, unknown>)[options.property]),
      write:
        options.write ??
        ((instance, value) => {
          ;(instance as Record<string, unknown>)[options.property] =
            value
        }),
      subscribe: (instance, callback) =>
        subscribeDependencyOrEvents(
          instance,
          options.dependencyProperty,
          options.events ?? [],
          callback,
        ),
      echo: 'setterScope',
      ...(options.equals ? { equals: options.equals } : {}),
      ...(options.maxPendingWrites !== undefined
        ? { maxPendingWrites: options.maxPendingWrites }
        : {}),
    },
    options.coerce,
  )
  return options.phase
    ? adapter.withPhase(controlled, options.phase)
    : controlled
}

function requireCollectionProp(
  value: unknown,
  label: string,
): NativeCollection {
  return requireNativeCollection(
    (value as NativeCollection | null | undefined) ?? null,
    label,
  )
}

function createSelectedIndexBuiltinAdapter(
  label: string,
  dependencyProperty: unknown,
): NativePropertyAdapter<object> {
  return createControlledAdapter({
    property: 'selectedIndex',
    changeProperty: 'onSelectedIndexChange',
    dependencyProperty,
    events: ['onSelectionChanged'],
    phase: 'afterChildren',
    coerce: (value) => coerceSelectedIndex(value, label),
    maxPendingWrites: 8,
  })
}

function mergeComponentOptions(
  displayName: string,
  builtIn: NativeComponentOptions<object>,
  custom: NativeComponentOptions<object> | undefined,
): NativeComponentOptions<object> {
  if (!custom) {
    return {
      displayName,
      ...builtIn,
    }
  }
  const adapters =
    builtIn.adapters || custom.adapters
      ? {
          ...builtIn.adapters,
          ...custom.adapters,
        }
      : undefined
  return {
    displayName,
    ...builtIn,
    ...custom,
    ...(adapters ? { adapters } : {}),
  }
}

function attachDisplayName<Target extends object>(
  component: Target,
  displayName: string,
): Target {
  Object.defineProperty(component, 'displayName', {
    value: displayName,
    configurable: true,
  })
  return component
}

function createSelectorGuardWrapper(
  displayName: string,
  constructorType: NativeConstructor<object>,
  options: NativeComponentOptions<object>,
  errorMessage: string,
): Component<Record<string, unknown>> {
  const RawControl = native(constructorType, options)
  const Wrapped = (props: Record<string, unknown>): Child => {
    if (props.selectedItem !== undefined) {
      throw new TypeError(errorMessage)
    }
    return RawControl(props)
  }
  return attachDisplayName(Wrapped, displayName)
}

function createBreadcrumbBarBuiltin(
  constructorType: NativeConstructor<object>,
  vectorFactory: ObservableVectorFactoryLike,
  releaseProjected: ((value: object) => void) | undefined,
  customOptions: NativeComponentOptions<object> | undefined,
): Component<Record<string, unknown>> {
  const RawBreadcrumbBar = native(
    constructorType,
    mergeComponentOptions('BreadcrumbBar', {}, customOptions),
  )

  const MountedBreadcrumbBar = (
    props: Record<string, unknown>,
  ): Child => {
    const {
      items,
      ref: userRef,
      ...rest
    } = props as {
      readonly items: MaybeSignal<readonly unknown[]>
      readonly ref?: Ref<object>
      [key: string]: unknown
    }

    const initialItems = requireNativeArray(
      untrack(() => readSignal(items)),
      'BreadcrumbBar.items',
    )
    const vector = vectorFactory.create([...initialItems])
    const mounted = signal<object | null>(null)
    let disposed = false
    let initialized = false

    const releaseVector = () => {
      if (disposed) {
        return
      }
      disposed = true
      const current = mounted.peek() as
        | { itemsSource?: unknown }
        | null
      let clearError: unknown
      if (current) {
        try {
          current.itemsSource = null
        }
        catch (error) {
          clearError = error
        }
      }
      let vectorClearError: unknown
      try {
        vector.clear()
      }
      catch (error) {
        vectorClearError = error
      }
      let releaseError: unknown
      if (releaseProjected) {
        try {
          releaseProjected(vector)
        }
        catch (error) {
          releaseError = error
        }
      }
      const errors = [
        clearError,
        vectorClearError,
        releaseError,
      ].filter((error) => error !== undefined)
      if (errors.length === 1) {
        throw errors[0]
      }
      if (errors.length > 1) {
        throw new AggregateError(
          errors,
          'BreadcrumbBar items cleanup failed.',
        )
      }
    }

    onBeforeCleanup(releaseVector)
    onCleanup(releaseVector)

    effect(() => {
      const next = readSignal(items)
      if (!initialized) {
        initialized = true
        return
      }
      if (!disposed) {
        replaceNativeCollection(
          vector,
          requireNativeArray(next, 'BreadcrumbBar.items'),
          'BreadcrumbBar.items',
        )
      }
    })

    const handleRef: Ref<object> = (value) => {
      mounted.value = value
      setRef(userRef, value)
    }

    return RawBreadcrumbBar({
      ...rest,
      itemsSource: vector,
      ref: handleRef,
    } as NativeComponentProps<object>)
  }

  const BreadcrumbBar = (
    props: Record<string, unknown>,
  ): Child => {
    if (props.items === undefined) {
      return RawBreadcrumbBar(props)
    }
    if (props.itemsSource !== undefined) {
      throw new TypeError(
        'UI.BreadcrumbBar cannot specify both items and itemsSource.',
      )
    }
    return createVNode(
      MountedBreadcrumbBar,
      props,
      (props.key as Key | undefined) ?? null,
    )
  }

  return attachDisplayName(BreadcrumbBar, 'BreadcrumbBar')
}

function createBuiltinControl(
  name: string,
  constructorType: NativeConstructor<object>,
  bindings: Record<string, unknown>,
  customOptions: NativeComponentOptions<object> | undefined,
  runtime: DynWinRTRuntime | undefined,
): unknown {
  const staticRecord = constructorType as unknown as Record<
    string,
    unknown
  >
  const selectorStatic = bindings.Selector as
    | Record<string, unknown>
    | undefined
  const toggleButtonStatic = bindings.ToggleButton as
    | Record<string, unknown>
    | undefined
  const releaseProjected =
    typeof bindings.releaseProjected === 'function'
      ? (bindings.releaseProjected as (value: object) => void)
      : undefined

  switch (name) {
    case 'Grid': {
      const RowDefinition = bindings.RowDefinition
      const ColumnDefinition = bindings.ColumnDefinition
      if (
        typeof RowDefinition === 'function' &&
        typeof ColumnDefinition === 'function'
      ) {
        const gridComponent = createGridControl({
          Grid: constructorType as NativeConstructor<
            GridLike & {
              readonly rowDefinitions: NativeCollection
              readonly columnDefinitions: NativeCollection
            }
          >,
          RowDefinition:
            RowDefinition as NativeConstructor<RowDefinitionLike>,
          ColumnDefinition:
            ColumnDefinition as NativeConstructor<ColumnDefinitionLike>,
        })
        if (!customOptions) {
          return gridComponent
        }
        const metadata = getNativeComponentMetadata(
          gridComponent as unknown as NativeComponent<
            object,
            object
          >,
        )
        return native(
          constructorType,
          mergeComponentOptions(
            'Grid',
            metadata.options,
            customOptions,
          ),
        )
      }
      break
    }

    case 'ComboBox': {
      const selectedIndexProperty =
        selectorStatic?.selectedIndexProperty ??
        staticRecord.selectedIndexProperty
      return createSelectorGuardWrapper(
        'ComboBox',
        constructorType,
        mergeComponentOptions(
          'ComboBox',
          {
            adapters: {
              header: adapter.slot<object>('header' as never),
              selectedIndex: createSelectedIndexBuiltinAdapter(
                'ComboBox',
                selectedIndexProperty,
              ),
            },
            children: adapter.collectionSlot<object>(
              'items' as never,
            ),
          },
          customOptions,
        ),
        'UI.ComboBox supports controlled selectedIndex only; pass an override or native(ComboBox) for selectedItem.',
      )
    }

    case 'ListView': {
      const selectedIndexProperty =
        selectorStatic?.selectedIndexProperty ??
        staticRecord.selectedIndexProperty
      return native(
        constructorType,
        mergeComponentOptions(
          'ListView',
          {
            adapters: {
              header: adapter.slot<object>('header' as never),
              footer: adapter.slot<object>('footer' as never),
              selectedIndex: createSelectedIndexBuiltinAdapter(
                'ListView',
                selectedIndexProperty,
              ),
            },
            children: adapter.collectionSlot<object>(
              'items' as never,
            ),
          },
          customOptions,
        ),
      )
    }

    case 'GridView': {
      const selectedIndexProperty =
        selectorStatic?.selectedIndexProperty ??
        staticRecord.selectedIndexProperty
      return native(
        constructorType,
        mergeComponentOptions(
          'GridView',
          {
            adapters: {
              header: adapter.slot<object>('header' as never),
              footer: adapter.slot<object>('footer' as never),
              selectedIndex: createSelectedIndexBuiltinAdapter(
                'GridView',
                selectedIndexProperty,
              ),
            },
            children: adapter.collectionSlot<object>(
              'items' as never,
            ),
          },
          customOptions,
        ),
      )
    }

    case 'FlipView': {
      const selectedIndexProperty =
        selectorStatic?.selectedIndexProperty ??
        staticRecord.selectedIndexProperty
      return native(
        constructorType,
        mergeComponentOptions(
          'FlipView',
          {
            adapters: {
              selectedIndex: createSelectedIndexBuiltinAdapter(
                'FlipView',
                selectedIndexProperty,
              ),
            },
            children: adapter.collectionSlot<object>(
              'items' as never,
            ),
          },
          customOptions,
        ),
      )
    }

    case 'Pivot': {
      return createSelectorGuardWrapper(
        'Pivot',
        constructorType,
        mergeComponentOptions(
          'Pivot',
          {
            adapters: {
              leftHeader: adapter.slot<object>(
                'leftHeader' as never,
              ),
              rightHeader: adapter.slot<object>(
                'rightHeader' as never,
              ),
              selectedIndex: createSelectedIndexBuiltinAdapter(
                'Pivot',
                staticRecord.selectedIndexProperty,
              ),
            },
            children: adapter.collectionSlot<object>(
              'items' as never,
            ),
          },
          customOptions,
        ),
        'UI.Pivot supports controlled selectedIndex only; pass an override or native(Pivot) for selectedItem.',
      )
    }

    case 'RadioButtons': {
      return native(
        constructorType,
        mergeComponentOptions(
          'RadioButtons',
          {
            adapters: {
              header: adapter.slot<object>('header' as never),
              selectedIndex: createSelectedIndexBuiltinAdapter(
                'RadioButtons',
                staticRecord.selectedIndexProperty,
              ),
            },
            children: adapter.collectionSlot<object>(
              'items' as never,
            ),
          },
          customOptions,
        ),
      )
    }

    case 'SelectorBar': {
      if (!customOptions) {
        return attachDisplayName(
          createSelectorBarControl({
            SelectorBar:
              constructorType as NativeConstructor<SelectorBarLike>,
          }),
          'SelectorBar',
        )
      }
      break
    }

    case 'NavigationView': {
      return native(
        constructorType,
        mergeComponentOptions(
          'NavigationView',
          {
            adapters: {
              menuItems: adapter.collection<object>({
                get: (instance) =>
                  requireCollectionProp(
                    (instance as NavigationViewLike).menuItems,
                    'NavigationView.menuItems',
                  ),
                label: 'NavigationView menuItems',
              }),
              footerMenuItems: adapter.collection<object>({
                get: (instance) =>
                  requireCollectionProp(
                    (instance as NavigationViewLike)
                      .footerMenuItems,
                    'NavigationView.footerMenuItems',
                  ),
                label: 'NavigationView footerMenuItems',
              }),
              header: adapter.slot<object>('header' as never),
              isPaneOpen: createControlledAdapter({
                property: 'isPaneOpen',
                changeProperty: 'onIsPaneOpenChange',
                dependencyProperty:
                  staticRecord.isPaneOpenProperty,
                events: ['onPaneOpened', 'onPaneClosed'],
                phase: 'afterChildren',
              }),
            },
          },
          customOptions,
        ),
      )
    }

    case 'TabView': {
      return native(
        constructorType,
        mergeComponentOptions(
          'TabView',
          {
            adapters: {
              selectedIndex: createSelectedIndexBuiltinAdapter(
                'TabView',
                staticRecord.selectedIndexProperty,
              ),
              tabStripHeaderContent: adapter.slot<object>(
                'tabStripHeader' as never,
              ),
              tabStripFooterContent: adapter.slot<object>(
                'tabStripFooter' as never,
              ),
            },
            children: adapter.collectionSlotFrom<object>(
              (instance) =>
                (instance as TabViewLike).tabItems,
            ),
          },
          customOptions,
        ),
      )
    }

    case 'TreeView': {
      return native(
        constructorType,
        mergeComponentOptions(
          'TreeView',
          {
            adapters: {
              rootNodes: adapter.collection<object>({
                get: (instance) =>
                  requireCollectionProp(
                    (instance as TreeViewLike).rootNodes,
                    'TreeView.rootNodes',
                  ),
                label: 'TreeView rootNodes',
              }),
            },
            children: adapter.collectionSlotFrom<object>(
              (instance) =>
                requireCollectionProp(
                  (instance as TreeViewLike).rootNodes,
                  'TreeView.rootNodes',
                ),
            ),
          },
          customOptions,
        ),
      )
    }

    case 'ItemsRepeater': {
      const ContentControl = bindings.ContentControl
      const IElementFactory = bindings.IElementFactory as
        | ElementFactoryLike
        | undefined
      const IObservableVector_Object =
        bindings.IObservableVector_Object as
          | ObservableVectorFactoryLike
          | undefined
      if (
        !customOptions &&
        typeof ContentControl === 'function' &&
        typeof IElementFactory?.create === 'function' &&
        typeof IObservableVector_Object?.create === 'function'
      ) {
        return attachDisplayName(
          createItemsRepeaterControl({
            ItemsRepeater: constructorType as NativeConstructor<
              VirtualizedItemsInstance
            >,
            ContentControl:
              ContentControl as NativeConstructor<ContentControlHostLike>,
            IElementFactory,
            IObservableVector_Object,
            ...(runtime !== undefined ? { runtime } : {}),
          }),
          'ItemsRepeater',
        )
      }
      break
    }

    case 'ItemsView': {
      const ItemContainer = bindings.ItemContainer
      const ContentControl = bindings.ContentControl
      const IElementFactory = bindings.IElementFactory as
        | ElementFactoryLike
        | undefined
      const IObservableVector_Object =
        bindings.IObservableVector_Object as
          | ObservableVectorFactoryLike
          | undefined
      if (
        !customOptions &&
        typeof ItemContainer === 'function' &&
        typeof ContentControl === 'function' &&
        typeof IElementFactory?.create === 'function' &&
        typeof IObservableVector_Object?.create === 'function'
      ) {
        const ContentControlCtor =
          ContentControl as NativeConstructor<ContentControlHostLike>
        const mountHosts = new WeakMap<
          ItemContainerHostLike,
          ContentControlHostLike
        >()
        return attachDisplayName(
          createVirtualizedItemsControl(
            {
              Control: constructorType as NativeConstructor<
                VirtualizedItemsInstance
              >,
              ItemHost:
                ItemContainer as NativeConstructor<ItemContainerHostLike>,
              initializeItemHost: (host) => {
                host.isEnabled = true
                const mountHost = new ContentControlCtor()
                host.child = mountHost
                mountHosts.set(host, mountHost)
              },
              getItemMountHost: (host) => {
                const mountHost = mountHosts.get(host)
                if (!mountHost) {
                  throw new Error(
                    'ItemsView item mount host is missing.',
                  )
                }
                return mountHost
              },
              clearItemsSource: (instance) => {
                instance.itemsSource = null
              },
              IElementFactory,
              IObservableVector_Object,
              ...(runtime !== undefined ? { runtime } : {}),
            },
            {
              displayName: 'ItemsView',
              ownsItemMountHost: true,
            },
          ),
          'ItemsView',
        )
      }
      break
    }

    case 'BreadcrumbBar': {
      const IObservableVector_Object =
        bindings.IObservableVector_Object as
          | ObservableVectorFactoryLike
          | undefined
      if (typeof IObservableVector_Object?.create === 'function') {
        return createBreadcrumbBarBuiltin(
          constructorType,
          IObservableVector_Object,
          releaseProjected,
          customOptions,
        )
      }
      break
    }

    case 'Slider': {
      return native(
        constructorType,
        mergeComponentOptions(
          'Slider',
          {
            adapters: {
              header: adapter.slot<object>('header' as never),
              value: createControlledAdapter({
                property: 'value',
                changeProperty: 'onValueChange',
                dependencyProperty: staticRecord.valueProperty,
                events: ['onValueChanged'],
                phase: 'afterChildren',
              }),
            },
          },
          customOptions,
        ),
      )
    }

    case 'NumberBox': {
      return native(
        constructorType,
        mergeComponentOptions(
          'NumberBox',
          {
            adapters: {
              header: adapter.slot<object>('header' as never),
              value: createControlledAdapter({
                property: 'value',
                changeProperty: 'onValueChange',
                dependencyProperty: staticRecord.valueProperty,
                events: ['onValueChanged'],
                phase: 'afterChildren',
              }),
            },
          },
          customOptions,
        ),
      )
    }

    case 'CheckBox':
    case 'ToggleButton':
    case 'RadioButton': {
      const isCheckedProperty =
        staticRecord.isCheckedProperty ??
        toggleButtonStatic?.isCheckedProperty
      return native(
        constructorType,
        mergeComponentOptions(
          name,
          {
            adapters: {
              isChecked: createControlledAdapter({
                property: 'isChecked',
                changeProperty: 'onIsCheckedChange',
                dependencyProperty: isCheckedProperty,
                events: [
                  'onChecked',
                  'onUnchecked',
                  'onIndeterminate',
                ],
                phase: 'afterChildren',
                read: (instance) =>
                  unwrapBoxedValue(
                    (instance as Record<string, unknown>)
                      .isChecked,
                  ),
                equals: equalsBoxedValue,
              }),
            },
          },
          customOptions,
        ),
      )
    }

    case 'ToggleSplitButton': {
      return native(
        constructorType,
        mergeComponentOptions(
          'ToggleSplitButton',
          {
            adapters: {
              isChecked: createControlledAdapter({
                property: 'isChecked',
                changeProperty: 'onIsCheckedChange',
                dependencyProperty:
                  staticRecord.isCheckedProperty,
                events: ['onIsCheckedChanged'],
                phase: 'afterChildren',
                coerce: (value) => {
                  if (value === null) {
                    throw new TypeError(
                      'isChecked does not accept null on ToggleSplitButton.',
                    )
                  }
                  return value
                },
              }),
            },
            children: adapter.slot<object>('flyout' as never),
          },
          customOptions,
        ),
      )
    }

    case 'ToggleSwitch': {
      return native(
        constructorType,
        mergeComponentOptions(
          'ToggleSwitch',
          {
            adapters: {
              header: adapter.slot<object>('header' as never),
              isOn: createControlledAdapter({
                property: 'isOn',
                changeProperty: 'onIsOnChange',
                dependencyProperty: staticRecord.isOnProperty,
                events: ['onToggled'],
                phase: 'afterChildren',
              }),
            },
          },
          customOptions,
        ),
      )
    }

    case 'TextBox':
    case 'AutoSuggestBox': {
      return native(
        constructorType,
        mergeComponentOptions(
          name,
          {
            adapters: {
              header: adapter.slot<object>('header' as never),
              text: createControlledAdapter({
                property: 'text',
                changeProperty: 'onTextChange',
                dependencyProperty: staticRecord.textProperty,
                events: ['onTextChanged'],
              }),
            },
          },
          customOptions,
        ),
      )
    }

    case 'PasswordBox': {
      return native(
        constructorType,
        mergeComponentOptions(
          'PasswordBox',
          {
            adapters: {
              header: adapter.slot<object>('header' as never),
              password: createControlledAdapter({
                property: 'password',
                changeProperty: 'onPasswordChange',
                dependencyProperty:
                  staticRecord.passwordProperty,
                events: ['onPasswordChanged'],
              }),
            },
          },
          customOptions,
        ),
      )
    }

    case 'RatingControl': {
      return native(
        constructorType,
        mergeComponentOptions(
          'RatingControl',
          {
            adapters: {
              value: createControlledAdapter({
                property: 'value',
                changeProperty: 'onValueChange',
                dependencyProperty: staticRecord.valueProperty,
                events: ['onValueChanged'],
                phase: 'afterChildren',
              }),
            },
          },
          customOptions,
        ),
      )
    }

    case 'ColorPicker': {
      return native(
        constructorType,
        mergeComponentOptions(
          'ColorPicker',
          {
            adapters: {
              color: createControlledAdapter({
                property: 'color',
                changeProperty: 'onColorChange',
                dependencyProperty: staticRecord.colorProperty,
                events: ['onColorChanged'],
                equals: equalsColor,
              }),
            },
          },
          customOptions,
        ),
      )
    }

    case 'PipsPager': {
      return native(
        constructorType,
        mergeComponentOptions(
          'PipsPager',
          {
            adapters: {
              selectedPageIndex: createControlledAdapter({
                property: 'selectedPageIndex',
                changeProperty: 'onSelectedPageIndexChange',
                dependencyProperty:
                  staticRecord.selectedPageIndexProperty,
                events: ['onSelectedIndexChanged'],
                phase: 'afterChildren',
              }),
            },
          },
          customOptions,
        ),
      )
    }

    case 'CalendarDatePicker': {
      return native(
        constructorType,
        mergeComponentOptions(
          'CalendarDatePicker',
          {
            adapters: {
              header: adapter.slot<object>('header' as never),
              date: createControlledAdapter({
                property: 'date',
                changeProperty: 'onDateChange',
                dependencyProperty: staticRecord.dateProperty,
                events: ['onDateChanged'],
                phase: 'afterChildren',
                read: (instance) =>
                  unwrapDateTime(
                    (instance as Record<string, unknown>).date,
                  ),
                equals: equalsDateTime,
              }),
            },
          },
          customOptions,
        ),
      )
    }

    case 'DatePicker': {
      return native(
        constructorType,
        mergeComponentOptions(
          'DatePicker',
          {
            adapters: {
              header: adapter.slot<object>('header' as never),
              date: createControlledAdapter({
                property: 'date',
                changeProperty: 'onDateChange',
                dependencyProperty: staticRecord.dateProperty,
                events: ['onDateChanged'],
                phase: 'afterChildren',
                read: (instance) =>
                  unwrapDateTime(
                    (instance as Record<string, unknown>).date,
                  ),
                equals: equalsDateTime,
              }),
              selectedDate: createControlledAdapter({
                property: 'selectedDate',
                changeProperty: 'onSelectedDateChange',
                dependencyProperty:
                  staticRecord.selectedDateProperty,
                events: ['onSelectedDateChanged'],
                phase: 'afterChildren',
                read: (instance) =>
                  unwrapDateTime(
                    (instance as Record<string, unknown>)
                      .selectedDate,
                  ),
                equals: equalsDateTime,
              }),
            },
          },
          customOptions,
        ),
      )
    }

    case 'TimePicker': {
      return native(
        constructorType,
        mergeComponentOptions(
          'TimePicker',
          {
            adapters: {
              header: adapter.slot<object>('header' as never),
              time: createControlledAdapter({
                property: 'time',
                changeProperty: 'onTimeChange',
                dependencyProperty: staticRecord.timeProperty,
                events: ['onTimeChanged'],
                phase: 'afterChildren',
                read: (instance) =>
                  unwrapTimeSpan(
                    (instance as Record<string, unknown>).time,
                  ),
                equals: equalsTimeSpan,
              }),
              selectedTime: createControlledAdapter({
                property: 'selectedTime',
                changeProperty: 'onSelectedTimeChange',
                dependencyProperty:
                  staticRecord.selectedTimeProperty,
                events: ['onSelectedTimeChanged'],
                phase: 'afterChildren',
                read: (instance) =>
                  unwrapTimeSpan(
                    (instance as Record<string, unknown>)
                      .selectedTime,
                  ),
                equals: equalsTimeSpan,
              }),
            },
          },
          customOptions,
        ),
      )
    }

    case 'Expander': {
      return native(
        constructorType,
        mergeComponentOptions(
          'Expander',
          {
            adapters: {
              header: adapter.slot<object>('header' as never),
              isExpanded: createControlledAdapter({
                property: 'isExpanded',
                changeProperty: 'onIsExpandedChange',
                dependencyProperty:
                  staticRecord.isExpandedProperty,
                events: ['onExpanding', 'onCollapsed'],
                phase: 'afterChildren',
              }),
            },
            children: adapter.slot<object>('content' as never),
          },
          customOptions,
        ),
      )
    }

    case 'SplitView': {
      return native(
        constructorType,
        mergeComponentOptions(
          'SplitView',
          {
            adapters: {
              paneContent: adapter.slot<object>('pane' as never),
              isPaneOpen: createControlledAdapter({
                property: 'isPaneOpen',
                changeProperty: 'onIsPaneOpenChange',
                dependencyProperty:
                  staticRecord.isPaneOpenProperty,
                events: ['onPaneOpened', 'onPaneClosed'],
                phase: 'afterChildren',
              }),
            },
            children: adapter.slot<object>('content' as never),
          },
          customOptions,
        ),
      )
    }

    case 'CommandBar': {
      return native(
        constructorType,
        mergeComponentOptions(
          'CommandBar',
          {
            adapters: {
              secondaryCommands: adapter.collectionSlotFrom<object>(
                (instance) =>
                  requireCollectionProp(
                    (instance as CommandBarLike)
                      .secondaryCommands,
                    'CommandBar.secondaryCommands',
                  ),
              ),
              isOpen: createControlledAdapter({
                property: 'isOpen',
                changeProperty: 'onIsOpenChange',
                dependencyProperty: staticRecord.isOpenProperty,
                events: ['onOpened', 'onClosed'],
                phase: 'afterChildren',
              }),
            },
            children: adapter.collectionSlotFrom<object>(
              (instance) =>
                requireCollectionProp(
                  (instance as CommandBarLike).primaryCommands,
                  'CommandBar.primaryCommands',
                ),
            ),
          },
          customOptions,
        ),
      )
    }

    case 'CommandBarFlyout': {
      return native(
        constructorType,
        mergeComponentOptions(
          'CommandBarFlyout',
          {
            adapters: {
              secondaryCommands: adapter.collectionSlotFrom<object>(
                (instance) =>
                  requireCollectionProp(
                    (instance as CommandBarLike)
                      .secondaryCommands,
                    'CommandBarFlyout.secondaryCommands',
                  ),
              ),
            },
            children: adapter.collectionSlotFrom<object>(
              (instance) =>
                requireCollectionProp(
                  (instance as CommandBarLike).primaryCommands,
                  'CommandBarFlyout.primaryCommands',
                ),
            ),
          },
          customOptions,
        ),
      )
    }

    case 'MenuBar':
    case 'MenuBarItem':
    case 'MenuFlyout':
    case 'MenuFlyoutSubItem': {
      return native(
        constructorType,
        mergeComponentOptions(
          name,
          {
            children: adapter.collectionSlot<object>(
              'items' as never,
            ),
          },
          customOptions,
        ),
      )
    }

    case 'AppBarButton':
    case 'DropDownButton':
    case 'SplitButton': {
      return native(
        constructorType,
        mergeComponentOptions(
          name,
          {
            children: adapter.slot<object>('flyout' as never),
          },
          customOptions,
        ),
      )
    }

    case 'TeachingTip': {
      return native(
        constructorType,
        mergeComponentOptions(
          'TeachingTip',
          {
            adapters: {
              isOpen: createControlledAdapter({
                property: 'isOpen',
                changeProperty: 'onIsOpenChange',
                dependencyProperty: staticRecord.isOpenProperty,
                events: ['onClosed'],
                phase: 'afterChildren',
              }),
            },
            children: adapter.slot<object>('content' as never),
          },
          customOptions,
        ),
      )
    }

    case 'ContentDialog': {
      return native(
        constructorType,
        mergeComponentOptions(
          'ContentDialog',
          {
            adapters: {
              title: adapter.slot<object>('title' as never),
            },
            children: adapter.slot<object>('content' as never),
          },
          customOptions,
        ),
      )
    }

    case 'InfoBar': {
      return native(
        constructorType,
        mergeComponentOptions(
          'InfoBar',
          {
            adapters: {
              action: adapter.slot<object>(
                'actionButton' as never,
              ),
              isOpen: createControlledAdapter({
                property: 'isOpen',
                changeProperty: 'onIsOpenChange',
                dependencyProperty: staticRecord.isOpenProperty,
                events: ['onClosed'],
                phase: 'afterChildren',
              }),
            },
          },
          customOptions,
        ),
      )
    }

    case 'TitleBar': {
      return native(
        constructorType,
        mergeComponentOptions(
          'TitleBar',
          {
            adapters: {
              leftHeaderContent: adapter.slot<object>(
                'leftHeader' as never,
              ),
              rightHeaderContent: adapter.slot<object>(
                'rightHeader' as never,
              ),
            },
            children: adapter.slot<object>('content' as never),
          },
          customOptions,
        ),
      )
    }

    case 'SwipeItems': {
      return native(
        constructorType,
        mergeComponentOptions(
          'SwipeItems',
          {
            children: adapter.selfCollection<object>(),
          },
          customOptions,
        ),
      )
    }

    case 'SwipeControl': {
      return native(
        constructorType,
        mergeComponentOptions(
          'SwipeControl',
          {
            adapters: {
              leftItemsContent: adapter.slot<object>(
                'leftItems' as never,
              ),
              rightItemsContent: adapter.slot<object>(
                'rightItems' as never,
              ),
            },
            children: adapter.slot<object>('content' as never),
          },
          customOptions,
        ),
      )
    }

    case 'SemanticZoom': {
      return native(
        constructorType,
        mergeComponentOptions(
          'SemanticZoom',
          {
            adapters: {
              zoomedInContent: adapter.slot<object>(
                'zoomedInView' as never,
              ),
              zoomedOutContent: adapter.slot<object>(
                'zoomedOutView' as never,
              ),
              isZoomedInViewActive: createControlledAdapter({
                property: 'isZoomedInViewActive',
                changeProperty: 'onIsZoomedInViewActiveChange',
                dependencyProperty:
                  staticRecord.isZoomedInViewActiveProperty,
                events: ['onViewChangeCompleted'],
                phase: 'afterChildren',
              }),
            },
          },
          customOptions,
        ),
      )
    }

    case 'AnnotatedScrollBar': {
      return native(
        constructorType,
        mergeComponentOptions(
          'AnnotatedScrollBar',
          {
            adapters: {
              labelItems: adapter.collection<object>({
                get: (instance) =>
                  requireCollectionProp(
                    (instance as AnnotatedScrollBarLike).labels,
                    'AnnotatedScrollBar.labels',
                  ),
                label: 'AnnotatedScrollBar labels',
              }),
            },
          },
          customOptions,
        ),
      )
    }

    case 'RichTextBlock': {
      return native(
        constructorType,
        mergeComponentOptions(
          'RichTextBlock',
          {
            children: adapter.collectionSlot<object>(
              'blocks' as never,
            ),
          },
          customOptions,
        ),
      )
    }

    case 'Paragraph':
    case 'TextBlock': {
      return native(
        constructorType,
        mergeComponentOptions(
          name,
          {
            children: adapter.collectionSlot<object>(
              'inlines' as never,
            ),
          },
          customOptions,
        ),
      )
    }
  }

  return native(
    constructorType,
    mergeComponentOptions(name, {}, customOptions),
  )
}

export function createWinUIControls<
  const Bindings extends object,
  const Overrides extends Record<string, unknown> = {},
>(
  bindings: Bindings,
  options: WinUIControlsOptions<Bindings, Overrides> = {},
): WinUIControls<Bindings, Overrides> {
  const components = {} as Record<PropertyKey, unknown>
  const overrides = (options.overrides ?? {}) as Record<
    string,
    unknown
  >
  const customAdapters = (options.adapters ?? {}) as Record<
    string,
    NativeComponentOptions<object> | undefined
  >
  const bindingsRecord = bindings as Record<string, unknown>

  return new Proxy(components, {
    get(target, property, receiver) {
      if (property in target) {
        return Reflect.get(target, property, receiver)
      }
      if (typeof property !== 'string') {
        return Reflect.get(target, property, receiver)
      }
      if (
        Object.prototype.hasOwnProperty.call(
          overrides,
          property,
        )
      ) {
        const override = overrides[property]
        Object.defineProperty(target, property, {
          enumerable: true,
          value: override,
        })
        return override
      }
      if (
        !Object.prototype.hasOwnProperty.call(
          bindings,
          property,
        )
      ) {
        return undefined
      }
      const constructorType = bindingsRecord[property]
      if (typeof constructorType !== 'function') {
        throw new TypeError(
          `Generated WinUI binding "${property}" is not a native constructor.`,
        )
      }
      const component = createBuiltinControl(
        property,
        constructorType as NativeConstructor<object>,
        bindingsRecord,
        customAdapters[property],
        options.runtime,
      )
      Object.defineProperty(target, property, {
        enumerable: true,
        value: component,
      })
      return component
    },
  }) as WinUIControls<Bindings, Overrides>
}

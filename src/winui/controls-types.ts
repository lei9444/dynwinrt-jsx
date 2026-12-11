import type { MaybeSignal } from '../core/reactive'
import type { Child, Component } from '../core/vnode'
import type {
  NativeComponent,
  NativeComponentOptions,
  NativeComponentProps,
  NativeConstructor,
  NativeConstructorKeys,
} from '../renderer/native'
import type { NativeCollection } from '../renderer/renderer'
import type { DynWinRTRuntime } from '../renderer/dynwinrt-loader'
import type { GridLayoutProps } from './grid'
import type {
  VirtualizedItemsInstance,
  VirtualizedItemsProps,
} from './items-repeater'
import type { SelectorBarProps } from './selector-bar'
import type {
  WinUIColor,
  WinUIDateTime,
  WinUITimeSpan,
} from './winui'

export interface RowDefinitionLike {
  height: { readonly value: number; readonly gridUnitType: number }
  minHeight: number
  maxHeight: number
}

export interface ColumnDefinitionLike {
  width: { readonly value: number; readonly gridUnitType: number }
  minWidth: number
  maxWidth: number
}

export interface GridLike {
  readonly rowDefinitions: unknown
  readonly columnDefinitions: unknown
}

export interface SelectorLike {
  readonly items: unknown
  selectedIndex: number
}

export interface SelectorBarLike<Item extends object = object> {
  readonly items: NativeCollection | null
  selectedItem: Item | null
  onSelectionChanged(callback: (...args: unknown[]) => void): () => void
}

export interface NavigationViewLike {
  readonly menuItems: unknown
  readonly footerMenuItems: unknown
}

export interface TabViewLike {
  readonly tabItems: unknown
  selectedIndex: number
}

export interface TreeViewLike {
  readonly rootNodes: unknown
}

export interface CommandBarLike {
  readonly primaryCommands: unknown
  readonly secondaryCommands: unknown
}

export interface AnnotatedScrollBarLike {
  readonly labels: unknown
}

export interface ObservableVectorLike extends NativeCollection {
  readonly _obj?: unknown
}

export interface ObservableVectorFactoryLike {
  create(items: unknown[]): ObservableVectorLike & object
}

export interface ElementFactoryLike {
  create(
    getElement: (args: { readonly data: unknown }) => object,
    recycleElement: (args: {
      readonly element: object | null | undefined
    }) => void,
  ): {
    releaseCallbacks(): void
  }
}

export interface ContentControlHostLike {
  content: unknown
}

export interface ItemContainerHostLike {
  isEnabled: boolean
  child: unknown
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

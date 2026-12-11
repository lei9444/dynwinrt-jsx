import type { Child, Component } from '../core/vnode'
import {
  adapter,
  type NativeAdapter,
  type NativePropertyAdapter,
  type NativePropertyPhase,
  type NativeSlotAdapter,
} from '../renderer/adapters'
import {
  native,
  type NativeComponentOptions,
  type NativeConstructor,
} from '../renderer/native'
import { requireNativeCollection } from '../renderer/native-collection'
import type { NativeCollection } from '../renderer/renderer'
import { coerceSelectedIndex } from './selector'
import type {
  WinUIColor,
  WinUIDateTime,
  WinUITimeSpan,
} from './winui'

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

export type ControlledValueKind =
  | 'default'
  | 'boxed'
  | 'nonNullBool'
  | 'dateTime'
  | 'timeSpan'
  | 'color'
  | 'selectedIndex'

export interface ControlledPropertyDescriptor {
  readonly changeProperty: string
  readonly dependencyPropertyKey: string
  readonly fallbackStaticOwner?: 'Selector' | 'ToggleButton'
  readonly events: readonly string[]
  readonly phase?: NativePropertyPhase
  readonly valueKind?: ControlledValueKind
  readonly maxPendingWrites?: number
}

export type ChildrenSlotDescriptor =
  | { readonly kind: 'slot'; readonly property: string }
  | { readonly kind: 'collectionSlot'; readonly property: string }
  | { readonly kind: 'collectionSlotFrom'; readonly property: string }
  | { readonly kind: 'requiredCollectionSlot'; readonly property: string }
  | { readonly kind: 'selfCollection' }

export interface WinUIControlDescriptor {
  readonly slots?: Readonly<Record<string, string>>
  readonly requiredCollectionSlots?: Readonly<Record<string, string>>
  readonly collections?: Readonly<
    Record<string, { readonly property: string; readonly label: string }>
  >
  readonly controlled?: Readonly<Record<string, ControlledPropertyDescriptor>>
  readonly children?: ChildrenSlotDescriptor
  readonly forbiddenProps?: Readonly<Record<string, string>>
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

export function subscribeDependencyOrEvents(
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

export function createControlledAdapter(options: {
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

export function requireCollectionProp(
  value: unknown,
  label: string,
): NativeCollection {
  return requireNativeCollection(
    (value as NativeCollection | null | undefined) ?? null,
    label,
  )
}

export function mergeComponentOptions(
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

export function attachDisplayName<Target extends object>(
  component: Target,
  displayName: string,
): Target {
  Object.defineProperty(component, 'displayName', {
    value: displayName,
    configurable: true,
  })
  return component
}

const SELECTED_INDEX_DESCRIPTOR: ControlledPropertyDescriptor = {
  changeProperty: 'onSelectedIndexChange',
  dependencyPropertyKey: 'selectedIndexProperty',
  fallbackStaticOwner: 'Selector',
  events: ['onSelectionChanged'],
  phase: 'afterChildren',
  valueKind: 'selectedIndex',
  maxPendingWrites: 8,
}

const OWN_SELECTED_INDEX_DESCRIPTOR: ControlledPropertyDescriptor = {
  changeProperty: 'onSelectedIndexChange',
  dependencyPropertyKey: 'selectedIndexProperty',
  events: ['onSelectionChanged'],
  phase: 'afterChildren',
  valueKind: 'selectedIndex',
  maxPendingWrites: 8,
}

const CHECKABLE_DESCRIPTOR: WinUIControlDescriptor = {
  controlled: {
    isChecked: {
      changeProperty: 'onIsCheckedChange',
      dependencyPropertyKey: 'isCheckedProperty',
      fallbackStaticOwner: 'ToggleButton',
      events: ['onChecked', 'onUnchecked', 'onIndeterminate'],
      phase: 'afterChildren',
      valueKind: 'boxed',
    },
  },
}

const TEXT_INPUT_DESCRIPTOR: WinUIControlDescriptor = {
  slots: { header: 'header' },
  controlled: {
    text: {
      changeProperty: 'onTextChange',
      dependencyPropertyKey: 'textProperty',
      events: ['onTextChanged'],
    },
  },
}

const ITEMS_COLLECTION_CHILDREN: WinUIControlDescriptor = {
  children: { kind: 'collectionSlot', property: 'items' },
}

const FLYOUT_CHILDREN: WinUIControlDescriptor = {
  children: { kind: 'slot', property: 'flyout' },
}

const INLINES_CHILDREN: WinUIControlDescriptor = {
  children: { kind: 'collectionSlot', property: 'inlines' },
}

const INPUT_CONTROL_DESCRIPTORS: Readonly<
  Record<string, WinUIControlDescriptor>
> = {
  Slider: {
    slots: { header: 'header' },
    controlled: {
      value: {
        changeProperty: 'onValueChange',
        dependencyPropertyKey: 'valueProperty',
        events: ['onValueChanged'],
        phase: 'afterChildren',
      },
    },
  },
  NumberBox: {
    slots: { header: 'header' },
    controlled: {
      value: {
        changeProperty: 'onValueChange',
        dependencyPropertyKey: 'valueProperty',
        events: ['onValueChanged'],
        phase: 'afterChildren',
      },
    },
  },
  CheckBox: CHECKABLE_DESCRIPTOR,
  ToggleButton: CHECKABLE_DESCRIPTOR,
  RadioButton: CHECKABLE_DESCRIPTOR,
  ToggleSplitButton: {
    controlled: {
      isChecked: {
        changeProperty: 'onIsCheckedChange',
        dependencyPropertyKey: 'isCheckedProperty',
        events: ['onIsCheckedChanged'],
        phase: 'afterChildren',
        valueKind: 'nonNullBool',
      },
    },
    children: { kind: 'slot', property: 'flyout' },
  },
  ToggleSwitch: {
    slots: { header: 'header' },
    controlled: {
      isOn: {
        changeProperty: 'onIsOnChange',
        dependencyPropertyKey: 'isOnProperty',
        events: ['onToggled'],
        phase: 'afterChildren',
      },
    },
  },
  TextBox: TEXT_INPUT_DESCRIPTOR,
  AutoSuggestBox: TEXT_INPUT_DESCRIPTOR,
  PasswordBox: {
    slots: { header: 'header' },
    controlled: {
      password: {
        changeProperty: 'onPasswordChange',
        dependencyPropertyKey: 'passwordProperty',
        events: ['onPasswordChanged'],
      },
    },
  },
  RatingControl: {
    controlled: {
      value: {
        changeProperty: 'onValueChange',
        dependencyPropertyKey: 'valueProperty',
        events: ['onValueChanged'],
        phase: 'afterChildren',
      },
    },
  },
  ColorPicker: {
    controlled: {
      color: {
        changeProperty: 'onColorChange',
        dependencyPropertyKey: 'colorProperty',
        events: ['onColorChanged'],
        valueKind: 'color',
      },
    },
  },
  CalendarDatePicker: {
    slots: { header: 'header' },
    controlled: {
      date: {
        changeProperty: 'onDateChange',
        dependencyPropertyKey: 'dateProperty',
        events: ['onDateChanged'],
        phase: 'afterChildren',
        valueKind: 'dateTime',
      },
    },
  },
  DatePicker: {
    slots: { header: 'header' },
    controlled: {
      date: {
        changeProperty: 'onDateChange',
        dependencyPropertyKey: 'dateProperty',
        events: ['onDateChanged'],
        phase: 'afterChildren',
        valueKind: 'dateTime',
      },
      selectedDate: {
        changeProperty: 'onSelectedDateChange',
        dependencyPropertyKey: 'selectedDateProperty',
        events: ['onSelectedDateChanged'],
        phase: 'afterChildren',
        valueKind: 'dateTime',
      },
    },
  },
  TimePicker: {
    slots: { header: 'header' },
    controlled: {
      time: {
        changeProperty: 'onTimeChange',
        dependencyPropertyKey: 'timeProperty',
        events: ['onTimeChanged'],
        phase: 'afterChildren',
        valueKind: 'timeSpan',
      },
      selectedTime: {
        changeProperty: 'onSelectedTimeChange',
        dependencyPropertyKey: 'selectedTimeProperty',
        events: ['onSelectedTimeChanged'],
        phase: 'afterChildren',
        valueKind: 'timeSpan',
      },
    },
  },
}

const COLLECTION_CONTROL_DESCRIPTORS: Readonly<
  Record<string, WinUIControlDescriptor>
> = {
  ComboBox: {
    slots: { header: 'header' },
    controlled: { selectedIndex: SELECTED_INDEX_DESCRIPTOR },
    children: { kind: 'collectionSlot', property: 'items' },
    forbiddenProps: {
      selectedItem:
        'UI.ComboBox supports controlled selectedIndex only; pass an override or native(ComboBox) for selectedItem.',
    },
  },
  ListView: {
    slots: { header: 'header', footer: 'footer' },
    controlled: { selectedIndex: SELECTED_INDEX_DESCRIPTOR },
    children: { kind: 'collectionSlot', property: 'items' },
  },
  GridView: {
    slots: { header: 'header', footer: 'footer' },
    controlled: { selectedIndex: SELECTED_INDEX_DESCRIPTOR },
    children: { kind: 'collectionSlot', property: 'items' },
  },
  FlipView: {
    controlled: { selectedIndex: SELECTED_INDEX_DESCRIPTOR },
    children: { kind: 'collectionSlot', property: 'items' },
  },
  Pivot: {
    slots: { leftHeader: 'leftHeader', rightHeader: 'rightHeader' },
    controlled: { selectedIndex: OWN_SELECTED_INDEX_DESCRIPTOR },
    children: { kind: 'collectionSlot', property: 'items' },
    forbiddenProps: {
      selectedItem:
        'UI.Pivot supports controlled selectedIndex only; pass an override or native(Pivot) for selectedItem.',
    },
  },
  RadioButtons: {
    slots: { header: 'header' },
    controlled: { selectedIndex: OWN_SELECTED_INDEX_DESCRIPTOR },
    children: { kind: 'collectionSlot', property: 'items' },
  },
  NavigationView: {
    collections: {
      menuItems: {
        property: 'menuItems',
        label: 'NavigationView menuItems',
      },
      footerMenuItems: {
        property: 'footerMenuItems',
        label: 'NavigationView footerMenuItems',
      },
    },
    slots: { header: 'header' },
    controlled: {
      isPaneOpen: {
        changeProperty: 'onIsPaneOpenChange',
        dependencyPropertyKey: 'isPaneOpenProperty',
        events: ['onPaneOpened', 'onPaneClosed'],
        phase: 'afterChildren',
      },
    },
  },
  TabView: {
    controlled: { selectedIndex: OWN_SELECTED_INDEX_DESCRIPTOR },
    slots: {
      tabStripHeaderContent: 'tabStripHeader',
      tabStripFooterContent: 'tabStripFooter',
    },
    children: { kind: 'collectionSlotFrom', property: 'tabItems' },
  },
  TreeView: {
    collections: {
      rootNodes: {
        property: 'rootNodes',
        label: 'TreeView rootNodes',
      },
    },
    children: { kind: 'requiredCollectionSlot', property: 'rootNodes' },
  },
  AnnotatedScrollBar: {
    collections: {
      labelItems: {
        property: 'labels',
        label: 'AnnotatedScrollBar labels',
      },
    },
  },
  PipsPager: {
    controlled: {
      selectedPageIndex: {
        changeProperty: 'onSelectedPageIndexChange',
        dependencyPropertyKey: 'selectedPageIndexProperty',
        events: ['onSelectedIndexChanged'],
        phase: 'afterChildren',
      },
    },
  },
  RichTextBlock: {
    children: { kind: 'collectionSlot', property: 'blocks' },
  },
  Paragraph: INLINES_CHILDREN,
  TextBlock: INLINES_CHILDREN,
}

const LAYOUT_AND_OVERLAY_CONTROL_DESCRIPTORS: Readonly<
  Record<string, WinUIControlDescriptor>
> = {
  Expander: {
    slots: { header: 'header' },
    controlled: {
      isExpanded: {
        changeProperty: 'onIsExpandedChange',
        dependencyPropertyKey: 'isExpandedProperty',
        events: ['onExpanding', 'onCollapsed'],
        phase: 'afterChildren',
      },
    },
    children: { kind: 'slot', property: 'content' },
  },
  SplitView: {
    slots: { paneContent: 'pane' },
    controlled: {
      isPaneOpen: {
        changeProperty: 'onIsPaneOpenChange',
        dependencyPropertyKey: 'isPaneOpenProperty',
        events: ['onPaneOpened', 'onPaneClosed'],
        phase: 'afterChildren',
      },
    },
    children: { kind: 'slot', property: 'content' },
  },
  CommandBar: {
    requiredCollectionSlots: {
      secondaryCommands: 'secondaryCommands',
    },
    controlled: {
      isOpen: {
        changeProperty: 'onIsOpenChange',
        dependencyPropertyKey: 'isOpenProperty',
        events: ['onOpened', 'onClosed'],
        phase: 'afterChildren',
      },
    },
    children: {
      kind: 'requiredCollectionSlot',
      property: 'primaryCommands',
    },
  },
  CommandBarFlyout: {
    requiredCollectionSlots: {
      secondaryCommands: 'secondaryCommands',
    },
    children: {
      kind: 'requiredCollectionSlot',
      property: 'primaryCommands',
    },
  },
  MenuBar: ITEMS_COLLECTION_CHILDREN,
  MenuBarItem: ITEMS_COLLECTION_CHILDREN,
  MenuFlyout: ITEMS_COLLECTION_CHILDREN,
  MenuFlyoutSubItem: ITEMS_COLLECTION_CHILDREN,
  AppBarButton: FLYOUT_CHILDREN,
  DropDownButton: FLYOUT_CHILDREN,
  SplitButton: FLYOUT_CHILDREN,
  TeachingTip: {
    controlled: {
      isOpen: {
        changeProperty: 'onIsOpenChange',
        dependencyPropertyKey: 'isOpenProperty',
        events: ['onClosed'],
        phase: 'afterChildren',
      },
    },
    children: { kind: 'slot', property: 'content' },
  },
  ContentDialog: {
    slots: { title: 'title' },
    children: { kind: 'slot', property: 'content' },
  },
  InfoBar: {
    slots: { action: 'actionButton' },
    controlled: {
      isOpen: {
        changeProperty: 'onIsOpenChange',
        dependencyPropertyKey: 'isOpenProperty',
        events: ['onClosed'],
        phase: 'afterChildren',
      },
    },
  },
  TitleBar: {
    slots: {
      leftHeaderContent: 'leftHeader',
      rightHeaderContent: 'rightHeader',
    },
    children: { kind: 'slot', property: 'content' },
  },
  SwipeItems: {
    children: { kind: 'selfCollection' },
  },
  SwipeControl: {
    slots: {
      leftItemsContent: 'leftItems',
      rightItemsContent: 'rightItems',
    },
    children: { kind: 'slot', property: 'content' },
  },
  SemanticZoom: {
    slots: {
      zoomedInContent: 'zoomedInView',
      zoomedOutContent: 'zoomedOutView',
    },
    controlled: {
      isZoomedInViewActive: {
        changeProperty: 'onIsZoomedInViewActiveChange',
        dependencyPropertyKey: 'isZoomedInViewActiveProperty',
        events: ['onViewChangeCompleted'],
        phase: 'afterChildren',
      },
    },
  },
}

export const WINUI_CONTROL_DESCRIPTORS: Readonly<
  Record<string, WinUIControlDescriptor>
> = Object.freeze({
  ...INPUT_CONTROL_DESCRIPTORS,
  ...COLLECTION_CONTROL_DESCRIPTORS,
  ...LAYOUT_AND_OVERLAY_CONTROL_DESCRIPTORS,
})

function buildChildrenSlot(
  controlName: string,
  spec: ChildrenSlotDescriptor,
): NativeSlotAdapter<object> {
  switch (spec.kind) {
    case 'slot':
      return adapter.slot<object>(spec.property as never)
    case 'collectionSlot':
      return adapter.collectionSlot<object>(spec.property as never)
    case 'collectionSlotFrom':
      return adapter.collectionSlotFrom<object>(
        (instance) =>
          (instance as Record<string, unknown>)[spec.property],
      )
    case 'requiredCollectionSlot':
      return adapter.collectionSlotFrom<object>((instance) =>
        requireCollectionProp(
          (instance as Record<string, unknown>)[spec.property],
          `${controlName}.${spec.property}`,
        ),
      )
    case 'selfCollection':
      return adapter.selfCollection<object>()
  }
}

function buildControlledPropertyAdapter(
  controlName: string,
  property: string,
  spec: ControlledPropertyDescriptor,
  staticRecord: Record<string, unknown>,
  bindings: Record<string, unknown>,
): NativePropertyAdapter<object> {
  const fallbackOwner = spec.fallbackStaticOwner
    ? (bindings[spec.fallbackStaticOwner] as
        | Record<string, unknown>
        | undefined)
    : undefined
  const dependencyProperty =
    spec.fallbackStaticOwner === 'Selector'
      ? (fallbackOwner?.[spec.dependencyPropertyKey] ??
          staticRecord[spec.dependencyPropertyKey])
      : (staticRecord[spec.dependencyPropertyKey] ??
          fallbackOwner?.[spec.dependencyPropertyKey])

  switch (spec.valueKind ?? 'default') {
    case 'selectedIndex':
      return createControlledAdapter({
        property,
        changeProperty: spec.changeProperty,
        dependencyProperty,
        events: spec.events,
        phase: spec.phase,
        coerce: (value) => coerceSelectedIndex(value, controlName),
        maxPendingWrites: spec.maxPendingWrites,
      })
    case 'boxed':
      return createControlledAdapter({
        property,
        changeProperty: spec.changeProperty,
        dependencyProperty,
        events: spec.events,
        phase: spec.phase,
        read: (instance) =>
          unwrapBoxedValue(
            (instance as Record<string, unknown>)[property],
          ),
        equals: equalsBoxedValue,
      })
    case 'nonNullBool':
      return createControlledAdapter({
        property,
        changeProperty: spec.changeProperty,
        dependencyProperty,
        events: spec.events,
        phase: spec.phase,
        coerce: (value) => {
          if (value === null) {
            throw new TypeError(
              `${property} does not accept null on ${controlName}.`,
            )
          }
          return value
        },
      })
    case 'dateTime':
      return createControlledAdapter({
        property,
        changeProperty: spec.changeProperty,
        dependencyProperty,
        events: spec.events,
        phase: spec.phase,
        read: (instance) =>
          unwrapDateTime(
            (instance as Record<string, unknown>)[property],
          ),
        equals: equalsDateTime,
      })
    case 'timeSpan':
      return createControlledAdapter({
        property,
        changeProperty: spec.changeProperty,
        dependencyProperty,
        events: spec.events,
        phase: spec.phase,
        read: (instance) =>
          unwrapTimeSpan(
            (instance as Record<string, unknown>)[property],
          ),
        equals: equalsTimeSpan,
      })
    case 'color':
      return createControlledAdapter({
        property,
        changeProperty: spec.changeProperty,
        dependencyProperty,
        events: spec.events,
        phase: spec.phase,
        equals: equalsColor,
      })
    default:
      return createControlledAdapter({
        property,
        changeProperty: spec.changeProperty,
        dependencyProperty,
        events: spec.events,
        phase: spec.phase,
        maxPendingWrites: spec.maxPendingWrites,
      })
  }
}

export function compileControlDescriptorOptions(
  controlName: string,
  descriptor: WinUIControlDescriptor,
  constructorType: NativeConstructor<object>,
  bindings: Record<string, unknown>,
): NativeComponentOptions<object> {
  const staticRecord = constructorType as unknown as Record<
    string,
    unknown
  >
  const adapters: Record<string, NativeAdapter<object>> = {}

  if (descriptor.slots) {
    for (const [propName, targetProp] of Object.entries(
      descriptor.slots,
    )) {
      adapters[propName] = adapter.slot<object>(targetProp as never)
    }
  }

  if (descriptor.requiredCollectionSlots) {
    for (const [propName, targetProp] of Object.entries(
      descriptor.requiredCollectionSlots,
    )) {
      adapters[propName] = adapter.collectionSlotFrom<object>(
        (instance) =>
          requireCollectionProp(
            (instance as Record<string, unknown>)[targetProp],
            `${controlName}.${targetProp}`,
          ),
      )
    }
  }

  if (descriptor.collections) {
    for (const [propName, spec] of Object.entries(
      descriptor.collections,
    )) {
      adapters[propName] = adapter.collection<object>({
        get: (instance) =>
          requireCollectionProp(
            (instance as Record<string, unknown>)[spec.property],
            `${controlName}.${spec.property}`,
          ),
        label: spec.label,
      })
    }
  }

  if (descriptor.controlled) {
    for (const [propName, spec] of Object.entries(
      descriptor.controlled,
    )) {
      adapters[propName] = buildControlledPropertyAdapter(
        controlName,
        propName,
        spec,
        staticRecord,
        bindings,
      )
    }
  }

  const options: NativeComponentOptions<object> = {
    ...(Object.keys(adapters).length > 0 ? { adapters } : {}),
    ...(descriptor.children
      ? {
          children: buildChildrenSlot(
            controlName,
            descriptor.children,
          ),
        }
      : {}),
  }
  return options
}

export function compileControlDescriptor(
  controlName: string,
  descriptor: WinUIControlDescriptor,
  constructorType: NativeConstructor<object>,
  bindings: Record<string, unknown>,
  customOptions: NativeComponentOptions<object> | undefined,
): unknown {
  const options = mergeComponentOptions(
    controlName,
    compileControlDescriptorOptions(
      controlName,
      descriptor,
      constructorType,
      bindings,
    ),
    customOptions,
  )
  const RawControl = native(constructorType, options)
  const forbiddenProps = descriptor.forbiddenProps
  if (!forbiddenProps) {
    return RawControl
  }
  const entries = Object.entries(forbiddenProps)
  const Wrapped: Component<Record<string, unknown>> = (
    props,
  ): Child => {
    for (const [propName, message] of entries) {
      if (props[propName] !== undefined) {
        throw new TypeError(message)
      }
    }
    return RawControl(props)
  }
  return attachDisplayName(Wrapped, controlName)
}

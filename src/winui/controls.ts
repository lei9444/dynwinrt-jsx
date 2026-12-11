import './native-extensions'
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
  getNativeComponentMetadata,
  native,
  setRef,
  type NativeComponent,
  type NativeComponentOptions,
  type NativeComponentProps,
  type NativeConstructor,
  type Ref,
} from '../renderer/native'
import {
  replaceNativeCollection,
  requireNativeArray,
} from '../renderer/native-collection'
import type { NativeCollection } from '../renderer/renderer'
import type { DynWinRTRuntime } from '../renderer/dynwinrt-loader'
import {
  WINUI_CONTROL_DESCRIPTORS,
  attachDisplayName,
  compileControlDescriptor,
  mergeComponentOptions,
} from './control-descriptors'
import type {
  ColumnDefinitionLike,
  ContentControlHostLike,
  ElementFactoryLike,
  GridLike,
  ItemContainerHostLike,
  ObservableVectorFactoryLike,
  RowDefinitionLike,
  SelectorBarLike,
  WinUIControls,
  WinUIControlsOptions,
} from './controls-types'
import { createGridControl } from './grid'
import {
  createItemsRepeaterControl,
  createVirtualizedItemsControl,
  type VirtualizedItemsInstance,
} from './items-repeater'
import { createSelectorBarControl } from './selector-bar'

export type {
  WinUIAnnotatedScrollBarProps,
  WinUIBreadcrumbBarProps,
  WinUICalendarDatePickerProps,
  WinUICheckBoxProps,
  WinUIColorPickerProps,
  WinUIComboBoxProps,
  WinUICommandBarFlyoutProps,
  WinUICommandBarProps,
  WinUIComponentWithDisplayName,
  WinUIContentDialogProps,
  WinUIControlAdapterOverrides,
  WinUIControls,
  WinUIControlsOptions,
  WinUIDatePickerProps,
  WinUIExpanderProps,
  WinUIHeaderFooterSlotProps,
  WinUIHeaderSlotProps,
  WinUIInfoBarProps,
  WinUINavigationViewProps,
  WinUINumberBoxProps,
  WinUIPasswordBoxProps,
  WinUIPipsPagerProps,
  WinUIPivotProps,
  WinUIRatingControlProps,
  WinUISelectedIndexProps,
  WinUISemanticZoomProps,
  WinUISliderProps,
  WinUISplitViewProps,
  WinUISwipeControlProps,
  WinUISwipeItemsProps,
  WinUITabViewProps,
  WinUITeachingTipProps,
  WinUITextBoxProps,
  WinUITimePickerProps,
  WinUITitleBarProps,
  WinUIToggleSplitButtonProps,
  WinUIToggleSwitchProps,
  WinUITreeViewProps,
  WinUIVirtualizedControlComponent,
} from './controls-types'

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

type SpecialControlBuilder = (
  constructorType: NativeConstructor<object>,
  bindings: Record<string, unknown>,
  customOptions: NativeComponentOptions<object> | undefined,
  runtime: DynWinRTRuntime | undefined,
) => unknown

const SPECIAL_CONTROL_BUILDERS: Readonly<
  Record<string, SpecialControlBuilder>
> = {
  Grid(constructorType, bindings, customOptions) {
    const RowDefinition = bindings.RowDefinition
    const ColumnDefinition = bindings.ColumnDefinition
    if (
      typeof RowDefinition !== 'function' ||
      typeof ColumnDefinition !== 'function'
    ) {
      return undefined
    }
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
      gridComponent as unknown as NativeComponent<object, object>,
    )
    return native(
      constructorType,
      mergeComponentOptions('Grid', metadata.options, customOptions),
    )
  },

  SelectorBar(constructorType, _bindings, customOptions) {
    if (customOptions) {
      return undefined
    }
    return attachDisplayName(
      createSelectorBarControl({
        SelectorBar:
          constructorType as NativeConstructor<SelectorBarLike>,
      }),
      'SelectorBar',
    )
  },

  ItemsRepeater(constructorType, bindings, customOptions, runtime) {
    const ContentControl = bindings.ContentControl
    const IElementFactory = bindings.IElementFactory as
      | ElementFactoryLike
      | undefined
    const IObservableVector_Object =
      bindings.IObservableVector_Object as
        | ObservableVectorFactoryLike
        | undefined
    if (
      customOptions ||
      typeof ContentControl !== 'function' ||
      typeof IElementFactory?.create !== 'function' ||
      typeof IObservableVector_Object?.create !== 'function'
    ) {
      return undefined
    }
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
  },

  ItemsView(constructorType, bindings, customOptions, runtime) {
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
      customOptions ||
      typeof ItemContainer !== 'function' ||
      typeof ContentControl !== 'function' ||
      typeof IElementFactory?.create !== 'function' ||
      typeof IObservableVector_Object?.create !== 'function'
    ) {
      return undefined
    }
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
  },

  BreadcrumbBar(constructorType, bindings, customOptions) {
    const IObservableVector_Object =
      bindings.IObservableVector_Object as
        | ObservableVectorFactoryLike
        | undefined
    if (typeof IObservableVector_Object?.create !== 'function') {
      return undefined
    }
    const releaseProjected =
      typeof bindings.releaseProjected === 'function'
        ? (bindings.releaseProjected as (value: object) => void)
        : undefined
    return createBreadcrumbBarBuiltin(
      constructorType,
      IObservableVector_Object,
      releaseProjected,
      customOptions,
    )
  },
}

function createBuiltinControl(
  name: string,
  constructorType: NativeConstructor<object>,
  bindings: Record<string, unknown>,
  customOptions: NativeComponentOptions<object> | undefined,
  runtime: DynWinRTRuntime | undefined,
): unknown {
  const specialBuilder = SPECIAL_CONTROL_BUILDERS[name]
  if (specialBuilder) {
    const built = specialBuilder(
      constructorType,
      bindings,
      customOptions,
      runtime,
    )
    if (built !== undefined) {
      return built
    }
  }

  const descriptor = WINUI_CONTROL_DESCRIPTORS[name]
  if (descriptor) {
    return compileControlDescriptor(
      name,
      descriptor,
      constructorType,
      bindings,
      customOptions,
    )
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

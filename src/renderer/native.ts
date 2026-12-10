import type { MaybeSignal } from '../core/reactive'
import type { WinUIIconDescriptor } from '../winui/icons'
import type { ResourceReference } from '../winui/resource'
import type { WinUIColor } from '../winui/winui'
import type { WinUIResourceOverrides } from '../winui/winui-resources'
import { createVNode, type Child, type Key, type VNode } from '../core/vnode'
import type {
  NativeAdapter,
  NativeSlotAdapter,
} from './adapters'

export type NativeConstructor<Instance = object> = new (...args: never[]) => Instance

type IfEqual<Left, Right, Equal, NotEqual = never> =
  (<Value>() => Value extends Left ? 1 : 2) extends
  (<Value>() => Value extends Right ? 1 : 2)
    ? Equal
    : NotEqual

type WritableKeys<Value> = {
  [Key in keyof Value]-?: IfEqual<
    { [Current in Key]: Value[Current] },
    { -readonly [Current in Key]: Value[Current] },
    Key
  >
}[keyof Value]

type WritablePropertyKeys<Value> = {
  [Key in Extract<WritableKeys<Value>, string>]:
    Value[Key] extends (...args: never[]) => unknown ? never : Key
}[Extract<WritableKeys<Value>, string>]

type EventCallback<Value> =
  Value extends (
    callback: infer Callback,
    ...args: never[]
  ) => unknown
    ? Callback extends (...args: never[]) => unknown
      ? Callback
      : never
    : never

type EventKeys<Value> = {
  [Key in Extract<keyof Value, string>]:
    Key extends `on${string}`
      ? EventCallback<Value[Key]> extends never
        ? never
        : Key
      : never
}[Extract<keyof Value, string>]

export interface RefObject<Value> {
  current: Value | null
}

type PublicNativeInstance<Value> = {
  [Key in Exclude<keyof Value, 'dispose' | symbol>]: Value[Key]
}

export type Ref<Value> =
  | RefObject<Value>
  | RefObject<PublicNativeInstance<Value>>
  | ((value: Value | null) => void)

export type NativeValue<Value> = Value | ResourceReference

type DynWinRtValueLike = {
  isNull(): boolean
  release(): void
}

type WinRtBufferLike = {
  readonly capacity: number
  length: number
  readonly _obj: DynWinRtValueLike
}

type WinRtTypedArrayLike =
  | Uint8Array
  | Int16Array
  | Uint16Array
  | Int32Array
  | Uint32Array
  | BigInt64Array
  | BigUint64Array
  | Float32Array
  | Float64Array

type WinRtPropertyValueLike = {
  readonly propertyType: number
  readonly value: unknown
}

type WinRtAutoBoxableScalar =
  | boolean
  | string
  | Date
  | WinRtTypedArrayLike
  | WinRtPropertyValueLike
  | readonly boolean[]
  | readonly string[]
  | readonly Date[]

type NativeObjectGetterWidening<
  NonNullValue,
  RawValue = Extract<NonNullValue, DynWinRtValueLike>,
  WrapperValue = Exclude<NonNullValue, DynWinRtValueLike>,
> =
  [RawValue] extends [never]
    ? never
    : [WrapperValue] extends [never]
      ? { readonly _obj: RawValue }
      : IfEqual<
          WrapperValue,
          { readonly _obj: RawValue },
          WinRtAutoBoxableScalar,
          never
        >

type NativeSetterWidening<Value> =
  [NonNullable<Value>] extends [never]
    ? never
    : NativeObjectGetterWidening<NonNullable<Value>> extends never
      ? [NonNullable<Value>] extends [WinRtBufferLike]
        ? Uint8Array
        : never
      : NativeObjectGetterWidening<NonNullable<Value>>

type PrimitiveTextPropertyKey =
  | 'content'
  | 'header'
  | 'onContent'
  | 'offContent'

type BrushPropertyKey =
  | 'background'
  | 'foreground'
  | 'borderBrush'
  | 'fill'
  | 'stroke'

type IconPropertyKey =
  | 'icon'
  | 'queryIcon'

type AcceptsObjectValue<Value> =
  [Extract<NonNullable<Value>, object>] extends [never]
    ? false
    : true

export type NativeValueForProperty<
  Key extends string,
  Value,
> =
  | NativeValue<Value>
  | NativeSetterWidening<Value>
  | (Key extends 'isChecked' ? boolean : never)
  | (
      Key extends PrimitiveTextPropertyKey
        ? string | number | bigint
        : never
    )
  | (
      Key extends BrushPropertyKey
        ? AcceptsObjectValue<Value> extends true
          ? WinUIColor
          : never
        : never
    )
  | (
      Key extends 'fontFamily'
        ? AcceptsObjectValue<Value> extends true
          ? string
          : never
        : never
    )
  | (
      Key extends IconPropertyKey
        ? AcceptsObjectValue<Value> extends true
          ? WinUIIconDescriptor
          : never
        : never
    )

export type NativePropertyProps<Value> = {
  [Key in WritablePropertyKeys<Value>]?: MaybeSignal<
    NativeValueForProperty<Key, Value[Key]>
  >
}

export type NativeEventProps<Value> = {
  [Key in EventKeys<Value>]?: MaybeSignal<EventCallback<Value[Key]>>
}

export interface NativeCommonProps<Value> {
  children?: Child
  key?: Key
  ref?: Ref<Value>
  gridRow?: MaybeSignal<number>
  gridColumn?: MaybeSignal<number>
  gridRowSpan?: MaybeSignal<number>
  gridColumnSpan?: MaybeSignal<number>
  canvasLeft?: MaybeSignal<number>
  canvasTop?: MaybeSignal<number>
  canvasZIndex?: MaybeSignal<number>
  relativePanelAbove?: MaybeSignal<object>
  relativePanelBelow?: MaybeSignal<object>
  relativePanelLeftOf?: MaybeSignal<object>
  relativePanelRightOf?: MaybeSignal<object>
  relativePanelAlignHorizontalCenterWith?: MaybeSignal<object>
  relativePanelAlignVerticalCenterWith?: MaybeSignal<object>
  relativePanelAlignLeftWith?: MaybeSignal<object>
  relativePanelAlignTopWith?: MaybeSignal<object>
  relativePanelAlignRightWith?: MaybeSignal<object>
  relativePanelAlignBottomWith?: MaybeSignal<object>
  relativePanelAlignLeftWithPanel?: MaybeSignal<boolean>
  relativePanelAlignTopWithPanel?: MaybeSignal<boolean>
  relativePanelAlignRightWithPanel?: MaybeSignal<boolean>
  relativePanelAlignBottomWithPanel?: MaybeSignal<boolean>
  relativePanelAlignHorizontalCenterWithPanel?: MaybeSignal<boolean>
  relativePanelAlignVerticalCenterWithPanel?: MaybeSignal<boolean>
  variableSizedWrapGridRowSpan?: MaybeSignal<number>
  variableSizedWrapGridColumnSpan?: MaybeSignal<number>
  toolTip?: MaybeSignal<unknown>
  toolTipPlacement?: MaybeSignal<number>
  toolTipPlacementTarget?: MaybeSignal<object>
  automationId?: MaybeSignal<string>
  automationName?: MaybeSignal<string>
  automationHelpText?: MaybeSignal<string>
  automationAcceleratorKey?: MaybeSignal<string>
  automationFullDescription?: MaybeSignal<string>
  automationAccessibilityView?: MaybeSignal<number>
  automationLabeledBy?: MaybeSignal<object | null>
  automationHeadingLevel?: MaybeSignal<number>
  automationPositionInSet?: MaybeSignal<number>
  automationSizeOfSet?: MaybeSignal<number>
  automationLiveSetting?: MaybeSignal<number>
  automationIsDialog?: MaybeSignal<boolean>
  automationControlType?: MaybeSignal<number>
  resourceOverrides?: MaybeSignal<WinUIResourceOverrides>
}

export type NativeProps<Value> =
  & NativePropertyProps<Value>
  & NativeEventProps<Value>
  & NativeCommonProps<Value>

export type NativeComponentProps<
  Value,
  ExtraProps extends object = {},
> = Omit<NativeProps<Value>, keyof ExtraProps> & ExtraProps

export interface NativeComponentOptions<Instance> {
  displayName?: string
  create?: () => Instance
  adapters?: Record<string, NativeAdapter<Instance> | undefined>
  children?: NativeSlotAdapter<Instance>
  setProperty?: (
    instance: Instance,
    property: string,
    value: unknown,
  ) => boolean
}

interface NativeComponentMetadata<Instance> {
  readonly constructorType: NativeConstructor<Instance>
  readonly options: NativeComponentOptions<Instance>
}

const nativeComponentBrand = Symbol.for('dynwinrt-jsx.native-component')

export interface NativeComponent<
  Instance extends object,
  ExtraProps extends object = {},
> {
  (props: NativeComponentProps<Instance, ExtraProps>): VNode
  readonly [nativeComponentBrand]: NativeComponentMetadata<Instance>
  readonly displayName: string
}

export type NativeComponents<
  Constructors extends Record<string, NativeConstructor>,
> = {
  [Name in keyof Constructors]: NativeComponent<
    InstanceType<Constructors[Name]>
  >
}

type NativeConstructorKeys<Bindings extends object> = {
  [Name in keyof Bindings]:
    Bindings[Name] extends NativeConstructor
      ? Name
      : never
}[keyof Bindings]

export type WinUIControls<Bindings extends object> = {
  readonly [Name in NativeConstructorKeys<Bindings>]:
    Bindings[Name] extends NativeConstructor<
      infer Instance extends object
    >
      ? NativeComponent<Instance>
      : never
}

export function native<
  Instance extends object,
  ExtraProps extends object = {},
>(
  constructorType: NativeConstructor<Instance>,
  options: NativeComponentOptions<Instance> = {},
): NativeComponent<Instance, ExtraProps> {
  const component = ((props: NativeComponentProps<Instance, ExtraProps>) =>
    createVNode(
      component,
      props as NativeComponentProps<Instance, ExtraProps> &
        Record<string, unknown>,
      (props as { readonly key?: Key }).key ?? null,
    )) as unknown as NativeComponent<Instance, ExtraProps>

  Object.defineProperty(component, nativeComponentBrand, {
    value: {
      constructorType,
      options,
    } satisfies NativeComponentMetadata<Instance>,
  })
  Object.defineProperty(component, 'displayName', {
    value: options.displayName ?? constructorType.name,
  })

  return component
}

export function createControls<
  const Constructors extends Record<string, NativeConstructor>,
>(constructors: Constructors): NativeComponents<Constructors> {
  const components = {} as NativeComponents<Constructors>

  for (const [name, constructorType] of Object.entries(constructors)) {
    Object.defineProperty(components, name, {
      enumerable: true,
      value: native(constructorType, { displayName: name }),
    })
  }

  return components
}

export function createWinUIControls<
  const Bindings extends object,
>(bindings: Bindings): WinUIControls<Bindings> {
  const components = {} as Record<
    PropertyKey,
    unknown
  >
  return new Proxy(components, {
    get(target, property, receiver) {
      if (property in target) {
        return Reflect.get(target, property, receiver)
      }
      if (typeof property !== 'string') {
        return Reflect.get(target, property, receiver)
      }
      if (
        !Object.prototype.hasOwnProperty.call(
          bindings,
          property,
        )
      ) {
        return undefined
      }
      const constructorType = (
        bindings as Record<string, unknown>
      )[property]
      if (typeof constructorType !== 'function') {
        throw new TypeError(
          `Generated WinUI binding "${property}" is not a native constructor.`,
        )
      }
      const component = native(
        constructorType as NativeConstructor,
        { displayName: property },
      )
      Object.defineProperty(target, property, {
        enumerable: true,
        value: component,
      })
      return component
    },
  }) as WinUIControls<Bindings>
}

export function isNativeComponent(
  value: unknown,
): value is NativeComponent<object, object> {
  return (
    typeof value === 'function' &&
    nativeComponentBrand in value
  )
}

export function getNativeComponentMetadata(
  component: NativeComponent<object, object>,
): NativeComponentMetadata<object> {
  return component[nativeComponentBrand]
}

export function setRef<Value>(ref: Ref<Value> | undefined, value: Value | null): void {
  if (!ref) {
    return
  }

  if (typeof ref === 'function') {
    ref(value)
  } else {
    ref.current = value
  }
}

import type { MaybeSignal } from '../core/reactive'
import { createVNode, type Child, type Key, type VNode } from '../core/vnode'
import type {
  NativeAdapter,
  NativeSlotAdapter,
} from './adapters'
import type { ResourceReference } from './resource'

export type NativeConstructor<Instance = object> = new (...args: never[]) => Instance

type UpstreamWritableProps<Value> =
  0 extends 1 & Value
    ? never
    : '__writableProps' extends keyof Value
      ? NonNullable<Value['__writableProps']> extends object
        ? NonNullable<Value['__writableProps']>
        : never
      : never

type EventCallback<Value> =
  Value extends (
    callback: infer Callback,
    ...args: never[]
  ) => unknown
    ? Callback extends (...args: never[]) => unknown
      ? Callback
      : never
    : never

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

export type NativeValue<Value> = Value | ResourceReference<Value>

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

type NativeSetterWideningNonNull<NonNullValue> =
  [NonNullValue] extends [never]
    ? never
    : [Extract<NonNullValue, DynWinRtValueLike>] extends [infer RawValue]
      ? [RawValue] extends [never]
        ? [NonNullValue] extends [WinRtBufferLike]
          ? Uint8Array
          : never
        : [Exclude<NonNullValue, DynWinRtValueLike>] extends [infer WrapperValue]
          ? [WrapperValue] extends [never]
            ? { readonly _obj: RawValue }
            : [WrapperValue] extends [{ readonly _obj: RawValue }]
              ? [{ readonly _obj: RawValue }] extends [WrapperValue]
                ? WinRtAutoBoxableScalar
                : never
              : never
          : never
      : never

type NativeSetterWidening<Value> =
  NativeSetterWideningNonNull<NonNullable<Value>>

export interface NativeBrushPropertyKeyMap {}

export interface NativeBrushResourceTypeMap {}

export interface NativeAnyPropertyValueMap {}

export interface NativeObjectPropertyValueMap {}

export interface NativeChildContainerKeyMap {
  children: true
  child: true
  content: true
  items: true
}

type WinUIBrushLike = {
  readonly opacity: number
  readonly relativeTransform: unknown
}

type AcceptsObjectValue<Value> =
  [Extract<NonNullable<Value>, object>] extends [never]
    ? false
    : true

type IsBrushProperty<Key extends string, Value> =
  [NonNullable<Value>] extends [never]
    ? false
    : [NonNullable<Value>] extends [WinUIBrushLike]
      ? true
      : Key extends keyof NativeBrushPropertyKeyMap & string
        ? AcceptsObjectValue<Value>
        : false

type NativeBrushResourceExtension =
  NativeBrushResourceTypeMap[keyof NativeBrushResourceTypeMap]

type NativeResourceValue<Key extends string, Value> =
  IsBrushProperty<Key, Value> extends true
    ? Value | NativeBrushResourceExtension
    : Value

export type NativeValueForProperty<
  Key extends string,
  Value,
> =
  | Value
  | ResourceReference<NativeResourceValue<Key, Value>>
  | NativeSetterWidening<Value>
  | (
      Key extends keyof NativeAnyPropertyValueMap & string
        ? NativeAnyPropertyValueMap[Key]
        : never
    )
  | (
      Key extends keyof NativeObjectPropertyValueMap & string
        ? AcceptsObjectValue<Value> extends true
          ? NativeObjectPropertyValueMap[Key]
          : never
        : never
    )

export type NativePropertyProps<Value> =
  UpstreamWritableProps<Value> extends never
    ? {
        [Key in keyof Value & string as
          Value[Key] extends (...args: never[]) => unknown
            ? never
            : (<Current>() => Current extends Pick<Value, Key> ? 1 : 2) extends
              (<Current>() => Current extends { -readonly [Prop in Key]: Value[Prop] } ? 1 : 2)
              ? Key
              : never
        ]?: MaybeSignal<NativeValueForProperty<Key, Value[Key]>>
      }
    : {
        [Key in keyof UpstreamWritableProps<Value> & string]?: MaybeSignal<
          NativeValueForProperty<Key, UpstreamWritableProps<Value>[Key]>
        >
      }

export type NativeEventProps<Value> = {
  [Key in keyof Value & string as
    Key extends `on${string}`
      ? EventCallback<Value[Key]> extends never
        ? never
        : Key
      : never
  ]?: MaybeSignal<EventCallback<Value[Key]>>
}

export interface NativeBaseProps<Value> {
  key?: Key
  ref?: Ref<Value>
}

export interface NativeChildrenProps {
  children?: Child
}

export interface NativeUIElementAttachedProps {}

type NativeChildContainerKey =
  keyof NativeChildContainerKeyMap & string

type AcceptsNativeChildren<Value> =
  Extract<keyof Value, NativeChildContainerKey> extends never
    ? false
    : true

type IsUIElementLike<Value> =
  'visibility' extends keyof Value
    ? true
    : 'actualWidth' extends keyof Value
      ? 'parent' extends keyof Value
        ? true
        : false
      : false

export type NativeCommonProps<Value> =
  & NativeBaseProps<Value>
  & (AcceptsNativeChildren<Value> extends true
      ? NativeChildrenProps
      : {})
  & (IsUIElementLike<Value> extends true
      ? NativeUIElementAttachedProps
      : {})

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

export type NativeConstructorKeys<Bindings extends object> = {
  [Name in keyof Bindings]:
    Bindings[Name] extends NativeConstructor
      ? Name
      : never
}[keyof Bindings]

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

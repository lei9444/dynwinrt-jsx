export {
  adapter,
  type NativeAdapter,
  type NativeAdapterMap,
  type NativeCollectionAdapter,
  type NativeControlledEchoMode,
  type NativeControlledPropertyOptions,
  type NativePropertyAdapter,
  type NativePropertyPhase,
  type NativePropertyMode,
  type NativeSlotAdapter,
} from './renderer/adapters'

export {
  native,
  type NativeBaseProps,
  type NativeChildrenProps,
  type NativeCommonProps,
  type NativeComponent,
  type NativeComponentProps,
  type NativeComponentOptions,
  type NativeConstructor,
  type NativeConstructorKeys,
  type NativeEventProps,
  type NativePropertyProps,
  type NativeProps,
  type NativeUIElementAttachedProps,
  type NativeValue,
  type NativeValueForProperty,
  type Ref,
  type RefObject,
} from './renderer/native'

export {
  createRenderer,
  isOwnedPropertyValue,
  ownedPropertyValue,
  Renderer,
  type NativeCollection,
  type NativePropertyConversionContext,
  type NativePropertyConverter,
  type NativePropertySetter,
  type OwnedPropertyValue,
  type RenderHandle,
  type RendererErrorContext,
  type RendererDiagnostics,
  type RendererOptions,
} from './renderer/renderer'

export {
  createHotReloadSession,
  createHotRoot,
  type HotReloadOptions,
  type HotReloadSession,
  type HotRoot,
} from './renderer/hot'

export {
  createAttachedPropertySetters,
  createWinUIAttachedPropertyRegistrations,
  createWinUIPropertyConverters,
  createWinUIRenderer,
  type AttachedPropertyRegistration,
  type AttachedPropertyRegistrations,
} from './winui/winui'

export {
  createProjectedOwnership,
  createProjectedValueOwner,
  ownProjected,
  ownProjectedValue,
  provideProjectedScope,
  sameProjectedObject,
  useProjected,
  type ProjectedLifetimeScopeLike,
  type ProjectedOwnership,
  type ProjectedScopeRuntime,
  type ProjectedValueOwner,
} from './runtime/projected-owner'

export {
  createNativeResourceOwner,
  type NativeResourceOwner,
  type NativeResourceOwnerOptions,
} from './runtime/native-resource'

export {
  createCompositionFrameScheduler,
  type CompositionTargetBinding,
} from './winui/event-coalescing'

export {
  createCompositionOwner,
  type CompositionOwner,
  type CompositionPropertyTarget,
  type XamlAnimationTarget,
} from './winui/composition'

export {
  capabilityAvailable,
  capabilityUnavailable,
  createCapabilityOwner,
  mapCapability,
  type AvailableCapability,
  type Capability,
  type CapabilityOwner,
  type UnavailableCapability,
} from './runtime/capability'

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
  createWinUIRendererPreset,
  type AttachedPropertyRegistration,
  type AttachedPropertyRegistrations,
  type WinUIBindings,
  type WinUIRendererCapabilities,
  type WinUIRendererCapability,
  type WinUIRendererOptions,
  type WinUIRendererPreset,
  type WinUIRendererPresetOptions,
} from './winui/winui'

export {
  bindWindowOwner,
  createSecondaryWindowManager,
  getWindowHandle,
  type OpenSecondaryAppWindowOptions,
  type OpenSecondaryXamlWindowOptions,
  type SecondaryAppWindowHandle,
  type SecondaryAppWindowInstance,
  type SecondaryWindowAsyncDisposal,
  type SecondaryWindowClosingArgs,
  type SecondaryWindowManager,
  type SecondaryWindowManagerOptions,
  type SecondaryWindowScope,
  type SecondaryWindowSize,
  type SecondaryXamlWindowHandle,
  type SecondaryXamlWindowInstance,
  type WinUIWindowHandleInput,
  type WinUIWindowId,
  type WinUIWindowInterop,
  type WinUIWindowLike,
} from './winui/windowing'

export {
  boxNullable,
  createReferenceBoxing,
  unboxReference,
  type ReferenceBoxing,
  type ReferenceType,
} from './winui/values'

export {
  defineWinUIApp,
  type DefinedWinUIApp,
  type DefinedWinUIAppContext,
  type DefinedWinUIAppMountedApp,
  type DefinedWinUIAppRenderedContext,
  type DefinedWinUIProjectedOwnership,
  type DefineWinUIAppOptions,
  type WinUIAppBindingNamespace,
} from './runtime/winui-app'

export type {
  DynamicNode,
  ErrorBoundaryNode,
  ListNode,
  MatchNode,
  PortalNode,
  SwitchBranch,
  SwitchNode,
} from './core/vnode'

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
} from './winui/controls'

export type {
  DynWinRTBootstrapDiscoveryOptions,
  DynWinRTErrorInfo,
  DynWinRTRuntime,
  DynWinRTRuntimeDiagnostics,
  RoApartmentContextLike,
  WinAppSdkContextLike,
  WinAppSdkEnterOptions,
  WinAppSdkInitializeOptionsLike,
} from './renderer/dynwinrt-loader'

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
} from './renderer/projected-owner'

export {
  createNativeResourceOwner,
  type NativeResourceOwner,
  type NativeResourceOwnerOptions,
} from './renderer/native-resource'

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

export {
  createGridControl,
  type GridControlBindings,
  type GridDefinitionInput,
  type GridLayoutProps,
} from './winui/grid'

export {
  createNavigationViewControl,
  type NavigationViewCollectionProps,
  type NavigationViewControlBindings,
} from './winui/navigation'

export {
  createListViewControl,
  type ListViewControlBindings,
  type ListViewInstance,
  type ListViewProps,
  type ListViewSelectionProps,
} from './winui/list-view'

export {
  createComboBoxControl,
  type ComboBoxControlBindings,
  type ComboBoxInstance,
  type ComboBoxProps,
} from './winui/combo-box'

export {
  createPivotControl,
  type PivotControlBindings,
  type PivotInstance,
  type PivotProps,
} from './winui/pivot'

export {
  createSelectorBarControl,
  type SelectorBarControlBindings,
  type SelectorBarInstance,
  type SelectorBarProps,
} from './winui/selector-bar'

export {
  createItemsRepeaterControl,
  createVirtualizedItemsControl,
  type ItemsRepeaterControlBindings,
  type ItemsRepeaterInstance,
  type ItemsRepeaterItemHost,
  type ItemsRepeaterProps,
  type VirtualizedItemsBoxing,
  type VirtualizedItemsControlBindings,
  type VirtualizedItemsHost,
  type VirtualizedItemsInstance,
  type VirtualizedItemsMountHost,
  type VirtualizedItemsProps,
} from './winui/items-repeater'

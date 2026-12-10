import {
  ErrorBoundary,
  For,
  Index,
  Match,
  Outlet,
  Portal,
  RouterProvider,
  Show,
  Switch,
  VirtualFor,
  AsyncView,
  adapter,
  bind,
  boxNullable,
  capabilityAvailable,
  capabilityUnavailable,
  color,
  computed,
  cornerRadius,
  createBitmapIcon,
  createBitmapImage,
  createDiagnosticBuffer,
  createDiagnosticChannel,
  createDiagnosticEvidenceBundle,
  createContext,
  createComboBoxControl,
  createCapabilityOwner,
  createProjectedOwnership,
  createProjectedValueOwner,
  createPivotControl,
  createControls,
  createFocusTarget,
  createFontFamily,
  createGridControl,
  createItemsRepeaterControl,
  createVirtualizedItemsControl,
  createJsonStateStore,
  createAsyncAction,
  createLazyComponent,
  createListViewControl,
  createListViewScrollTarget,
  createLastValueCoalescer,
  createNavigationHost,
  createNativeResourceOwner,
  createNavigationItem,
  createNavigationViewControl,
  createReferenceBoxing,
  createRendererOwnershipCounts,
  createRelativeUri,
  createRouter,
  createRouterNavigationHost,
  createRouterNavigationViewShell,
  defineRouteRegistry,
  createScrollViewerController,
  createScopedLastValueCoalescer,
  createSecondaryWindowManager,
  createSelectorBarControl,
  createSolidColorBrush,
  createMessageTransport,
  createStateBridge,
  createStyleRecipe,
  createSymbolIcon,
  createTeachingTip,
  createUri,
  createWinUIThemeController,
  createWinUIRendererPreset,
  createCompositionFrameScheduler,
  createCompositionOwner,
  gridLength,
  mapCapability,
  native,
  resource,
  signal,
  showFlyout,
  showContentDialog,
  showMenuFlyout,
  showPopup,
  styles,
  theme,
  themeResource,
  thickness,
  tokens,
  ownProjectedValue,
  useContext,
  useRouteParams,
  useRouteQuery,
  useRouteState,
  useRouter,
  type Child,
  type Capability,
  type DiagnosticProtocolRecord,
  type DiagnosticRouteSmokeResult,
  type MaybeSignal,
  type NativePropertyPhase,
  type ReadonlySignal,
  type Renderer,
  type RendererInspectionSnapshot,
  type RendererInspectorOptions,
  type ScrollViewerController,
  type ScrollViewerSamplingMode,
  type RouteDefinition,
  type RouterLocation,
  type RouterNavigationViewRouteHandle,
  type WinUIRendererCapability,
  type WinUIGridLength,
} from 'dynwinrt-jsx'
import {
  For as LayeredFor,
  Index as LayeredIndex,
  Match as LayeredMatch,
  Show as LayeredShow,
  Switch as LayeredSwitch,
  signal as layeredSignal,
  type Child as LayeredChild,
} from 'dynwinrt-jsx/core'
import {
  createControls as layeredCreateControls,
  createWinUIControls as layeredCreateWinUIControls,
} from 'dynwinrt-jsx/controls'
import {
  thickness as layeredThickness,
} from 'dynwinrt-jsx/winui'
import {
  createRenderer as layeredCreateRenderer,
} from 'dynwinrt-jsx/native'
import {
  createDiagnosticChannel as layeredDiagnosticChannel,
} from 'dynwinrt-jsx/diagnostics'
import {
  defineWinUIHost,
} from 'dynwinrt-jsx/host'
import {
  bindWindowOwner,
  createWinUIAsyncCleanup,
  createWinUICleanup,
  createWinUIWorkerRuntime,
  defineWinUIApp,
  getWindowHandle,
  runWinUIWorkerApp,
  type DefinedWinUIAppContext,
  type WinUIAppBindingNamespace,
  type WinUIWorkerStage,
} from 'dynwinrt-jsx/worker'

const layeredChild: LayeredChild = LayeredFor({
  each: [1],
  children: (value) => value,
})
const layeredIndexChild: LayeredChild = LayeredIndex({
  each: ['a'],
  children: (value, index) => {
    const itemSignal: ReadonlySignal<string> = value
    const slotIndex: number = index
    void itemSignal
    void slotIndex
    return value
  },
})
const layeredSwitchChild: LayeredChild = LayeredSwitch({
  fallback: 'none',
  children: [
    LayeredMatch({
      when: layeredSignal<string | null>('ok'),
      children: (value) => {
        const narrowed: ReadonlySignal<string> = value
        return narrowed
      },
    }),
  ],
})
void layeredChild
void layeredIndexChild
void layeredSwitchChild
void LayeredShow
void layeredSignal
void layeredCreateControls
void layeredCreateWinUIControls
void layeredThickness
void layeredCreateRenderer
void layeredDiagnosticChannel

class TypeVector {
  readonly values: unknown[] = []

  get size(): number {
    return this.values.length
  }
  getAt(index: number): unknown {
    return this.values[index]
  }
  insertAt(_index: number, _value: unknown): void {}
  removeAt(_index: number): void {}
  append(_value: unknown): void {}
  clear(): void {}
}

class TypePanel {
  readonly children = new TypeVector()
  spacing = 0
}

class TypeGrid extends TypePanel {
  readonly rowDefinitions = new TypeVector()
  readonly columnDefinitions = new TypeVector()
}

class TypeNavigationView {
  readonly menuItems: TypeVector | null = new TypeVector()
  readonly footerMenuItems: TypeVector | null = new TypeVector()
  content: unknown = null
  selectedItem: TypeNavigationItem | null = null
  settingsItem: TypeNavigationItem | null = null

  onSelectionChanged(
    _callback: (
      sender: TypeNavigationView,
      args: { selectedItemContainer: TypeNavigationItem },
    ) => void,
  ): () => void {
    return () => {}
  }
}

class TypeNavigationItem {
  readonly menuItems: TypeVector | null = new TypeVector()
  name = ''
  content: unknown = null
  icon: TypeSymbolIcon | null = null
  selectsOnInvoked = true
  isExpanded = false
  focus(_state: number): boolean {
    return true
  }
}

class TypeSecondaryAppWindow {
  title = ''
  onClosing(
    _callback: (
      sender: unknown,
      args: { cancel: boolean },
    ) => void,
  ): () => void {
    return () => {}
  }
  onDestroying(_callback: () => void): () => void {
    return () => {}
  }
  resizeClient(_size: {
    width: number
    height: number
  }): void {}
  show(): void {}
  destroy(): void {}
}

class TypeSecondaryWindow {
  title = ''
  readonly appWindow = new TypeSecondaryAppWindow()
  onClosed(_callback: () => void): () => void {
    return () => {}
  }
  activate(): void {}
  close(): void {}
}

class TypeListView {
  readonly items = new TypeVector()
  header: unknown = null
  footer: unknown = null
  selectedIndex = -1
  selectedItem: unknown = null

  focus(_state: number): boolean {
    return true
  }
  scrollIntoView(_item: unknown, _alignment?: number): void {}
  onSelectionChanged(
    _callback: (sender: TypeListView, args: unknown) => void,
  ): () => void {
    return () => {}
  }
  registerPropertyChangedCallback(
    _property: unknown,
    _callback: (sender: unknown, property: unknown) => void,
  ): bigint {
    return 1n
  }
  unregisterPropertyChangedCallback(
    _property: unknown,
    _token: bigint,
  ): void {}
}

class TypeComboBox {
  readonly items = new TypeVector()
  header: unknown = null
  selectedIndex = -1
  selectedItem: unknown = null
  placeholderText = ''
  isEditable = false

  onSelectionChanged(
    _callback: (sender: TypeComboBox, args: unknown) => void,
  ): () => void {
    return () => {}
  }

  registerPropertyChangedCallback(
    _property: unknown,
    _callback: (sender: unknown, property: unknown) => void,
  ): bigint {
    return 1n
  }
  unregisterPropertyChangedCallback(
    _property: unknown,
    _token: bigint,
  ): void {}
}

class TypePivot extends TypeComboBox {}

class TypeScrollViewer {
  horizontalOffset = 0
  verticalOffset = 0
  scrollableWidth = 0
  scrollableHeight = 0
  viewportWidth = 0
  viewportHeight = 0

  changeView(
    _horizontalOffset: number | null,
    _verticalOffset: number | null,
    _zoomFactor: number | null,
    _disableAnimation: boolean,
  ): boolean {
    return true
  }
  onViewChanged(
    _callback: (...args: unknown[]) => void,
  ): () => void {
    return () => {}
  }
  onSizeChanged(
    _callback: (...args: unknown[]) => void,
  ): () => void {
    return () => {}
  }
  onLoaded(
    _callback: (...args: unknown[]) => void,
  ): () => void {
    return () => {}
  }
  onLayoutUpdated(
    _callback: (...args: unknown[]) => void,
  ): () => void {
    return () => {}
  }
}

class TypeSelectorBarItem {
  text = ''
}

class TypeSelectorBar {
  readonly items: TypeVector | null = new TypeVector()
  selectedItem: TypeSelectorBarItem | null = null

  onSelectionChanged(
    _callback: (...args: unknown[]) => void,
  ): () => void {
    return () => {}
  }
}

class TypeSymbolIcon {
  constructor(readonly symbol: number) {}
}

class TypeUri {
  constructor(
    readonly uri: string,
    readonly relativeUri?: string,
  ) {}
}

class TypeBitmapImage {
  uriSource = new TypeUri('about:blank')
  decodePixelWidth = 0
  decodePixelHeight = 0
}

class TypeBitmapIcon {
  uriSource = new TypeUri('about:blank')
  showAsMonochrome = false
}

class TypeFontFamily {
  constructor(readonly source: string) {}
}

class TypeSolidColorBrush {
  constructor(readonly colorValue: ReturnType<typeof color>) {}
}

class TypeFlyout {
  content: unknown = null
  xamlRoot: unknown = null
  isOpen = false

  showAt(_target: TypePanel): void
  showAt(_target: TypePanel, _options: { placement: number }): void
  showAt(_target: TypePanel, _options?: { placement: number }): void {
    this.isOpen = true
  }
  hide(): void {
    this.isOpen = false
  }
  onClosed(
    _callback: (sender: unknown, args: unknown) => void,
  ): () => void {
    return () => {}
  }
}

class TypeMenuFlyout {
  readonly items = new TypeVector()
  xamlRoot: unknown = null
  isOpen = false

  showAt(_target: TypePanel, _point: { x: number; y: number }): void {
    this.isOpen = true
  }
  hide(): void {
    this.isOpen = false
  }
  onClosed(
    _callback: (sender: unknown, args: unknown) => void,
  ): () => void {
    return () => {}
  }
}

class TypeTeachingTip {
  content: unknown = null
  xamlRoot: unknown = null
  target?: TypePanel
  isOpen = false

  onClosed(
    _callback: (sender: unknown, args: unknown) => void,
  ): () => void {
    return () => {}
  }
}

class TypePopup {
  child: unknown = null
  xamlRoot: unknown = null
  isOpen = false

  onClosed(
    _callback: (sender: unknown, args: unknown) => void,
  ): () => void {
    return () => {}
  }
}

class TypeNumberReference {
  private constructor(readonly value: number) {}

  static from(value: unknown): TypeNumberReference {
    return new TypeNumberReference(Number(value))
  }
}

class TypeRowDefinition {
  height = gridLength.star()
  minHeight = 0
  maxHeight = Number.POSITIVE_INFINITY
}

class TypeColumnDefinition {
  width = gridLength.star()
  minWidth = 0
  maxWidth = Number.POSITIVE_INFINITY
}

class TypeTextBlock {
  text = ''
  fontSize = 14
  foreground: unknown = null
}

class TypeItemsRepeater {
  itemsSource: unknown = null
  itemTemplate: unknown = null
  layout: object | null = null
}

class TypeContentControl {
  content: unknown = null
}

class TypeItemContainer {
  readonly mountHost = new TypeContentControl()
}

class TypeTextBox {
  text = ''

  onTextChanged(
    _callback: (sender: TypeTextBox) => void,
  ): () => void {
    return () => {}
  }
}

class TypeBooleanReference {}

class TypeCheckBox {
  isChecked: TypeBooleanReference | null = null
}

class TypeToggleSplitButton {
  isChecked = false
}

class TypeButton {
  content: unknown = null
  isEnabled = true
  padding = thickness(0)

  onClick(
    _callback: (
      sender: TypeButton,
      args: { handled: boolean },
    ) => void,
  ): () => void {
    return () => {}
  }
}

const UI = createControls({
  Button: TypeButton,
  CheckBox: TypeCheckBox,
  Panel: TypePanel,
  SelectorBarItem: TypeSelectorBarItem,
  TextBlock: TypeTextBlock,
  TextBox: TypeTextBox,
  ToggleSplitButton: TypeToggleSplitButton,
})
const AutoUI = layeredCreateWinUIControls({
  Button: TypeButton,
  TextBlock: TypeTextBlock,
  NotAControl: 1,
})
;<AutoUI.Button content="Auto" />
;<AutoUI.TextBlock text="Auto" />
// @ts-expect-error Non-constructors are excluded.
AutoUI.NotAControl
const DockedPanel = native<
  TypePanel,
  { dock?: MaybeSignal<number> }
>(TypePanel, {
  adapters: {
    spacing: adapter.initialOnly<TypePanel>(),
  },
})
const ControlledTypeList = native<
  TypeListView,
  {
    onSelectedIndexChange?: (
      value: number,
      instance: TypeListView,
    ) => void
  }
>(TypeListView, {
  adapters: {
    selectedIndex: adapter.controlled<TypeListView>({
      changeProperty: 'onSelectedIndexChange',
      read: (instance) => instance.selectedIndex,
      write: (instance, value) => {
        instance.selectedIndex = value as number
      },
      subscribe: (instance, callback) =>
        instance.onSelectionChanged(callback),
      echo: 'synchronous',
    }),
  },
})
const selectedIndexPhase: NativePropertyPhase = 'afterChildren'
adapter.withPhase(
  adapter.oneWay<TypeListView>(),
  selectedIndexPhase,
)
// @ts-expect-error Native property phases are a closed set.
adapter.withPhase(adapter.oneWay<TypeListView>(), 'later')
const rendererPreset = createWinUIRendererPreset({
  TextBlock: TypeTextBlock,
})
const textCapability: WinUIRendererCapability = 'text'
const presetRenderer: Renderer = rendererPreset.createRenderer()
const releasingPresetRenderer: Renderer = rendererPreset.createRenderer({
  releaseNative(value) {
    void value
  },
})
void rendererPreset.capabilities[textCapability]
void presetRenderer
void releasingPresetRenderer
const inspectorOptions: RendererInspectorOptions = {
  maxOperations: 128,
}
declare const inspectedRenderer: Renderer
const inspectionSnapshot: RendererInspectionSnapshot =
  inspectedRenderer.inspector.snapshot()
void inspectorOptions
void inspectionSnapshot.reactive.observers
void inspectedRenderer.inspector.getOperations()
const diagnosticRecords: DiagnosticProtocolRecord[] = []
const diagnostics = createDiagnosticChannel({
  source: 'type-worker',
  onRecord(record) {
    diagnosticRecords.push(record)
  },
})
const diagnosticBuffer = createDiagnosticBuffer({
  maxRecords: 100,
})
diagnostics.lifecycle({
  target: 'window',
  state: 'active',
  stage: 'window-activated',
})
diagnostics.ownership({
  owner: 'renderer',
  resource: 'native-tree',
  ownership: 'owned',
  action: 'snapshot',
  activeCount: inspectionSnapshot.diagnostics.activeNative,
  counts: createRendererOwnershipCounts(inspectionSnapshot),
})
diagnostics.route({
  transitionId: 'route-1',
  phase: 'requested',
  action: 'push',
  trigger: 'programmatic',
  fromRoute: null,
  toRoute: 'home',
})
diagnostics.error({
  category: 'hosting',
  operation: 'Window.activate',
  error: new Error('failed'),
})
diagnostics.snapshot({
  name: 'renderer',
  data: inspectionSnapshot,
})
const routeSmokeResults: readonly DiagnosticRouteSmokeResult[] = [
  {
    routeId: 'home',
    path: '/',
    status: 'passed',
    durationMs: 10,
  },
]
const diagnosticEvidence = createDiagnosticEvidenceBundle({
  diagnostics: diagnosticBuffer.snapshot(),
  renderer: inspectionSnapshot,
  routes: routeSmokeResults,
})
void diagnosticEvidence.rendererIdle?.idle
void diagnosticRecords
declare const typeWinUIAppBindings: WinUIAppBindingNamespace
const definedWinUIApp = defineWinUIApp({
  bindings: typeWinUIAppBindings,
  initializeRuntime() {},
  rendererOptions: {
    inspector: {
      maxOperations: 64,
    },
  },
  configureWindow(context) {
    const typedContext:
      DefinedWinUIAppContext<WinUIAppBindingNamespace> =
        context
    void typedContext.bindings
    void typedContext.capabilities
    const owned = typedContext.createProjectedOwner(
      new TypeTextBlock(),
    )
    owned.dispose()
  },
  mount({
    bindings,
    releaseProjected,
    createProjectedOwner,
    ownProjected,
    createProjected,
  }) {
    void bindings
    void releaseProjected
    void createProjectedOwner
    void ownProjected
    void createProjected
    return {
      child: null,
      afterActivate({ setExitCode }) {
        setExitCode(0)
      },
    }
  },
  onError() {},
  onStage(stage) {
    const typedStage: WinUIWorkerStage = stage
    void typedStage
  },
})
void definedWinUIApp.capabilities
void definedWinUIApp.run()
const typeSyncCleanup = createWinUICleanup([
  () => {},
])
const typeAsyncCleanup = createWinUIAsyncCleanup([
  async () => {},
])
void typeSyncCleanup
void typeAsyncCleanup
const typeWorkerRuntime =
  createWinUIWorkerRuntime<{
    readonly count: number
  }>({
    moduleId: './dist/app.js',
    validateState(value): value is {
      readonly count: number
    } {
      return (
        typeof value === 'object' &&
        value !== null &&
        typeof (value as { count?: unknown }).count === 'number'
      )
    },
  })
void typeWorkerRuntime.workerData.rootDirectory
void typeWorkerRuntime.createRenderedHooks
interface TypeRouteState {
  readonly source: string
}
interface TypeRouteHandle
extends RouterNavigationViewRouteHandle<TypeSymbolIcon> {
  readonly navigationLabel: string
}
const typeRoutes: readonly RouteDefinition<
  TypeRouteState,
  TypeRouteHandle
>[] = [
  {
    id: 'root',
    path: '/',
    handle: { navigationLabel: 'Root' },
    render: () => <Outlet />,
    children: [
      {
        id: 'home',
        index: true,
        handle: { navigationLabel: 'Home' },
        render: () => <UI.TextBlock text="Home" />,
      },
      {
        id: 'task',
        path: 'tasks/:taskId',
        handle: { navigationLabel: 'Task' },
        render: () => <TypeRoutePage />,
      },
    ],
  },
]
const typeRouteRegistry = defineRouteRegistry({
  home: {
    path: '/',
    render: () => <UI.TextBlock text="Home" />,
  },
  task: {
    path: '/tasks/:taskId',
    parentId: 'home',
    navigationId: 'tasks',
    render: () => <TypeRoutePage />,
  },
  files: {
    path: '/files/*',
    render: () => null,
  },
})
const registeredRouter = createRouter({
  routes: typeRouteRegistry.routes,
})
typeRouteRegistry.target('home')
typeRouteRegistry.target('task', {
  params: { taskId: 1 },
})
typeRouteRegistry.target('files', {
  params: { '*': 'a/b' },
})
typeRouteRegistry.pathFor(registeredRouter, 'task', {
  params: { taskId: 2 },
})
// @ts-expect-error Parameterized routes require params.
typeRouteRegistry.target('task')
// @ts-expect-error Route params are inferred from the path.
typeRouteRegistry.target('task', { params: { id: 1 } })
// @ts-expect-error Registry IDs are a closed set.
typeRouteRegistry.target('missing')
const typeRouter = createRouter<
  TypeRouteState,
  TypeRouteHandle
>({
  routes: typeRoutes,
  initialEntries: [{
    path: '/tasks/1?tab=detail',
    state: { source: 'type-test' },
  }],
})
function TypeRoutePage() {
  const router = useRouter<
    TypeRouteState,
    TypeRouteHandle
  >()
  const params = useRouteParams()
  const query = useRouteQuery()
  const state = useRouteState<TypeRouteState>()
  const location: ReadonlySignal<
    RouterLocation<TypeRouteState>
  > = router.location
  void params.value.taskId
  void query.value.tab
  void state.value?.source
  void location.value.pathname
  return <UI.TextBlock text="Task" />
}
const typeRouterTree = (
  <RouterProvider router={typeRouter}>
    <Outlet fallback={<UI.TextBlock text="Missing" />} />
  </RouterProvider>
)
const typeRouterNavigationHost =
  createRouterNavigationHost(typeRouter, {
    enqueue() {
      return true
    },
    selectRoute(routeId) {
      void routeId
    },
  })
void typeRouter.pathFor('task', { taskId: 2 })
void typeRouter.navigationRouteId.value
void typeRouter.canGoUp.value
void typeRouter.up()
void typeRouter.navigate({
  routeId: 'task',
  params: { taskId: 3 },
  query: { tab: 'activity' },
})
void typeRouterTree
void typeRouterNavigationHost
const typeRouterNavigationShell =
  createRouterNavigationViewShell({
    router: typeRouter,
    bindings: {
      NavigationViewItem: TypeNavigationItem,
      TextBlock: TypeTextBlock,
    },
    items: [
      {
        routeId: 'home',
        label: 'Home',
        children: [
          {
            routeId: 'tasks',
            label: 'Tasks',
          },
        ],
      },
    ],
    settingsRouteId: 'settings',
    enqueue() {
      return true
    },
    releaseProjected() {},
  })
typeRouterNavigationShell.ref(new TypeNavigationView())
typeRouterNavigationShell.onSelectionChanged(
  new TypeNavigationView(),
  {
    isSettingsSelected: false,
    selectedItemContainer:
      typeRouterNavigationShell.itemForRoute('home'),
  },
)
void typeRouterNavigationShell.menuItems
const VirtualizedTypeList = createItemsRepeaterControl({
  ItemsRepeater: TypeItemsRepeater,
  ContentControl: TypeContentControl,
  IElementFactory: {
    create(getElement, recycleElement) {
      return {
        getElement,
        recycleElement,
        releaseCallbacks() {},
      }
    },
  },
  IObservableVector_Object: {
    create(values) {
      const items = [...values]
      return {
        insertAt(index: number, value: unknown) {
          items.splice(index, 0, value)
        },
        removeAt(index: number) {
          items.splice(index, 1)
        },
        append(value: unknown) {
          items.push(value)
        },
        clear() {
          items.length = 0
        },
      }
    },
  },
  PropertyValue: {
    createInt32(value) {
      return value
    },
  },
  IReference_Int32: {
    from(value) {
      return { value: Number(value) }
    },
  },
})
const VirtualizedTypeItemsView =
  createVirtualizedItemsControl({
    Control: TypeItemsRepeater,
    ItemHost: TypeItemContainer,
    getItemMountHost(host) {
      return host.mountHost
    },
    IElementFactory: {
      create(getElement, recycleElement) {
        return {
          getElement,
          recycleElement,
          releaseCallbacks() {},
        }
      },
    },
    IObservableVector_Object: {
      create(values) {
        const items = [...values]
        return {
          insertAt(index: number, value: unknown) {
            items.splice(index, 0, value)
          },
          removeAt(index: number) {
            items.splice(index, 1)
          },
          append(value: unknown) {
            items.push(value)
          },
          clear() {
            items.length = 0
          },
        }
      },
    },
    PropertyValue: {
      createInt32(value) {
        return value
      },
    },
    IReference_Int32: {
      from(value) {
        return { value: Number(value) }
      },
    },
  }, {
    displayName: 'ItemsView',
    ownsItemMountHost: false,
  })
adapter.controlled<TypeListView>({
  changeProperty: 'onSelectedIndexChange',
  read: (instance) => instance.selectedIndex,
  write: (instance, value) => {
    instance.selectedIndex = value as number
  },
  subscribe: (instance, callback) =>
    instance.onSelectionChanged(callback),
  echo: 'deferred',
  // @ts-expect-error Deferred controlled writes cannot provide transactional rollback.
  rollback: (instance: TypeListView, previous: unknown) => {
    instance.selectedIndex = previous as number
  },
})
const LayoutGrid = createGridControl({
  Grid: TypeGrid,
  RowDefinition: TypeRowDefinition,
  ColumnDefinition: TypeColumnDefinition,
})
const Navigation = createNavigationViewControl<
  TypeNavigationView,
  TypeNavigationItem
>({
  NavigationView: TypeNavigationView,
})
const List = createListViewControl({
  ListView: TypeListView,
  selectedIndexProperty: {},
})
const Combo = createComboBoxControl({
  ComboBox: TypeComboBox,
  selectedIndexProperty: {},
})
const PivotControl = createPivotControl({
  Pivot: TypePivot,
  selectedIndexProperty: {},
})
;<PivotControl
  selectedIndex={signal(0)}
  onSelectedIndexChange={(_index, _sender) => {}}
>
  <TypeTextBlock />
</PivotControl>
// @ts-expect-error Pivot controlled props reject selectedItem.
;<PivotControl selectedItem={{}} />
const SelectorBar = createSelectorBarControl<
  TypeSelectorBar,
  TypeSelectorBarItem
>({
  SelectorBar: TypeSelectorBar,
})
const scrollViewerController:
  ScrollViewerController<TypeScrollViewer> =
    createScrollViewerController<TypeScrollViewer>()
scrollViewerController.scrollHorizontalByViewport(1)
const frameSampling: ScrollViewerSamplingMode = 'frame'
const frameScheduler = createCompositionFrameScheduler({
  add_Rendering(callback: () => void) {
    return callback
  },
  remove_Rendering(_callback: () => void) {},
})
const modernFrameScheduler = createCompositionFrameScheduler({
  onRendering(_callback: () => void) {
    return () => {}
  },
})
void modernFrameScheduler
createScrollViewerController<TypeScrollViewer>({
  sampling: frameSampling,
  scheduleFrame: frameScheduler,
})
createLastValueCoalescer(frameScheduler, (_value: number) => {})
createScopedLastValueCoalescer(
  frameScheduler,
  (_value: number) => {},
)
const nativeResources = createNativeResourceOwner({
  releaseProjected(_value) {},
})
nativeResources.ownCloseable({
  close() {},
})
const compositionResources = createCompositionOwner()
const typedAnimation = {}
const typedAnimationTarget = {
  startAnimation(_animation: typeof typedAnimation) {},
  stopAnimation(_animation: typeof typedAnimation) {},
}
compositionResources.start(
  typedAnimationTarget,
  typedAnimation,
)
compositionResources.stopAll(typedAnimationTarget)
compositionResources.stop(
  typedAnimationTarget,
  typedAnimation,
)
const LazyTypedPage = createLazyComponent(
  () => (_props: { readonly title: string }) => (
    <TypeTextBlock />
  ),
)
;<LazyTypedPage title="Lazy" />
// @ts-expect-error Lazy page props remain typed.
;<LazyTypedPage />
const typedAction = createAsyncAction(
  async (
    id: number,
    { signal, scope, throwIfAborted },
  ) => {
    signal.throwIfAborted()
    throwIfAborted()
    return scope.disposable({
      id,
      dispose() {},
    })
  },
  {
    concurrency: 'replace',
  },
)
typedAction.run(1)
// @ts-expect-error Async action inputs remain typed.
typedAction.run('invalid')
;<AsyncView
  state={typedAction}
  pending={<TypeTextBlock />}
  error={(_error) => <TypeTextBlock />}
>
  {(value) => {
    value.id satisfies number
    return <TypeTextBlock />
  }}
</AsyncView>
const listScroll = createListViewScrollTarget<TypeListView>()
const navItem = createNavigationItem(
  {
    NavigationViewItem: TypeNavigationItem,
    TextBlock: TypeTextBlock,
  },
  {
    name: 'dashboard',
    label: 'Dashboard',
    icon: createSymbolIcon(TypeSymbolIcon, 1),
  },
)
createNavigationItem(
  {
    NavigationViewItem: TypeNavigationItem,
    TextBlock: TypeTextBlock,
  },
  {
    name: 'invalid',
    label: 'Invalid',
    // @ts-expect-error NavigationViewItem icon must retain its native type.
    icon: 'not-an-icon',
  },
)
const navFocus = createFocusTarget<TypeNavigationItem>(3)
const typeRoute = signal<'home' | 'settings'>('home')
const navigationHost = createNavigationHost({
  route: typeRoute,
  navigate(route) {
    typeRoute.value = route
  },
  enqueue(callback) {
    callback()
    return true
  },
  selectRoute(route) {
    const selectedRoute: 'home' | 'settings' = route
    void selectedRoute
  },
})
const renderedRoute: ReadonlySignal<
  'home' | 'settings' | null
> = navigationHost.renderedRoute
void renderedRoute
const navigationContent: Child = navigationHost.render(
  (route) => route,
)
void navigationContent
navigationHost.requestNativeNavigation('settings')
navigationHost.synchronizeSelection()
navigationHost.dispose()
const stateStore = createJsonStateStore({
  path: 'state.json',
  defaultState: () => ({ version: 1 as const, count: 0 }),
  validate(value): value is { version: 1; count: number } {
    return (
      typeof value === 'object' &&
      value !== null &&
      (value as { version?: unknown }).version === 1 &&
      typeof (value as { count?: unknown }).count === 'number'
    )
  },
})
stateStore.save({ version: 1, count: 1 })

declare const stateEndpoint: {
  postMessage(message: unknown): void
  on(
    type: 'message',
    listener: (message: unknown) => void,
  ): unknown
  off(
    type: 'message',
    listener: (message: unknown) => void,
  ): unknown
}
type TypeState = { readonly count: number }
type TypePatch = { readonly delta: number }
type TypeCommand = { readonly type: 'increment' }
type TypeEvent = { readonly type: 'saved' }
const stateBridge = createStateBridge<
  TypeState,
  TypePatch,
  TypeCommand,
  TypeEvent
>(
  createMessageTransport(stateEndpoint),
  {
    role: 'client',
    initial: { count: 0 },
    validate(value): value is TypeState {
      return (
        typeof value === 'object' &&
        value !== null &&
        typeof (value as { count?: unknown }).count === 'number'
      )
    },
    patch: {
      validate(value): value is TypePatch {
        return (
          typeof value === 'object' &&
          value !== null &&
          typeof (value as { delta?: unknown }).delta === 'number'
        )
      },
      apply: (state, patch) => ({
        count: state.count + patch.delta,
      }),
    },
    commands: {
      validate(value): value is TypeCommand {
        return (
          typeof value === 'object' &&
          value !== null &&
          (value as { type?: unknown }).type === 'increment'
        )
      },
    },
    events: {
      validate(value): value is TypeEvent {
        return (
          typeof value === 'object' &&
          value !== null &&
          (value as { type?: unknown }).type === 'saved'
        )
      },
      handle(event, context) {
        event.type satisfies 'saved'
        context.revision satisfies number
      },
    },
  },
)
stateBridge.patch({ delta: 1 })
stateBridge.sendCommand({ type: 'increment' })
if (stateBridge.lastDiagnostic.value) {
  stateBridge.lastDiagnostic.value.code satisfies string
}
// @ts-expect-error Patch shape is schema-specific.
stateBridge.patch({ count: 1 })
// @ts-expect-error Command shape is schema-specific.
stateBridge.sendCommand({ type: 'saved' })

const count = signal(0)
const hardwareCapability: Capability<
  string,
  { readonly source: 'device' }
> = capabilityAvailable(
  'Camera',
  { source: 'device' },
)
const capabilityLabel = mapCapability(
  hardwareCapability,
  (value) => value.toUpperCase(),
)
if (capabilityLabel.available) {
  capabilityLabel.value satisfies string
}
else {
  capabilityLabel.reason satisfies string
}
const capabilityOwner = createCapabilityOwner(
  capabilityAvailable({ close() {} }),
  (value) => value.close(),
)
capabilityOwner.dispose()
// @ts-expect-error Available capability owners require cleanup.
createCapabilityOwner(capabilityAvailable('camera'))
createCapabilityOwner(
  capabilityAvailable('camera'),
  // @ts-expect-error CapabilityOwner cleanup must be synchronous.
  async () => {},
)
const projectedOwner = createProjectedValueOwner(
  new TypeTextBlock(),
  () => {},
)
const projectedOwnership =
  createProjectedOwnership(() => {})
void projectedOwnership.createProjectedOwner(
  new TypeTextBlock(),
)
createProjectedOwnership(
  // @ts-expect-error Projected ownership release must be synchronous.
  async () => {},
)
void projectedOwner.value
void ownProjectedValue(
  new TypeTextBlock(),
  () => {},
)
ownProjectedValue(
  new TypeTextBlock(),
  // @ts-expect-error Scoped projected cleanup must be synchronous.
  async () => {},
)
createProjectedValueOwner(
  new TypeTextBlock(),
  // @ts-expect-error ProjectedValueOwner cleanup must be synchronous.
  async () => {},
)

const typeHost = defineWinUIHost({
  rootDirectory: 'C:\\app',
  bootstrap: false,
  state: {
    defaultState: () => ({
      version: 1 as const,
      count: 0,
    }),
    validate(value): value is {
      readonly version: 1
      readonly count: number
    } {
      return (
        typeof value === 'object' &&
        value !== null
      )
    },
    validateState(value): value is {
      readonly version: 1
      readonly count: number
      readonly status: 'starting'
    } {
      return (
        typeof value === 'object' &&
        value !== null &&
        (value as { status?: unknown }).status === 'starting'
      )
    },
    initialize: (loaded) => ({
      ...loaded.state,
      status: 'starting' as const,
    }),
    persist: (state) => ({
      version: 1 as const,
      count: state.count,
    }),
  },
  evidence: {
    heartbeat: {
      timeoutMs: 5_000,
    },
    inspector: true,
    final: {
      assertIdle: true,
    },
  },
})
void typeHost.run
void typeHost.evidencePaths?.inspector
declare const maybeAsyncCleanup:
  () => void | Promise<void>
createCapabilityOwner(
  capabilityAvailable('camera'),
  // @ts-expect-error Promise unions are asynchronous cleanup.
  maybeAsyncCleanup,
)
capabilityUnavailable('No package identity.')
const enabled = signal(true)
const clickHandler = signal((
  _sender: TypeButton,
  args: { handled: boolean },
) => {
  args.handled = true
})
const items = signal([
  { id: 1, title: 'First' },
])
const windowStart = signal(0)
const portalTarget = signal<object | null>(new TypePanel())
const Locale = createContext('en-US')
const invalidGridLength: WinUIGridLength = {
  value: 1,
  // @ts-expect-error GridUnitType only accepts Auto, Pixel, or Star.
  gridUnitType: 3,
}
void invalidGridLength
adapter.collectionSlotFrom(
  (panel: TypePanel) => panel.children,
)
adapter.oneWay<TypeTextBlock>(
  (instance, value) => {
    instance.text = String(value)
  },
)
adapter.selfCollection<TypeVector>()

const name = signal('name')
const oneWayBinding = bind.oneWay(name, 'text')
const twoWayBinding = bind.twoWay(
  name,
  'text',
  'onTextChanged',
)

thickness(8)
cornerRadius(8)
color(0, 120, 212)
const imageUri = createUri(TypeUri, 'ms-appx:///Assets/Logo.png')
createRelativeUri(TypeUri, 'ms-appx:///Assets/', 'Logo.png')
createBitmapImage(TypeBitmapImage, imageUri, { decodePixelWidth: 64 })
createBitmapIcon(TypeBitmapIcon, imageUri, { showAsMonochrome: true })
createFontFamily(TypeFontFamily, 'Segoe UI')
createSolidColorBrush(TypeSolidColorBrush, color(0, 120, 212))
boxNullable(
  createReferenceBoxing<number, TypeNumberReference>(
    (value) => value,
    TypeNumberReference,
  ),
  1,
)
declare const typeRenderer: Renderer
declare const overlayTarget: TypePanel
declare const typeDialog: {
  xamlRoot: TypePanel
  showAsync(): Promise<number>
}
showContentDialog({
  renderer: typeRenderer,
  dialog: typeDialog,
  xamlRoot: overlayTarget,
  content: <UI.TextBlock text="Dialog" />,
})
showContentDialog(
  typeRenderer,
  typeDialog,
  overlayTarget,
  <UI.TextBlock text="Legacy dialog" />,
)
const secondaryWindows = createSecondaryWindowManager<
  TypeSecondaryWindow,
  TypeSecondaryAppWindow
>({
  renderer: typeRenderer,
  createWindow: () => new TypeSecondaryWindow(),
})
const secondaryWindowScope = secondaryWindows.createScope()
const secondaryXamlHandle =
  secondaryWindowScope.openXamlWindow({
    title: 'Child',
    content: () => <UI.TextBlock text="Child" />,
    onClosing(_window, args) {
      args.cancel = false
    },
  })
secondaryXamlHandle.close()
const secondaryAppHandle =
  secondaryWindowScope.openAppWindow({
    create: () => new TypeSecondaryAppWindow(),
    title: 'AppWindow',
    width: 320,
    height: 200,
  })
secondaryAppHandle.close()
secondaryWindowScope.closeAll()
secondaryWindowScope.dispose()
secondaryWindows.disposeAsync((callback) => {
  callback()
  return true
})
secondaryWindows.dispose()
showFlyout(
  typeRenderer,
  new TypeFlyout(),
  overlayTarget,
  <UI.TextBlock text="Flyout" />,
  { showOptions: { placement: 1 } },
)
showMenuFlyout(
  typeRenderer,
  new TypeMenuFlyout(),
  overlayTarget,
  <UI.TextBlock text="Menu" />,
)
showPopup(
  typeRenderer,
  new TypePopup(),
  <UI.TextBlock text="Popup" />,
)
createTeachingTip(
  typeRenderer,
  new TypeTeachingTip(),
  { target: overlayTarget },
)

function LocaleLabel() {
  const locale = useContext(Locale)
  return <UI.TextBlock text={locale} />
}

const maybeUser = signal<{ readonly name: string } | null>({
  name: 'Ada',
})
const maybeDynamicKeyed: boolean = Math.random() > 0.5

export const typeCheckedTree = (
  <UI.Panel spacing={12}>
    <LayoutGrid
      rowDefinitions={[
        gridLength.auto(),
        { size: gridLength.star(2), min: 32 },
        new TypeRowDefinition(),
      ]}
      columnDefinitions={[
        gridLength.pixel(240),
        gridLength.star(),
      ]}
    >
      <UI.TextBlock gridRow={1} gridColumn={1} text="Grid child" />
    </LayoutGrid>

    <Navigation
      menuItems={[navItem]}
      footerMenuItems={signal<TypeNavigationItem[]>([])}
      selectedItem={navItem}
      onSelectionChanged={(_sender, args) => {
        navFocus.current = args.selectedItemContainer
        navFocus.focus()
      }}
    >
      <UI.TextBlock text="Navigation content" />
    </Navigation>

    <List
      ref={listScroll}
      selectedIndex={signal(0)}
      onSelectedIndexChange={(index, sender) => {
        sender.scrollIntoView(sender.items.values[index])
      }}
      header={<UI.TextBlock text="Header" />}
      footer={<UI.TextBlock text="Footer" />}
    >
      <UI.TextBlock text="Item" />
    </List>
    <Combo
      selectedIndex={signal(0)}
      onSelectedIndexChange={(index, sender) => {
        sender.selectedIndex = index
      }}
      header={<UI.TextBlock text="Priority" />}
      placeholderText="Choose"
    >
      <UI.TextBlock text="Low" />
      <UI.TextBlock text="High" />
    </Combo>
    {/* @ts-expect-error Specialized ComboBox selection is controlled by index. */}
    <Combo selectedItem={{}} />
    <SelectorBar
      selectedIndex={signal(0)}
      onSelectedIndexChange={(index, sender) => {
        const item = sender.items?.getAt(index)
        sender.selectedItem = item instanceof TypeSelectorBarItem ? item : null
      }}
    >
      <UI.SelectorBarItem text="Recent" />
    </SelectorBar>
    {/* @ts-expect-error Specialized SelectorBar selection is controlled by index. */}
    <SelectorBar selectedItem={new TypeSelectorBarItem()} />
    <ControlledTypeList
      selectedIndex={signal(0)}
      onSelectedIndexChange={(index, instance) => {
        instance.selectedIndex = index
      }}
    />
    <VirtualizedTypeList
      each={items}
      key={(item) => item.id}
      layout={{}}
    >
      {(item, index) => (
        <UI.TextBlock
          text={computed(
            () => `${index.value}:${item.value.title}`,
          )}
        />
      )}
    </VirtualizedTypeList>
    <VirtualizedTypeItemsView
      each={items}
      key={(item) => item.id}
      layout={{}}
    >
      {(item) => (
        <UI.TextBlock text={computed(() => item.value.title)} />
      )}
    </VirtualizedTypeItemsView>

    <UI.TextBlock
      text={computed(() => `Count: ${count.value}`)}
      fontSize={resource('BodyStrongFontSize', 24, enabled)}
      foreground={theme.primaryText}
      resourceOverrides={{
        TextControlForeground: theme.secondaryText,
        CustomFontSize: themeResource<number>('BodyFontSize', 14),
      }}
      automationHeadingLevel={1}
      automationAcceleratorKey="Ctrl+S"
      automationFullDescription="Saves the current document."
      automationAccessibilityView={2}
      automationPositionInSet={1}
      automationSizeOfSet={3}
    />

    <UI.Button
      {...styles.button({
        variant: signal<'standard' | 'accent'>('accent'),
      })}
      isEnabled={enabled}
      canvasZIndex={2}
      relativePanelAlignRightWithPanel
      variableSizedWrapGridColumnSpan={2}
      toolTip="Increment the current count"
      toolTipPlacement={1}
      onClick={clickHandler}
    >
      Increment
    </UI.Button>

    <UI.CheckBox isChecked={enabled} />
    <UI.ToggleSplitButton isChecked={enabled} />
    {/* @ts-expect-error Non-nullable native isChecked properties reject null. */}
    <UI.ToggleSplitButton isChecked={null} />
    <UI.TextBox {...oneWayBinding} />
    <UI.TextBox {...twoWayBinding} />
    <DockedPanel dock={signal(2)} spacing={8} />
    {/* @ts-expect-error Custom attached props require an explicit component contract. */}
    <UI.Panel dock={2} />

    <Show when={enabled} fallback={<UI.TextBlock text="Disabled" />}>
      <UI.TextBlock text="Enabled" />
    </Show>

    <Show when={maybeUser}>
      {(user) => {
        const typedUser: ReadonlySignal<{ readonly name: string }> = user
        // @ts-expect-error Non-keyed Show passes a ReadonlySignal, not the raw value.
        void user.name
        return <UI.TextBlock text={computed(() => typedUser.value.name)} />
      }}
    </Show>

    <Show when={maybeUser} keyed>
      {(user) => {
        const directUser: { readonly name: string } = user
        // @ts-expect-error Keyed Show passes the narrowed value directly, not a signal.
        void user.value
        return <UI.TextBlock text={directUser.name} />
      }}
    </Show>

    <Show when={maybeUser} keyed={maybeDynamicKeyed}>
      <UI.TextBlock text="Dynamic keyed static child" />
    </Show>

    <Switch fallback={<UI.TextBlock text="Fallback" />}>
      <Match when={maybeUser}>
        {(user) => (
          <UI.TextBlock text={computed(() => user.value.name)} />
        )}
      </Match>
      <Match when={maybeUser} keyed>
        {(user) => <UI.TextBlock text={user.name} />}
      </Match>
      <Match when={enabled}>
        <UI.TextBlock text="Enabled branch" />
      </Match>
    </Switch>

    <For each={items} key={(item) => item.id}>
      {(item, index) => {
        // @ts-expect-error v2 For passes item as ReadonlySignal<Item>.
        void item.title
        return (
          <UI.TextBlock
            text={computed(() => `${index.value}: ${item.value.title}`)}
          />
        )
      }}
    </For>

    <Index each={items}>
      {(item, index) => {
        const slotIndex: number = index
        return (
          <UI.TextBlock
            text={computed(() => `${slotIndex}: ${item.value.title}`)}
          />
        )
      }}
    </Index>

    <VirtualFor
      each={items}
      start={windowStart}
      count={20}
      itemSize={32}
      renderSpacer={(size, position) => {
        const spacerSize: ReadonlySignal<number> = size
        const spacerPos: 'before' | 'after' = position
        void spacerPos
        return <UI.Panel spacing={spacerSize} />
      }}
      key={(item) => item.id}
    >
      {(item) => (
        <UI.TextBlock text={computed(() => item.value.title)} />
      )}
    </VirtualFor>

    <Locale.Provider value="fr-FR">
      <LocaleLabel />
    </Locale.Provider>

    <ErrorBoundary
      reset={enabled}
      fallback={(error, context) => (
        <UI.Button onClick={() => {
          enabled.value = !enabled.value
        }}>
          {context.phase}:
          {String(error)}
        </UI.Button>
      )}
    >
      <UI.TextBlock text="Safe" />
    </ErrorBoundary>

    <Portal mount={portalTarget}>
      <UI.TextBlock text="Overlay" />
    </Portal>
  </UI.Panel>
)

const typeThemeController = createWinUIThemeController({
  isDark: signal(false),
  setDark() {},
  application: { requestedTheme: 0 },
  applicationTheme: { Light: 0, Dark: 1 },
  elementTheme: { Light: 0, Dark: 1 },
})
typeThemeController.requestedTheme.value
createWinUIThemeController({
  isDark: signal(false),
  setDark() {},
  application: { requestedTheme: 0 },
  bindings: {
    ApplicationTheme: { Light: 0, Dark: 1 },
    ElementTheme: { Light: 0, Dark: 1 },
  },
})
const legacyThemeOptionsWithAppBindings = {
  isDark: signal(false),
  setDark() {},
  application: { requestedTheme: 0 },
  applicationTheme: { Light: 0, Dark: 1 },
  elementTheme: { Light: 0, Dark: 1 },
  bindings: {},
}
createWinUIThemeController(
  legacyThemeOptionsWithAppBindings,
)
tokens.spacing.md

const baseOnlyRecipe = createStyleRecipe({
  base: { opacity: 1 },
})
baseOnlyRecipe()
// @ts-expect-error Base-only recipes do not accept variant selections.
baseOnlyRecipe({ tone: 'muted' })

createWinUIThemeController({
  isDark: signal(false),
  setDark() {},
  application: { requestedTheme: 0 },
  applicationTheme: { Light: 0, Dark: 1 },
  elementTheme: { Light: 0, Dark: 1 },
  // @ts-expect-error titleBar and titleBarTheme must be provided together.
  titleBar: { preferredTheme: 0 },
})

interface Wave5DynWinRtValue {
  isNull(): boolean
  release(): void
}

interface Wave5DynWinRtObject {
  readonly _obj: Wave5DynWinRtValue
}

type Wave5DynWinRtObjectInput =
  | Wave5DynWinRtValue
  | Wave5DynWinRtObject
  | null

interface Wave5IBuffer extends Wave5DynWinRtObject {
  readonly capacity: number
  length: number
}

class Wave5ProjectedTextBlock implements Wave5DynWinRtObject {
  readonly _obj!: Wave5DynWinRtValue
  text = ''
}

class Wave5ProjectedVector implements Wave5DynWinRtObject {
  readonly _obj!: Wave5DynWinRtValue
  readonly size = 0
}

class Wave5ContentControl implements Wave5DynWinRtObject {
  readonly _obj!: Wave5DynWinRtValue
  private _content: Wave5DynWinRtValue | null = null
  get content(): Wave5DynWinRtValue | null {
    return this._content
  }
  set content(_value: Wave5DynWinRtObjectInput) {}
}

class Wave5ToggleSwitch implements Wave5DynWinRtObject {
  readonly _obj!: Wave5DynWinRtValue
  get header(): Wave5DynWinRtValue | null {
    return null
  }
  set header(_value: Wave5DynWinRtObjectInput) {}
  get onContent(): Wave5DynWinRtValue | null {
    return null
  }
  set onContent(_value: Wave5DynWinRtObjectInput) {}
  get offContent(): Wave5DynWinRtValue | null {
    return null
  }
  set offContent(_value: Wave5DynWinRtObjectInput) {}
}

class Wave5BreadcrumbBar implements Wave5DynWinRtObject {
  readonly _obj!: Wave5DynWinRtValue
  get itemsSource(): Wave5DynWinRtValue | null {
    return null
  }
  set itemsSource(_value: Wave5DynWinRtObjectInput) {}
}

class Wave5CheckBox implements Wave5DynWinRtObject {
  readonly _obj!: Wave5DynWinRtValue
  get isChecked(): boolean | null {
    return null
  }
  set isChecked(_value: boolean | null | { value: boolean }) {}
}

class Wave5BufferControl implements Wave5DynWinRtObject {
  readonly _obj!: Wave5DynWinRtValue
  get buffer(): Wave5IBuffer | null {
    return null
  }
  set buffer(_value: Wave5IBuffer | Uint8Array | null) {}
}

const Wave5UI = createControls({
  ContentControl: Wave5ContentControl,
  ToggleSwitch: Wave5ToggleSwitch,
  BreadcrumbBar: Wave5BreadcrumbBar,
  CheckBox: Wave5CheckBox,
  BufferControl: Wave5BufferControl,
})

const wave5Text = new Wave5ProjectedTextBlock()
const wave5Items = new Wave5ProjectedVector()
const wave5Tree: Child = (
  <>
    <Wave5UI.ContentControl content="Increment" />
    <Wave5UI.ContentControl content={42} />
    <Wave5UI.ContentControl content={wave5Text} />
    <Wave5UI.ContentControl content={null} />
    {/* @ts-expect-error Plain non-projected objects are not DynWinRtObjectInput. */}
    <Wave5UI.ContentControl content={{ invalid: true }} />
    <Wave5UI.ToggleSwitch
      header="Dark theme"
      onContent="On"
      offContent="Off"
    />
    <Wave5UI.ToggleSwitch header={wave5Text} />
    <Wave5UI.BreadcrumbBar itemsSource={wave5Items} />
    <Wave5UI.BreadcrumbBar itemsSource={null} />
    {/* @ts-expect-error Non-text Object properties do not accept raw strings. */}
    <Wave5UI.BreadcrumbBar itemsSource="invalid" />
    <Wave5UI.CheckBox isChecked={signal(true)} />
    <Wave5UI.CheckBox isChecked={null} />
    <Wave5UI.BufferControl buffer={new Uint8Array([1, 2, 3])} />
    <Wave5UI.BufferControl buffer={null} />
  </>
)
void wave5Tree

const wave5Hwnd: bigint = getWindowHandle(
  { appWindow: { id: { value: 1n } } },
  {
    getWindowFromWindowId: () => 1n,
  },
)
const wave5BoundPicker = bindWindowOwner(
  { kind: 'picker' },
  wave5Hwnd,
  {
    initializeWithWindow: () => {},
  },
)
void wave5BoundPicker

const releaseWave5Object = (_value: Wave5DynWinRtObject): void => {}
const releaseWave6Variadic = (
  ..._values: Array<
    Wave5DynWinRtValue | Wave5DynWinRtObject | null | undefined
  >
): void => {}
layeredCreateRenderer({
  releaseNative: releaseWave5Object,
})
layeredCreateRenderer({
  releaseNative: releaseWave6Variadic,
})
layeredCreateRenderer({
  releaseNative(value) {
    void value.constructor
  },
})
layeredCreateRenderer({
  // @ts-expect-error Primitive callbacks are rejected by bivariant object release types.
  releaseNative: (_value: number) => {},
})
createNativeResourceOwner({
  releaseProjected: releaseWave5Object,
})
createNativeResourceOwner({
  releaseProjected: releaseWave6Variadic,
})
createProjectedOwnership(releaseWave5Object)
createProjectedOwnership(releaseWave6Variadic)
createProjectedOwnership((value) => {
  void value.constructor
})
// @ts-expect-error Primitive callbacks are rejected by createProjectedOwnership.
createProjectedOwnership((_value: string) => {})

interface Wave5DualButton {
  readonly _obj: Wave5DynWinRtValue
  isEnabled: boolean
}

class Wave5DualButtonComposable implements Wave5DualButton {
  readonly _obj!: Wave5DynWinRtValue
  isEnabled = true
  protected measureOverride(): void {}
  dispose(): void {}
}

const Wave5DualUI = createControls({
  Button: Wave5DualButtonComposable,
})
const dualButtonRef: { current: Wave5DualButton | null } = {
  current: null,
}
const wrongTextRef: { current: Wave5ProjectedTextBlock | null } = {
  current: null,
}
const dualRefTree: Child = (
  <>
    <Wave5DualUI.Button ref={dualButtonRef} isEnabled />
    {/* @ts-expect-error Unrelated ref types remain rejected by Ref. */}
    <Wave5DualUI.Button ref={wrongTextRef} />
  </>
)
void dualRefTree

declare const wave6Router: ReturnType<typeof createRouter>
createRouterNavigationViewShell({
  router: wave6Router,
  bindings: {
    NavigationViewItem: TypeNavigationItem,
    TextBlock: TypeTextBlock,
  },
  items: [{ routeId: 'home', label: 'Home' }],
  enqueue: () => true,
  releaseProjected: releaseWave6Variadic,
})
createRouterNavigationViewShell({
  router: wave6Router,
  bindings: {
    NavigationViewItem: TypeNavigationItem,
    TextBlock: TypeTextBlock,
  },
  items: [{ routeId: 'home', label: 'Home' }],
  enqueue: () => true,
  releaseProjected(value) {
    void value.constructor
  },
})
createRouterNavigationViewShell({
  router: wave6Router,
  bindings: {
    NavigationViewItem: TypeNavigationItem,
    TextBlock: TypeTextBlock,
  },
  items: [{ routeId: 'home', label: 'Home' }],
  enqueue: () => true,
  // @ts-expect-error Null-only callbacks are rejected by createRouterNavigationViewShell.
  releaseProjected: (_value: null | undefined) => {},
})

declare const wave6WorkerApplication: {
  readonly current: { exit(): void }
  startScheduled(callback: () => void): Promise<void>
  create(callback: () => void): void
}
declare const wave6WorkerWindow: TypeSecondaryWindow
void runWinUIWorkerApp({
  application: wave6WorkerApplication,
  createRenderer: () => layeredCreateRenderer(),
  createWindow: () => wave6WorkerWindow,
  releaseProjectedValue: releaseWave6Variadic,
  mount: () => ({ child: null }),
  onError() {},
})
void runWinUIWorkerApp({
  application: wave6WorkerApplication,
  createRenderer: () => layeredCreateRenderer(),
  createWindow: () => wave6WorkerWindow,
  releaseProjectedValue(value) {
    void value.constructor
  },
  mount: () => ({ child: null }),
  onError() {},
})
void runWinUIWorkerApp({
  application: wave6WorkerApplication,
  createRenderer: () => layeredCreateRenderer(),
  createWindow: () => wave6WorkerWindow,
  // @ts-expect-error Null-only callbacks are rejected by runWinUIWorkerApp.
  releaseProjectedValue: (_value: null | undefined) => {},
  mount: () => ({ child: null }),
  onError() {},
})

interface Wave6DynWinRtValue {
  isNull(): boolean
  release(): void
}

interface Wave6WinRtObject {
  readonly _obj: Wave6DynWinRtValue
}

interface Wave6Brush {
  readonly _obj: Wave6DynWinRtValue
  opacity: number
}

declare class Wave6CommandButton {
  get commandParameter(): Wave6WinRtObject | Wave6DynWinRtValue | null
  set commandParameter(
    value:
      | Wave6WinRtObject
      | Wave6DynWinRtValue
      | null
      | boolean
      | string
      | Date
      | Uint8Array
      | { readonly propertyType: number; readonly value: unknown },
  )
  get title(): Wave6WinRtObject | Wave6DynWinRtValue | null
  set title(
    value:
      | Wave6WinRtObject
      | Wave6DynWinRtValue
      | null
      | boolean
      | string,
  )
  foreground: Wave6Brush
}

const Wave6AutoBoxUI = createControls({
  Button: Wave6CommandButton,
})
declare const wave6Brush: Wave6Brush
const wave6AutoBoxTree = (
  <>
    <Wave6AutoBoxUI.Button
      title="EMAIL"
      commandParameter="Delete"
      foreground={wave6Brush}
    />
    <Wave6AutoBoxUI.Button
      commandParameter={{ propertyType: 4, value: 3 }}
    />
    <Wave6AutoBoxUI.Button commandParameter={true} />
    <Wave6AutoBoxUI.Button commandParameter={new Date()} />
    <Wave6AutoBoxUI.Button commandParameter={new Uint8Array([1, 2])} />
    <Wave6AutoBoxUI.Button commandParameter={['a', 'b']} />
    {/* @ts-expect-error Wave 6 Object setters fail closed on bare JS numbers. */}
    <Wave6AutoBoxUI.Button commandParameter={42} />
    {/* @ts-expect-error Concrete WinRT object properties must not widen to strings. */}
    <Wave6AutoBoxUI.Button foreground="red" />
    <Wave6AutoBoxUI.Button foreground={color(0, 120, 212)} />
  </>
)
void wave6AutoBoxTree

// v2 PR 3: onBeforeCleanup, scope-bound ownProjected/useProjected, and declarative converters.
import {
  fontIcon,
  onBeforeCleanup,
  ownProjected,
  provideProjectedScope,
  sameProjectedObject,
  symbolIcon,
  useProjected,
} from 'dynwinrt-jsx'

onBeforeCleanup(() => {})
const ownedTextBlock: TypeTextBlock = ownProjected(new TypeTextBlock())
const createdTextBlock: TypeTextBlock = useProjected(() => new TypeTextBlock())
void ownedTextBlock
void createdTextBlock
ownProjected(
  new TypeTextBlock(),
  // @ts-expect-error ownProjected release callback must be synchronous.
  async () => {},
)
useProjected(
  () => new TypeTextBlock(),
  // @ts-expect-error useProjected release callback must be synchronous.
  async () => {},
)
provideProjectedScope({
  releaseProjected: releaseWave6Variadic,
})
const sameCheck: boolean = sameProjectedObject(ownedTextBlock, createdTextBlock)
void sameCheck

declare class DeclarativePropControl {
  background: TypeSolidColorBrush | null
  foreground: TypeSolidColorBrush | null
  borderBrush: TypeSolidColorBrush | null
  fontFamily: TypeFontFamily | null
  icon: TypeSymbolIcon | null
  queryIcon: TypeSymbolIcon | null
}
const DeclarativeUI = createControls({
  Control: DeclarativePropControl,
})
const declarativeTree: Child = (
  <>
    <DeclarativeUI.Control
      background={color(0, 120, 212)}
      foreground={signal(color(255, 255, 255))}
      borderBrush={new TypeSolidColorBrush(color(0, 0, 0))}
      fontFamily="Cascadia Code"
      icon={symbolIcon(1)}
      queryIcon={fontIcon('\uE73E', { fontFamily: 'Segoe Fluent Icons', fontSize: 16 })}
    />
    {/* @ts-expect-error Icon properties still reject raw strings. */}
    <DeclarativeUI.Control icon="invalid" />
  </>
)
void declarativeTree


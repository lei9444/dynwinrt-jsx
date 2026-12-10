'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')

const {
  createWinUIControls,
  gridLength,
  signal,
  staticResource,
  isThemeResourceReference,
} = require('../dist/index.js')
const {
  adapter,
  createRenderer,
  createWinUIRenderer,
  native,
} = require('../dist/native.js')

class FakeVector {
  constructor(initial = []) {
    this.values = [...initial]
    this.cleared = 0
  }

  get size() {
    return this.values.length
  }

  getAt(index) {
    return this.values[index]
  }

  insertAt(index, value) {
    this.values.splice(index, 0, value)
  }

  removeAt(index) {
    this.values.splice(index, 1)
  }

  append(value) {
    this.values.push(value)
  }

  clear() {
    this.cleared += 1
    this.values.length = 0
  }
}

class FakeDependencyObject {
  constructor() {
    this._dpListeners = new Map()
    this._nextToken = 1n
  }

  registerPropertyChangedCallback(property, callback) {
    const token = this._nextToken++
    let map = this._dpListeners.get(property)
    if (!map) {
      map = new Map()
      this._dpListeners.set(property, map)
    }
    map.set(token, callback)
    return token
  }

  unregisterPropertyChangedCallback(property, token) {
    this._dpListeners.get(property)?.delete(token)
  }

  notifyPropertyChanged(property) {
    const map = this._dpListeners.get(property)
    if (!map) return
    for (const cb of [...map.values()]) {
      cb(this, property)
    }
  }
}

class FakeWindow {
  content = null
}

class FakeTextBlock {
  text = ''
  inlines = new FakeVector()
}

class FakeRowDefinition {
  height = null
  minHeight = 0
  maxHeight = Number.POSITIVE_INFINITY
}

class FakeColumnDefinition {
  width = null
  minWidth = 0
  maxWidth = Number.POSITIVE_INFINITY
}

class FakeGrid {
  children = new FakeVector()
  rowDefinitions = new FakeVector()
  columnDefinitions = new FakeVector()
}

class FakeSelector {
  static selectedIndexProperty = Symbol('Selector.selectedIndex')
}

class FakeComboBox extends FakeDependencyObject {
  items = new FakeVector()
  header = null
  _selectedIndex = -1
  selectedItem = null
  _selectionListeners = new Set()

  get selectedIndex() {
    return this._selectedIndex
  }

  set selectedIndex(value) {
    this._selectedIndex = value
    this.notifyPropertyChanged(FakeSelector.selectedIndexProperty)
    for (const cb of [...this._selectionListeners]) {
      cb(this, {})
    }
  }

  onSelectionChanged(cb) {
    this._selectionListeners.add(cb)
    return () => this._selectionListeners.delete(cb)
  }
}

class FakeListView extends FakeComboBox {
  footer = null
}

class FakeNavigationView extends FakeDependencyObject {
  static isPaneOpenProperty = Symbol('NavigationView.isPaneOpen')
  menuItems = new FakeVector()
  footerMenuItems = new FakeVector()
  header = null
  content = null
  _isPaneOpen = true

  get isPaneOpen() {
    return this._isPaneOpen
  }

  set isPaneOpen(value) {
    this._isPaneOpen = value
    this.notifyPropertyChanged(FakeNavigationView.isPaneOpenProperty)
  }
}

class FakeTabView extends FakeDependencyObject {
  static selectedIndexProperty = Symbol('TabView.selectedIndex')
  tabItems = new FakeVector()
  tabStripHeader = null
  tabStripFooter = null
  _selectedIndex = -1

  get selectedIndex() {
    return this._selectedIndex
  }

  set selectedIndex(value) {
    this._selectedIndex = value
    this.notifyPropertyChanged(FakeTabView.selectedIndexProperty)
  }
}

class FakeTreeView {
  rootNodes = new FakeVector()
}

class FakeSlider {
  header = null
  minimum = 0
  maximum = 100
  _value = 0
  _listeners = new Set()

  get value() {
    return this._value
  }

  set value(next) {
    this._value = Math.min(this.maximum, Math.max(this.minimum, next))
    for (const cb of [...this._listeners]) {
      cb(this, {})
    }
  }

  onValueChanged(cb) {
    this._listeners.add(cb)
    return () => this._listeners.delete(cb)
  }
}

class FakeCheckBox {
  content = null
  isThreeState = true
  _isChecked = null
  _checkedListeners = new Set()
  _uncheckedListeners = new Set()

  get isChecked() {
    return this._isChecked
  }

  set isChecked(value) {
    this._isChecked = value
    const raw = value && typeof value === 'object' ? value.value : value
    const set = raw ? this._checkedListeners : this._uncheckedListeners
    for (const cb of [...set]) {
      cb(this, {})
    }
  }

  onChecked(cb) {
    this._checkedListeners.add(cb)
    return () => this._checkedListeners.delete(cb)
  }

  onUnchecked(cb) {
    this._uncheckedListeners.add(cb)
    return () => this._uncheckedListeners.delete(cb)
  }
}

class FakeTextBox {
  header = null
  _text = ''
  _listeners = new Set()

  get text() {
    return this._text
  }

  set text(value) {
    this._text = value
    for (const cb of [...this._listeners]) {
      cb(this, {})
    }
  }

  onTextChanged(cb) {
    this._listeners.add(cb)
    return () => this._listeners.delete(cb)
  }
}

class FakeCalendarDatePicker {
  isCalendarOpen = false
  placeholderText = ''
  header = null
  _date = null
  _listeners = new Set()

  get date() {
    return this._date
  }

  set date(value) {
    this._date = value
    for (const cb of [...this._listeners]) {
      cb(this, {})
    }
  }

  onDateChanged(cb) {
    this._listeners.add(cb)
    return () => this._listeners.delete(cb)
  }
}

class FakeInfoBar {
  actionButton = null
  content = null
  isOpen = false
  _closedListeners = new Set()

  onClosed(cb) {
    this._closedListeners.add(cb)
    return () => this._closedListeners.delete(cb)
  }

  triggerClose() {
    this.isOpen = false
    for (const cb of [...this._closedListeners]) {
      cb(this, {})
    }
  }
}

class FakeCommandBar {
  primaryCommands = new FakeVector()
  secondaryCommands = new FakeVector()
  isOpen = false
}

class FakeSplitView {
  pane = null
  content = null
  isPaneOpen = false
}

class FakeBreadcrumbBar {
  itemsSource = null
}

class FakeSwipeItems extends FakeVector {}

class FakeSwipeControl {
  leftItems = null
  rightItems = null
  content = null
}

class FakeRichTextBlock {
  blocks = new FakeVector()
}

class FakeParagraph {
  inlines = new FakeVector()
}

class FakeRun {
  text = ''
}

class FakeContentControl {
  content = null
}

class FakeItemContainer {
  isEnabled = false
  child = null
}

class FakeItemsRepeater {
  itemsSource = null
  itemTemplate = null
  layout = null
}

class FakeItemsView {
  itemsSource = null
  itemTemplate = null
}

class FakeAppBarButton {
  label = ''
  flyout = null
}

class FakeMenuFlyout {
  items = new FakeVector()
}

test('createWinUIControls auto-equips Grid with rowDefinitions and columnDefinitions and releases them on unmount', () => {
  const released = []
  const UI = createWinUIControls({
    Grid: FakeGrid,
    RowDefinition: FakeRowDefinition,
    ColumnDefinition: FakeColumnDefinition,
    TextBlock: FakeTextBlock,
  })
  const renderer = createRenderer({
    releaseProjected(value) {
      released.push(value)
    },
  })
  const window = new FakeWindow()
  const handle = renderer.render(
    UI.Grid({
      rowDefinitions: [gridLength.auto(), gridLength.star(2)],
      columnDefinitions: [gridLength.pixel(240), gridLength.star()],
      children: UI.TextBlock({ text: 'Cell' }),
    }),
    window,
  )

  const grid = window.content
  assert.equal(grid instanceof FakeGrid, true)
  assert.equal(grid.rowDefinitions.values.length, 2)
  assert.deepEqual(grid.rowDefinitions.values[1].height, {
    value: 2,
    gridUnitType: 2,
  })
  assert.equal(grid.columnDefinitions.values.length, 2)
  assert.deepEqual(grid.columnDefinitions.values[0].width, {
    value: 240,
    gridUnitType: 1,
  })

  handle.dispose()
  assert.equal(
    released.filter((item) => item instanceof FakeRowDefinition).length,
    2,
  )
  assert.equal(
    released.filter((item) => item instanceof FakeColumnDefinition).length,
    2,
  )
})

test('createWinUIControls falls back to bare Grid when RowDefinition/ColumnDefinition are absent', () => {
  const UI = createWinUIControls({
    Grid: FakeGrid,
    TextBlock: FakeTextBlock,
  })
  const renderer = createRenderer()
  const window = new FakeWindow()
  const handle = renderer.render(
    UI.Grid({ children: UI.TextBlock({ text: 'Plain' }) }),
    window,
  )
  assert.equal(window.content instanceof FakeGrid, true)
  assert.equal(window.content.children.values.length, 1)
  handle.dispose()
})

test('createWinUIControls auto-equips ComboBox and ListView with controlled selectedIndex, echo suppression, and slots', () => {
  const UI = createWinUIControls({
    ComboBox: FakeComboBox,
    ListView: FakeListView,
    Selector: FakeSelector,
    TextBlock: FakeTextBlock,
  })
  const renderer = createRenderer()
  const window = new FakeWindow()
  const selected = signal(1)
  const changes = []
  let accept = true

  assert.throws(
    () => UI.ComboBox({ selectedItem: {} }),
    /controlled selectedIndex only/,
  )

  const handle = renderer.render(
    UI.ComboBox({
      header: UI.TextBlock({ text: 'Priority' }),
      selectedIndex: selected,
      onSelectedIndexChange(index) {
        changes.push(index)
        if (accept) {
          selected.value = index
        }
      },
      children: [
        UI.TextBlock({ text: 'Low' }),
        UI.TextBlock({ text: 'High' }),
      ],
    }),
    window,
  )

  const combo = window.content
  assert.equal(combo.header.text, 'Priority')
  assert.equal(combo.items.values.length, 2)
  assert.equal(combo.selectedIndex, 1)
  assert.deepEqual(changes, [])

  // Programmatic signal update does not echo back to onSelectedIndexChange
  selected.value = 0
  assert.equal(combo.selectedIndex, 0)
  assert.deepEqual(changes, [])

  // User interaction triggers onSelectedIndexChange
  combo.selectedIndex = 1
  assert.deepEqual(changes, [1])
  assert.equal(selected.value, 1)

  // Rejected user interaction reasserts controlled signal value
  accept = false
  combo.selectedIndex = 0
  assert.deepEqual(changes, [1, 0])
  assert.equal(combo.selectedIndex, 1)

  handle.dispose()

  // Also test ListView without Selector in bindings (falls back to onSelectionChanged)
  const MinimalUI = createWinUIControls({
    ListView: FakeListView,
    TextBlock: FakeTextBlock,
  })
  const listChanges = []
  const listSelected = signal(0)
  const listWindow = new FakeWindow()
  const listHandle = renderer.render(
    MinimalUI.ListView({
      header: MinimalUI.TextBlock({ text: 'H' }),
      footer: MinimalUI.TextBlock({ text: 'F' }),
      selectedIndex: listSelected,
      onSelectedIndexChange(index) {
        listChanges.push(index)
        listSelected.value = index
      },
      children: [
        MinimalUI.TextBlock({ text: 'A' }),
        MinimalUI.TextBlock({ text: 'B' }),
      ],
    }),
    listWindow,
  )
  assert.equal(listWindow.content.header.text, 'H')
  assert.equal(listWindow.content.footer.text, 'F')
  assert.equal(listWindow.content.selectedIndex, 0)
  listWindow.content.selectedIndex = 1
  assert.deepEqual(listChanges, [1])
  assert.equal(listSelected.value, 1)
  listHandle.dispose()
})

test('createWinUIControls auto-equips NavigationView, TabView, TreeView, CommandBar, SplitView, InfoBar, SwipeControl, RichTextBlock, and AppBarButton', () => {
  const UI = createWinUIControls({
    NavigationView: FakeNavigationView,
    TabView: FakeTabView,
    TreeView: FakeTreeView,
    CommandBar: FakeCommandBar,
    SplitView: FakeSplitView,
    InfoBar: FakeInfoBar,
    SwipeItems: FakeSwipeItems,
    SwipeControl: FakeSwipeControl,
    RichTextBlock: FakeRichTextBlock,
    Paragraph: FakeParagraph,
    Run: FakeRun,
    AppBarButton: FakeAppBarButton,
    MenuFlyout: FakeMenuFlyout,
    TextBlock: FakeTextBlock,
  })
  const renderer = createRenderer()

  // NavigationView
  const navWindow = new FakeWindow()
  const navPaneChanges = []
  const navOpen = signal(true)
  const itemA = { name: 'a' }
  const itemB = { name: 'b' }
  const navHandle = renderer.render(
    UI.NavigationView({
      menuItems: [itemA],
      footerMenuItems: [itemB],
      header: UI.TextBlock({ text: 'Header' }),
      isPaneOpen: navOpen,
      onIsPaneOpenChange(open) {
        navPaneChanges.push(open)
        navOpen.value = open
      },
      children: UI.TextBlock({ text: 'Body' }),
    }),
    navWindow,
  )
  assert.deepEqual(navWindow.content.menuItems.values, [itemA])
  assert.deepEqual(navWindow.content.footerMenuItems.values, [itemB])
  assert.equal(navWindow.content.header.text, 'Header')
  assert.equal(navWindow.content.content.text, 'Body')
  navWindow.content.isPaneOpen = false
  assert.deepEqual(navPaneChanges, [false])
  assert.equal(navOpen.value, false)
  navHandle.dispose()

  // TabView
  const tabWindow = new FakeWindow()
  const tabHandle = renderer.render(
    UI.TabView({
      selectedIndex: 0,
      tabStripHeaderContent: UI.TextBlock({ text: 'Tabs' }),
      tabStripFooterContent: UI.TextBlock({ text: 'Count' }),
      children: [UI.TextBlock({ text: 'T1' })],
    }),
    tabWindow,
  )
  assert.equal(tabWindow.content.tabStripHeader.text, 'Tabs')
  assert.equal(tabWindow.content.tabStripFooter.text, 'Count')
  assert.equal(tabWindow.content.tabItems.values.length, 1)
  assert.equal(tabWindow.content.selectedIndex, 0)
  tabHandle.dispose()

  // TreeView
  const treeWindow = new FakeWindow()
  const node = { content: 'Root' }
  const treeHandle = renderer.render(
    UI.TreeView({ rootNodes: [node] }),
    treeWindow,
  )
  assert.deepEqual(treeWindow.content.rootNodes.values, [node])
  treeHandle.dispose()

  // CommandBar
  const cmdWindow = new FakeWindow()
  const cmdHandle = renderer.render(
    UI.CommandBar({
      secondaryCommands: UI.TextBlock({ text: 'Secondary' }),
      children: [UI.TextBlock({ text: 'Primary' })],
    }),
    cmdWindow,
  )
  assert.equal(cmdWindow.content.primaryCommands.values[0].text, 'Primary')
  assert.equal(cmdWindow.content.secondaryCommands.values[0].text, 'Secondary')
  cmdHandle.dispose()

  // SplitView
  const splitWindow = new FakeWindow()
  const splitHandle = renderer.render(
    UI.SplitView({
      paneContent: UI.TextBlock({ text: 'Pane' }),
      children: UI.TextBlock({ text: 'Content' }),
    }),
    splitWindow,
  )
  assert.equal(splitWindow.content.pane.text, 'Pane')
  assert.equal(splitWindow.content.content.text, 'Content')
  splitHandle.dispose()

  // InfoBar
  const infoWindow = new FakeWindow()
  const infoOpen = signal(true)
  const infoHandle = renderer.render(
    UI.InfoBar({
      isOpen: infoOpen,
      onIsOpenChange(open) {
        infoOpen.value = open
      },
      action: UI.TextBlock({ text: 'Action' }),
    }),
    infoWindow,
  )
  assert.equal(infoWindow.content.actionButton.text, 'Action')
  infoWindow.content.triggerClose()
  assert.equal(infoOpen.value, false)
  infoHandle.dispose()

  // SwipeControl + SwipeItems
  const swipeWindow = new FakeWindow()
  const swipeHandle = renderer.render(
    UI.SwipeControl({
      leftItemsContent: UI.SwipeItems({
        children: UI.TextBlock({ text: 'Accept' }),
      }),
      children: UI.TextBlock({ text: 'Row' }),
    }),
    swipeWindow,
  )
  assert.equal(swipeWindow.content.leftItems.values[0].text, 'Accept')
  assert.equal(swipeWindow.content.content.text, 'Row')
  swipeHandle.dispose()

  // RichTextBlock + Paragraph + Run + TextBlock inlines
  const richWindow = new FakeWindow()
  const richHandle = renderer.render(
    UI.RichTextBlock({
      children: UI.Paragraph({
        children: UI.Run({ text: 'Formatted' }),
      }),
    }),
    richWindow,
  )
  assert.equal(richWindow.content.blocks.values[0].inlines.values[0].text, 'Formatted')
  richHandle.dispose()

  // AppBarButton flyout children
  const abbWindow = new FakeWindow()
  const abbHandle = renderer.render(
    UI.AppBarButton({
      label: 'Share',
      children: UI.MenuFlyout({
        children: UI.TextBlock({ text: 'Mail' }),
      }),
    }),
    abbWindow,
  )
  assert.equal(abbWindow.content.flyout.items.values[0].text, 'Mail')
  abbHandle.dispose()
})

test('createWinUIControls equips Slider, CheckBox, ToggleSplitButton, TextBox, CalendarDatePicker, and BreadcrumbBar with controlled adapters and lifecycle cleanup', () => {
  class FakeToggleSplitButton extends FakeDependencyObject {
    _isChecked = false
    _listeners = new Set()

    get isChecked() {
      return this._isChecked
    }

    set isChecked(value) {
      this._isChecked = value
      for (const listener of [...this._listeners]) {
        listener(this, {})
      }
    }

    onIsCheckedChanged(callback) {
      this._listeners.add(callback)
      return () => this._listeners.delete(callback)
    }
  }

  const released = []
  const bindings = {
    Slider: FakeSlider,
    CheckBox: FakeCheckBox,
    ToggleSplitButton: FakeToggleSplitButton,
    TextBox: FakeTextBox,
    CalendarDatePicker: FakeCalendarDatePicker,
    BreadcrumbBar: FakeBreadcrumbBar,
    TextBlock: FakeTextBlock,
    IObservableVector_Object: {
      create(values) {
        return new FakeVector(values)
      },
    },
    releaseProjected(value) {
      released.push(value)
    },
  }
  const UI = createWinUIControls(bindings)
  const renderer = createWinUIRenderer(bindings)

  // Slider: value applies after minimum/maximum even when declared before maximum
  const sliderWindow = new FakeWindow()
  const vol = signal(340)
  const sliderChanges = []
  const sliderHandle = renderer.render(
    UI.Slider({
      value: vol,
      minimum: 180,
      maximum: 420,
      header: 'Volume',
      onValueChange(next) {
        sliderChanges.push(next)
        vol.value = next
      },
    }),
    sliderWindow,
  )
  assert.equal(sliderWindow.content.value, 340)
  assert.equal(sliderWindow.content.header.text, 'Volume')
  assert.deepEqual(sliderChanges, [])
  sliderWindow.content.value = 250
  assert.deepEqual(sliderChanges, [250])
  assert.equal(vol.value, 250)
  sliderHandle.dispose()

  // CheckBox: Wave 6 auto-boxing passes native boolean | null directly and unboxes on read
  const checkWindow = new FakeWindow()
  const checked = signal(true)
  const checkChanges = []
  const checkHandle = renderer.render(
    UI.CheckBox({
      isChecked: checked,
      onIsCheckedChange(next) {
        checkChanges.push(next)
        checked.value = next
      },
    }),
    checkWindow,
  )
  assert.equal(checkWindow.content.isChecked, true)
  checkWindow.content.isChecked = false
  assert.deepEqual(checkChanges, [false])
  assert.equal(checked.value, false)
  checkHandle.dispose()

  // ToggleSplitButton: non-nullable boolean isChecked rejects null in built-in adapter
  const toggleWindow = new FakeWindow()
  const toggleHandle = renderer.render(
    UI.ToggleSplitButton({ isChecked: true }),
    toggleWindow,
  )
  assert.equal(toggleWindow.content.isChecked, true)
  toggleHandle.dispose()
  assert.throws(
    () => renderer.render(
      UI.ToggleSplitButton({ isChecked: null }),
      new FakeWindow(),
    ),
    /isChecked does not accept null on ToggleSplitButton/,
  )

  // TextBox controlled text
  const textWindow = new FakeWindow()
  const textSig = signal('Ada')
  const textChanges = []
  const textHandle = renderer.render(
    UI.TextBox({
      text: textSig,
      onTextChange(next) {
        textChanges.push(next)
        textSig.value = next
      },
    }),
    textWindow,
  )
  assert.equal(textWindow.content.text, 'Ada')
  textWindow.content.text = 'Grace'
  assert.deepEqual(textChanges, ['Grace'])
  assert.equal(textSig.value, 'Grace')
  textHandle.dispose()

  // CalendarDatePicker controlled DateTime (Wave 6 direct DateTime struct)
  const dateWindow = new FakeWindow()
  const dateSig = signal({ universalTime: 100n })
  const dateChanges = []
  const dateHandle = renderer.render(
    UI.CalendarDatePicker({
      date: dateSig,
      onDateChange(next) {
        dateChanges.push(next)
        dateSig.value = next
      },
    }),
    dateWindow,
  )
  assert.deepEqual(dateWindow.content.date, { universalTime: 100n })
  dateWindow.content.date = { universalTime: 200n }
  assert.deepEqual(dateChanges, [{ universalTime: 200n }])
  dateHandle.dispose()

  // BreadcrumbBar items reactive sync + release cleanup
  const crumbWindow = new FakeWindow()
  const crumbs = signal(['Home', 'Docs'])
  const crumbHandle = renderer.render(
    UI.BreadcrumbBar({ items: crumbs }),
    crumbWindow,
  )
  const crumbBar = crumbWindow.content
  const vector = crumbBar.itemsSource
  assert.deepEqual(vector.values, ['Home', 'Docs'])
  crumbs.value = ['Home', 'Docs', 'API']
  assert.deepEqual(vector.values, ['Home', 'Docs', 'API'])
  crumbHandle.dispose()
  assert.equal(crumbBar.itemsSource, null)
  assert.equal(vector.values.length, 0)
  assert.equal(released.includes(vector), true)

  assert.throws(
    () => UI.BreadcrumbBar({ items: ['a'], itemsSource: vector }),
    /cannot specify both items and itemsSource/,
  )
})

test('createWinUIControls auto-equips ItemsRepeater and ItemsView when virtualization bindings are present', () => {
  const UI = createWinUIControls(
    {
      ItemsRepeater: FakeItemsRepeater,
      ItemsView: FakeItemsView,
      ItemContainer: FakeItemContainer,
      ContentControl: FakeContentControl,
      TextBlock: FakeTextBlock,
      IElementFactory: {
        create(getElement, recycleElement) {
          return {
            getElement,
            recycleElement,
            released: false,
            releaseCallbacks() {
              this.released = true
            },
          }
        },
      },
      IObservableVector_Object: {
        create(values) {
          return new FakeVector(values)
        },
      },
    },
    {
      runtime: {
        PropertyType: { Int32: 4 },
        toWinrtObject(value) {
          return { value }
        },
        unboxObject(value) {
          return value.value
        },
      },
    },
  )
  const renderer = createRenderer()
  const items = signal([
    { id: 1, title: 'Alpha' },
    { id: 2, title: 'Beta' },
  ])

  const repWindow = new FakeWindow()
  const repHandle = renderer.render(
    UI.ItemsRepeater({
      each: items,
      key: (item) => item.id,
      children: (item) => UI.TextBlock({ text: () => item.value.title }),
    }),
    repWindow,
  )
  const repeater = repWindow.content
  assert.equal(repeater.itemsSource.size, 2)
  const template = repeater.itemTemplate
  const host = template.getElement({
    data: repeater.itemsSource.getAt(0),
  })
  assert.equal(host instanceof FakeContentControl, true)
  repHandle.dispose()
  assert.equal(template.released, true)

  const viewWindow = new FakeWindow()
  const viewHandle = renderer.render(
    UI.ItemsView({
      each: items,
      key: (item) => item.id,
      children: (item) => UI.TextBlock({ text: () => item.value.title }),
    }),
    viewWindow,
  )
  assert.equal(viewWindow.content.itemsSource.size, 2)
  const container = viewWindow.content.itemTemplate.getElement({
    data: viewWindow.content.itemsSource.getAt(0),
  })
  assert.equal(container instanceof FakeItemContainer, true)
  assert.equal(container.isEnabled, true)
  assert.equal(container.child instanceof FakeContentControl, true)
  viewHandle.dispose()
})

test('createWinUIControls supports custom overrides and adapter extensions', () => {
  const customCalls = []
  const UI = createWinUIControls(
    {
      Grid: FakeGrid,
      RowDefinition: FakeRowDefinition,
      ColumnDefinition: FakeColumnDefinition,
      ComboBox: FakeComboBox,
      TextBlock: FakeTextBlock,
    },
    {
      overrides: {
        ComboBox: native(FakeComboBox, { displayName: 'RawComboBox' }),
        CustomTag: (props) => UI.TextBlock({ text: `Tag:${props.label}` }),
      },
      adapters: {
        Grid: {
          adapters: {
            customNote: adapter.oneWay((instance, value) => {
              customCalls.push([instance, value])
            }),
          },
        },
      },
    },
  )

  assert.equal(UI.ComboBox.displayName, 'RawComboBox')
  const renderer = createRenderer()
  const window = new FakeWindow()
  const handle = renderer.render(
    UI.Grid({
      rowDefinitions: [gridLength.auto()],
      customNote: 'merged-adapter',
      children: UI.CustomTag({ label: 'ok' }),
    }),
    window,
  )
  assert.equal(window.content.rowDefinitions.values.length, 1)
  assert.equal(customCalls.length, 1)
  assert.equal(customCalls[0][1], 'merged-adapter')
  assert.equal(window.content.children.values[0].text, 'Tag:ok')
  handle.dispose()
})

test('staticResource creates static resource references with optional refresh signal', () => {
  const ref = staticResource('CardBrush', 'fallback')
  assert.equal(ref.kind, 'static')
  assert.equal(ref.key, 'CardBrush')
  assert.equal(ref.fallback, 'fallback')
  assert.equal(isThemeResourceReference(ref), false)

  const tick = signal(0)
  const reactiveRef = staticResource('CardBrush', 'fallback', tick)
  const first = reactiveRef.value
  tick.value = 1
  const second = reactiveRef.value
  assert.notEqual(first, second)
  assert.equal(second.key, 'CardBrush')
})

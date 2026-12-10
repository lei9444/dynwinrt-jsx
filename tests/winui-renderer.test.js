'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')

const {
  createControls,
  createWinUIRenderer,
  createWinUIRendererPreset,
} = require('../dist/index.js')

class TestWindow {
  content = null
}

class TestCheckBox {
  isChecked = null
  isThreeState = false
}

class TestToggleSplitButton {
  isChecked = false
}

class TestToggleSwitch {
  onContent = null
  offContent = null
}

class TestContentControl {
  content = null
}

class TestTextBlock {
  text = ''
}

class TestCalendarDatePicker {
  isCalendarOpen = false
  placeholderText = ''
  date = null
}

class TestDatePicker {
  dayVisible = true
  yearVisible = true
  selectedDate = null
}

class TestTimePicker {
  clockIdentifier = '12HourClock'
  minuteIncrement = 1
  selectedTime = null
}

test('WinUI renderer preset detects and applies generated binding capabilities', () => {
  const toolTips = new WeakMap()
  const toolTipPlacements = new WeakMap()
  const canvasZIndexes = new WeakMap()
  const relativeRightOf = new WeakMap()
  const relativeAlignRightWithPanel = new WeakMap()
  const wrapGridRowSpans = new WeakMap()
  const bindings = {
    TextBlock: TestTextBlock,
    PropertyValue: {
      createBoolean(value) {
        return { value }
      },
      createDateTime(value) {
        return { value }
      },
      createString(value) {
        return value
      },
      createTimeSpan(value) {
        return { value }
      },
    },
    IReference_Boolean: {
      from(value) {
        return { reference: value }
      },
    },
    IReference_DateTime: {
      from(value) {
        return { dateReference: value }
      },
    },
    IReference_TimeSpan: {
      from(value) {
        return { timeReference: value }
      },
    },
    IVector_UIElement: {},
    Application: {},
    IMap_Object_Object: {},
    ResourceDictionary: class {},
    Grid: {
      setRow() {},
      setColumn() {},
      setRowSpan() {},
      setColumnSpan() {},
    },
    Canvas: {
      setLeft() {},
      setTop() {},
      setZIndex(target, value) {
        canvasZIndexes.set(target, value)
      },
    },
    RelativePanel: {
      setAbove() {},
      setBelow() {},
      setLeftOf() {},
      setRightOf(target, value) {
        relativeRightOf.set(target, value)
      },
      setAlignHorizontalCenterWith() {},
      setAlignVerticalCenterWith() {},
      setAlignLeftWith() {},
      setAlignTopWith() {},
      setAlignRightWith() {},
      setAlignBottomWith() {},
      setAlignLeftWithPanel() {},
      setAlignTopWithPanel() {},
      setAlignRightWithPanel(target, value) {
        relativeAlignRightWithPanel.set(target, value)
      },
      setAlignBottomWithPanel() {},
      setAlignHorizontalCenterWithPanel() {},
      setAlignVerticalCenterWithPanel() {},
    },
    VariableSizedWrapGrid: {
      setRowSpan(target, value) {
        wrapGridRowSpans.set(target, value)
      },
      setColumnSpan() {},
    },
    ToolTipService: {
      setToolTip(target, value) {
        toolTips.set(target, value)
      },
      setPlacement(target, value) {
        toolTipPlacements.set(target, value)
      },
      setPlacementTarget() {},
    },
    AutomationProperties: {
      setAutomationId() {},
      setName() {},
      setHelpText() {},
      setAcceleratorKey() {},
      setFullDescription() {},
      setAccessibilityView() {},
      setLabeledBy() {},
      setHeadingLevel() {},
      setPositionInSet() {},
      setSizeOfSet() {},
      setLiveSetting() {},
      setIsDialog() {},
      setAutomationControlType() {},
    },
  }
  const preset = createWinUIRendererPreset(bindings)

  assert.deepEqual(preset.capabilities, {
    text: true,
    nullableBoolean: true,
    nullableDateTime: true,
    nullableTimeSpan: true,
    uiElementCollections: true,
    resources: true,
    resourceOverrides: true,
    grid: true,
    canvas: true,
    relativePanel: true,
    variableSizedWrapGrid: true,
    toolTip: true,
    automation: true,
  })

  const UI = createControls({
    CheckBox: TestCheckBox,
    CalendarDatePicker: TestCalendarDatePicker,
    ContentControl: TestContentControl,
    DatePicker: TestDatePicker,
    TimePicker: TestTimePicker,
    ToggleSplitButton: TestToggleSplitButton,
    ToggleSwitch: TestToggleSwitch,
  })
  const checkedWindow = new TestWindow()
  const checkedHandle = preset.createRenderer().render(
    UI.CheckBox({ isChecked: true }),
    checkedWindow,
  )
  assert.deepEqual(checkedWindow.content.isChecked, {
    reference: { value: true },
  })
  checkedHandle.dispose()

  const toggleWindow = new TestWindow()
  const toggleHandle = preset.createRenderer().render(
    UI.ToggleSplitButton({ isChecked: true }),
    toggleWindow,
  )
  assert.equal(toggleWindow.content.isChecked, true)
  toggleHandle.dispose()
  assert.throws(
    () => preset.createRenderer().render(
      UI.ToggleSplitButton({ isChecked: null }),
      new TestWindow(),
    ),
    /isChecked does not accept null on this native control/,
  )

  const switchWindow = new TestWindow()
  const switchHandle = preset.createRenderer().render(
    UI.ToggleSwitch({
      onContent: 'Working',
      offContent: 'Paused',
    }),
    switchWindow,
  )
  assert.equal(switchWindow.content.onContent.text, 'Working')
  assert.equal(switchWindow.content.offContent.text, 'Paused')
  switchHandle.dispose()

  const contentWindow = new TestWindow()
  const relativeTarget = {}
  const contentHandle = preset.createRenderer().render(
    UI.ContentControl({
      content: 'Hello',
      canvasZIndex: 4,
      relativePanelRightOf: relativeTarget,
      relativePanelAlignRightWithPanel: true,
      variableSizedWrapGridRowSpan: 2,
      toolTip: 'More information',
      toolTipPlacement: 1,
    }),
    contentWindow,
  )
  assert.equal(contentWindow.content.content.text, 'Hello')
  assert.equal(
    toolTips.get(contentWindow.content).text,
    'More information',
  )
  assert.equal(toolTipPlacements.get(contentWindow.content), 1)
  assert.equal(canvasZIndexes.get(contentWindow.content), 4)
  assert.equal(
    relativeRightOf.get(contentWindow.content),
    relativeTarget,
  )
  assert.equal(
    relativeAlignRightWithPanel.get(contentWindow.content),
    true,
  )
  assert.equal(wrapGridRowSpans.get(contentWindow.content), 2)
  contentHandle.dispose()

  const date = { universalTime: 133_986_528_000_000_000n }
  const calendarWindow = new TestWindow()
  const calendarHandle = preset.createRenderer().render(
    UI.CalendarDatePicker({ date }),
    calendarWindow,
  )
  assert.deepEqual(calendarWindow.content.date, {
    dateReference: { value: date },
  })
  calendarHandle.dispose()

  const datePickerWindow = new TestWindow()
  const datePickerHandle = preset.createRenderer().render(
    UI.DatePicker({ selectedDate: date }),
    datePickerWindow,
  )
  assert.deepEqual(datePickerWindow.content.selectedDate, {
    dateReference: { value: date },
  })
  datePickerHandle.dispose()

  const time = { duration: 342_000_000_000n }
  const timePickerWindow = new TestWindow()
  const timePickerHandle = preset.createRenderer().render(
    UI.TimePicker({ selectedTime: time }),
    timePickerWindow,
  )
  assert.deepEqual(timePickerWindow.content.selectedTime, {
    timeReference: { value: time },
  })
  timePickerHandle.dispose()
})

test('WinUI renderer reports missing generated conversion bindings', () => {
  const UI = createControls({
    CheckBox: TestCheckBox,
    CalendarDatePicker: TestCalendarDatePicker,
    ContentControl: TestContentControl,
    DatePicker: TestDatePicker,
    TimePicker: TestTimePicker,
    ToggleSplitButton: TestToggleSplitButton,
    ToggleSwitch: TestToggleSwitch,
  })

  assert.throws(
    () => createWinUIRenderer({}).render(
      UI.CheckBox({ isChecked: true }),
      new TestWindow(),
    ),
    /Boolean isChecked conversion requires generated WinUI bindings for PropertyValue and IReference_Boolean/,
  )
  const toggleWindow = new TestWindow()
  const toggleHandle = createWinUIRenderer({}).render(
    UI.ToggleSplitButton({ isChecked: true }),
    toggleWindow,
  )
  assert.equal(toggleWindow.content.isChecked, true)
  toggleHandle.dispose()
  assert.throws(
    () => createWinUIRenderer({}).render(
      UI.ToggleSplitButton({ isChecked: null }),
      new TestWindow(),
    ),
    /isChecked does not accept null on this native control/,
  )
  assert.throws(
    () => createWinUIRenderer({}).render(
      UI.ContentControl({ content: 'Hello' }),
      new TestWindow(),
    ),
    /Primitive content conversion requires generated WinUI bindings for TextBlock/,
  )
  assert.throws(
    () => createWinUIRenderer({}).render(
      UI.CalendarDatePicker({
        date: { universalTime: 133_986_528_000_000_000n },
      }),
      new TestWindow(),
    ),
    /CalendarDatePicker date conversion requires generated WinUI bindings for PropertyValue and IReference_DateTime/,
  )
  assert.throws(
    () => createWinUIRenderer({}).render(
      UI.DatePicker({
        selectedDate: {
          universalTime: 133_986_528_000_000_000n,
        },
      }),
      new TestWindow(),
    ),
    /DatePicker selectedDate conversion requires generated WinUI bindings for PropertyValue and IReference_DateTime/,
  )
  assert.throws(
    () => createWinUIRenderer({}).render(
      UI.TimePicker({
        selectedTime: { duration: 342_000_000_000n },
      }),
      new TestWindow(),
    ),
    /TimePicker selectedTime conversion requires generated WinUI bindings for PropertyValue and IReference_TimeSpan/,
  )
})

test('WinUI renderer supports Wave 6 auto-boxing without PropertyValue or IReference bindings', () => {
  const Module = require('node:module')
  const { resource } = require('../dist/index.js')
  const originalLoad = Module._load
  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === '@microsoft/dynwinrt') {
      return {
        toWinrtObject(value) {
          return value
        },
        typedPropertyValue(propertyType, value) {
          return { propertyType, value }
        },
      }
    }
    return originalLoad.call(this, request, parent, isMain)
  }

  class Wave6ResourceDictionary {
    #entries = new Map()
    mergedDictionaries = {
      entries: [],
      get size() {
        return this.entries.length
      },
      getAt(index) {
        return this.entries[index]
      },
      append(value) {
        this.entries.push(value)
      },
      removeAt(index) {
        this.entries.splice(index, 1)
      },
    }
    constructor(entries = []) {
      for (const [key, value] of entries) {
        this.#entries.set(key, value)
      }
    }
    hasKey(key) {
      assert.equal(typeof key, 'string')
      return this.#entries.has(key)
    }
    lookup(key) {
      assert.equal(typeof key, 'string')
      return this.#entries.get(key)
    }
    insert(key, value) {
      assert.equal(typeof key, 'string')
      const existed = this.#entries.has(key)
      this.#entries.set(key, value)
      return existed
    }
    remove(key) {
      assert.equal(typeof key, 'string')
      this.#entries.delete(key)
    }
  }

  class Wave6CheckBox {
    _obj = {}
    isThreeState = false
    isChecked = null
    resources = new Wave6ResourceDictionary()
    foreground = null
  }

  class Wave6CalendarDatePicker {
    _obj = {}
    isCalendarOpen = false
    placeholderText = ''
    date = null
  }

  class Wave6DatePicker {
    _obj = {}
    dayVisible = true
    yearVisible = true
    selectedDate = null
  }

  class Wave6TimePicker {
    _obj = {}
    clockIdentifier = '24HourClock'
    minuteIncrement = 1
    selectedTime = null
  }

  try {
    const appResources = new Wave6ResourceDictionary([
      ['AccentBrush', 'wave6-accent'],
    ])
    const bindings = {
      Application: {
        current: {
          resources: appResources,
          requestedTheme: 'Light',
        },
      },
      ResourceDictionary: Wave6ResourceDictionary,
      releaseProjected() {},
    }
    const preset = createWinUIRendererPreset(bindings)
    assert.equal(preset.capabilities.resources, true)
    assert.equal(preset.capabilities.resourceOverrides, true)
    assert.equal(preset.capabilities.nullableBoolean, true)
    assert.equal(preset.capabilities.nullableDateTime, true)
    assert.equal(preset.capabilities.nullableTimeSpan, true)

    const UI = createControls({
      CheckBox: Wave6CheckBox,
      CalendarDatePicker: Wave6CalendarDatePicker,
      DatePicker: Wave6DatePicker,
      TimePicker: Wave6TimePicker,
    })

    const checkWindow = new TestWindow()
    const checkHandle = preset.createRenderer().render(
      UI.CheckBox({
        isChecked: true,
        resourceOverrides: { CustomKey: { propertyType: 4, value: 3 } },
        foreground: resource('AccentBrush'),
      }),
      checkWindow,
    )
    assert.equal(checkWindow.content.isChecked, true)
    assert.equal(checkWindow.content.foreground, 'wave6-accent')
    assert.deepEqual(
      checkWindow.content.resources.lookup('CustomKey'),
      { propertyType: 4, value: 3 },
    )
    checkHandle.dispose()

    const date = { universalTime: 133_986_528_000_000_000n }
    const calendarWindow = new TestWindow()
    const calendarHandle = preset.createRenderer().render(
      UI.CalendarDatePicker({ date }),
      calendarWindow,
    )
    assert.deepEqual(calendarWindow.content.date, date)
    calendarHandle.dispose()

    const datePickerWindow = new TestWindow()
    const datePickerHandle = preset.createRenderer().render(
      UI.DatePicker({ selectedDate: date }),
      datePickerWindow,
    )
    assert.deepEqual(datePickerWindow.content.selectedDate, date)
    datePickerHandle.dispose()

    const time = { duration: 342_000_000_000n }
    const timePickerWindow = new TestWindow()
    const timePickerHandle = preset.createRenderer().render(
      UI.TimePicker({ selectedTime: time }),
      timePickerWindow,
    )
    assert.deepEqual(timePickerWindow.content.selectedTime, time)
    timePickerHandle.dispose()
  }
  finally {
    Module._load = originalLoad
  }
})

test('primitiveText reuses owned TextBlock across reactive updates and releases without releasing user objects', () => {
  const { signal } = require('../dist/index.js')
  const createdTextBlocks = []
  const released = []

  class TrackedTextBlock {
    text = ''
    constructor() {
      createdTextBlocks.push(this)
    }
  }

  class TrackedButton {
    content = null
  }

  const UI = createControls({ Button: TrackedButton })
  const renderer = createWinUIRenderer(
    {
      TextBlock: TrackedTextBlock,
      releaseProjected(value) {
        released.push(value)
      },
    },
    {
      releaseNative(value) {
        released.push(value)
      },
    },
  )

  const label = signal('Step 0')
  const window = new TestWindow()
  const handle = renderer.render(
    UI.Button({ content: label }),
    window,
  )
  const button = window.content
  const initialTextBlock = button.content
  assert.equal(createdTextBlocks.length, 1)
  assert.equal(initialTextBlock.text, 'Step 0')

  for (let i = 1; i <= 10; i += 1) {
    label.value = `Step ${i}`
    assert.equal(button.content, initialTextBlock)
    assert.equal(initialTextBlock.text, `Step ${i}`)
  }
  assert.equal(createdTextBlocks.length, 1)
  assert.equal(released.length, 0)

  // Switching to a user-owned object releases the framework-owned TextBlock, never the user object.
  const userTextBlock = new TrackedTextBlock()
  userTextBlock.text = 'User owned'
  label.value = userTextBlock
  assert.equal(button.content, userTextBlock)
  assert.deepEqual(released, [initialTextBlock])

  // Switching back to a primitive creates a new owned TextBlock and releases it on unmount.
  label.value = 'Back to primitive'
  const secondOwned = button.content
  assert.notEqual(secondOwned, userTextBlock)
  assert.equal(secondOwned.text, 'Back to primitive')

  handle.dispose()
  assert.ok(released.includes(initialTextBlock))
  assert.ok(released.includes(secondOwned))
  assert.ok(released.includes(button))
  assert.equal(released.includes(userTextBlock), false)
})

test('declarative brush, fontFamily, icon, and boxed converters release on update, rollback, and unmount', () => {
  const {
    color,
    fontIcon,
    signal,
    symbolIcon,
  } = require('../dist/index.js')
  const allocated = new Set()
  const released = []
  const track = (instance) => {
    allocated.add(instance)
    return instance
  }

  class TrackedSolidColorBrush {
    constructor(value) {
      this.color = value
      track(this)
    }
  }
  class TrackedFontFamily {
    constructor(name) {
      this.source = name
      track(this)
    }
  }
  class TrackedSymbolIcon {
    constructor(symbol) {
      this.symbol = symbol
      track(this)
    }
  }
  class TrackedFontIcon {
    glyph = ''
    fontFamily = null
    fontSize = 0
    constructor() {
      track(this)
    }
  }
  class TrackedControl {
    isThreeState = false
    isChecked = null
    _background = null
    foreground = null
    borderBrush = null
    fontFamily = null
    icon = null
    queryIcon = null
    failBackground = false

    get background() {
      return this._background
    }

    set background(value) {
      if (this.failBackground) {
        throw new Error('background rejected')
      }
      this._background = value
    }
  }

  const bindings = {
    SolidColorBrush: TrackedSolidColorBrush,
    FontFamily: TrackedFontFamily,
    SymbolIcon: TrackedSymbolIcon,
    FontIcon: TrackedFontIcon,
    PropertyValue: {
      createBoolean(value) {
        return track({ rawBool: value })
      },
    },
    IReference_Boolean: {
      from(raw) {
        return track({ refBool: raw.rawBool })
      },
    },
    releaseProjected(value) {
      released.push(value)
    },
  }

  const UI = createControls({ Control: TrackedControl })
  const bg = signal(color(10, 20, 30))
  const font = signal('Cascadia Code')
  const icon = signal(symbolIcon(7))
  const queryIcon = signal(
    fontIcon('\uE73E', { fontFamily: 'Segoe Fluent Icons', fontSize: 16 }),
  )
  const checked = signal(true)

  const userBrush = new TrackedSolidColorBrush(color(1, 2, 3))
  const userFont = new TrackedFontFamily('User Font')
  const userIcon = new TrackedSymbolIcon(99)
  allocated.delete(userBrush)
  allocated.delete(userFont)
  allocated.delete(userIcon)

  const window = new TestWindow()
  const renderer = createWinUIRenderer(bindings, {
    releaseNative(value) {
      released.push(value)
    },
  })
  const handle = renderer.render(
    UI.Control({
      background: bg,
      foreground: userBrush,
      fontFamily: font,
      icon,
      queryIcon,
      isChecked: checked,
    }),
    window,
  )

  const control = window.content
  const firstBg = control.background
  const firstFont = control.fontFamily
  const firstIcon = control.icon
  const firstQueryIcon = control.queryIcon
  const firstQueryFont = firstQueryIcon.fontFamily
  const firstChecked = control.isChecked

  assert.ok(firstBg instanceof TrackedSolidColorBrush)
  assert.equal(control.foreground, userBrush)
  assert.ok(firstFont instanceof TrackedFontFamily)
  assert.equal(firstFont.source, 'Cascadia Code')
  assert.ok(firstIcon instanceof TrackedSymbolIcon)
  assert.equal(firstIcon.symbol, 7)
  assert.ok(firstQueryIcon instanceof TrackedFontIcon)
  assert.equal(firstQueryIcon.glyph, '\uE73E')
  assert.ok(firstQueryFont instanceof TrackedFontFamily)
  assert.deepEqual(firstChecked, { refBool: true })

  // Reactive updates release previous converted objects (and intermediate PropertyValues immediately).
  bg.value = color(40, 50, 60)
  font.value = userFont
  icon.value = userIcon
  queryIcon.value = symbolIcon(11)
  checked.value = false

  assert.ok(released.includes(firstBg))
  assert.ok(released.includes(firstFont))
  assert.ok(released.includes(firstIcon))
  assert.ok(released.includes(firstQueryIcon))
  assert.ok(released.includes(firstQueryFont))
  assert.ok(released.includes(firstChecked))
  assert.equal(control.fontFamily, userFont)
  assert.equal(control.icon, userIcon)

  // Failed assignment rolls back and immediately releases newly allocated brush while keeping previous owned brush.
  const stableBg = control.background
  control.failBackground = true
  assert.throws(() => {
    bg.value = color(99, 99, 99)
  }, /background rejected/)
  control.failBackground = false
  assert.equal(control.background, stableBg)
  assert.equal(released.includes(stableBg), false)

  handle.dispose()

  // Every framework-allocated projected object was released exactly once; user objects were never released.
  const releasedSet = new Set(released)
  assert.equal(released.length, releasedSet.size)
  for (const item of allocated) {
    assert.ok(releasedSet.has(item), 'Expected framework-allocated object to be released')
  }
  assert.equal(releasedSet.has(userBrush), false)
  assert.equal(releasedSet.has(userFont), false)
  assert.equal(releasedSet.has(userIcon), false)
})


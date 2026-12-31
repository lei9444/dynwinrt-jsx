# Controls, lists, overlays, and routing

Always create controls once via `createWinUIControls(WinUIBindings, { runtime: WinUIRuntime })` so built-in WinUI adapters (controlled inputs, `Grid`, `ItemsRepeater`, `NavigationView`, `ComboBox`, etc.) are wired automatically.

## Control flow

- **Conditional rendering (`Show`)**:
  ```tsx
  <Show when={selectedItem} fallback={<UI.TextBlock text="Nothing selected" />}>
    {(item) => <UI.TextBlock text={computed(() => item.value.name)} />}
  </Show>
  ```
  By default `<Show>` memoizes truthy/falsy transitions and passes `item` as a `ReadonlySignal<NonNullable<Value>>`; pass `keyed` to remount on each distinct truthy value and receive the unwrapped value directly (`(item) => <UI.TextBlock text={item.name} />`).
- **Multi-branch (`Switch` / `Match`)**: renders the first truthy `<Match when={...}>`, or `fallback`.
- **Keyed list (`For`)**: preserves native control identity for matching keys. Both `item` and `index` are `ReadonlySignal`s — read `.value` inside props/computeds!
  ```tsx
  <For each={items} key={(item) => item.id} fallback={<UI.TextBlock text="Empty" />}>
    {(item, index) => (
      <UI.TextBlock text={computed(() => `${index.value + 1}. ${item.value.title}`)} />
    )}
  </For>
  ```
  Duplicate keys throw before mutating the native collection.
- **Index-keyed list (`Index`)**: keeps native controls by slot index (useful for fixed-length primitive lists).
- **Error isolation (`ErrorBoundary`)**: catches mount and reactive errors inside its subtree, renders `fallback={(error, context) => ...}` (where `context` is `{ phase, target?, property? }`), and retries the primary subtree when its `reset={resetSignal}` prop changes.
- **Native virtualization (`UI.ItemsRepeater`, `UI.ItemsView`)**: uses the same `each` / `key` / `(item, index) => Child` API as `<For>`, backed by a native `IElementFactory` and `IObservableVector` so thousands of rows realize only visible items:
  ```tsx
  <UI.ScrollViewer>
    <UI.ItemsRepeater each={rows} key={(row) => row.id}>
      {(row, index) => (
        <UI.TextBlock text={computed(() => `${index.value}: ${row.value.name}`)} />
      )}
    </UI.ItemsRepeater>
  </UI.ScrollViewer>
  ```
  For fixed-height JS windowing without `ItemsRepeater`, use `<VirtualFor>`.
- **Async work (`createAsyncAction` + `AsyncView`)**: handles abort/concurrency (`'drop' | 'replace'`, default `'drop'`), stale-result suppression, and disposal when the owning scope unmounts.
- **Lazy screens (`createLazyComponent`)**: defers loading non-first-screen modules while keeping normal component scopes.

## Built-in controlled WinUI controls

Use the paired value + `onXChange` props from `createWinUIControls()` — they suppress native echo loops automatically:

| Control(s) | Controlled value prop | Change callback prop |
| --- | --- | --- |
| `TextBox`, `AutoSuggestBox` | `text` | `onTextChange(text, sender)` |
| `PasswordBox` | `password` | `onPasswordChange(password, sender)` |
| `Slider`, `NumberBox`, `RatingControl` | `value` | `onValueChange(value, sender)` |
| `ToggleSwitch` | `isOn` | `onIsOnChange(isOn, sender)` |
| `CheckBox`, `ToggleButton`, `RadioButton` | `isChecked` (`boolean \| null`) | `onIsCheckedChange(value, sender)` |
| `ToggleSplitButton` | `isChecked` (`boolean`) | `onIsCheckedChange(value, sender)` |
| `ComboBox`, `ListView`, `GridView`, `FlipView`, `Pivot`, `RadioButtons`, `SelectorBar` | `selectedIndex` | `onSelectedIndexChange(index, sender)` |
| `TabView` | `selectedIndex` | `onSelectedIndexChange(index, sender)` |
| `PipsPager` | `selectedPageIndex` | `onSelectedPageIndexChange(index, sender)` |
| `Expander` | `isExpanded` | `onIsExpandedChange(isExpanded, sender)` |
| `SplitView`, `NavigationView` | `isPaneOpen` | `onIsPaneOpenChange(isPaneOpen, sender)` |
| `InfoBar`, `TeachingTip` | `isOpen` | `onIsOpenChange(isOpen, sender)` |
| `ColorPicker` | `color` | `onColorChange(color, sender)` |
| `CalendarDatePicker` | `date` | `onDateChange(date, sender)` |
| `DatePicker` | `date` / `selectedDate` | `onDateChange` / `onSelectedDateChange` |
| `TimePicker` | `time` / `selectedTime` | `onTimeChange` / `onSelectedTimeChange` |

Notes:
- `ComboBox` and `Pivot` manage selection via `selectedIndex` (not `selectedItem`). Populate `UI.ComboBox` with native child elements (`<UI.ComboBoxItem content="All" />` or `<UI.TextBlock text="All" />`), not bare strings:
  ```tsx
  <UI.ComboBox selectedIndex={filterIndex} onSelectedIndexChange={(i) => { filterIndex.value = i }}>
    <UI.ComboBoxItem content="All" />
    <UI.ComboBoxItem content="Active" />
    <UI.ComboBoxItem content="Completed" />
  </UI.ComboBox>
  ```
- `BreadcrumbBar` takes `items={signalArray}`; `TreeView` takes `rootNodes={signalNodes}`; `SelectorBar` takes JSX `children` (`UI.SelectorBarItem`) plus controlled `selectedIndex` / `onSelectedIndexChange`.
- For custom native controls, define adapters with `native(ControlCtor, { adapters: ... })` from `dynwinrt-jsx/native` and `twoWay()` / `oneWay()` from `dynwinrt-jsx`.

## Overlays and focus restoration

Always render overlay content through the framework helpers so reactive scopes dispose when the overlay closes:

- **Dialog (`showContentDialog`)**:
  ```tsx
  const focusAnchor = createFocusTarget<ButtonInstance>(FocusState.Programmatic)
  // attach ref={focusAnchor} on the trigger button
  // When constructing an ephemeral dialog inside an event handler (outside a component mount scope),
  // release the projected dialog in finally via releaseProjected(dialog):
  const dialog = new ContentDialog()
  try {
    dialog.closeButtonText = 'Done'
    await showContentDialog({
      renderer,
      dialog,
      xamlRoot: window.content.xamlRoot,
      content: <UI.TextBlock text="Confirm action?" />,
      restoreFocus: () => focusAnchor.focus(),
    })
  } finally {
    releaseProjected(dialog)
  }
  ```
- **Flyouts & Popups**: `showFlyout(renderer, flyout, target, content, options)`, `showMenuFlyout(renderer, menuFlyout, target, items, options)`, and `showPopup(renderer, popup, content, options)` accept `observeClose: true` (default) to dispose mounted content automatically on close.
- **TeachingTip**: `const controller = createTeachingTip(renderer, tip, options)` creates a reusable controller; call `controller.open(content)` to mount and show, `controller.close()` to hide, and `controller.dispose()` on teardown.

## Routing

Use `createRouter({ routes, initialEntries })` (or `initialRouteId` + `initialRouteParams`), `<RouterProvider router={router}>`, and `<Outlet />`. Pair with `UI.NavigationView` using `createRouterNavigationViewShell()` so sidebar selection, back button, and route params/query signals stay synchronized. Access state inside pages via `useRouter()`, `useRoute()`, `useRouteParams()`, `useRouteQuery()`, and `useRouteState()`.

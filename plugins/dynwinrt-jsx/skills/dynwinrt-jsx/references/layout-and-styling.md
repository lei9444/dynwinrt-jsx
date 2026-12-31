# Layout, values, and theming

`dynwinrt-jsx` maps directly to native WinUI 3 layout panels, value structs,
and `ResourceDictionary` theme brushes — never CSS or HTML.

## Layout containers

### `UI.StackPanel`

```tsx
<UI.StackPanel
  orientation={Orientation.Horizontal}
  padding={thickness(16, 12)}
  spacing={8}
>
  <UI.TextBlock text="Label" verticalAlignment={VerticalAlignment.Center} />
  <UI.Button content="Action" />
</UI.StackPanel>
```

### `UI.Grid`

`createWinUIControls()` wraps `Grid` with typed `rowDefinitions` and
`columnDefinitions` using `gridLength.auto()`, `gridLength.pixel(n)`, and
`gridLength.star(weight?)` (or `{ size, min?, max? }`), plus attached child
props `gridRow`, `gridColumn`, `gridRowSpan`, and `gridColumnSpan`.

```tsx
import { gridLength, thickness } from 'dynwinrt-jsx'

<UI.Grid
  columnDefinitions={[gridLength.pixel(220), gridLength.star(1)]}
  rowDefinitions={[gridLength.auto(), gridLength.star(1)]}
  columnSpacing={16}
  rowSpacing={12}
  padding={thickness(24)}
>
  <UI.TextBlock gridRow={0} gridColumn={0} gridColumnSpan={2} text="Header" />
  <UI.Border gridRow={1} gridColumn={0} />
  <UI.ScrollViewer gridRow={1} gridColumn={1}>
    <UI.StackPanel spacing={8} />
  </UI.ScrollViewer>
</UI.Grid>
```

Other supported attached layout properties on any `UIElement`:
- `Canvas`: `canvasLeft`, `canvasTop`, `canvasZIndex`
- `RelativePanel`: `relativePanelAbove`, `relativePanelBelow`, `relativePanelLeftOf`, `relativePanelRightOf`, `relativePanelAlignLeftWithPanel`, `relativePanelAlignRightWithPanel`, `relativePanelAlignTopWithPanel`, `relativePanelAlignBottomWithPanel`, `relativePanelAlignHorizontalCenterWithPanel`, `relativePanelAlignVerticalCenterWithPanel`, and element-relative counterparts
- `VariableSizedWrapGrid`: `variableSizedWrapGridRowSpan`, `variableSizedWrapGridColumnSpan`
- `ToolTipService`: `toolTip` (accepts string/number or element), `toolTipPlacement`, `toolTipPlacementTarget`

## Value helpers and auto-converted props

Prefer built-in struct and descriptor helpers over raw object literals:

- `thickness(all)` / `thickness(horizontal, vertical)` / `thickness(left, top, right, bottom)`
- `cornerRadius(all)` (uniform radius; use `{ topLeft, topRight, bottomRight, bottomLeft }` for per-corner radii)
- `color(r, g, b, a?)` (0–255 channels, `a` defaults to `255`)
- `symbolIcon(Symbol.Save)` / `fontIcon('\uE713', { fontSize: 16 })`

The WinUI renderer preset automatically converts and owns native objects for:
- **Brush properties** (`background`, `foreground`, `borderBrush`, `fill`, `stroke`): accept `theme.*`, `themeResource(...)`, `color(r, g, b, a?)`, or a `SolidColorBrush`.
- **Font family** (`fontFamily`): accepts a string such as `"Segoe UI Variable"`.
- **Primitive text slots** (`content`, `header`, `onContent`, `offContent`, `toolTip`): strings/numbers convert to an owned native `TextBlock` reused across signal updates.
- **Icons** (`icon`, `queryIcon`): accept `symbolIcon(...)` or `fontIcon(...)`.

## Theme resources, tokens, and style recipes

Use `theme.*` (reactive `ThemeResourceReference`) so surfaces and text update
automatically across Light, Dark, and High Contrast without manual colors:

- Text: `theme.primaryText`, `theme.secondaryText`, `theme.tertiaryText`, `theme.disabledText`, `theme.accentText`, `theme.textOnAccent`
- Surfaces: `theme.solidBackground`, `theme.cardBackground`, `theme.layerFill`, `theme.subtleFill`, `theme.smokeFill`
- Controls & borders: `theme.controlFill`, `theme.controlFillSecondary`, `theme.cardStroke`, `theme.surfaceStroke`, `theme.dividerStroke`, `theme.controlStroke`
- Accent & status: `theme.accent`, `theme.accentSecondary`, `theme.systemSuccess`, `theme.systemCaution`, `theme.systemCritical`, `theme.systemAttention` (and `*Background` variants)
- Arbitrary WinUI resource keys: `themeResource('MyBrushKey', fallback)` or `staticResource('MyStaticKey', fallback)`

### Tokens and `styles`

```tsx
import { createStyleRecipe, styles, theme, thickness, tokens } from 'dynwinrt-jsx'

<UI.Border {...styles.card({ density: 'comfortable', surface: 'card' })}>
  <UI.StackPanel spacing={tokens.spacing.md}>
    <UI.TextBlock {...styles.heading({ level: 'subtitle' })} text="Overview" />
    <UI.TextBlock {...styles.heading({ level: 'body', tone: 'secondary' })} text="Follows system theme." />
    <UI.Button {...styles.button({ variant: 'accent', density: 'comfortable' })} content="Save" />
  </UI.StackPanel>
</UI.Border>
```

Built-in recipes: `styles.card({ density, surface })`,
`styles.heading({ level, tone })`, `styles.button({ density, variant })`,
`styles.status({ tone })`. Variants accept signals directly. Build app recipes
with `createStyleRecipe({ base, variants, defaultVariants })`.

### Subtree `resourceOverrides` and theme switching

- Override WinUI control template resources on a subtree with
  `resourceOverrides={{ ButtonBackground: theme.accent }}` (updates
  transactionally and restores on unmount).
- Switch Light/Dark dynamically with `createWinUIThemeController({ isDark, setDark, application: Application.current, bindings: WinUIBindings, titleBar? })` (note `application` is the `Application.current` instance, or pass `applicationTheme` and `elementTheme` explicitly) and bind its returned `controller.requestedTheme` signal to your root container's `requestedTheme` prop; or set initial `theme: 'dark' | 'light'` and `backdrop: 'mica' | 'acrylic' | 'none'` on `runApp()`.

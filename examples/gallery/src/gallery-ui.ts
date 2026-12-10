import { createContext, createWinUIControls } from 'dynwinrt-jsx'
import type {
  Capability,
  Renderer,
  ProjectedOwnership,
} from 'dynwinrt-jsx/native'
import * as WinUIRuntime from '@microsoft/dynwinrt'
import * as WinUIBindings from '#winapp/bindings'
import type {
  AppBarToggleButton,
  Border,
  Button,
  CalendarView,
  ComboBox,
  Flyout,
  Frame,
  NavigationView,
  NumberBox,
  ParallaxView,
  PasswordBox,
  Popup,
  RadioButtons,
  RefreshContainer,
  ScrollViewer,
  Slider,
  TeachingTip,
  TextBox,
  TitleBar,
  ToggleButton,
  ToggleSwitch,
  Window,
} from '#winapp/bindings'
import type { AppModel } from './app-model'
import type { AppNotificationOwner } from './app-notification-owner'
import type {
  GallerySecondaryWindowManager,
} from './secondary-window-manager'

export const UI = createWinUIControls(WinUIBindings, {
  runtime: WinUIRuntime,
})

export type NavigationInstance = NavigationView
export type ComboBoxInstance = ComboBox
export type RadioButtonsInstance = RadioButtons
export type AppBarToggleButtonInstance = AppBarToggleButton
export type ButtonInstance = Button
export type BorderInstance = Border
export type CalendarViewInstance = CalendarView
export type TitleBarInstance = TitleBar
export type NumberBoxInstance = NumberBox
export type PasswordBoxInstance = PasswordBox
export type SliderInstance = Slider
export type ScrollViewerInstance = ScrollViewer
export type TextBoxInstance = TextBox
export type ToggleButtonInstance = ToggleButton
export type TeachingTipInstance = TeachingTip
export type FlyoutInstance = Flyout
export type FrameInstance = Frame
export type ParallaxViewInstance = ParallaxView
export type PopupInstance = Popup
export type ToggleInstance = ToggleSwitch
export type RefreshContainerInstance = RefreshContainer

export interface AppContext extends ProjectedOwnership {
  readonly model: AppModel
  readonly renderer: Renderer
  readonly window: Window
  readonly appNotifications: AppNotificationOwner
  readonly secondaryWindows: GallerySecondaryWindowManager
  readonly shellCapabilities: {
    readonly appNotifications: Capability<string>
  }
  refreshDiagnostics(): void
  exportDiagnostics(): void
}

export const ThemeControllerContext = createContext<{
  setDark(value: boolean): void
} | null>(null)

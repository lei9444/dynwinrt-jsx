import type { MaybeSignal } from '../core/reactive'
import type { NativeValue } from '../renderer/native'
import type { WinUIIconDescriptor } from './icons'
import type { WinUIBrushResource } from './theme'
import type {
  WinUIColor,
  WinUIDateTime,
  WinUITimeSpan,
} from './winui'
import type { WinUIResourceOverrides } from './winui-resources'

declare module '../renderer/native' {
  interface NativeUIElementAttachedProps {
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
    toolTip?: MaybeSignal<
      NativeValue<string | number | bigint | object | null>
    >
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

  interface NativeBrushPropertyKeyMap {
    background: true
    foreground: true
    borderBrush: true
    fill: true
    stroke: true
  }

  interface NativeBrushResourceTypeMap {
    brush: WinUIBrushResource
  }

  interface NativeAnyPropertyValueMap {
    isChecked: boolean
    content: string | number | bigint
    header: string | number | bigint
    onContent: string | number | bigint
    offContent: string | number | bigint
    toolTip: string | number | bigint
  }

  interface NativeObjectPropertyValueMap {
    background: WinUIColor
    foreground: WinUIColor
    borderBrush: WinUIColor
    fill: WinUIColor
    stroke: WinUIColor
    fontFamily: string
    icon: WinUIIconDescriptor
    queryIcon: WinUIIconDescriptor
    date: WinUIDateTime
    selectedDate: WinUIDateTime
    selectedTime: WinUITimeSpan
  }

  interface NativeChildContainerKeyMap {
    inlines: true
    blocks: true
    menuItems: true
    footerMenuItems: true
    tabItems: true
    rootNodes: true
    primaryCommands: true
    panes: true
  }
}

export {}

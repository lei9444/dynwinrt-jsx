import type {
  DiagnosticChannel,
} from 'winui-jsx/diagnostics'
import type {
  ProjectedOwnership,
  Renderer,
} from 'winui-jsx/native'
import type {
  Window,
  XamlRoot,
} from '#winapp/bindings'
import type { DashboardModel } from './dashboard-model'

export interface DashboardAppContext
extends ProjectedOwnership {
  readonly model: DashboardModel
  readonly renderer: Renderer
  readonly window: Window
  readonly diagnostics: DiagnosticChannel
  getXamlRoot(): XamlRoot
  refreshDiagnostics(): void
  exportDiagnostics(): void
}

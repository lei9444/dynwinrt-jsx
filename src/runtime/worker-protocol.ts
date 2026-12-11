import {
  rendererHeartbeatSharedStateIndex,
  type RendererHeartbeat,
} from './heartbeat'
import type { RendererDiagnostics } from '../renderer/renderer'

export interface WinUIWorkerHostStatus {
  readonly timeoutCount: bigint
  readonly timeoutAt: bigint
  readonly acknowledgedSequence: bigint
  readonly acknowledgedAt: bigint
  readonly exportRevision: bigint
  readonly exportStatus: bigint
}

export interface WinUIHostStatusMessage {
  readonly type: 'host-status'
  readonly value?: unknown
}

export interface WinUIHostHotReloadMessage {
  readonly type: 'hot-reload' | 'hot-build-error'
  readonly version?: number
  readonly changedFiles?: readonly string[]
  readonly message?: string
}

export type WinUIHostToWorkerMessage =
  | WinUIHostStatusMessage
  | WinUIHostHotReloadMessage

export type WinUIWorkerToHostMessage =
  | { readonly type: 'ready' }
  | { readonly type: 'diagnostics'; readonly value: RendererDiagnostics }
  | { readonly type: 'diagnostic'; readonly value: unknown }
  | { readonly type: 'error'; readonly message: string }
  | {
      readonly type: 'hot-reload'
      readonly status: 'applied' | 'error'
      readonly version: number
      readonly message?: string
    }
  | { readonly type: 'heartbeat'; readonly value: RendererHeartbeat }
  | { readonly type: 'heartbeat-error'; readonly message: string }
  | { readonly type: 'heartbeat-suspend' }
  | { readonly type: 'inspector-export'; readonly value: unknown }
  | { readonly type: 'diagnostics-export'; readonly value: unknown }
  | { readonly type: 'state-bridge-diagnostic'; readonly value: unknown }

export function parseWorkerHostStatus(
  value: unknown,
): WinUIWorkerHostStatus | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const candidate = value as Partial<WinUIWorkerHostStatus>
  if (
    typeof candidate.timeoutCount !== 'bigint' ||
    typeof candidate.timeoutAt !== 'bigint' ||
    typeof candidate.acknowledgedSequence !== 'bigint' ||
    typeof candidate.acknowledgedAt !== 'bigint' ||
    typeof candidate.exportRevision !== 'bigint' ||
    typeof candidate.exportStatus !== 'bigint'
  ) {
    return null
  }
  return {
    timeoutCount: candidate.timeoutCount,
    timeoutAt: candidate.timeoutAt,
    acknowledgedSequence: candidate.acknowledgedSequence,
    acknowledgedAt: candidate.acknowledgedAt,
    exportRevision: candidate.exportRevision,
    exportStatus: candidate.exportStatus,
  }
}

export function readWorkerHostStatus(
  sharedState: BigInt64Array | null | undefined,
): WinUIWorkerHostStatus | null {
  if (!sharedState) {
    return null
  }
  return {
    timeoutCount: Atomics.load(
      sharedState,
      rendererHeartbeatSharedStateIndex.timeoutCount,
    ),
    timeoutAt: Atomics.load(
      sharedState,
      rendererHeartbeatSharedStateIndex.timeoutAt,
    ),
    acknowledgedSequence: Atomics.load(
      sharedState,
      rendererHeartbeatSharedStateIndex.acknowledgedSequence,
    ),
    acknowledgedAt: Atomics.load(
      sharedState,
      rendererHeartbeatSharedStateIndex.acknowledgedAt,
    ),
    exportRevision: Atomics.load(
      sharedState,
      rendererHeartbeatSharedStateIndex.exportRevision,
    ),
    exportStatus: Atomics.load(
      sharedState,
      rendererHeartbeatSharedStateIndex.exportStatus,
    ),
  }
}

export function resetWorkerExportStatus(
  sharedState: BigInt64Array | null | undefined,
): void {
  if (!sharedState) {
    return
  }
  Atomics.store(
    sharedState,
    rendererHeartbeatSharedStateIndex.exportStatus,
    0n,
  )
}

export function isWorkerHostStatusMessage(
  value: unknown,
): value is WinUIHostStatusMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { readonly type?: unknown }).type === 'host-status'
  )
}

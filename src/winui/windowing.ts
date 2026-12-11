import type { Cleanup } from '../core/reactive'
import {
  createVNode,
  type Child,
} from '../core/vnode'
import type {
  RenderHandle,
  Renderer,
} from '../renderer/renderer'

export interface WinUIWindowId {
  readonly value: bigint
}

export type WinUIWindowHandleInput =
  | bigint
  | number
  | Uint8Array

export interface WinUIWindowInterop {
  getWindowFromWindowId?(
    windowId: WinUIWindowId | bigint | number,
  ): bigint
  initializeWithWindow?(
    target: object,
    hwnd: WinUIWindowHandleInput,
  ): void
}

export type WinUIWindowLike =
  | { readonly id?: WinUIWindowId | null }
  | { readonly appWindow: { readonly id?: WinUIWindowId | null } }

import { loadConsumerDynWinRT } from '../renderer/dynwinrt-loader'

function loadDefaultWindowInterop(): WinUIWindowInterop {
  return loadConsumerDynWinRT() as WinUIWindowInterop
}

function resolveWindowId(
  target: WinUIWindowLike | WinUIWindowId,
): WinUIWindowId {
  if (typeof target !== 'object' || target === null) {
    throw new TypeError(
      'Expected a Window, AppWindow, or WindowId.',
    )
  }
  const candidate =
    'appWindow' in target
      ? target.appWindow?.id
      : 'id' in target
        ? target.id
        : target
  if (
    typeof candidate !== 'object' ||
    candidate === null ||
    typeof (candidate as { value?: unknown }).value !== 'bigint'
  ) {
    throw new TypeError(
      'WindowId with a bigint value is required to resolve an HWND.',
    )
  }
  return candidate as WinUIWindowId
}

export function getWindowHandle(
  target: WinUIWindowLike | WinUIWindowId,
  interop?: Pick<WinUIWindowInterop, 'getWindowFromWindowId'>,
): bigint {
  const windowId = resolveWindowId(target)
  const provider = interop ?? loadDefaultWindowInterop()
  if (typeof provider.getWindowFromWindowId !== 'function') {
    throw new TypeError(
      '@microsoft/dynwinrt does not export getWindowFromWindowId().',
    )
  }
  return provider.getWindowFromWindowId(windowId)
}

export function bindWindowOwner<Target extends object>(
  target: Target,
  owner: WinUIWindowLike | WinUIWindowId | WinUIWindowHandleInput,
  interop?: WinUIWindowInterop,
): Target {
  if (typeof target !== 'object' || target === null) {
    throw new TypeError(
      'bindWindowOwner() requires a target object.',
    )
  }
  const provider = interop ?? loadDefaultWindowInterop()
  if (typeof provider.initializeWithWindow !== 'function') {
    throw new TypeError(
      '@microsoft/dynwinrt does not export initializeWithWindow().',
    )
  }
  const hwnd: WinUIWindowHandleInput =
    typeof owner === 'bigint' ||
    typeof owner === 'number' ||
    owner instanceof Uint8Array
      ? owner
      : getWindowHandle(owner, provider)
  provider.initializeWithWindow(target, hwnd)
  return target
}

export interface SecondaryWindowSize {
  readonly width: number
  readonly height: number
}

export interface SecondaryWindowClosingArgs {
  cancel: boolean
}

export interface SecondaryAppWindowInstance {
  readonly id?: WinUIWindowId
  title: string
  onClosing(
    callback: (
      sender: unknown,
      args: SecondaryWindowClosingArgs,
    ) => void,
  ): Cleanup
  onDestroying(callback: () => void): Cleanup
  resizeClient(size: SecondaryWindowSize): void
  show(): void
  destroy(): void
}

export interface SecondaryXamlWindowInstance<
  AppWindow extends SecondaryAppWindowInstance,
> {
  title: string
  readonly appWindow: AppWindow
  onClosed(callback: () => void): Cleanup
  activate(): void
  close(): void
}

export interface SecondaryWindowManagerOptions<
  Window extends SecondaryXamlWindowInstance<AppWindow>,
  AppWindow extends SecondaryAppWindowInstance,
> {
  readonly renderer: Pick<Renderer, 'render'>
  readonly createWindow: () => Window
  readonly configureWindow?: (
    window: Window,
  ) => void | Cleanup
}

export interface OpenSecondaryXamlWindowOptions<
  Window extends SecondaryXamlWindowInstance<AppWindow>,
  AppWindow extends SecondaryAppWindowInstance,
> {
  readonly title: string
  readonly content: (window: Window) => Child
  readonly configure?: (window: Window) => void | Cleanup
  readonly onClosing?: (
    window: Window,
    args: SecondaryWindowClosingArgs,
  ) => void
  readonly onClosed?: () => void
}

export interface OpenSecondaryAppWindowOptions<
  AppWindow extends SecondaryAppWindowInstance,
> {
  readonly create: () => AppWindow
  readonly title: string
  readonly width: number
  readonly height: number
  readonly onClosing?: (
    appWindow: AppWindow,
    args: SecondaryWindowClosingArgs,
  ) => void
  readonly onClosed?: () => void
}

export interface SecondaryXamlWindowHandle<
  Window extends SecondaryXamlWindowInstance<AppWindow>,
  AppWindow extends SecondaryAppWindowInstance,
> {
  readonly window: Window
  readonly appWindow: AppWindow
  readonly closed: boolean
  close(): void
}

export interface SecondaryAppWindowHandle<
  AppWindow extends SecondaryAppWindowInstance,
> {
  readonly appWindow: AppWindow
  readonly closed: boolean
  close(): void
}

export interface SecondaryWindowScope<
  Window extends SecondaryXamlWindowInstance<AppWindow>,
  AppWindow extends SecondaryAppWindowInstance,
> {
  readonly xamlWindowCount: number
  readonly appWindowCount: number
  readonly disposed: boolean
  openXamlWindow(
    options: OpenSecondaryXamlWindowOptions<
      Window,
      AppWindow
    >,
  ): SecondaryXamlWindowHandle<Window, AppWindow>
  openAppWindow(
    options: OpenSecondaryAppWindowOptions<AppWindow>,
  ): SecondaryAppWindowHandle<AppWindow>
  closeAll(): void
  dispose(): void
}

export interface SecondaryWindowAsyncDisposal {
  then(
    onFulfilled: () => void,
    onRejected: (error: unknown) => void,
  ): void
}

export interface SecondaryWindowManager<
  Window extends SecondaryXamlWindowInstance<AppWindow>,
  AppWindow extends SecondaryAppWindowInstance,
> {
  readonly xamlWindowCount: number
  readonly appWindowCount: number
  readonly disposed: boolean
  createScope(): SecondaryWindowScope<Window, AppWindow>
  closeAll(): void
  disposeAsync(
    enqueue: (callback: () => void) => boolean,
  ): SecondaryWindowAsyncDisposal
  dispose(): void
}

interface ScopeState<
  Window extends SecondaryXamlWindowInstance<AppWindow>,
  AppWindow extends SecondaryAppWindowInstance,
> {
  readonly xamlWindows: Set<XamlWindowRecord<Window, AppWindow>>
  readonly appWindows: Set<
    AppWindowRecord<Window, AppWindow>
  >
  disposed: boolean
}

type SecondaryWindowState =
  | {
      readonly phase: 'Creating'
      readonly nativeClosed: boolean
      readonly releasePending: boolean
    }
  | {
      readonly phase: 'Open'
    }
  | {
      readonly phase: 'Closing'
      readonly wasOpen: boolean
      readonly nativeClosed: boolean
      readonly releasing: boolean
    }
  | {
      readonly phase: 'Released'
    }

function isSecondaryNativeClosed(
  state: SecondaryWindowState,
): boolean {
  switch (state.phase) {
    case 'Creating':
    case 'Closing':
      return state.nativeClosed
    case 'Open':
      return false
    case 'Released':
      return true
  }
}

function isSecondaryReleased(
  record: { readonly state: SecondaryWindowState },
): boolean {
  return record.state.phase === 'Released'
}

interface XamlWindowRecord<
  Window extends SecondaryXamlWindowInstance<AppWindow>,
  AppWindow extends SecondaryAppWindowInstance,
> {
  readonly owner: ScopeState<Window, AppWindow>
  readonly title: string
  readonly window: Window
  readonly appWindow: AppWindow
  readonly onClosing:
    | OpenSecondaryXamlWindowOptions<
        Window,
        AppWindow
      >['onClosing']
    | undefined
  readonly onClosed: (() => void) | undefined
  readonly cleanups: Cleanup[]
  renderHandle: RenderHandle | undefined
  closingSubscription: Cleanup | undefined
  destroyingSubscription: Cleanup | undefined
  closedSubscription: Cleanup | undefined
  state: SecondaryWindowState
  closeInProgress: boolean
  closingEventActive: boolean
  forcingClose: boolean
  renderDisposed: boolean
  suppressOnClosed: boolean
}

interface AppWindowRecord<
  Window extends SecondaryXamlWindowInstance<AppWindow>,
  AppWindow extends SecondaryAppWindowInstance,
> {
  readonly owner: ScopeState<Window, AppWindow>
  readonly appWindow: AppWindow
  readonly onClosing:
    | OpenSecondaryAppWindowOptions<AppWindow>['onClosing']
    | undefined
  readonly onClosed: (() => void) | undefined
  closingSubscription: Cleanup | undefined
  destroyingSubscription: Cleanup | undefined
  state: SecondaryWindowState
  forcingClose: boolean
  suppressOnClosed: boolean
}

function aggregateFailure(
  primary: unknown,
  cleanup: unknown,
  message: string,
): never {
  if (cleanup === undefined) {
    throw primary
  }
  throw new AggregateError([primary, cleanup], message)
}

export function createSecondaryWindowManager<
  Window extends SecondaryXamlWindowInstance<AppWindow>,
  AppWindow extends SecondaryAppWindowInstance,
>(
  options: SecondaryWindowManagerOptions<Window, AppWindow>,
): SecondaryWindowManager<Window, AppWindow> {
  const xamlWindows = new Set<
    XamlWindowRecord<Window, AppWindow>
  >()
  const appWindows = new Set<
    AppWindowRecord<Window, AppWindow>
  >()
  const scopes = new Set<ScopeState<Window, AppWindow>>()
  let disposed = false

  const ensureManagerActive = () => {
    if (disposed) {
      throw new Error(
        'Cannot create a scope from a disposed secondary window manager.',
      )
    }
  }

  const ensureScopeActive = (
    scope: ScopeState<Window, AppWindow>,
  ) => {
    ensureManagerActive()
    if (scope.disposed) {
      throw new Error(
        'Cannot open a window from a disposed secondary window scope.',
      )
    }
  }

  const disposeXamlRender = (
    record: XamlWindowRecord<Window, AppWindow>,
  ) => {
    if (record.renderDisposed) {
      return
    }
    record.renderHandle?.dispose()
    record.renderHandle = undefined
    record.renderDisposed = true
  }

  const releaseXamlWindow = (
    record: XamlWindowRecord<Window, AppWindow>,
  ) => {
    if (record.state.phase === 'Released') {
      return
    }
    if (record.state.phase === 'Creating') {
      record.state = {
        ...record.state,
        releasePending: true,
      }
      return
    }
    if (
      record.state.phase === 'Closing' &&
      record.state.releasing
    ) {
      return
    }
    const wasOpen =
      record.state.phase === 'Open'
        ? true
        : record.state.wasOpen
    const nativeClosed =
      record.state.phase === 'Closing'
        ? record.state.nativeClosed
        : false
    record.state = {
      phase: 'Closing',
      wasOpen,
      nativeClosed,
      releasing: true,
    }

    let firstError: unknown
    try {
      try {
        disposeXamlRender(record)
      }
      catch (error) {
        firstError ??= error
      }

      const failedCleanups: Cleanup[] = []
      for (const cleanup of [...record.cleanups].reverse()) {
        try {
          cleanup()
        }
        catch (error) {
          firstError ??= error
          failedCleanups.unshift(cleanup)
        }
      }
      record.cleanups.splice(
        0,
        record.cleanups.length,
        ...failedCleanups,
      )

      if (record.closingSubscription) {
        try {
          record.closingSubscription()
          record.closingSubscription = undefined
        }
        catch (error) {
          firstError ??= error
        }
      }
      if (record.destroyingSubscription) {
        try {
          record.destroyingSubscription()
          record.destroyingSubscription = undefined
        }
        catch (error) {
          firstError ??= error
        }
      }
      if (record.closedSubscription) {
        try {
          record.closedSubscription()
          record.closedSubscription = undefined
        }
        catch (error) {
          firstError ??= error
        }
      }

      if (
        record.renderDisposed &&
        record.cleanups.length === 0 &&
        !record.closingSubscription &&
        !record.destroyingSubscription &&
        !record.closedSubscription
      ) {
        record.state = { phase: 'Released' }
        xamlWindows.delete(record)
        record.owner.xamlWindows.delete(record)
        if (wasOpen && !record.suppressOnClosed) {
          try {
            record.onClosed?.()
          }
          catch (error) {
            firstError ??= error
          }
        }
      }
    }
    finally {
      if (record.state.phase === 'Closing') {
        record.state = {
          ...record.state,
          releasing: false,
        }
      }
    }

    if (firstError !== undefined) {
      throw firstError
    }
  }

  const releaseAppWindow = (
    record: AppWindowRecord<Window, AppWindow>,
  ) => {
    if (record.state.phase === 'Released') {
      return
    }
    if (record.state.phase === 'Creating') {
      record.state = {
        ...record.state,
        releasePending: true,
      }
      return
    }
    if (
      record.state.phase === 'Closing' &&
      record.state.releasing
    ) {
      return
    }
    const wasOpen =
      record.state.phase === 'Open'
        ? true
        : record.state.wasOpen
    const nativeClosed =
      record.state.phase === 'Closing'
        ? record.state.nativeClosed
        : false
    record.state = {
      phase: 'Closing',
      wasOpen,
      nativeClosed,
      releasing: true,
    }

    let firstError: unknown
    try {
      if (record.closingSubscription) {
        try {
          record.closingSubscription()
          record.closingSubscription = undefined
        }
        catch (error) {
          firstError ??= error
        }
      }
      if (record.destroyingSubscription) {
        try {
          record.destroyingSubscription()
          record.destroyingSubscription = undefined
        }
        catch (error) {
          firstError ??= error
        }
      }

      if (
        !record.closingSubscription &&
        !record.destroyingSubscription
      ) {
        record.state = { phase: 'Released' }
        appWindows.delete(record)
        record.owner.appWindows.delete(record)
        if (wasOpen && !record.suppressOnClosed) {
          try {
            record.onClosed?.()
          }
          catch (error) {
            firstError ??= error
          }
        }
      }
    }
    finally {
      if (record.state.phase === 'Closing') {
        record.state = {
          ...record.state,
          releasing: false,
        }
      }
    }

    if (firstError !== undefined) {
      throw firstError
    }
  }

  const requestXamlWindowClose = (
    record: XamlWindowRecord<Window, AppWindow>,
  ) => {
    if (record.state.phase === 'Released') {
      return
    }
    if (isSecondaryNativeClosed(record.state)) {
      releaseXamlWindow(record)
      return
    }
    if (record.closeInProgress) {
      return
    }
    record.closeInProgress = true
    try {
      record.window.close()
    }
    finally {
      record.closeInProgress = false
    }
  }

  const markNativeClosed = (
    record:
      | XamlWindowRecord<Window, AppWindow>
      | AppWindowRecord<Window, AppWindow>,
  ) => {
    switch (record.state.phase) {
      case 'Creating':
        record.state = {
          ...record.state,
          nativeClosed: true,
        }
        return
      case 'Open':
        record.state = {
          phase: 'Closing',
          wasOpen: true,
          nativeClosed: true,
          releasing: false,
        }
        return
      case 'Closing':
        record.state = {
          ...record.state,
          nativeClosed: true,
        }
        return
      case 'Released':
        return
    }
  }

  const forceCloseXamlWindow = (
    record: XamlWindowRecord<Window, AppWindow>,
    finalizeDestroyed = false,
  ) => {
    if (record.state.phase === 'Released') {
      return
    }

    let firstError: unknown
    let destroySucceeded = false
    record.forcingClose = true
    try {
      if (!isSecondaryNativeClosed(record.state)) {
        try {
          requestXamlWindowClose(record)
        }
        catch (error) {
          firstError ??= error
        }
      }

      if (
        !isSecondaryNativeClosed(record.state) &&
        !record.renderDisposed
      ) {
        try {
          disposeXamlRender(record)
        }
        catch (error) {
          firstError ??= error
        }
      }

      if (
        !isSecondaryNativeClosed(record.state) &&
        record.renderDisposed
      ) {
        try {
          record.appWindow.destroy()
          destroySucceeded = true
        }
        catch (error) {
          firstError ??= error
        }
      }

      if (
        finalizeDestroyed &&
        destroySucceeded &&
        !isSecondaryNativeClosed(record.state)
      ) {
        markNativeClosed(record)
      }
      if (!isSecondaryNativeClosed(record.state)) {
        firstError ??= new Error(
          `Secondary XAML Window '${record.title}' did not close during teardown.`,
        )
      }
      else if (!isSecondaryReleased(record)) {
        try {
          releaseXamlWindow(record)
        }
        catch (error) {
          firstError ??= error
        }
      }
    }
    finally {
      record.forcingClose = false
    }

    if (firstError !== undefined) {
      throw firstError
    }
  }

  const forceCloseAppWindow = (
    record: AppWindowRecord<Window, AppWindow>,
    finalizeDestroyed = false,
  ) => {
    if (record.state.phase === 'Released') {
      return
    }

    let firstError: unknown
    let destroySucceeded = false
    record.forcingClose = true
    try {
      if (!isSecondaryNativeClosed(record.state)) {
        try {
          record.appWindow.destroy()
          destroySucceeded = true
        }
        catch (error) {
          firstError ??= error
        }
      }
      if (
        finalizeDestroyed &&
        destroySucceeded &&
        !isSecondaryNativeClosed(record.state)
      ) {
        markNativeClosed(record)
      }
      if (
        isSecondaryNativeClosed(record.state) &&
        !isSecondaryReleased(record)
      ) {
        try {
          releaseAppWindow(record)
        }
        catch (error) {
          firstError ??= error
        }
      }
      if (!isSecondaryNativeClosed(record.state)) {
        firstError ??= new Error(
          `Secondary AppWindow '${record.appWindow.title}' did not close during teardown.`,
        )
      }
    }
    finally {
      record.forcingClose = false
    }

    if (firstError !== undefined) {
      throw firstError
    }
  }

  const closeScopes = (
    ownedScopes: readonly ScopeState<Window, AppWindow>[],
  ) => {
    const ownedXamlWindows = ownedScopes.flatMap(
      (scope) => [...scope.xamlWindows],
    )
    const ownedAppWindows = ownedScopes.flatMap(
      (scope) => [...scope.appWindows],
    )
    for (const record of ownedXamlWindows) {
      record.suppressOnClosed = true
    }
    for (const record of ownedAppWindows) {
      record.suppressOnClosed = true
    }

    let firstError: unknown
    for (const record of ownedXamlWindows) {
      try {
        forceCloseXamlWindow(record)
      }
      catch (error) {
        firstError ??= error
      }
    }
    for (const record of ownedAppWindows) {
      try {
        forceCloseAppWindow(record)
      }
      catch (error) {
        firstError ??= error
      }
    }
    for (const record of ownedXamlWindows) {
      if (record.state.phase !== 'Released') {
        record.suppressOnClosed = false
      }
    }
    for (const record of ownedAppWindows) {
      if (record.state.phase !== 'Released') {
        record.suppressOnClosed = false
      }
    }
    if (firstError !== undefined) {
      throw firstError
    }
  }

  const closeScope = (
    scope: ScopeState<Window, AppWindow>,
  ) => closeScopes([scope])

  const createScope = (): SecondaryWindowScope<
    Window,
    AppWindow
  > => {
    ensureManagerActive()
    const state: ScopeState<Window, AppWindow> = {
      xamlWindows: new Set(),
      appWindows: new Set(),
      disposed: false,
    }
    scopes.add(state)

    const scope: SecondaryWindowScope<Window, AppWindow> = {
      get xamlWindowCount() {
        return state.xamlWindows.size
      },
      get appWindowCount() {
        return state.appWindows.size
      },
      get disposed() {
        return state.disposed
      },
      openXamlWindow(windowOptions) {
        ensureScopeActive(state)
        const window = options.createWindow()
        const record: XamlWindowRecord<Window, AppWindow> = {
          owner: state,
          title: windowOptions.title,
          window,
          appWindow: window.appWindow,
          onClosing: windowOptions.onClosing,
          onClosed: windowOptions.onClosed,
          cleanups: [],
          renderHandle: undefined,
          closingSubscription: undefined,
          destroyingSubscription: undefined,
          closedSubscription: undefined,
          state: {
            phase: 'Creating',
            nativeClosed: false,
            releasePending: false,
          },
          closeInProgress: false,
          closingEventActive: false,
          forcingClose: false,
          renderDisposed: true,
          suppressOnClosed: false,
        }
        xamlWindows.add(record)
        state.xamlWindows.add(record)

        try {
          record.closedSubscription = window.onClosed(() => {
            markNativeClosed(record)
            releaseXamlWindow(record)
          })
          window.title = windowOptions.title
          const managerCleanup =
            options.configureWindow?.(window)
          if (managerCleanup) {
            record.cleanups.push(managerCleanup)
          }
          const windowCleanup =
            windowOptions.configure?.(window)
          if (windowCleanup) {
            record.cleanups.push(windowCleanup)
          }
          if (
            isSecondaryNativeClosed(record.state) ||
            isSecondaryReleased(record)
          ) {
            throw new Error(
              `Secondary XAML Window '${record.title}' closed during configuration.`,
            )
          }
          const WindowContent = () =>
            windowOptions.content(window)
          record.renderHandle = options.renderer.render(
            createVNode(WindowContent, {}),
            window,
          )
          record.renderDisposed = false
          if (
            isSecondaryNativeClosed(record.state) ||
            isSecondaryReleased(record)
          ) {
            throw new Error(
              `Secondary XAML Window '${record.title}' closed during creation.`,
            )
          }
          record.destroyingSubscription =
            record.appWindow.onDestroying(() => {
              disposeXamlRender(record)
            })
          record.closingSubscription =
            record.appWindow.onClosing((_sender, args) => {
              if (record.closingEventActive) {
                args.cancel = true
                return
              }
              record.closingEventActive = true
              try {
                const incomingCancel = args.cancel
                let callbackError: unknown
                if (record.state.phase === 'Open') {
                  try {
                    record.onClosing?.(record.window, args)
                  }
                  catch (error) {
                    callbackError = error
                  }
                }
                if (record.forcingClose) {
                  args.cancel = false
                }
                else if (incomingCancel) {
                  args.cancel = true
                }
                if (callbackError !== undefined) {
                  throw callbackError
                }
              }
              finally {
                record.closingEventActive = false
              }
            })
          window.activate()
          if (
            record.state.phase !== 'Creating' ||
            record.state.nativeClosed ||
            record.state.releasePending
          ) {
            throw new Error(
              `Secondary XAML Window '${record.title}' closed during activation.`,
            )
          }
          record.state = { phase: 'Open' }
        }
        catch (error) {
          if (record.state.phase === 'Creating') {
            record.state = {
              phase: 'Closing',
              wasOpen: false,
              nativeClosed: record.state.nativeClosed,
              releasing: false,
            }
          }
          record.suppressOnClosed = true
          let cleanupError: unknown
          try {
            forceCloseXamlWindow(record, true)
          }
          catch (failure) {
            cleanupError = failure
          }
          finally {
            if (record.state.phase !== 'Released') {
              record.suppressOnClosed = false
            }
          }
          aggregateFailure(
            error,
            cleanupError,
            `Secondary XAML Window '${windowOptions.title}' creation and cleanup failed.`,
          )
        }

        return {
          window,
          appWindow: window.appWindow,
          get closed() {
            return isSecondaryNativeClosed(record.state)
          },
          close() {
            requestXamlWindowClose(record)
          },
        }
      },
      openAppWindow(windowOptions) {
        ensureScopeActive(state)
        const appWindow = windowOptions.create()
        const record: AppWindowRecord<Window, AppWindow> = {
          owner: state,
          appWindow,
          onClosing: windowOptions.onClosing,
          onClosed: windowOptions.onClosed,
          closingSubscription: undefined,
          destroyingSubscription: undefined,
          state: {
            phase: 'Creating',
            nativeClosed: false,
            releasePending: false,
          },
          forcingClose: false,
          suppressOnClosed: false,
        }
        appWindows.add(record)
        state.appWindows.add(record)

        try {
          record.destroyingSubscription =
            appWindow.onDestroying(() => {
              markNativeClosed(record)
              releaseAppWindow(record)
            })
          record.closingSubscription =
            appWindow.onClosing((_sender, args) => {
              const incomingCancel = args.cancel
              let callbackError: unknown
              if (record.state.phase === 'Open') {
                try {
                  record.onClosing?.(record.appWindow, args)
                }
                catch (error) {
                  callbackError = error
                }
              }
              if (record.forcingClose) {
                args.cancel = false
              }
              else if (incomingCancel) {
                args.cancel = true
              }
              if (callbackError !== undefined) {
                throw callbackError
              }
            })
          appWindow.title = windowOptions.title
          appWindow.resizeClient({
            width: windowOptions.width,
            height: windowOptions.height,
          })
          appWindow.show()
          if (
            record.state.phase !== 'Creating' ||
            record.state.nativeClosed ||
            record.state.releasePending
          ) {
            throw new Error(
              `Secondary AppWindow '${windowOptions.title}' closed during creation.`,
            )
          }
          record.state = { phase: 'Open' }
        }
        catch (error) {
          if (record.state.phase === 'Creating') {
            record.state = {
              phase: 'Closing',
              wasOpen: false,
              nativeClosed: record.state.nativeClosed,
              releasing: false,
            }
          }
          record.suppressOnClosed = true
          let cleanupError: unknown
          try {
            forceCloseAppWindow(record, true)
          }
          catch (failure) {
            cleanupError = failure
          }
          finally {
            if (record.state.phase !== 'Released') {
              record.suppressOnClosed = false
            }
          }
          aggregateFailure(
            error,
            cleanupError,
            `Secondary AppWindow '${windowOptions.title}' creation and cleanup failed.`,
          )
        }

        return {
          appWindow,
          get closed() {
            return isSecondaryNativeClosed(record.state)
          },
          close() {
            if (record.state.phase === 'Released') {
              return
            }
            if (isSecondaryNativeClosed(record.state)) {
              releaseAppWindow(record)
              return
            }
            record.appWindow.destroy()
          },
        }
      },
      closeAll() {
        closeScope(state)
      },
      dispose() {
        if (state.disposed) {
          return
        }
        closeScope(state)
        if (
          state.xamlWindows.size > 0 ||
          state.appWindows.size > 0
        ) {
          throw new Error(
            'Secondary window scope retained windows after teardown.',
          )
        }
        state.disposed = true
        scopes.delete(state)
      },
    }
    return scope
  }

  const manager: SecondaryWindowManager<Window, AppWindow> = {
    get xamlWindowCount() {
      return xamlWindows.size
    },
    get appWindowCount() {
      return appWindows.size
    },
    get disposed() {
      return disposed
    },
    createScope,
    closeAll() {
      closeScopes([...scopes])
    },
    disposeAsync(enqueue) {
      type Handler = {
        readonly onFulfilled: () => void
        readonly onRejected: (error: unknown) => void
      }
      const handlers: Handler[] = []
      let state: 'pending' | 'fulfilled' | 'rejected' =
        'pending'
      let failure: unknown
      const settle = (
        next: 'fulfilled' | 'rejected',
        error?: unknown,
      ) => {
        if (state !== 'pending') {
          return
        }
        state = next
        failure = error
        for (const handler of handlers.splice(0)) {
          if (next === 'fulfilled') {
            handler.onFulfilled()
          }
          else {
            handler.onRejected(error)
          }
        }
      }
      const operation: SecondaryWindowAsyncDisposal = {
        then(onFulfilled, onRejected) {
          if (state === 'fulfilled') {
            onFulfilled()
            return
          }
          if (state === 'rejected') {
            onRejected(failure)
            return
          }
          handlers.push({ onFulfilled, onRejected })
        },
      }

      if (disposed) {
        settle('fulfilled')
        return operation
      }

      const disposeManager = () => {
        try {
          manager.dispose()
          settle('fulfilled')
        }
        catch (error) {
          settle('rejected', error)
        }
      }
      try {
        if (!enqueue(disposeManager)) {
          settle('rejected', new Error(
            'Secondary window teardown could not be queued.',
          ))
        }
      }
      catch (error) {
        settle('rejected', error)
      }
      return operation
    },
    dispose() {
      if (disposed) {
        return
      }

      let firstError: unknown
      try {
        closeScopes([...scopes])
      }
      catch (error) {
        firstError = error
      }
      if (
        firstError === undefined &&
        (xamlWindows.size > 0 || appWindows.size > 0)
      ) {
        firstError = new Error(
          'Secondary window manager retained windows after teardown.',
        )
      }
      if (firstError !== undefined) {
        throw firstError
      }

      for (const scope of scopes) {
        scope.disposed = true
      }
      scopes.clear()
      disposed = true
    },
  }

  return manager
}

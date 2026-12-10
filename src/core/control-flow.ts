import {
  computed,
  isSignal,
  readSignal,
  type MaybeSignal,
  type ReadonlySignal,
} from './reactive'
import {
  Fragment,
  createErrorBoundaryNode,
  createListNode,
  createMatchNode,
  createPortalNode,
  createSwitchNode,
  isMatchNode,
  isVNode,
  type BoundaryErrorContext,
  type Child,
  type Key,
  type ListNode,
  type SwitchBranch,
} from './vnode'

export interface ShowNonKeyedProps<Value> {
  readonly when: MaybeSignal<Value>
  readonly keyed?: false
  readonly children:
    | Child
    | ((value: ReadonlySignal<NonNullable<Value>>) => Child)
  readonly fallback?: Child
}

export interface ShowKeyedProps<Value> {
  readonly when: MaybeSignal<Value>
  readonly keyed: true
  readonly children:
    | Child
    | ((value: NonNullable<Value>) => Child)
  readonly fallback?: Child
}

export interface ShowStaticProps<Value> {
  readonly when: MaybeSignal<Value>
  readonly keyed?: boolean
  readonly children: Child
  readonly fallback?: Child
}

export type ShowProps<Value> =
  | ShowKeyedProps<Value>
  | ShowNonKeyedProps<Value>
  | ShowStaticProps<Value>

export interface MatchNonKeyedProps<Value> {
  readonly when: MaybeSignal<Value>
  readonly keyed?: false
  readonly children:
    | Child
    | ((value: ReadonlySignal<NonNullable<Value>>) => Child)
}

export interface MatchKeyedProps<Value> {
  readonly when: MaybeSignal<Value>
  readonly keyed: true
  readonly children:
    | Child
    | ((value: NonNullable<Value>) => Child)
}

export interface MatchStaticProps<Value> {
  readonly when: MaybeSignal<Value>
  readonly keyed?: boolean
  readonly children: Child
}

export type MatchProps<Value> =
  | MatchKeyedProps<Value>
  | MatchNonKeyedProps<Value>
  | MatchStaticProps<Value>

export interface SwitchProps {
  readonly fallback?: Child
  readonly children?: Child
}

export interface ForProps<Item> {
  readonly each: MaybeSignal<readonly Item[]>
  readonly children: (
    item: ReadonlySignal<Item>,
    index: ReadonlySignal<number>,
  ) => Child
  readonly key?: (item: Item, index: number) => Key
  readonly fallback?: Child
}

export interface IndexProps<Item> {
  readonly each: MaybeSignal<readonly Item[]>
  readonly children: (
    item: ReadonlySignal<Item>,
    index: number,
  ) => Child
  readonly fallback?: Child
}

export interface ErrorBoundaryProps {
  readonly children?: Child
  readonly fallback:
    | Child
    | ((error: unknown, context: BoundaryErrorContext) => Child)
  readonly reset?: MaybeSignal<unknown>
}

export interface PortalProps {
  readonly mount: MaybeSignal<object | null | undefined>
  readonly children?: Child
}

export interface VirtualForProps<Item> extends ForProps<Item> {
  readonly start: MaybeSignal<number>
  readonly count: MaybeSignal<number>
  readonly itemSize: number
  readonly overscan?: number
  readonly renderSpacer: (
    size: ReadonlySignal<number>,
    position: 'before' | 'after',
  ) => Child
}

function normalizeRenderChildren<Fn extends Function>(
  value: Child | Fn | readonly (Child | Fn)[],
): Child | Fn {
  if (
    Array.isArray(value) &&
    value.length === 1 &&
    typeof value[0] === 'function'
  ) {
    return value[0] as Fn
  }
  return value as Child | Fn
}

function defaultForKey<Item>(item: Item, index: number): Key {
  if (
    (typeof item === 'object' && item !== null) ||
    typeof item === 'symbol'
  ) {
    return item as Key
  }
  return `${String(item)}:${index}`
}

function createSwitchBranch<Value>(
  props: MatchProps<Value> | ShowProps<Value>,
): SwitchBranch {
  const children = normalizeRenderChildren(
    props.children as
      | MatchProps<Value>['children']
      | readonly MatchProps<Value>['children'][],
  ) as SwitchBranch['children']
  return {
    readWhen: () => readSignal(props.when),
    keyed: props.keyed === true,
    children,
  }
}

function collectSwitchBranches(
  child: Child,
  branches: SwitchBranch[],
): void {
  if (child == null || typeof child === 'boolean') {
    return
  }
  if (Array.isArray(child)) {
    for (const entry of child) {
      collectSwitchBranches(entry, branches)
    }
    return
  }
  if (isMatchNode(child)) {
    branches.push(child.branch)
    return
  }
  if (isVNode(child)) {
    if (child.type === Fragment) {
      collectSwitchBranches(child.props.children, branches)
      return
    }
    if (child.type === Match) {
      branches.push(
        createSwitchBranch(
          child.props as unknown as MatchProps<unknown>,
        ),
      )
      return
    }
  }
  throw new TypeError(
    'Switch children must be Match elements.',
  )
}

export function Show<Value>(props: ShowKeyedProps<Value>): Child
export function Show<Value>(props: ShowNonKeyedProps<Value>): Child
export function Show<Value>(props: ShowStaticProps<Value>): Child
export function Show<Value>(props: ShowProps<Value>): Child {
  return createSwitchNode(
    [createSwitchBranch(props)],
    props.fallback,
  )
}

export function Match<Value>(props: MatchKeyedProps<Value>): Child
export function Match<Value>(props: MatchNonKeyedProps<Value>): Child
export function Match<Value>(props: MatchStaticProps<Value>): Child
export function Match<Value>(props: MatchProps<Value>): Child {
  return createMatchNode(createSwitchBranch(props))
}

export function Switch(props: SwitchProps): Child {
  const branches: SwitchBranch[] = []
  collectSwitchBranches(props.children, branches)
  return createSwitchNode(branches, props.fallback)
}

export function For<Item>(props: ForProps<Item>): ListNode<Item> {
  const renderItem = normalizeRenderChildren(
    props.children as
      | ForProps<Item>['children']
      | readonly ForProps<Item>['children'][],
  )

  if (typeof renderItem !== 'function') {
    throw new TypeError('For expects a function as its child.')
  }

  return createListNode(
    () => {
      const value = isSignal<readonly Item[]>(props.each)
        ? props.each.value
        : props.each
      return value
    },
    renderItem,
    props.key ?? defaultForKey,
    props.fallback,
  )
}

export function Index<Item>(props: IndexProps<Item>): ListNode<Item> {
  const renderItem = normalizeRenderChildren(
    props.children as
      | IndexProps<Item>['children']
      | readonly IndexProps<Item>['children'][],
  )

  if (typeof renderItem !== 'function') {
    throw new TypeError('Index expects a function as its child.')
  }

  return createListNode(
    () => {
      const value = isSignal<readonly Item[]>(props.each)
        ? props.each.value
        : props.each
      return value
    },
    (item, index) => renderItem(item, index.peek()),
    (_item, index) => index,
    props.fallback,
  )
}

export function ErrorBoundary(
  props: ErrorBoundaryProps,
): Child {
  let fallback: (
    error: unknown,
    context: BoundaryErrorContext,
  ) => Child
  if (typeof props.fallback === 'function') {
    fallback = props.fallback
  } else {
    const fallbackChild = props.fallback
    fallback = () => fallbackChild
  }

  return createErrorBoundaryNode(
    props.children,
    fallback,
    props.reset === undefined
      ? undefined
      : () => readSignal(props.reset),
  )
}

export function Portal(props: PortalProps): Child {
  return createPortalNode(
    props.children,
    () => readSignal(props.mount),
  )
}

export function VirtualFor<Item>(
  props: VirtualForProps<Item>,
): Child {
  const renderItem = normalizeRenderChildren(
    props.children as
      | VirtualForProps<Item>['children']
      | readonly VirtualForProps<Item>['children'][],
  )

  if (typeof renderItem !== 'function') {
    throw new TypeError('VirtualFor expects a function as its child.')
  }
  if (!Number.isFinite(props.itemSize) || props.itemSize <= 0) {
    throw new RangeError('VirtualFor itemSize must be a positive number.')
  }

  const overscan = Math.max(0, Math.trunc(props.overscan ?? 2))

  interface VirtualWindow {
    readonly items: readonly Item[]
    readonly start: number
    readonly end: number
    readonly beforeSize: number
    readonly afterSize: number
  }

  let previousWindow: VirtualWindow | undefined
  const windowState = computed<VirtualWindow>(() => {
    const items = readSignal(props.each)
    const requestedStart = Math.max(
      0,
      Math.trunc(readSignal(props.start)),
    )
    const requestedCount = Math.max(
      0,
      Math.trunc(readSignal(props.count)),
    )
    const start = Math.min(
      items.length,
      Math.max(0, requestedStart - overscan),
    )
    const end = Math.max(
      start,
      Math.min(
        items.length,
        requestedStart + requestedCount + overscan,
      ),
    )
    if (
      previousWindow &&
      Object.is(previousWindow.items, items) &&
      previousWindow.start === start &&
      previousWindow.end === end
    ) {
      return previousWindow
    }
    previousWindow = {
      items,
      start,
      end,
      beforeSize: start * props.itemSize,
      afterSize: (items.length - end) * props.itemSize,
    }
    return previousWindow
  })

  const beforeSize = computed(() => windowState.value.beforeSize)
  const afterSize = computed(() => windowState.value.afterSize)
  const hasBeforeSpacer = computed(() => beforeSize.value > 0)
  const hasAfterSpacer = computed(() => afterSize.value > 0)

  const list = createListNode(
    () => {
      const window = windowState.value
      return window.items.slice(window.start, window.end)
    },
    renderItem,
    props.key ?? defaultForKey,
    props.fallback,
    (_item, visibleIndex) => windowState.peek().start + visibleIndex,
  )

  return [
    Show({
      when: hasBeforeSpacer,
      children: () => props.renderSpacer(beforeSize, 'before'),
    }),
    list,
    Show({
      when: hasAfterSpacer,
      children: () => props.renderSpacer(afterSize, 'after'),
    }),
  ]
}

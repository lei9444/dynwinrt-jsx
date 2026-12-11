import {
  native,
  type NativeComponentProps,
  type NativeConstructor,
  type RefObject,
} from '../renderer/native'
import { adapter } from '../renderer/adapters'
import {
  type MaybeSignal,
} from '../core/reactive'
import type { NativeCollection } from '../renderer/renderer'
import type { Child, Component } from '../core/vnode'
import { createControlledAdapter } from './control-descriptors'
import type { Focusable } from './focus'
import {
  coerceSelectedIndex,
  createSelectedIndexAdapter,
  type SelectorInstance,
} from './selector'

export interface ListViewInstance
  extends Focusable, SelectorInstance {
  readonly items: NativeCollection
  header: unknown
  footer: unknown
  selectedIndex: number
  selectedItem: unknown
  scrollIntoView(item: unknown, alignment?: number): void
  onSelectionChanged(callback: (...args: unknown[]) => void): () => void
}

export interface ListViewControlBindings<
  Instance extends ListViewInstance,
> {
  readonly ListView: NativeConstructor<Instance>
  readonly selectedIndexProperty?: unknown
}

interface ListViewAdapterProps<
  Instance extends ListViewInstance,
> {
  header?: Child
  footer?: Child
  selectedIndex?: MaybeSignal<number>
  onSelectedIndexChange?: (
    index: number,
    sender: Instance,
  ) => void
}

export interface ListViewSelectionProps<
  Instance extends ListViewInstance,
> {
  onSelectedIndexChange?: (index: number, sender: Instance) => void
}

export type ListViewProps<Instance extends ListViewInstance> =
  & NativeComponentProps<
      Instance,
      Pick<
        ListViewAdapterProps<Instance>,
        'header' | 'footer' | 'onSelectedIndexChange'
      >
    >
  & ListViewSelectionProps<Instance>

const maxPendingSelections = 8

export function createListViewControl<Instance extends ListViewInstance>(
  bindings: ListViewControlBindings<Instance>,
): Component<ListViewProps<Instance>> {
  const selectedIndexAdapter =
    bindings.selectedIndexProperty !== undefined
      ? createSelectedIndexAdapter<Instance>({
          property: bindings.selectedIndexProperty,
          label: 'ListView',
          maxPendingWrites: maxPendingSelections,
        })
      : createControlledAdapter({
          property: 'selectedIndex',
          changeProperty: 'onSelectedIndexChange',
          events: ['onSelectionChanged'],
          phase: 'afterChildren',
          coerce: (value) => coerceSelectedIndex(value, 'ListView'),
          maxPendingWrites: maxPendingSelections,
        })

  const RawListView = native<
    Instance,
    ListViewAdapterProps<Instance>
  >(
    bindings.ListView,
    {
      displayName: 'ListView',
      adapters: {
        header: adapter.slot<ListViewInstance>('header'),
        footer: adapter.slot<ListViewInstance>('footer'),
        selectedIndex: selectedIndexAdapter,
      },
      children: adapter.collectionSlot<ListViewInstance>('items'),
    },
  )

  return function ListView(props: ListViewProps<Instance>): Child {
    return RawListView(props as NativeComponentProps<
      Instance,
      ListViewAdapterProps<Instance>
    >)
  }
}

export interface ListViewScrollTarget<Instance extends ListViewInstance>
  extends RefObject<Instance> {
  scrollIntoView(item: unknown, alignment?: number): void
}

export function createListViewScrollTarget<
  Instance extends ListViewInstance,
>(): ListViewScrollTarget<Instance> {
  let current: Instance | null = null
  return {
    get current() {
      return current
    },
    set current(value) {
      current = value
    },
    scrollIntoView(item, alignment) {
      current?.scrollIntoView(item, alignment)
    },
  }
}

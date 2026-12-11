import type {
  RouteDefinition,
  Router,
  RouterTarget,
} from '../core/router'
import {
  createNavigationHost,
  createNavigationItemRecord,
  type NavigationHost,
  type NavigationItemBindings,
  type NavigationItemOptions,
} from './navigation'
import type { Child } from '../core/vnode'
import type { NativeCollection } from '../renderer/renderer'
import {
  createProjectedValueOwner,
  getProjectedScopeRuntime,
  type ProjectedReleaseCallback,
  type ProjectedValueOwner,
} from '../renderer/projected-owner'

export interface RouterNavigationHostOptions {
  readonly enqueue: (callback: () => void) => boolean
  readonly selectRoute: (routeId: string) => void
  readonly describeRoute?: (routeId: string) => string
  readonly targetForRoute?: (
    routeId: string,
  ) => RouterTarget
}

export function createRouterNavigationHost<
  State = unknown,
  Handle = unknown,
>(
  router: Router<State, Handle>,
  options: RouterNavigationHostOptions,
): NavigationHost<string> {
  if (
    typeof options !== 'object' ||
    options === null ||
    typeof options.enqueue !== 'function' ||
    typeof options.selectRoute !== 'function'
  ) {
    throw new TypeError(
      'createRouterNavigationHost() requires enqueue and selectRoute callbacks.',
    )
  }
  return createNavigationHost({
    route: router.navigationRouteId,
    navigate(routeId) {
      router.navigate(
        options.targetForRoute?.(routeId) ??
          { routeId },
        {
        trigger: 'native',
        },
      )
    },
    enqueue: options.enqueue,
    selectRoute: options.selectRoute,
    describeRoute: options.describeRoute,
  })
}

interface RouterNavigationItemInstance {
  readonly menuItems?: NativeCollection | null
  name: string
  content: unknown
  icon: unknown
  selectsOnInvoked: boolean
  isExpanded?: boolean
}

interface RouterNavigationTextInstance {
  text: string
}

export interface RouterNavigationViewInstance {
  selectedItem: unknown
  readonly settingsItem?: unknown
  isPaneOpen?: boolean
}

export interface RouterNavigationSelectionChangedEvent {
  readonly isSettingsSelected: boolean
  readonly selectedItemContainer: {
    readonly name: string
  } | null
}

export interface RouterNavigationViewItemDefinition<
  RouteId extends string = string,
  Icon = unknown,
> extends Omit<
  NavigationItemOptions<Icon>,
  'name' | 'selectsOnInvoked'
> {
  readonly name?: string
  readonly routeId?: RouteId
  readonly selectable?: boolean
  readonly order?: number
  readonly createIcon?: () => Icon
  readonly children?: readonly RouterNavigationViewItemDefinition<
    RouteId,
    Icon
  >[]
}

export interface RouterNavigationViewGroupMetadata<
  Icon = unknown,
> extends Omit<
  NavigationItemOptions<Icon>,
  'name' | 'selectsOnInvoked' | 'icon'
> {
  readonly id: string
  readonly order?: number
  readonly placement?: 'menu' | 'footer'
  readonly createIcon?: () => Icon
}

export interface RouterNavigationViewRouteMetadata<
  Icon = unknown,
> extends Omit<
  NavigationItemOptions<Icon>,
  'name' | 'selectsOnInvoked' | 'icon'
> {
  readonly order?: number
  readonly placement?: 'menu' | 'footer'
  readonly selectable?: boolean
  readonly createIcon?: () => Icon
  readonly group?: RouterNavigationViewGroupMetadata<Icon>
}

export interface RouterNavigationViewRouteHandle<
  Icon = unknown,
> {
  readonly navigation?:
    RouterNavigationViewRouteMetadata<Icon>
}

export interface RouterNavigationViewShellOptions<
  RouteId extends string,
  State,
  Handle,
  Item extends RouterNavigationItemInstance,
  Text extends RouterNavigationTextInstance,
  ReleaseResult = void,
  ReleaseValue = object | null | undefined,
> {
  readonly router: Router<State, Handle>
  readonly bindings: NavigationItemBindings<Item, Text>
  readonly routes?: readonly RouteDefinition<
    State,
    Handle
  >[]
  readonly getRouteNavigation?: (
    route: RouteDefinition<State, Handle>,
  ) => RouterNavigationViewRouteMetadata<
    Item['icon']
  > | null
  readonly items?: readonly RouterNavigationViewItemDefinition<
    RouteId,
    Item['icon']
  >[]
  readonly footerItems?: readonly RouterNavigationViewItemDefinition<
    RouteId,
    Item['icon']
  >[]
  readonly settingsRouteId?: RouteId
  readonly preservePaneOpenOnSelection?: boolean
  readonly enqueue: (callback: () => void) => boolean
  readonly releaseProjected?: Extract<
    ReleaseResult,
    PromiseLike<unknown>
  > extends never
    ? ProjectedReleaseCallback<ReleaseValue, ReleaseResult>
    : never
  readonly createProjectedOwner?: <
    Value extends object,
  >(
    value: Value,
  ) => ProjectedValueOwner<Value>
  readonly targetForRoute?: (
    routeId: string,
  ) => RouterTarget
  readonly describeRoute?: (routeId: string) => string
}

export interface RouterNavigationViewShell<
  RouteId extends string,
  Item,
> {
  readonly menuItems: readonly Item[]
  readonly footerMenuItems: readonly Item[]
  readonly host: NavigationHost<string>
  readonly navigation: RouterNavigationViewInstance | null
  readonly disposed: boolean
  ref(value: RouterNavigationViewInstance | null): void
  onSelectionChanged(
    sender: RouterNavigationViewInstance,
    event: RouterNavigationSelectionChangedEvent,
  ): void
  itemForRoute(routeId: RouteId): Item | null
  render(renderRoute: (routeId: string) => Child): Child
  dispose(): void
}

export function createRouterNavigationViewShell<
  RouteId extends string,
  State = unknown,
  Handle = unknown,
  Item extends RouterNavigationItemInstance =
    RouterNavigationItemInstance,
  Text extends RouterNavigationTextInstance =
    RouterNavigationTextInstance,
  ReleaseResult = void,
  ReleaseValue = object,
>(
  options: RouterNavigationViewShellOptions<
    RouteId,
    State,
    Handle,
    Item,
    Text,
    ReleaseResult,
    ReleaseValue
  >,
): RouterNavigationViewShell<RouteId, Item> {
  const resolvedReleaseProjected =
    typeof options?.releaseProjected === 'function'
      ? options.releaseProjected
      : getProjectedScopeRuntime()?.releaseProjected

  if (
    typeof options !== 'object' ||
    options === null ||
    typeof options.enqueue !== 'function' ||
    (
      typeof resolvedReleaseProjected !== 'function' &&
      typeof options.createProjectedOwner !== 'function'
    ) ||
    (
      options.items !== undefined &&
      !Array.isArray(options.items)
    ) ||
    (
      options.routes !== undefined &&
      !Array.isArray(options.routes)
    ) ||
    (
      options.items === undefined &&
      options.routes === undefined
    ) ||
    (
      options.footerItems !== undefined &&
      !Array.isArray(options.footerItems)
    )
  ) {
    throw new TypeError(
      'createRouterNavigationViewShell() requires router, bindings, routes or items, projected ownership, and enqueue options.',
    )
  }

  const routeItems = new Map<string, Item>()
  const itemRoutes = new Map<object, string>()
  const nameRoutes = new Map<string, string>()
  const parentItems = new Map<Item, Item>()
  const names = new Set<string>()
  const projectedOwners: ProjectedValueOwner<object>[] = []
  const ownProjected = <Value extends object>(
    value: Value,
  ): ProjectedValueOwner<Value> => {
    if (options.createProjectedOwner) {
      return options.createProjectedOwner(value)
    }
    return createProjectedValueOwner(
      value,
      resolvedReleaseProjected as unknown as (
        value: Value,
      ) => unknown,
    )
  }
  const disposeProjectedOwners = (): unknown => {
    let firstError: unknown
    for (
      let index = projectedOwners.length - 1;
      index >= 0;
      index -= 1
    ) {
      try {
        projectedOwners[index]!.dispose()
      }
      catch (error) {
        firstError ??= error
      }
    }
    return firstError
  }
  const routeNavigation = (
    route: RouteDefinition<State, Handle>,
  ): RouterNavigationViewRouteMetadata<
    Item['icon']
  > | null => {
    if (options.getRouteNavigation) {
      return options.getRouteNavigation(route)
    }
    if (
      typeof route.handle !== 'object' ||
      route.handle === null ||
      !('navigation' in route.handle)
    ) {
      return null
    }
    const navigation = (
      route.handle as RouterNavigationViewRouteHandle<
        Item['icon']
      >
    ).navigation
    return navigation ?? null
  }
  const sortDefinitions = (
    definitions: readonly RouterNavigationViewItemDefinition<
      RouteId,
      Item['icon']
    >[],
  ) => [...definitions].sort(
    (left, right) =>
      (left.order ?? 0) - (right.order ?? 0),
  )
  const routeMenuDefinitions: RouterNavigationViewItemDefinition<
    RouteId,
    Item['icon']
  >[] = []
  const routeFooterDefinitions: RouterNavigationViewItemDefinition<
    RouteId,
    Item['icon']
  >[] = []
  const groups = new Map<string, {
    readonly metadata:
      RouterNavigationViewGroupMetadata<Item['icon']>
    readonly children: RouterNavigationViewItemDefinition<
      RouteId,
      Item['icon']
    >[]
  }>()
  const routeDefinitions = (
    route: RouteDefinition<State, Handle>,
  ): RouterNavigationViewItemDefinition<
    RouteId,
    Item['icon']
  >[] => {
    const metadata = routeNavigation(route)
    const children = (
      route.children ?? []
    ).flatMap(routeDefinitions)
    if (metadata === null) {
      return children
    }
    const definition: RouterNavigationViewItemDefinition<
      RouteId,
      Item['icon']
    > = {
      routeId: route.id as RouteId,
      label: metadata.label,
      selectable: metadata.selectable,
      order: metadata.order,
      createIcon: metadata.createIcon,
      automationId: metadata.automationId,
      automationName: metadata.automationName,
      automationPositionInSet:
        metadata.automationPositionInSet,
      automationSizeOfSet:
        metadata.automationSizeOfSet,
      ...(children.length === 0
        ? {}
        : { children: sortDefinitions(children) }),
    }
    if (!metadata.group) {
      return [definition]
    }
    const existing = groups.get(metadata.group.id)
    if (
      existing &&
      existing.metadata.label !==
        metadata.group.label
    ) {
      throw new Error(
        `Router navigation group '${metadata.group.id}' has conflicting labels.`,
      )
    }
    const group = existing ?? {
      metadata: metadata.group,
      children: [],
    }
    group.children.push(definition)
    groups.set(metadata.group.id, group)
    return []
  }
  const collectRootRoute = (
    route: RouteDefinition<State, Handle>,
  ) => {
    const metadata = routeNavigation(route)
    if (metadata === null) {
      for (const child of route.children ?? []) {
        collectRootRoute(child)
      }
      return
    }
    const definitions = routeDefinitions(route)
    const target = metadata.placement === 'footer'
      ? routeFooterDefinitions
      : routeMenuDefinitions
    target.push(...definitions)
  }
  for (const route of options.routes ?? []) {
    collectRootRoute(route)
  }
  for (const group of groups.values()) {
    const definition: RouterNavigationViewItemDefinition<
      RouteId,
      Item['icon']
    > = {
      name: group.metadata.id,
      label: group.metadata.label,
      selectable: false,
      order: group.metadata.order,
      createIcon: group.metadata.createIcon,
      automationId: group.metadata.automationId,
      automationName: group.metadata.automationName,
      automationPositionInSet:
        group.metadata.automationPositionInSet,
      automationSizeOfSet:
        group.metadata.automationSizeOfSet,
      children: sortDefinitions(group.children),
    }
    const target =
      group.metadata.placement === 'footer'
        ? routeFooterDefinitions
        : routeMenuDefinitions
    target.push(definition)
  }

  const createItems = (
    definitions: readonly RouterNavigationViewItemDefinition<
      RouteId,
      Item['icon']
    >[],
    parent: Item | null,
  ): Item[] => definitions.map((definition) => {
    const name = definition.name ?? definition.routeId
    if (
      typeof name !== 'string' ||
      name.length === 0
    ) {
      throw new TypeError(
        'Router navigation items require a non-empty name or routeId.',
      )
    }
    if (names.has(name)) {
      throw new Error(
        `Duplicate router navigation item name '${name}'.`,
      )
    }
    names.add(name)
    if (
      definition.routeId !== undefined &&
      routeItems.has(definition.routeId)
    ) {
      throw new Error(
        `Duplicate router navigation route '${definition.routeId}'.`,
      )
    }

    const children = sortDefinitions(
      definition.children ?? [],
    )
    const selectable =
      definition.selectable ??
      definition.routeId !== undefined
    const icon = definition.createIcon?.() ??
      definition.icon
    if (
      definition.createIcon &&
      typeof icon === 'object' &&
      icon !== null
    ) {
      projectedOwners.push(
        ownProjected(icon),
      )
    }
    const {
      item,
      label,
    } = createNavigationItemRecord(
      options.bindings,
      {
        name,
        label: definition.label,
        icon,
        selectsOnInvoked: selectable,
        automationId: definition.automationId,
        automationName:
          definition.automationName,
        automationPositionInSet:
          definition.automationPositionInSet,
        automationSizeOfSet:
          definition.automationSizeOfSet,
      },
    )
    projectedOwners.push(
      ownProjected(label),
    )
    projectedOwners.push(
      ownProjected(item),
    )
    if (parent !== null) {
      parentItems.set(item, parent)
    }
    if (definition.routeId !== undefined) {
      routeItems.set(definition.routeId, item)
      itemRoutes.set(item, definition.routeId)
      nameRoutes.set(name, definition.routeId)
    }
    if (children.length > 0) {
      const menuItems = item.menuItems
      if (!menuItems) {
        throw new Error(
          `Router navigation item '${name}' has children but does not expose menuItems.`,
        )
      }
      for (const child of createItems(children, item)) {
        menuItems.append(child)
      }
    }
    return item
  })

  let menuItems: Item[]
  let footerMenuItems: Item[]
  try {
    menuItems = createItems(
      sortDefinitions([
        ...(options.items ?? []),
        ...routeMenuDefinitions,
      ]),
      null,
    )
    footerMenuItems = createItems(
      sortDefinitions([
        ...(options.footerItems ?? []),
        ...routeFooterDefinitions,
      ]),
      null,
    )
  }
  catch (error) {
    const releaseError = disposeProjectedOwners()
    if (releaseError !== undefined) {
      throw new AggregateError(
        [error, releaseError],
        'Router navigation item creation and cleanup failed.',
      )
    }
    throw error
  }
  let navigation: RouterNavigationViewInstance | null = null
  let disposed = false
  let disposing = false

  const itemForRoute = (routeId: RouteId): Item | null =>
    routeItems.get(routeId) ?? null

  const preservePaneOpen = (
    selectedNavigation: RouterNavigationViewInstance,
    name: string,
  ) => {
    if (
      !options.preservePaneOpenOnSelection ||
      selectedNavigation.isPaneOpen !== true
    ) {
      return
    }
    const paneQueued = options.enqueue(() => {
      if (disposed) {
        return
      }
      const finalPaneQueued = options.enqueue(() => {
        if (
          !disposed &&
          navigation === selectedNavigation
        ) {
          selectedNavigation.isPaneOpen = true
        }
      })
      if (!finalPaneQueued) {
        throw new Error(
          `Failed to reopen navigation item '${name}'.`,
        )
      }
    })
    if (!paneQueued) {
      throw new Error(
        `Failed to preserve navigation item '${name}'.`,
      )
    }
  }

  const selectRoute = (routeId: string) => {
    if (navigation === null) {
      return
    }
    const settingsItem = navigation.settingsItem
    const item =
      options.settingsRouteId === routeId
        ? (
            typeof settingsItem === 'object' &&
            settingsItem !== null
              ? settingsItem as Item
              : null
          )
        : routeItems.get(routeId) ?? null
    if (item === null) {
      return
    }
    preservePaneOpen(navigation, routeId)
    navigation.selectedItem = item
    let parent = parentItems.get(item)
    while (parent !== undefined) {
      parent.isExpanded = true
      parent = parentItems.get(parent)
    }
  }

  const host = createRouterNavigationHost(
    options.router,
    {
      enqueue: options.enqueue,
      selectRoute,
      describeRoute: options.describeRoute,
      targetForRoute: options.targetForRoute,
    },
  )

  const ensureActive = (operation: string) => {
    if (disposed || host.disposed) {
      throw new Error(
        `Cannot ${operation} on a disposed RouterNavigationViewShell.`,
      )
    }
  }

  const shell: RouterNavigationViewShell<
    RouteId,
    Item
  > = {
    menuItems,
    footerMenuItems,
    host,
    get navigation() {
      return navigation
    },
    get disposed() {
      return disposed
    },
    ref(value) {
      if (value === null) {
        navigation = null
        return
      }
      ensureActive('set the navigation ref')
      navigation = value
      host.synchronizeSelection()
    },
    onSelectionChanged(_sender, event) {
      ensureActive('handle navigation selection')
      if (event.isSettingsSelected) {
        if (options.settingsRouteId !== undefined) {
          host.requestNativeNavigation(
            options.settingsRouteId,
          )
          if (navigation !== null) {
            preservePaneOpen(
              navigation,
              options.settingsRouteId,
            )
          }
        }
        return
      }
      const selected = event.selectedItemContainer
      if (selected === null) {
        return
      }
      const routeId =
        itemRoutes.get(selected) ??
        nameRoutes.get(selected.name)
      if (routeId !== undefined) {
        host.requestNativeNavigation(routeId)
      }
      if (navigation !== null) {
        preservePaneOpen(navigation, selected.name)
      }
    },
    itemForRoute,
    render(renderRoute) {
      ensureActive('render the navigation outlet')
      return host.render(renderRoute)
    },
    dispose() {
      if (disposed || disposing) {
        return
      }
      disposing = true
      let firstError: unknown
      try {
        navigation = null
        host.dispose()
        firstError = disposeProjectedOwners()
        if (firstError === undefined) {
          disposed = true
        }
      }
      finally {
        disposing = false
      }
      if (firstError !== undefined) {
        throw firstError
      }
    },
  }
  return shell
}

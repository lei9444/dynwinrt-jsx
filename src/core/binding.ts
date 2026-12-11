import type { ReadonlySignal, Signal } from './reactive'
import { ChangeEchoSuppressor } from './change-echo'

export type BindingEquals<Value> = (
  expected: Value,
  actual: Value,
) => boolean

const maxPendingNativeWrites = 64

function valuesEqual(
  expected: unknown,
  actual: unknown,
  seen = new WeakMap<object, object>(),
): boolean {
  if (Object.is(expected, actual)) {
    return true
  }
  if (
    typeof expected !== 'object' ||
    expected === null ||
    typeof actual !== 'object' ||
    actual === null
  ) {
    return false
  }
  if (seen.get(expected) === actual) {
    return true
  }
  seen.set(expected, actual)

  if (expected instanceof Date && actual instanceof Date) {
    return expected.getTime() === actual.getTime()
  }
  if (Array.isArray(expected) && Array.isArray(actual)) {
    return (
      expected.length === actual.length &&
      expected.every((value, index) =>
        valuesEqual(value, actual[index], seen),
      )
    )
  }

  const expectedPrototype = Object.getPrototypeOf(expected)
  const actualPrototype = Object.getPrototypeOf(actual)
  if (expectedPrototype !== actualPrototype) {
    return false
  }

  if (
    expectedPrototype === Object.prototype ||
    expectedPrototype === null
  ) {
    const expectedKeys = Object.keys(expected)
    const actualKeys = Object.keys(actual)
    return (
      expectedKeys.length === actualKeys.length &&
      expectedKeys.every(
        (key) =>
          Object.hasOwn(actual, key) &&
          valuesEqual(
            (expected as Record<string, unknown>)[key],
            (actual as Record<string, unknown>)[key],
            seen,
          ),
      )
    )
  }

  return (
    'value' in expected &&
    'value' in actual &&
    valuesEqual(expected.value, actual.value, seen)
  )
}

export function oneWay<
  Value,
  Property extends PropertyKey,
>(
  state: ReadonlySignal<Value>,
  property: Property,
): Record<Property, ReadonlySignal<Value>> {
  return {
    [property]: state,
  } as Record<Property, ReadonlySignal<Value>>
}

export function twoWay<
  Value,
  Property extends PropertyKey,
  Event extends `on${string}`,
  Sender extends Record<Property, Value> = Record<Property, Value>,
>(
  state: Signal<Value>,
  property: Property,
  event: Event,
  read: (sender: Sender) => Value = (sender) => sender[property],
  equals: BindingEquals<Value> = valuesEqual,
): Record<Property, ReadonlySignal<Value>> &
  Record<Event, (sender: Sender, ...args: unknown[]) => void> {
  const suppressor = new ChangeEchoSuppressor<Value>({
    mode: 'synchronous',
    equals,
    maxPending: maxPendingNativeWrites,
  })
  let writingFromEvent = 0
  let activeEventValue: Value | undefined
  const propertySignal: ReadonlySignal<Value> = {
    __dynwinrtSignal: true,
    get value() {
      const value = state.value
      if (
        writingFromEvent === 0 ||
        !equals(activeEventValue as Value, value)
      ) {
        suppressor.record(value)
      }
      return value
    },
    peek() {
      return state.peek()
    },
    subscribe(listener, options) {
      return state.subscribe(listener, options)
    },
  }

  return {
    [property]: propertySignal,
    [event]: (sender: Sender) => {
      if (writingFromEvent > 0) {
        return
      }
      const next = read(sender)
      if (suppressor.consume(next)) {
        return
      }
      if (equals(state.peek(), next)) {
        return
      }
      const previousEventValue = activeEventValue
      activeEventValue = next
      writingFromEvent += 1
      try {
        state.value = next
      }
      finally {
        writingFromEvent -= 1
        activeEventValue = previousEventValue
      }
    },
  } as Record<Property, ReadonlySignal<Value>> &
    Record<Event, (sender: Sender, ...args: unknown[]) => void>
}

export const bind = {
  oneWay,
  twoWay,
}

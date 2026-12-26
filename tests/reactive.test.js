'use strict'

const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const test = require('node:test')

const {
  batch,
  computed,
  createRoot,
  createScope,
  effect,
  onCleanup,
  onMount,
  runInScope,
  signal,
  untrack,
} = require('../dist')
const {
  inspectReactiveScopes,
} = require('../dist/diagnostics')
const {
  flushScopeMounts,
  setScopeErrorHandler,
} = require('../dist/core/reactive')

test('signals update effects and computed values', () => {
  const count = signal(2)
  const doubled = computed(() => count.value * 2)
  const values = []

  const dispose = effect(() => {
    values.push(doubled.value)
  })

  assert.deepEqual(values, [4])

  count.value = 3
  assert.deepEqual(values, [4, 6])

  batch(() => {
    count.value = 4
    count.value = 5
  })
  assert.deepEqual(values, [4, 6, 10])

  dispose()
  count.value = 6
  assert.deepEqual(values, [4, 6, 10])
})

test('signal subscriptions can be removed', () => {
  const value = signal('initial')
  const changes = []
  const unsubscribe = value.subscribe((next, previous) => {
    changes.push([previous, next])
  })

  value.value = 'next'
  unsubscribe()
  value.value = 'ignored'

  assert.deepEqual(changes, [['initial', 'next']])
})

test('effect and scope cleanups run exactly once', () => {
  const scope = createScope()
  const value = signal(0)
  let effectCleanups = 0
  let scopeCleanups = 0

  const disposeEffect = runInScope(scope, () => {
    onCleanup(() => {
      scopeCleanups += 1
    })

    return effect(() => {
      value.value
      return () => {
        effectCleanups += 1
      }
    })
  })

  value.value = 1
  assert.equal(effectCleanups, 1)

  disposeEffect()
  disposeEffect()
  scope.dispose()
  scope.dispose()

  assert.equal(effectCleanups, 2)
  assert.equal(scopeCleanups, 1)
})

test('subscriptions created in a scope are removed with it', () => {
  const scope = createScope()
  const value = signal(0)
  const changes = []

  runInScope(scope, () => {
    value.subscribe((next) => {
      changes.push(next)
    })
  })

  value.value = 1
  scope.dispose()
  value.value = 2

  assert.deepEqual(changes, [1])
})

test('scope inspection stays stable after owned work is removed', () => {
  const scope = createScope()
  const source = signal(0)
  let child
  let disposeCleanup
  let disposeEffect
  let unsubscribe

  runInScope(scope, () => {
    child = createScope()
    disposeCleanup = onCleanup(() => {})
    disposeEffect = effect(() => {
      source.value
    })
    unsubscribe = source.subscribe(() => {})
    onMount(() => {})
  })

  disposeCleanup()
  disposeEffect()
  unsubscribe()
  child.dispose()
  flushScopeMounts(scope)

  const inspection = inspectReactiveScopes([scope])
  assert.equal(inspection.scopes.length, 1)
  assert.deepEqual(inspection.scopes[0].childIds, [])
  assert.deepEqual(inspection.scopes[0].observerIds, [])
  assert.deepEqual(inspection.scopes[0].dependencyIds, [])
  assert.equal(inspection.scopes[0].cleanupCount, 0)
  assert.equal(inspection.scopes[0].pendingMountCount, 0)

  scope.dispose()
})

test('effects observe a consistent computed graph', () => {
  const source = signal(1)
  const doubled = computed(() => source.value * 2)
  const summary = computed(() => source.value + doubled.value)
  const values = []

  effect(() => {
    values.push([source.value, doubled.value, summary.value])
  })

  source.value = 2

  assert.deepEqual(values, [
    [1, 2, 3],
    [2, 4, 6],
  ])
})

test('computed subscribers receive one settled mixed-depth value', () => {
  const source = signal(1)
  const plusOne = computed(() => source.value + 1)
  const timesTen = computed(() => source.value * 10)
  const combined = computed(() => plusOne.value + timesTen.value)
  let computeCount = 0
  const summary = computed(() => {
    computeCount += 1
    return source.value + combined.value
  })
  const values = []
  summary.subscribe((value) => values.push(value))
  computeCount = 0

  source.value = 2

  assert.deepEqual(values, [25])
  assert.equal(computeCount, 1)
})

test('computed values settle when switching to a pending deeper branch', () => {
  const source = signal(1)
  const useDeep = signal(false)
  let deep
  const selected = computed(() =>
    useDeep.value ? deep.value : source.value,
  )
  const doubled = computed(() => source.value * 2)
  deep = computed(() => doubled.value + 1)
  const values = []
  selected.subscribe((value) => values.push(value))

  batch(() => {
    source.value = 2
    useDeep.value = true
  })

  assert.deepEqual(values, [5])
})

test('self-updating effects settle synchronously', () => {
  const value = signal(0)
  const values = []

  effect(() => {
    values.push(value.value)
    if (value.value < 3) {
      value.value += 1
    }
  })

  assert.deepEqual(values, [0, 1, 2, 3])
})

test('createRoot owns reactive cleanup', () => {
  const source = signal(0)
  const values = []
  let dispose

  createRoot((rootDispose) => {
    dispose = rootDispose
    effect(() => {
      values.push(source.value)
    })
  })

  source.value = 1
  dispose()
  source.value = 2

  assert.deepEqual(values, [0, 1])
})

test('throwing effect cleanup still detaches dependencies', () => {
  const source = signal(0)
  let runs = 0
  const dispose = effect(() => {
    source.value
    runs += 1
    return () => {
      throw new Error('cleanup failed')
    }
  })

  assert.throws(dispose, /cleanup failed/)
  source.value = 1
  assert.equal(runs, 1)
})

test('scheduler drains pending work after errors and remains reusable', () => {
  const result = spawnSync(process.execPath, ['-e', `
    const assert = require('node:assert/strict')
    const {
      afterReactiveFlush, batch, computed, createRoot, effect, signal,
    } = require(${JSON.stringify(require.resolve('../dist/core/reactive'))})

    for (const kind of ['computed', 'computedSubscribe', 'effect', 'cleanup', 'afterFlush']) {
      createRoot((dispose) => {
        const source = signal(0)
        const firstError = new Error(kind + ' failed')
        const laterError = new Error('later failure')
        const values = []
        const recoveredValues = []
        const fail = () => {
          if (source.value === 1) throw firstError
          recoveredValues.push(source.value)
          return source.value
        }
        if (kind === 'computed') {
          const derived = computed(fail)
          effect(() => { derived.value })
        }
        if (kind === 'computedSubscribe') {
          computed(fail).subscribe(() => {})
        }
        if (kind === 'effect') effect(fail)
        if (kind === 'cleanup') {
          effect(() => {
            const previous = source.value
            recoveredValues.push(previous)
            return () => {
              if (previous === 0) throw firstError
            }
          })
        }
        const doubled = computed(() => source.value * 2)
        effect(() => values.push(doubled.value))
        effect(() => {
          if (source.value === 1 && kind !== 'afterFlush') {
            throw laterError
          }
        })
        let flushed = 0

        assert.throws(() => batch(() => {
          if (kind === 'afterFlush') {
            afterReactiveFlush(() => {
              source.value = 1
              throw firstError
            })
          } else {
            source.value = 1
          }
          afterReactiveFlush(() => { flushed += 1 })
        }), (error) => error === firstError)

        assert.deepEqual(values, [0, 2])
        assert.equal(flushed, 1)
        source.value = 2
        assert.deepEqual(values, [0, 2, 4])
        if (kind !== 'afterFlush') {
          assert.deepEqual(recoveredValues, [0, 2])
        }
        dispose()
      })
    }
  `], {
    encoding: 'utf8',
    timeout: 10_000,
  })

  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
})

test('batched observer queues do not repeatedly scan pending observers', () => {
  const count = 512
  createRoot((dispose) => {
    const sources = Array.from({ length: count }, () => signal(0))
    const values = []
    for (const source of sources) {
      const doubled = computed(() => source.value * 2)
      effect(() => {
        if (doubled.value !== 0) values.push(doubled.value)
      })
    }

    const originalIterator = Set.prototype[Symbol.iterator]
    const originalValues = Set.prototype.values
    let visited = 0
    const countedValues = function* () {
      for (const value of originalValues.call(this)) {
        visited += 1
        yield value
      }
    }
    try {
      Set.prototype[Symbol.iterator] = countedValues
      Set.prototype.values = countedValues
      batch(() => {
        for (const source of sources) source.value = 1
      })
    }
    finally {
      Set.prototype[Symbol.iterator] = originalIterator
      Set.prototype.values = originalValues
    }

    assert.equal(values.length, count)
    assert.ok(values.every((value) => value === 2))
    assert.ok(visited < count * 20, `Visited ${visited} Set entries`)
    dispose()
  })
})

test('queued effects can dispose and reschedule later work without losing order', () => {
  createRoot((dispose) => {
    const first = signal(0)
    const second = signal(0)
    const values = []
    let stopLast = () => {}
    effect(() => {
      if (first.value === 1) {
        stopLast()
        second.value = second.peek() + 1
      }
    })
    effect(() => { values.push(`second:${second.value}`) })
    stopLast = effect(() => { values.push(`last:${first.value}`) })
    values.length = 0

    batch(() => {
      first.value = 1
      second.value = 1
    })

    assert.deepEqual(values, ['second:2'])
    dispose()
  })
})

test('computed equality short-circuits downstream computeds, effects, and subscribers', () => {
  createRoot((dispose) => {
    const count = signal(1)
    let isPositiveRuns = 0
    const isPositive = computed(() => {
      isPositiveRuns += 1
      return count.value > 0
    })
    let labelRuns = 0
    const label = computed(() => {
      labelRuns += 1
      return isPositive.value ? 'positive' : 'non-positive'
    })
    const effectSeen = []
    const subSeen = []

    effect(() => {
      effectSeen.push(label.value)
    })
    label.subscribe((next, prev) => {
      subSeen.push([prev, next])
    })

    assert.equal(isPositiveRuns, 1)
    assert.equal(labelRuns, 1)
    assert.deepEqual(effectSeen, ['positive'])
    assert.deepEqual(subSeen, [])

    count.value = 2
    assert.equal(isPositiveRuns, 2)
    assert.equal(labelRuns, 1)
    assert.deepEqual(effectSeen, ['positive'])
    assert.deepEqual(subSeen, [])

    count.value = -1
    assert.equal(isPositiveRuns, 3)
    assert.equal(labelRuns, 2)
    assert.deepEqual(effectSeen, ['positive', 'non-positive'])
    assert.deepEqual(subSeen, [['positive', 'non-positive']])

    // Batch reverting to original value short-circuits downstream effects too.
    batch(() => {
      count.value = 5
      count.value = -3
    })
    assert.equal(isPositiveRuns, 4)
    assert.equal(labelRuns, 2)
    assert.deepEqual(effectSeen, ['positive', 'non-positive'])
    assert.deepEqual(subSeen, [['positive', 'non-positive']])

    // Object.is semantics: NaN === NaN skips, +0 -> -0 notifies.
    const num = signal(NaN)
    const derivedNum = computed(() => num.value)
    let numEffectRuns = 0
    effect(() => {
      derivedNum.value
      numEffectRuns += 1
    })
    assert.equal(numEffectRuns, 1)
    num.value = NaN
    assert.equal(numEffectRuns, 1)
    num.value = 0
    assert.equal(numEffectRuns, 2)
    num.value = -0
    assert.equal(numEffectRuns, 3)

    dispose()
  })
})

test('computed equality short-circuits diamond graphs when intermediate outputs stay equal', () => {
  createRoot((dispose) => {
    const a = signal(1)
    let bRuns = 0
    let cRuns = 0
    let dRuns = 0
    let effectRuns = 0

    const b = computed(() => {
      bRuns += 1
      return a.value > 0
    })
    const c = computed(() => {
      cRuns += 1
      return a.value > -10
    })
    const d = computed(() => {
      dRuns += 1
      return `${String(b.value)}:${String(c.value)}`
    })

    effect(() => {
      d.value
      effectRuns += 1
    })

    assert.deepEqual([bRuns, cRuns, dRuns, effectRuns], [1, 1, 1, 1])

    a.value = 2
    assert.deepEqual([bRuns, cRuns, dRuns, effectRuns], [2, 2, 1, 1])

    a.value = -1
    assert.deepEqual([bRuns, cRuns, dRuns, effectRuns], [3, 3, 2, 2])

    // Short-circuiting branch avoids even evaluating the second computed when the first flips false.
    const x = signal(1)
    let leftRuns = 0
    let rightRuns = 0
    const left = computed(() => {
      leftRuns += 1
      return x.value > 0
    })
    const right = computed(() => {
      rightRuns += 1
      return x.value > -10
    })
    const andValue = computed(() => left.value && right.value)
    let andEffectRuns = 0
    effect(() => {
      andValue.value
      andEffectRuns += 1
    })
    assert.deepEqual([leftRuns, rightRuns, andEffectRuns], [1, 1, 1])
    x.value = 2
    assert.deepEqual([leftRuns, rightRuns, andEffectRuns], [2, 2, 1])
    x.value = -1
    assert.deepEqual([leftRuns, rightRuns, andEffectRuns], [3, 2, 2])

    dispose()
  })
})

test('computed is lazy when unobserved, detaches on last consumer disposal, and re-subscribes cleanly', () => {
  const source = signal(1)
  let c1Runs = 0
  let c2Runs = 0
  const c1 = computed(() => {
    c1Runs += 1
    return source.value * 2
  })
  const c2 = computed(() => {
    c2Runs += 1
    return c1.value + 10
  })

  // Unobserved computeds do not evaluate on creation or on signal writes.
  assert.equal(c1Runs, 0)
  assert.equal(c2Runs, 0)
  source.value = 2
  assert.equal(c1Runs, 0)
  assert.equal(c2Runs, 0)

  // Direct unobserved read evaluates on demand and leaves no upstream subscriptions.
  assert.equal(c2.value, 14)
  assert.equal(c1Runs, 1)
  assert.equal(c2Runs, 1)
  // Same write epoch returns cached value without recomputing.
  assert.equal(c2.peek(), 14)
  assert.equal(c1Runs, 1)
  assert.equal(c2Runs, 1)

  source.value = 3
  assert.equal(c1Runs, 1)
  assert.equal(c2Runs, 1)
  assert.equal(c2.value, 16)
  assert.equal(c1Runs, 2)
  assert.equal(c2Runs, 2)

  // Observing via effect activates the chain; disposing detaches it cleanly.
  const scope = createScope()
  const seen = []
  let stopEffect
  runInScope(scope, () => {
    stopEffect = effect(() => {
      seen.push(c2.value)
    })
  })
  assert.deepEqual(seen, [16])
  assert.equal(inspectReactiveScopes([scope]).observers.length, 3)

  source.value = 4
  assert.deepEqual(seen, [16, 18])

  stopEffect()
  assert.equal(inspectReactiveScopes([scope]).observers.length, 0)

  const runsAfterDispose = [c1Runs, c2Runs]
  source.value = 5
  source.value = 6
  assert.deepEqual([c1Runs, c2Runs], runsAfterDispose)

  // Re-subscribing later re-activates and observes fresh values.
  const seenAgain = []
  const stopSecond = effect(() => {
    seenAgain.push(c2.value)
  })
  assert.deepEqual(seenAgain, [22])
  source.value = 7
  assert.deepEqual(seenAgain, [22, 24])
  stopSecond()

  // Same detach/re-attach behavior for computed.subscribe().
  const subValues = []
  const unsub = c2.subscribe((next) => subValues.push(next))
  source.value = 8
  assert.deepEqual(subValues, [26])
  unsub()
  unsub()
  const runsAfterUnsub = [c1Runs, c2Runs]
  source.value = 9
  assert.deepEqual([c1Runs, c2Runs], runsAfterUnsub)

  scope.dispose()
})

test('diamond graph computes glitch-free once per write and batch, including early reads inside batch', () => {
  createRoot((dispose) => {
    const a = signal(1)
    const b = computed(() => a.value * 2)
    const c = computed(() => a.value * 10)
    let dRuns = 0
    const d = computed(() => {
      dRuns += 1
      return b.value + c.value
    })
    const seen = []
    effect(() => {
      seen.push([b.value, c.value, d.value])
    })

    assert.equal(dRuns, 1)
    assert.deepEqual(seen, [[2, 10, 12]])

    a.value = 2
    assert.equal(dRuns, 2)
    assert.deepEqual(seen, [[2, 10, 12], [4, 20, 24]])

    batch(() => {
      a.value = 3
      assert.equal(b.value, 6)
      assert.equal(d.value, 36)
      a.value = 4
    })
    assert.equal(dRuns, 4)
    assert.deepEqual(seen, [
      [2, 10, 12],
      [4, 20, 24],
      [8, 40, 48],
    ])

    // Reading computed inside a batch without a subsequent write still notifies downstream effect on flush.
    batch(() => {
      a.value = 5
      assert.equal(d.value, 60)
    })
    assert.equal(dRuns, 5)
    assert.deepEqual(seen.at(-1), [10, 50, 60])

    dispose()
  })
})

test('parent scopes flush before child scopes to prevent zombie child effects and subscribers', () => {
  const data = signal({ name: 'Alice' })
  const parentScope = createScope()
  const childScope = createScope(parentScope)
  const log = []
  let childEffectRuns = 0
  let childSubRuns = 0

  // Intentionally subscribe child effect and child computed subscriber BEFORE parent effect.
  runInScope(childScope, () => {
    const derivedName = computed(() => data.value.name)
    effect(() => {
      childEffectRuns += 1
      log.push(`child:${data.value.name}`)
    })
    derivedName.subscribe((name) => {
      childSubRuns += 1
      log.push(`sub:${name}`)
    })
  })

  runInScope(parentScope, () => {
    effect(() => {
      const current = data.value
      log.push(`parent:${current ? current.name : 'null'}`)
      if (!current) {
        childScope.dispose()
      }
    })
  })

  assert.equal(childEffectRuns, 1)
  assert.equal(childSubRuns, 0)
  log.length = 0

  data.value = null

  assert.deepEqual(log, ['parent:null'])
  assert.equal(childEffectRuns, 1)
  assert.equal(childSubRuns, 0)
  assert.equal(childScope.disposed, true)

  parentScope.dispose()
})

test('outer effects flush before inner effects created in the same scope regardless of write order', () => {
  createRoot((dispose) => {
    const show = signal(true)
    const user = signal({ name: 'Alice' })
    const log = []

    effect(() => {
      if (!show.value) {
        log.push('hidden')
        return
      }
      return effect(() => {
        log.push(`user:${user.value.name}`)
      })
    })

    assert.deepEqual(log, ['user:Alice'])
    log.length = 0

    // Mutate inner dependency BEFORE outer dependency in the same batch.
    batch(() => {
      user.value = null
      show.value = false
    })

    assert.deepEqual(log, ['hidden'])
    dispose()
  })
})

test('dynamic dependency switching propagates accurately across transitive computed chains', () => {
  createRoot((dispose) => {
    const useDeep = signal(false)
    const a = signal(1)
    const fallback = signal(100)
    let deep1Runs = 0
    const deep1 = computed(() => {
      deep1Runs += 1
      return a.value + 1
    })
    const deep2 = computed(() => deep1.value * 2)
    const deep3 = computed(() => deep2.value + 10)
    const selected = computed(() =>
      useDeep.value ? deep3.value : fallback.value,
    )
    const outer1 = computed(() => selected.value + 100)
    let outer2Runs = 0
    const outer2 = computed(() => {
      outer2Runs += 1
      return outer1.value * 10
    })
    const seen = []

    effect(() => {
      seen.push(outer2.value)
    })

    assert.deepEqual(seen, [2000])
    assert.equal(deep1Runs, 0)

    // Mutating inactive branch does nothing.
    a.value = 2
    assert.equal(deep1Runs, 0)
    assert.equal(outer2Runs, 1)

    // Switch to deep branch and mutate `a` in the same batch.
    batch(() => {
      a.value = 3
      useDeep.value = true
    })
    assert.equal(deep1Runs, 1)
    assert.equal(outer2Runs, 2)
    assert.deepEqual(seen, [2000, 1180])

    // Subsequent writes to `a` propagate glitch-free through deep1 -> deep2 -> deep3 -> selected -> outer1 -> outer2.
    a.value = 4
    assert.equal(deep1Runs, 2)
    assert.equal(outer2Runs, 3)
    assert.deepEqual(seen, [2000, 1180, 1200])

    // Switching back detaches deep branch; mutating `a` no longer evaluates deep1.
    useDeep.value = false
    assert.deepEqual(seen, [2000, 1180, 1200, 2000])
    a.value = 5
    assert.equal(deep1Runs, 2)
    assert.equal(outer2Runs, 4)

    // Read-order dependency checking avoids evaluating dead throwing branches.
    const guard = signal(false)
    const dangerSource = signal(1)
    const danger = computed(() => {
      if (dangerSource.value === 2) {
        throw new Error('dead branch should not evaluate')
      }
      return dangerSource.value
    })
    const guardedSeen = []
    effect(() => {
      guardedSeen.push(guard.value ? 'safe' : danger.value)
    })
    assert.deepEqual(guardedSeen, [1])

    batch(() => {
      guard.value = true
      dangerSource.value = 2
    })
    assert.deepEqual(guardedSeen, [1, 'safe'])

    dispose()
  })
})

test('computed cycle detection throws clearly without poisoning state or leaking subscriptions', () => {
  const self = computed(() => self.value + 1)
  assert.throws(() => self.value, /Cycle detected/)
  assert.throws(() => self.peek(), /Cycle detected/)

  // Dynamic cycle with downstream computed recovers cleanly once cycle breaks.
  createRoot((dispose) => {
    const flag = signal(false)
    let b
    const a = computed(() => (flag.value ? b.value : 1))
    b = computed(() => (flag.value ? a.value : 2))
    const downstream = computed(() => a.value * 10)
    const log = []

    effect(() => {
      try {
        log.push(downstream.value)
      } catch (error) {
        log.push(error.name)
      }
    })

    assert.deepEqual(log, [10])
    flag.value = true
    assert.deepEqual(log, [10, 'CycleError'])
    flag.value = false
    assert.deepEqual(log, [10, 'CycleError', 10])

    dispose()
  })
})

test('re-entrant effect writes, dropped dependencies, infinite loop guard, and scope error routing behave deterministically', () => {
  // 1. Self-write through an equality-preserving computed does not re-run the effect.
  createRoot((dispose) => {
    const count = signal(1)
    const isPos = computed(() => count.value > 0)
    let runs = 0
    effect(() => {
      runs += 1
      if (isPos.value && count.peek() === 1) {
        count.value = 2
      }
    })
    assert.equal(runs, 1)
    assert.equal(count.peek(), 2)
    dispose()
  })

  // 2. Writing a previously tracked signal that is no longer read in the current run does not trigger a spurious rerun.
  createRoot((dispose) => {
    const flag = signal(true)
    const s = signal(1)
    let runs = 0
    effect(() => {
      runs += 1
      if (flag.value) {
        s.value
      } else {
        s.value = 2
      }
    })
    assert.equal(runs, 1)
    flag.value = false
    assert.equal(runs, 2)
    assert.equal(s.peek(), 2)
    dispose()
  })

  // 3. untrack() reads fresh computed value without subscribing.
  createRoot((dispose) => {
    const s = signal(1)
    const c = computed(() => s.value * 2)
    let runs = 0
    let seen = 0
    effect(() => {
      runs += 1
      seen = untrack(() => c.value)
    })
    assert.equal(runs, 1)
    assert.equal(seen, 2)
    s.value = 3
    assert.equal(runs, 1)
    assert.equal(untrack(() => c.value), 6)
    dispose()
  })

  // 4. Infinite re-entrant effect loop throws without hanging or leaving flush state stuck.
  createRoot((dispose) => {
    const loop = signal(0)
    const healthy = signal(1)
    const healthySeen = []
    effect(() => {
      healthySeen.push(healthy.value)
    })

    assert.throws(() => {
      effect(() => {
        loop.value += 1
      })
    }, /Maximum reactive update depth exceeded/)

    // Scheduler remains fully usable afterwards.
    healthy.value = 2
    assert.deepEqual(healthySeen, [1, 2])
    dispose()
  })

  // 5. Scope error handler captures lazy computed errors in both effects and subscriptions.
  const scope = createScope()
  const captured = []
  setScopeErrorHandler(scope, (error) => {
    captured.push(error.message)
    return true
  })

  const s = signal(0)
  const risky = computed(() => {
    if (s.value === 1) {
      throw new Error('computed boom')
    }
    return s.value * 10
  })
  const effectValues = []
  const subValues = []

  runInScope(scope, () => {
    effect(() => {
      effectValues.push(risky.value)
    })
    risky.subscribe((value) => {
      subValues.push(value)
    })
  })

  assert.deepEqual(effectValues, [0])
  assert.deepEqual(subValues, [])

  s.value = 1
  assert.deepEqual(captured, ['computed boom', 'computed boom'])

  s.value = 2
  assert.deepEqual(effectValues, [0, 20])
  assert.deepEqual(subValues, [20])

  scope.dispose()
})

test('downstream computed can catch or switch away from upstream cycles and recover', () => {
  createRoot((dispose) => {
    const flag = signal(false)
    let b
    const a = computed(() => (flag.value ? b.value : 1))
    b = computed(() => (flag.value ? a.value : 2))
    const caught = computed(() => {
      try {
        return a.value * 10
      } catch {
        return -1
      }
    })
    const seen = []

    effect(() => {
      seen.push(caught.value)
    })

    assert.deepEqual(seen, [10])
    flag.value = true
    assert.deepEqual(seen, [10, -1])
    flag.value = false
    assert.deepEqual(seen, [10, -1, 10])

    // Computed in CHECK state that switches away from a cyclic first dependency also recovers cleanly.
    const useFallback = signal(false)
    const fallbackReady = computed(() => useFallback.value)
    let initialRead = true
    const switched = computed(() => {
      if (initialRead) {
        initialRead = false
        const val = a.value
        return fallbackReady.value ? 99 : val
      }
      return fallbackReady.value ? 99 : a.value
    })
    const switchedSeen = []
    effect(() => {
      switchedSeen.push(switched.value)
    })
    assert.deepEqual(switchedSeen, [1])

    batch(() => {
      flag.value = true
      useFallback.value = true
    })
    assert.deepEqual(switchedSeen, [1, 99])

    dispose()
  })
})

test('computed.subscribe routes throwing listeners to scope error handlers', () => {
  const scope = createScope()
  const captured = []
  setScopeErrorHandler(scope, (error) => {
    captured.push(error.message)
    return true
  })

  const source = signal(1)
  const doubled = computed(() => source.value * 2)

  runInScope(scope, () => {
    doubled.subscribe((value) => {
      if (value === 4) {
        throw new Error('listener boom')
      }
    })
  })

  source.value = 2
  assert.deepEqual(captured, ['listener boom'])

  source.value = 3
  assert.deepEqual(captured, ['listener boom'])

  scope.dispose()
})

test('computed deactivates cleanly if its tracking effect is disposed during initial activation', () => {
  const ownerScope = createScope()
  const effectScope = createScope()
  const source = signal(1)
  let runs = 0
  let derived

  runInScope(ownerScope, () => {
    derived = computed(() => {
      runs += 1
      effectScope.dispose()
      return source.value * 2
    })
  })

  runInScope(effectScope, () => {
    effect(() => {
      derived.value
    })
  })

  assert.equal(runs, 1)
  assert.equal(effectScope.disposed, true)
  assert.equal(
    inspectReactiveScopes([ownerScope]).observers.some(
      (observer) => observer.kind === 'computed',
    ),
    false,
  )

  source.value = 2
  assert.equal(runs, 1)
  assert.equal(derived.peek(), 4)
  assert.equal(runs, 2)

  ownerScope.dispose()
})

test('evaluateUnobserved clears cached value when evaluation throws', () => {
  const fail = signal(false)
  const payload = { secret: 'retained' }
  const derived = computed(() => {
    if (fail.value) {
      throw new Error('unobserved boom')
    }
    return payload
  })

  assert.equal(derived.value, payload)
  assert.equal(derived.hasValue, true)

  fail.value = true
  assert.throws(() => derived.value, /unobserved boom/)
  assert.equal(derived.hasValue, false)
  assert.equal(derived.currentValue, undefined)

  fail.value = false
  assert.equal(derived.value, payload)
})

test('scopes created inside nested effects stay deeper than their creating effect for later async effects', () => {
  const rootScope = createScope()
  const show = signal(true)
  const user = signal({ name: 'Alice' })
  const log = []
  let childScope

  runInScope(rootScope, () => {
    effect(() => {
      return effect(() => {
        if (!show.value) {
          log.push('hidden')
          return
        }
        childScope = createScope(rootScope)
        return () => childScope.dispose()
      })
    })
  })

  // Attach an effect inside childScope asynchronously after the creating effect has finished.
  runInScope(childScope, () => {
    effect(() => {
      log.push(`async:${user.value.name}`)
    })
  })

  assert.deepEqual(log, ['async:Alice'])
  log.length = 0

  // Mutate the async child effect's dependency BEFORE the parent effect's dependency.
  batch(() => {
    user.value = null
    show.value = false
  })

  assert.deepEqual(log, ['hidden'])
  assert.equal(childScope.disposed, true)
  rootScope.dispose()
})

test('inline single-observer and single-dependency fast paths stay consistent across transitions and inspection', () => {
  const scope = createScope()
  const a = signal(1)
  const b = signal(10)
  const c = signal(100)
  const mode = signal('single')
  const seen = []
  let disposeSecondObserver

  runInScope(scope, () => {
    // Transition 0 -> 1 -> 2 -> 1 -> 0 observers on `a`.
    const c1 = computed(() => {
      if (mode.value === 'single') {
        return a.value
      }
      if (mode.value === 'multi') {
        return a.value + b.value + c.value
      }
      return b.value
    })
    effect(() => {
      seen.push(c1.value)
    })
    disposeSecondObserver = effect(() => {
      a.value
    })

    const initialGraph = inspectReactiveScopes([scope])
    const computedNode = initialGraph.observers.find(
      (observer) => observer.kind === 'computed',
    )
    assert.ok(computedNode)
    assert.equal(computedNode.dependencyIds.length, 2)
  })

  assert.deepEqual(seen, [1])
  disposeSecondObserver()

  // Single observer remaining on `a` still propagates.
  a.value = 2
  assert.deepEqual(seen, [1, 2])

  // Promote computed from 2 deps -> 4 deps (`dep0` + `extraDeps`).
  mode.value = 'multi'
  assert.deepEqual(seen, [1, 2, 112])
  c.value = 200
  assert.deepEqual(seen, [1, 2, 112, 212])

  // Switch away from `a` and `c` back to 2 deps (`mode` + `b`): writes to `a` and `c` must not trigger.
  mode.value = 'b-only'
  assert.deepEqual(seen, [1, 2, 112, 212, 10])
  a.value = 999
  c.value = 999
  assert.deepEqual(seen, [1, 2, 112, 212, 10])
  b.value = 20
  assert.deepEqual(seen, [1, 2, 112, 212, 10, 20])

  // Self-write to previous dep before reading it does not spuriously re-run,
  // while self-write after reading current dep settles synchronously.
  const s = signal(0)
  const selfLog = []
  runInScope(scope, () => {
    effect(() => {
      const value = s.value
      selfLog.push(value)
      if (value === 1) {
        s.value = 2
      }
    })
  })
  assert.deepEqual(selfLog, [0])
  s.value = 1
  assert.deepEqual(selfLog, [0, 1, 2])

  // Inspecting scopes during onError before an effect reads any deps does not report stale dep0.
  const errScope = createScope()
  const trigger = signal(0)
  let snapshotDepCount = -1
  setScopeErrorHandler(errScope, () => {
    const graph = inspectReactiveScopes([errScope])
    const eff = graph.observers.find((o) => o.kind === 'effect')
    snapshotDepCount = eff ? eff.dependencyIds.length : -1
    return true
  })
  let shouldThrow = false
  runInScope(errScope, () => {
    effect(() => {
      if (shouldThrow) {
        throw new Error('fail before read')
      }
      trigger.value
    })
  })
  shouldThrow = true
  trigger.value = 1
  assert.equal(snapshotDepCount, 0)
  errScope.dispose()

  scope.dispose()
})

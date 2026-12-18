import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { collectAgents, pendingRefresh } from '../src/client/agent-tree.js'
import {
  STANDBY_COUNT, activityOf, planPersonas, planPlacements, planSeats, samePlacements, sameSeats,
} from '../src/client/seat-plan.js'

const ready = catalog => ({ state: 'ready', values: { subagentCatalog: catalog } })
const entry = (id, mode = 'one-shot') => ({ id, createdAt: 1, mode, name: id })
const manifest = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'))
const SLOTS = ['standby-1', 'standby-2', 'standby-3']

test('tree walks nested children, skips external and cycles', () => {
  const projections = {
    root: ready([entry('a'), entry('ext', 'external'), entry('b', 'continuable')]),
    a: ready([entry('a1'), entry('root')]),
    a1: ready([entry('a')]),
    b: { state: 'migration-required' },
  }
  const nodes = collectAgents('root', id => projections[id])
  assert.deepEqual(nodes.map(n => [n.id, n.depth, n.parentId]), [
    ['root', 0, null], ['a', 1, 'root'], ['a1', 2, 'a'], ['b', 1, 'root'],
  ])
  assert.equal(nodes.find(n => n.id === 'b').ready, false)
})

test('pending refresh lists unloaded children only', () => {
  const projections = { root: ready([entry('a'), entry('b'), entry('m')]), a: ready([entry('a1')]), b: { state: 'loading' } }
  const sessions = { m: { formatStatus: 'migration-required' } }
  assert.deepEqual(pendingRefresh('root', id => projections[id], id => sessions[id]).sort(), ['a1'])
})

test('activity: waiting beats tools, idle hides history', () => {
  const view = { active: true, tool: 'terminal', parallel: 2, ended: null, since: 5 }
  assert.equal(activityOf({ running: true }, view).action, 'terminal')
  assert.equal(activityOf({ running: true }, view).turnId, null)
  assert.equal(activityOf({ running: true }, { ...view, turnId: 7 }).turnId, 7)
  assert.equal(activityOf({ running: true, pendingInteraction: { kind: 'q' } }, { ...view, turnId: 3 }).turnId, 3)
  assert.equal(activityOf({ running: true, pendingInteraction: { kind: 'approval' } }, view).action, 'wait')
  assert.equal(activityOf({ running: true }, { ...view, tool: null, parallel: 0 }).action, 'think')
  const idle = activityOf({ running: false }, { active: false, tool: null, parallel: 0, ended: 'done', since: 9 })
  assert.equal(idle.active, false)
  assert.equal(idle.action, 'idle')
  assert.equal(activityOf({ running: false }, { active: false, turnId: -1, since: 9 }).turnId, null)
  assert.equal(activityOf(undefined, undefined).active, false)
  assert.equal(activityOf({ running: false, pendingInteraction: { kind: 'q' } }, undefined).active, true)
})

test('seats stay stable and overflow past five', () => {
  let plan = planSeats({}, ['a', 'b', 'c'])
  assert.deepEqual(plan.seats, { sub1: 'a', sub2: 'b', sub3: 'c', sub4: null, sub5: null })
  plan = planSeats(plan.seats, ['c', 'd', 'e', 'f', 'g', 'h'])
  assert.equal(plan.seats.sub3, 'c', 'c keeps its desk')
  assert.deepEqual(plan.seats, { sub1: 'd', sub2: 'e', sub3: 'c', sub4: 'f', sub5: 'g' })
  assert.deepEqual(plan.overflow, ['h'])
  assert.ok(sameSeats(plan.seats, { ...plan.seats }))
  assert.ok(!sameSeats(plan.seats, {}))
})

const alphabet = count => 'abcdefghijklmnopqrstuvwxyz'.slice(0, count).split('')

test('activityOf exposes safe wait/step/call metadata without changing legacy fields', () => {
  const basic = activityOf({ running: true }, { active: true, tool: 'read', parallel: 2 })
  assert.equal(basic.action, 'read')
  assert.equal(basic.waitKind, null)
  assert.equal(basic.callCount, 0)
  assert.equal(basic.failedCount, 0)
  assert.equal(basic.hostTurn, null)
  assert.equal(basic.step, null)
  assert.equal(basic.stepCount, 0)
  assert.equal(basic.stepSince, null)

  const detailed = activityOf(
    { running: true, pendingInteraction: { kind: 'plan-review' } },
    {
      active: true, tool: 'terminal', parallel: 3, since: 10, turnId: 4, ended: null,
      callCount: 7, failedCount: 2, hostTurn: 9, step: 2, stepCount: 5, stepSince: 1234,
    },
  )
  assert.equal(detailed.action, 'wait')
  assert.equal(detailed.waiting, true)
  assert.equal(detailed.parallel, 3)
  assert.equal(detailed.turnId, 4)
  assert.equal(detailed.waitKind, 'plan-review')
  assert.equal(detailed.callCount, 7)
  assert.equal(detailed.failedCount, 2)
  assert.equal(detailed.hostTurn, 9)
  assert.equal(detailed.step, 2)
  assert.equal(detailed.stepCount, 5)
  assert.equal(detailed.stepSince, 1234)

  for (const kind of ['approval', 'question', 'plan-review', 'other']) {
    assert.equal(activityOf({ pendingInteraction: { kind } }, undefined).waitKind, kind)
  }
  assert.equal(activityOf({ pendingInteraction: true }, undefined).waitKind, 'other')
  assert.equal(activityOf({ pendingInteraction: { kind: 'custom' } }, undefined).waitKind, 'other')
  assert.equal(activityOf({ pendingInteraction: null }, { active: true }).waitKind, null)
  assert.equal(activityOf(undefined, undefined).waitKind, null)
  assert.equal(activityOf({ pendingInteraction: { kind: 'approval' } }, undefined).action, 'wait')

  const unsafe = activityOf({ running: true }, {
    active: true, callCount: -1, failedCount: '3', hostTurn: 1.5, step: Number.NaN, stepCount: -2, stepSince: Infinity,
  })
  assert.equal(unsafe.callCount, 0)
  assert.equal(unsafe.failedCount, 0)
  assert.equal(unsafe.hostTurn, null)
  assert.equal(unsafe.step, null)
  assert.equal(unsafe.stepCount, 0)
  assert.equal(unsafe.stepSince, null)
})

test('planPlacements fills five seats and three standby spots, then overflows', () => {
  assert.equal(STANDBY_COUNT, 3)
  assert.deepEqual(planPlacements({}, [], SLOTS), {
    seats: { sub1: null, sub2: null, sub3: null, sub4: null, sub5: null },
    standby: { 'standby-1': null, 'standby-2': null, 'standby-3': null },
    standbyOrder: [],
    overflow: [],
  })

  const eight = planPlacements({}, alphabet(8), SLOTS)
  assert.deepEqual(eight, {
    seats: { sub1: 'a', sub2: 'b', sub3: 'c', sub4: 'd', sub5: 'e' },
    standby: { 'standby-1': 'f', 'standby-2': 'g', 'standby-3': 'h' },
    standbyOrder: ['f', 'g', 'h'],
    overflow: [],
  })

  const ten = planPlacements(eight, alphabet(10), SLOTS)
  assert.deepEqual(ten.seats, eight.seats)
  assert.deepEqual(ten.standby, eight.standby)
  assert.deepEqual(ten.standbyOrder, ['f', 'g', 'h'])
  assert.deepEqual(ten.overflow, ['i', 'j'])
})

test('candidate reordering never changes seats, standby slots, priority or overflow', () => {
  const first = planPlacements({}, alphabet(10), SLOTS)
  const reordered = planPlacements(first, [...alphabet(10)].reverse(), SLOTS)
  assert.deepEqual(reordered, first)
  assert.equal(reordered.standbyOrder[0], 'f')
  assert.equal(reordered.standby['standby-1'], 'f')
  assert.deepEqual(reordered.overflow, ['i', 'j'])
})

test('a freed desk promotes the queue head; the waiting queue keeps FIFO priority', () => {
  const first = planPlacements({}, alphabet(10), SLOTS)
  const handoff = planPlacements(first, ['a', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k'], SLOTS)
  assert.deepEqual(handoff, {
    seats: { sub1: 'a', sub2: 'f', sub3: 'c', sub4: 'd', sub5: 'e' },
    standby: { 'standby-1': 'i', 'standby-2': 'g', 'standby-3': 'h' },
    standbyOrder: ['g', 'h', 'i'],
    overflow: ['j', 'k'],
  })

  const twoFree = planPlacements(first, ['a', 'c', 'd', 'f', 'g', 'h', 'i', 'j', 'k'], SLOTS)
  assert.deepEqual(twoFree.seats, { sub1: 'a', sub2: 'f', sub3: 'c', sub4: 'd', sub5: 'g' })
  assert.deepEqual(twoFree.standby, { 'standby-1': 'i', 'standby-2': 'j', 'standby-3': 'h' })
  assert.deepEqual(twoFree.standbyOrder, ['h', 'i', 'j'])
  assert.deepEqual(twoFree.overflow, ['k'])

  const standbyLeaves = planPlacements(first, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'i', 'j'], SLOTS)
  assert.deepEqual(standbyLeaves.standby, { 'standby-1': 'f', 'standby-2': 'g', 'standby-3': 'i' })
  assert.deepEqual(standbyLeaves.standbyOrder, ['f', 'g', 'i'])
  assert.deepEqual(standbyLeaves.overflow, ['j'])
})

test('standbyPriority is independent of slot ids and handles slot reconfiguration', () => {
  const first = planPlacements({}, alphabet(10), SLOTS)
  const reordered = planPlacements(first, alphabet(10), ['standby-3', 'standby-1', 'standby-2'])
  assert.deepEqual(reordered.standby, { 'standby-3': 'h', 'standby-1': 'f', 'standby-2': 'g' })
  assert.deepEqual(reordered.standbyOrder, first.standbyOrder)
  assert.deepEqual(reordered.overflow, first.overflow)

  const removed = planPlacements(first, alphabet(10), ['standby-1', 'standby-3'])
  assert.deepEqual(removed.standby, { 'standby-1': 'f', 'standby-3': 'h' })
  assert.deepEqual(removed.standbyOrder, ['f', 'h'])
  assert.deepEqual(removed.overflow, ['g', 'i', 'j'])
})

test('planPlacements normalizes slots and accepts legacy bare seats or previous place maps', () => {
  const normalized = planPlacements({}, ['a', 'b', 'c', 'd', 'e'], [
    'standby-1', 'standby-1', '', null, { id: 'standby-2' }, 'standby-3', 'standby-4',
  ])
  assert.deepEqual(normalized.seats, { sub1: 'a', sub2: 'b', sub3: 'c', sub4: 'd', sub5: 'e' })
  assert.deepEqual(normalized.standby, { 'standby-1': null, 'standby-2': null, 'standby-3': null })
  assert.equal(Object.hasOwn(normalized.standby, 'standby-4'), false)

  const four = planPlacements({}, ['a', 'b', 'c', 'd', 'e', 'f'], ['standby-1', 'standby-2', 'standby-3', 'standby-4'])
  assert.deepEqual(four.standby, { 'standby-1': 'f', 'standby-2': null, 'standby-3': null })
  assert.deepEqual(four.standbyOrder, ['f'])
  assert.deepEqual(four.overflow, [])

  const legacyPrevious = { sub1: 'a', sub2: 'b' }
  const legacy = planPlacements(legacyPrevious, alphabet(8), SLOTS)
  assert.deepEqual(legacy.seats, { sub1: 'a', sub2: 'b', sub3: 'c', sub4: 'd', sub5: 'e' })
  assert.deepEqual(legacy.standby, { 'standby-1': 'f', 'standby-2': 'g', 'standby-3': 'h' })
  assert.deepEqual(legacy.overflow, [])

  const duplicated = planPlacements(
    {
      seats: { sub1: 'a', sub2: 'a', sub3: 'gone', sub4: null, sub5: null },
      standby: { 'standby-1': 'f', 'standby-2': 'f', 'standby-3': 'stale' },
      standbyOrder: ['stale', 'f', 'f'],
      overflow: ['i', 'i', 'stale'],
    },
    ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'b'],
    SLOTS,
  )
  // Previous overflow 'i' keeps priority over new candidates b..e.
  assert.deepEqual(duplicated.seats, { sub1: 'a', sub2: 'f', sub3: 'i', sub4: 'b', sub5: 'c' })
  assert.deepEqual(duplicated.standby, { 'standby-1': 'd', 'standby-2': 'e', 'standby-3': 'g' })
  assert.deepEqual(duplicated.standbyOrder, ['d', 'e', 'g'])
  assert.deepEqual(duplicated.overflow, ['h'])
})

test('planPlacements does not mutate inputs and planSeats stays byte-for-byte compatible', () => {
  const previous = planPlacements({}, alphabet(10), SLOTS)
  const previousSnapshot = structuredClone(previous)
  const candidates = ['k', 'a', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']
  const candidatesSnapshot = [...candidates]
  const slotsSnapshot = [...SLOTS]
  const next = planPlacements(previous, candidates, SLOTS)
  assert.deepEqual(previous, previousSnapshot)
  assert.deepEqual(candidates, candidatesSnapshot)
  assert.deepEqual(SLOTS, slotsSnapshot)
  assert.notEqual(next, previous)
  assert.notEqual(next.seats, previous.seats)

  const legacy = planSeats({ sub1: 'a', sub2: 'b', sub3: 'c', sub4: null, sub5: null }, ['c', 'd', 'e', 'f', 'g', 'h'])
  assert.deepEqual(Object.keys(legacy).sort(), ['overflow', 'seats'])
  assert.deepEqual(legacy, {
    seats: { sub1: 'd', sub2: 'e', sub3: 'c', sub4: 'f', sub5: 'g' },
    overflow: ['h'],
  })
  const delegated = planPlacements({ seats: { sub1: 'a', sub2: 'b', sub3: 'c', sub4: null, sub5: null } }, ['c', 'd', 'e', 'f', 'g', 'h'], [])
  assert.deepEqual(legacy.seats, delegated.seats)
  assert.deepEqual(legacy.overflow, delegated.overflow)
})

test('samePlacements compares seats, standby mapping, priority and overflow', () => {
  const base = planPlacements({}, alphabet(10), SLOTS)
  assert.equal(samePlacements(base, structuredClone(base)), true)
  assert.equal(samePlacements(base, { ...base, seats: { ...base.seats, sub1: 'z' } }), false)
  assert.equal(samePlacements(base, { ...base, standby: { ...base.standby, 'standby-2': 'z' } }), false)
  assert.equal(samePlacements(base, { ...base, standbyOrder: ['g', 'f', 'h'] }), false)
  assert.equal(samePlacements(base, { ...base, overflow: ['j', 'i'] }), false)
  assert.equal(samePlacements(base, { ...base, overflow: [] }), false)
  assert.equal(samePlacements(null, { seats: {}, standby: {}, standbyOrder: [], overflow: [] }), true)
})

test('planPersonas fixes root species and distributes children least-used first', () => {
  const previous = new Map()
  const first = planPersonas(manifest, ['root', 'a', 'b'], previous)
  assert.equal(first instanceof Map, true)
  assert.deepEqual([...first], [['root', 'capybara'], ['a', 'owl'], ['b', 'beaver']])
  assert.equal(previous.size, 0, 'previous map is not mutated')

  const five = planPersonas(manifest, ['root', 'a', 'b', 'c', 'd', 'e'], new Map())
  assert.deepEqual(['a', 'b', 'c', 'd', 'e'].map(id => five.get(id)), ['owl', 'beaver', 'fox', 'frog', 'duck'])
  const six = planPersonas(manifest, ['root', 'a', 'b', 'c', 'd', 'e', 'f'], five)
  assert.equal(six.get('f'), 'owl', 'sixth child repeats the first pool species')
  const seven = planPersonas(manifest, ['root', 'a', 'b', 'c', 'd', 'e', 'f', 'g'], six)
  assert.equal(seven.get('g'), 'beaver')
  assert.deepEqual(['a', 'b', 'c', 'd', 'e', 'f'].map(id => seven.get(id)), ['owl', 'beaver', 'fox', 'frog', 'duck', 'owl'])
})

test('planPersonas keeps assignments stable across reordering, absence, re-entry and promotion', () => {
  const original = planPersonas(manifest, ['root', 'a', 'b', 'c', 'd', 'e', 'f'], new Map())
  const reordered = planPersonas(manifest, ['f', 'e', 'd', 'c', 'b', 'a', 'root'], original, 'root')
  for (const id of ['root', 'a', 'b', 'c', 'd', 'e', 'f']) assert.equal(reordered.get(id), original.get(id))
  assert.equal(reordered.get('root'), 'capybara')

  // 'a' exited but stays in the registry. Only active usage counts, so the next child takes owl.
  const exited = planPersonas(manifest, ['root', 'b', 'c', 'd', 'e', 'f', 'h'], original)
  assert.equal(exited.get('a'), 'owl')
  assert.equal(exited.get('h'), 'owl')
  assert.equal(exited.get('f'), 'owl')

  // Re-entry reuses the recorded persona; a brand-new child picks the least-used remaining pool entry.
  const reentered = planPersonas(manifest, ['root', 'a', 'x'], new Map([...original].filter(([id]) => id === 'root' || id === 'a' || id === 'f')))
  assert.equal(reentered.get('a'), 'owl')
  assert.equal(reentered.get('f'), 'owl')
  assert.equal(reentered.get('x'), 'beaver')
})

test('planPersonas identifies an inactive root, resets on root switch and handles metadata entries', () => {
  const args = ['a', 'b']
  args.rootId = null
  const noRoot = planPersonas(manifest, args, new Map())
  assert.deepEqual([...noRoot], [['a', 'owl'], ['b', 'beaver']])
  const explicitNone = planPersonas(manifest, ['a', 'b'], new Map(), null)
  assert.deepEqual([...explicitNone], [['a', 'owl'], ['b', 'beaver']])

  const rootEarlier = planPersonas(manifest, ['root', 'a', 'b'], new Map())
  const rootInactive = planPersonas(manifest, ['a', 'b', 'c'], rootEarlier)
  assert.equal(rootInactive.get('root'), 'capybara')
  assert.deepEqual(['a', 'b', 'c'].map(id => rootInactive.get(id)), ['owl', 'beaver', 'fox'])

  const switched = planPersonas(manifest, ['new-root', 'x', 'y'], new Map())
  assert.deepEqual([...switched], [['new-root', 'capybara'], ['x', 'owl'], ['y', 'beaver']])

  const objectEntries = [
    { id: 'child', depth: 1 },
    { id: 'boss', depth: 0 },
  ]
  const byDepth = planPersonas(manifest, objectEntries, new Map())
  assert.equal(byDepth.get('boss'), 'capybara')
  assert.equal(byDepth.get('child'), 'owl')

  const busyItems = new Map([
    ['child', { agent: { id: 'child', depth: 1 } }],
    ['boss', { agent: { id: 'boss', depth: 0 } }],
  ])
  const byBusyMap = planPersonas(manifest, busyItems, new Map())
  assert.equal(byBusyMap.get('boss'), 'capybara')
  assert.equal(byBusyMap.get('child'), 'owl')
})

test('planPersonas falls back safely without actors and follows the main seat species', () => {
  const noActors = planPersonas({ actors: {}, seats: [] }, ['root', 'a', 'b'], new Map())
  assert.equal(noActors.get('root'), 'capybara')
  assert.equal(noActors.get('a'), 'owl')
  assert.equal(noActors.get('b'), 'beaver')
  assert.doesNotThrow(() => planPersonas({}, ['root', 'a'], undefined))

  const custom = {
    actors: { alpha: {}, beta: {}, gamma: {} },
    seats: [{ id: 'main', role: 'main', species: 'alpha' }, { id: 'sub1', role: 'sub', species: 'beta' }],
  }
  const personas = planPersonas(custom, ['root', 'a', 'b', 'c'], new Map())
  assert.deepEqual(['root', 'a', 'b', 'c'].map(id => personas.get(id)), ['alpha', 'beta', 'gamma', 'beta'])

  const single = planPersonas({ actors: { owl: {} }, seats: [] }, ['root', 'a'], new Map())
  assert.deepEqual([...single], [['root', 'owl'], ['a', 'owl']])
})

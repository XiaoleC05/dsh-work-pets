import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ACTIVITY_PREVIEW_COUNT, MAX_ACTIVITY_ENTRIES, clearActivityEntries, createActivityLog,
  formatClock, reduceActivityLog,
} from '../src/client/activity-log.js'

const T0 = new Date(2024, 0, 2, 3, 4, 5).getTime()

function agent(id, extra = {}) {
  return {
    id,
    parentId: id === 'root' ? null : 'root',
    depth: id === 'root' ? 0 : 1,
    mode: 'one-shot',
    name: id,
    ready: true,
    createdAt: 123,
    secret: 'DO-NOT-COPY',
    ...extra,
  }
}

function act(overrides = {}) {
  return {
    active: true, waiting: false, action: 'think', parallel: 0, turnId: 1, since: 10, ended: null,
    ...overrides,
  }
}

function entry(id, activity = act(), extraAgent = {}) {
  return [id, { agent: agent(id, extraAgent), activity, todos: null }]
}

function office(rootId, entries, outcomes = []) {
  return { rootId, busy: new Map(entries), outcomes: new Map(outcomes) }
}

test('the constants and initial state are stable', () => {
  assert.equal(MAX_ACTIVITY_ENTRIES, 30)
  assert.equal(ACTIVITY_PREVIEW_COUNT, 5)
  const state = createActivityLog()
  assert.deepEqual(state.entries, [])
  assert.equal(state.rootId, null)
  assert.equal(state.seq, 0)
  assert.deepEqual(Object.keys(state.tracked), [])
})

test('the first snapshot only establishes a baseline and unchanged snapshots keep the reference', () => {
  const first = office('root', [entry('root', act({ action: 'read' }))])
  const base = reduceActivityLog(createActivityLog(), first, T0)
  assert.equal(base.rootId, 'root')
  assert.deepEqual(base.entries, [])
  assert.equal(base.seq, 0)
  assert.deepEqual(Object.keys(base.tracked), ['root'])
  assert.equal(base.tracked.root.present, true)
  assert.equal(base.tracked.root.waiting, false)
  assert.equal(base.tracked.root.turnId, 1)
  assert.equal(reduceActivityLog(base, first, T0 + 10), base)

  // Action category, parallel count and todo counts are noise for the log.
  const busyNoise = office('root', [entry('root', act({ action: 'terminal', parallel: 3 }))])
  busyNoise.busy.get('root').todos = { done: 1, total: 3 }
  assert.equal(reduceActivityLog(base, busyNoise, T0 + 20), base)
})

test('arrival, waiting, resumption and new turn become newest-first entries', () => {
  let state = reduceActivityLog(createActivityLog(), office('root', [entry('root')]), T0)
  const withChild = office('root', [entry('root'), entry('child', act({ action: 'read', turnId: 5 }), { label: 'Reader' })])
  state = reduceActivityLog(state, withChild, T0 + 1000)
  assert.equal(state.entries.length, 1)
  assert.equal(state.entries[0].type, 'arrived')
  assert.equal(state.entries[0].key, 'wp-activity-1')
  assert.equal(state.entries[0].at, T0 + 1000)
  assert.deepEqual(Object.keys(state.entries[0].agent), ['id', 'parentId', 'depth', 'mode', 'name', 'label'])
  assert.deepEqual(state.entries[0].agent, {
    id: 'child', parentId: 'root', depth: 1, mode: 'one-shot', name: 'child', label: 'Reader',
  })
  assert.equal(JSON.stringify(state.entries[0]).includes('DO-NOT-COPY'), false)
  assert.equal(JSON.stringify(state.entries[0]).includes('ready'), false)

  const waiting = office('root', [entry('root'), entry('child', act({ waiting: true, action: 'wait', turnId: 5 }))])
  state = reduceActivityLog(state, waiting, T0 + 2000)
  assert.deepEqual(state.entries.map(item => [item.key, item.type]), [
    ['wp-activity-2', 'waiting'], ['wp-activity-1', 'arrived'],
  ])
  assert.equal(state.entries[0].at, T0 + 2000)

  const resumed = office('root', [entry('root'), entry('child', act({ action: 'read', turnId: 5 }))])
  state = reduceActivityLog(state, resumed, T0 + 3000)
  assert.deepEqual(state.entries.map(item => [item.key, item.type]), [
    ['wp-activity-3', 'resumed'], ['wp-activity-2', 'waiting'], ['wp-activity-1', 'arrived'],
  ])

  const newTurn = office('root', [entry('root'), entry('child', act({ action: 'write', turnId: 6 }))])
  state = reduceActivityLog(state, newTurn, T0 + 4000)
  assert.deepEqual(state.entries.map(item => [item.key, item.type]), [
    ['wp-activity-4', 'newTurn'], ['wp-activity-3', 'resumed'], ['wp-activity-2', 'waiting'], ['wp-activity-1', 'arrived'],
  ])
  assert.equal(state.entries[0].at, T0 + 4000)
  assert.equal(state.seq, 4)
  assert.equal(reduceActivityLog(state, newTurn, T0 + 5000), state)
})

test('an agent first observed while waiting logs waiting, not arrived', () => {
  let state = reduceActivityLog(createActivityLog(), office('root', [entry('root')]), T0)
  state = reduceActivityLog(state, office('root', [
    entry('root'), entry('w', act({ waiting: true, action: 'wait', turnId: 9 })),
  ]), T0 + 500)
  assert.deepEqual(state.entries.map(item => item.type), ['waiting'])
  assert.equal(state.entries[0].key, 'wp-activity-1')
})

test('newTurn requires both turns to be known and loses to waiting/resumed edges', () => {
  let state = reduceActivityLog(createActivityLog(), office('root', [entry('root'), entry('c', act({ turnId: 5 }))]), T0)
  const legacy = office('root', [entry('root'), entry('c', act({ turnId: null }))])
  state = reduceActivityLog(state, legacy, T0 + 1)
  assert.equal(state.entries.length, 0)
  assert.equal(state.tracked.c.turnId, null)
  const back = office('root', [entry('root'), entry('c', act({ turnId: 7 }))])
  state = reduceActivityLog(state, back, T0 + 2)
  assert.equal(state.entries.length, 0)
  assert.equal(state.tracked.c.turnId, 7)
  state = reduceActivityLog(state, office('root', [entry('root'), entry('c', act({ turnId: 8 }))]), T0 + 3)
  assert.deepEqual(state.entries.map(item => item.type), ['newTurn'])

  // A waiting edge with a new turn id is just "waiting".
  let second = reduceActivityLog(createActivityLog(), office('root', [entry('root'), entry('d', act({ turnId: 1 }))]), T0)
  second = reduceActivityLog(second, office('root', [entry('root'), entry('d', act({ waiting: true, action: 'wait', turnId: 2 }))]), T0 + 1)
  assert.deepEqual(second.entries.map(item => item.type), ['waiting'])
  // Resuming with a new turn id is just "resumed".
  second = reduceActivityLog(second, office('root', [entry('root'), entry('d', act({ turnId: 2 }))]), T0 + 2)
  assert.deepEqual(second.entries.map(item => item.type), ['resumed', 'waiting'])
})

test('outcomes are logged once with the departing agent and same-snapshot events share the clock', () => {
  let state = reduceActivityLog(createActivityLog(), office('root', [
    entry('root'), entry('child', act({ turnId: 1 }), { name: 'child' }), entry('b', act({ turnId: 2 }), { label: 'Builder' }),
  ]), T0)
  const at = T0 + 7000
  const next = office('root', [entry('root')], [
    ['child', { ended: 'done', since: 1, turnId: 1 }],
    ['b', { ended: 'blocked', since: 2, turnId: 2 }],
    ['ghost', { ended: 'failed', since: 3, turnId: 3 }],
  ])
  state = reduceActivityLog(state, next, at)
  assert.deepEqual(state.entries.map(item => [item.type, item.ended, item.agent.id]), [
    ['outcome', 'blocked', 'b'], ['outcome', 'done', 'child'],
  ])
  assert.deepEqual(state.entries.map(item => item.key), ['wp-activity-2', 'wp-activity-1'])
  assert.equal(state.entries[0].at, at)
  assert.equal(state.entries[1].at, at)
  assert.equal(state.entries[1].agent.name, 'child')
  assert.equal(state.entries[0].agent.label, 'Builder')
  assert.deepEqual(Object.keys(state.tracked), ['root'])
  assert.equal(reduceActivityLog(state, next, at + 1), state)
})

test('ordinary root outcomes stay in history even though notices suppress them', () => {
  let state = reduceActivityLog(createActivityLog(), office('root', [entry('root')]), T0)
  state = reduceActivityLog(state, office('root', [], [['root', { ended: 'done', since: 1, turnId: 1 }]]), T0 + 1)
  assert.deepEqual(state.entries.map(item => [item.type, item.ended, item.agent.id]), [['outcome', 'done', 'root']])
})

test('outcomes for never-seen agents and unknown outcome kinds are ignored', () => {
  let state = reduceActivityLog(createActivityLog(), office('root', [], [['ghost', { ended: 'failed' }]]), T0)
  assert.deepEqual(state.entries, [])
  state = reduceActivityLog(createActivityLog(), office('root', [entry('root'), entry('c')]), T0)
  const invalid = office('root', [entry('root')], [['c', { ended: 'weird', since: 1, turnId: 1 }]])
  state = reduceActivityLog(state, invalid, T0 + 1)
  assert.deepEqual(state.entries, [])
  assert.deepEqual(Object.keys(state.tracked), ['root'])
  assert.equal(reduceActivityLog(state, invalid, T0 + 2), state)
})

test('an agent vanishing without an outcome does not fake an ended entry', () => {
  let state = reduceActivityLog(createActivityLog(), office('root', [entry('root'), entry('c')]), T0)
  const gone = office('root', [entry('root')])
  const next = reduceActivityLog(state, gone, T0 + 1)
  assert.notEqual(next, state)
  assert.deepEqual(next.entries, [])
  assert.deepEqual(Object.keys(next.tracked), ['root'])
  assert.equal(reduceActivityLog(next, gone, T0 + 2), next)
  const returned = reduceActivityLog(next, office('root', [entry('root'), entry('c', act({ turnId: 4 }))]), T0 + 3)
  assert.deepEqual(returned.entries.map(item => [item.type, item.agent.id]), [['arrived', 'c']])
})

test('root switches establish a new baseline without replaying old or current busy agents', () => {
  let state = reduceActivityLog(createActivityLog(), office('root', [entry('root'), entry('child')]), T0)
  state = reduceActivityLog(state, office('root', [entry('root'), entry('child', act({ waiting: true, action: 'wait' }))]), T0 + 1)
  assert.equal(state.entries.length, 1)
  const other = office('other-root', [entry('other-root'), entry('x', act({ waiting: true, action: 'wait' }))])
  state = reduceActivityLog(state, other, T0 + 2)
  assert.equal(state.rootId, 'other-root')
  assert.deepEqual(state.entries, [])
  assert.equal(state.seq, 0)
  assert.deepEqual(Object.keys(state.tracked), ['other-root', 'x'])
  assert.equal(state.tracked.x.waiting, true)
  assert.equal(reduceActivityLog(state, other, T0 + 3), state)
  state = reduceActivityLog(state, office('other-root', [entry('other-root'), entry('x', act({ action: 'read', turnId: 2 }))]), T0 + 4)
  assert.deepEqual(state.entries.map(item => [item.key, item.type, item.agent.id]), [['wp-activity-1', 'resumed', 'x']])
})

test('the log is bounded to the newest 30 entries with monotonically increasing keys', () => {
  let state = reduceActivityLog(createActivityLog(), office('root', []), T0)
  const present = []
  for (let i = 0; i < 31; i++) {
    present.push(entry('a' + i))
    state = reduceActivityLog(state, office('root', present), T0 + i)
  }
  assert.equal(state.entries.length, MAX_ACTIVITY_ENTRIES)
  assert.equal(state.seq, 31)
  assert.equal(state.entries[0].agent.id, 'a30')
  assert.equal(state.entries[0].key, 'wp-activity-31')
  assert.equal(state.entries[29].agent.id, 'a1')
  assert.equal(state.entries[29].key, 'wp-activity-2')
  assert.equal(state.entries.some(item => item.agent.id === 'a0'), false)
})

test('clearActivityEntries clears history but keeps the baseline so arrivals are not replayed', () => {
  let state = reduceActivityLog(createActivityLog(), office('root', [entry('root')]), T0)
  const busy = office('root', [entry('root'), entry('child')])
  state = reduceActivityLog(state, busy, T0 + 1)
  assert.equal(state.entries.length, 1)
  const before = state
  const cleared = clearActivityEntries(state)
  assert.deepEqual(cleared.entries, [])
  assert.equal(cleared.rootId, state.rootId)
  assert.equal(cleared.seq, state.seq)
  assert.equal(cleared.tracked, state.tracked)
  assert.equal(state.entries.length, 1, 'the previous state stays untouched')
  assert.equal(clearActivityEntries(cleared), cleared)
  assert.equal(reduceActivityLog(cleared, busy, T0 + 2), cleared)
  const next = reduceActivityLog(cleared, office('root', [entry('root'), entry('child', act({ waiting: true, action: 'wait' }))]), T0 + 3)
  assert.deepEqual(next.entries.map(item => [item.key, item.type]), [['wp-activity-2', 'waiting']])
  assert.equal(before.entries.length, 1)
})

test('a non-finite observation time is stored as zero and formatClock pads local time', () => {
  let state = reduceActivityLog(createActivityLog(), office('root', [entry('root')]), T0)
  state = reduceActivityLog(state, office('root', [entry('root'), entry('c')]), Number.NaN)
  assert.equal(state.entries[0].at, 0)
  const local = new Date(2024, 0, 2, 3, 4, 5).getTime()
  assert.equal(formatClock(local), '03:04:05')
  assert.equal(formatClock(new Date(2024, 11, 31, 23, 59, 59).getTime()), '23:59:59')
  assert.equal(formatClock(new Date(2024, 5, 6, 0, 0, 0).getTime()), '00:00:00')
  assert.match(formatClock(Number.NaN), /^\d\d:\d\d:\d\d$/)
})

test('reducers never mutate the previous state or its entries', () => {
  let state = reduceActivityLog(createActivityLog(), office('root', [entry('root'), entry('a')]), T0)
  state = reduceActivityLog(state, office('root', [entry('root'), entry('a', act({ waiting: true, action: 'wait' }))]), T0 + 1)
  const snapshot = JSON.parse(JSON.stringify({ ...state, tracked: undefined }))
  const oldEntries = state.entries
  const oldFirst = state.entries[0]
  reduceActivityLog(state, office('root', [entry('root')], [['a', { ended: 'done' }]]), T0 + 2)
  assert.equal(state.entries, oldEntries)
  assert.equal(state.entries[0], oldFirst)
  assert.deepEqual(JSON.parse(JSON.stringify({ ...state, tracked: undefined })), snapshot)
})

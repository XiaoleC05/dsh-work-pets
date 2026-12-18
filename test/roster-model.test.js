import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildRoster, countRoster, filterRoster, normalizeRosterQuery, rosterStatus,
} from '../src/client/roster-model.js'

function item(id, action = 'think', waiting = false) {
  return {
    agent: { id, depth: id === 'root' ? 0 : 1, parentId: id === 'root' ? null : 'root', mode: 'one-shot', name: id },
    activity: { active: true, action: waiting ? 'wait' : action, waiting },
    todos: null,
  }
}

function legacyOffice() {
  return {
    rootId: 'root',
    busy: new Map([
      ['root', item('root', 'read')],
      ['a', item('a')],
      ['b', item('b')],
      ['c', item('c')],
      ['d', item('d')],
      ['e', item('e')],
      ['f', item('f')],
      ['g', item('g')],
      ['x', item('x')],
    ]),
    seats: { main: 'root', sub1: 'a', sub2: 'b', sub3: null, sub4: 'c', sub5: 'd' },
    overflow: ['e', 'f', 'a', 'ghost'],
  }
}

test('legacy snapshots order main, sub1..sub5, overflow, then stray busy agents', () => {
  const rows = buildRoster(legacyOffice())
  assert.deepEqual(rows.map(row => row.id), ['root', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'x'])
  assert.deepEqual(rows.map(row => row.seatId), ['main', 'sub1', 'sub2', 'sub4', 'sub5', null, null, null, null])
  assert.deepEqual(rows[0].placement, { kind: 'seat', seatId: 'main' })
  assert.deepEqual(rows[1].placement, { kind: 'seat', seatId: 'sub1' })
  assert.deepEqual(rows[5].placement, { kind: 'queue' })
  assert.equal(rows[5].spotId, null)
  assert.equal(rows[0].agent.id, 'root')
  assert.equal(rows[0].activity.action, 'read')
  // Duplicate overflow ids and unknown ids are ignored; stable on repeat.
  assert.deepEqual(buildRoster(legacyOffice()).map(row => row.id), rows.map(row => row.id))
})

test('placements order seats, standby slots and queue, with placement metadata', () => {
  const office = {
    rootId: 'root',
    busy: new Map([
      ['root', item('root')],
      ['a', item('a')], ['b', item('b')], ['c', item('c')], ['d', item('d')], ['e', item('e')],
      ['s1', item('s1')], ['s2', item('s2')], ['q1', item('q1')], ['q2', item('q2')], ['extra', item('extra')],
    ]),
    // Stale legacy fields must not affect placements-capable snapshots.
    seats: { main: 'extra', sub1: 'q1' },
    overflow: ['s1', 'q2'],
    placements: {
      seats: { main: 'root', sub1: 'a', sub2: 'b', sub3: 'c', sub4: 'd', sub5: 'e' },
      standby: { benchB: 's2', benchA: 's1', benchEmpty: null },
      standbyOrder: ['s2', 's1', 'missing'],
      overflow: ['q1', 'q2', 's1'],
    },
  }
  const rows = buildRoster(office)
  assert.deepEqual(rows.map(row => row.id), ['root', 'a', 'b', 'c', 'd', 'e', 's2', 's1', 'q1', 'q2', 'extra'])
  assert.deepEqual(rows.map(row => row.placement), [
    { kind: 'seat', seatId: 'main' },
    { kind: 'seat', seatId: 'sub1' },
    { kind: 'seat', seatId: 'sub2' },
    { kind: 'seat', seatId: 'sub3' },
    { kind: 'seat', seatId: 'sub4' },
    { kind: 'seat', seatId: 'sub5' },
    { kind: 'standby', spotId: 'benchB' },
    { kind: 'standby', spotId: 'benchA' },
    { kind: 'queue' },
    { kind: 'queue' },
    { kind: 'queue' },
  ])
  assert.equal(rows[6].seatId, null)
  assert.equal(rows[6].spotId, 'benchB')
  assert.equal(rows[7].spotId, 'benchA')
  assert.equal(rows[8].spotId, null)
  assert.equal(rows[10].seatId, null)
})

test('standby falls back to mapping insertion order when standbyOrder is absent', () => {
  const office = {
    rootId: 'root',
    busy: new Map([['root', item('root')], ['s1', item('s1')], ['s2', item('s2')]]),
    placements: {
      seats: { main: 'root' },
      standby: { spotFirst: 's1', spotEmpty: null, spotSecond: 's2' },
      overflow: [],
    },
  }
  const rows = buildRoster(office)
  assert.deepEqual(rows.map(row => [row.id, row.placement.kind, row.spotId]), [
    ['root', 'seat', null], ['s1', 'standby', 'spotFirst'], ['s2', 'standby', 'spotSecond'],
  ])
})

test('no seats, no overflow and no busy agents produce an empty roster', () => {
  assert.deepEqual(buildRoster(undefined), [])
  assert.deepEqual(buildRoster({ busy: new Map(), seats: {}, overflow: [] }), [])
  assert.deepEqual(buildRoster({ busy: new Map([['a', item('a')]]), seats: {}, overflow: [], placements: { seats: {}, standby: {}, standbyOrder: [], overflow: [] } }).map(row => row.id), ['a'])
})

test('duplicate seat assignments keep the earliest bucket once', () => {
  const office = {
    rootId: 'root',
    busy: new Map([['a', item('a')], ['b', item('b')]]),
    seats: { main: 'a', sub1: 'a', sub2: 'b' },
    overflow: ['b', 'a'],
  }
  const rows = buildRoster(office)
  assert.deepEqual(rows.map(row => [row.id, row.seatId]), [['a', 'main'], ['b', 'sub2']])
})

test('rosterStatus maps waiting first, then the activity action', () => {
  assert.deepEqual(rosterStatus({ waiting: true, action: 'read' }), { key: 'wait', tone: 'wait' })
  assert.deepEqual(rosterStatus({ waiting: true, action: 'wait' }), { key: 'wait', tone: 'wait' })
  assert.deepEqual(rosterStatus({ waiting: false, action: 'preparing' }), { key: 'preparing', tone: 'run' })
  assert.deepEqual(rosterStatus({ waiting: false, action: 'think' }), { key: 'think', tone: 'run' })
  assert.deepEqual(rosterStatus({ waiting: false, action: 'terminal' }), { key: 'terminal', tone: 'run' })
  assert.deepEqual(rosterStatus({ waiting: false, action: 'idle' }), { key: 'idle', tone: 'run' })
  assert.deepEqual(rosterStatus({}), { key: 'think', tone: 'run' })
  assert.deepEqual(rosterStatus(undefined), { key: 'think', tone: 'run' })
})

test('query normalization uses NFKC, trim and lower-case', () => {
  assert.equal(normalizeRosterQuery('  ＲＥＶＩＥＷ　'), 'review')
  assert.equal(normalizeRosterQuery(null), '')
  assert.equal(normalizeRosterQuery(undefined), '')
  assert.equal(normalizeRosterQuery('  ＡＢＣ '), 'abc')
})

test('filterRoster returns the original rows reference when no filter applies', () => {
  const rows = buildRoster(legacyOffice())
  const nameOf = row => row.agent.name
  assert.equal(filterRoster(rows, { query: '', status: 'all' }, nameOf), rows)
  assert.equal(filterRoster(rows, { query: '   ', status: 'all' }, nameOf), rows)
  assert.equal(filterRoster(rows, undefined, nameOf), rows)
  assert.equal(filterRoster(rows, { query: '', status: 'bogus' }, nameOf), rows)
})

test('filterRoster filters by name and status, including NFKC and case folding', () => {
  const rows = [
    { id: 'a', agent: { name: 'Reviewer' }, activity: { waiting: false, action: 'read' } },
    { id: 'b', agent: { name: 'ＲＥＶＩＥＷＥＲ-2' }, activity: { waiting: true, action: 'wait' } },
    { id: 'c', agent: { name: 'Builder' }, activity: { waiting: false, action: 'write' } },
    { id: 'd', agent: { name: 'review' }, activity: { waiting: false, action: 'preparing' } },
  ]
  const nameOf = row => row.agent.name
  assert.deepEqual(filterRoster(rows, { query: ' review ', status: 'all' }, nameOf).map(row => row.id), ['a', 'b', 'd'])
  assert.deepEqual(filterRoster(rows, { query: '', status: 'waiting' }, nameOf).map(row => row.id), ['b'])
  assert.deepEqual(filterRoster(rows, { query: '', status: 'working' }, nameOf).map(row => row.id), ['a', 'c', 'd'])
  assert.deepEqual(filterRoster(rows, { query: 'reviewer', status: 'working' }, nameOf).map(row => row.id), ['a'])
  assert.deepEqual(filterRoster(rows, { query: 'nobody', status: 'all' }, nameOf), [])
  assert.deepEqual(filterRoster(rows, { query: 'review', status: 'waiting' }, nameOf).map(row => row.id), ['b'])
  assert.deepEqual(filterRoster(null, { query: 'x', status: 'all' }, nameOf), [])
})

test('filterRoster uses a safe fallback when nameOf is omitted', () => {
  const rows = [
    { id: 'a', agent: { name: 'reader' }, activity: { waiting: false } },
    { id: 'b', agent: { label: 'fix tests' }, activity: { waiting: true } },
    { id: 'c', agent: {}, name: 'plain-name', activity: { waiting: false } },
  ]
  assert.deepEqual(filterRoster(rows, { query: 'READ', status: 'all' }).map(row => row.id), ['a'])
  assert.deepEqual(filterRoster(rows, { query: 'plain', status: 'all' }).map(row => row.id), ['c'])
})

test('countRoster partitions all rows into waiting and working', () => {
  const rows = [
    { activity: { waiting: true } },
    { activity: { waiting: false } },
    { activity: {} },
    {},
  ]
  assert.deepEqual(countRoster(rows), { all: 4, waiting: 1, working: 3 })
  assert.deepEqual(countRoster([]), { all: 0, waiting: 0, working: 0 })
  assert.deepEqual(countRoster(null), { all: 0, waiting: 0, working: 0 })
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createOfficeStore } from '../src/client/office-store.js'

const manifest = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'))

function ready(values) { return { state: 'ready', values } }
function fixture() {
  return {
    byId: {
      root: { origin: 'main', running: false, projectionValues: {} },
      child: { origin: 'subagent', parentId: 'root', running: true, projectionValues: {} },
    },
    ids: ['root', 'child'],
    projectionsBySession: {
      root: ready({ subagentCatalog: [{ id: 'child', mode: 'one-shot', name: 'reader' }] }),
      child: ready({ workPets: { active: true, since: 10, tool: 'read', parallel: 1, ended: null } }),
    },
  }
}

test('the root tree includes active children in a stable snapshot', () => {
  const list = fixture()
  const status = new Map([['root', { running: false }], ['child', { running: true }]])
  const sessions = { list: { getSnapshot: () => list, subscribe: () => () => {} }, refreshProjections: async () => {} }
  const statusSource = { getSnapshot: () => status, subscribe: () => () => {} }
  const office = createOfficeStore('root', sessions, statusSource)
  const first = office.getSnapshot()
  assert.equal(first.seats.sub1, 'child')
  assert.equal(first.busy.get('child').activity.action, 'read')
  assert.equal(office.getSnapshot(), first)
})

test('snapshot reads stay pure and updates publish through subscriptions', () => {
  const list = fixture()
  let status = new Map([['root', { running: false }], ['child', { running: true }]])
  const listListeners = new Set()
  const statusListeners = new Set()
  let listReads = 0
  let statusReads = 0
  const sessions = {
    list: {
      getSnapshot() { listReads++; return list },
      subscribe(listener) { listListeners.add(listener); return () => listListeners.delete(listener) },
    },
    refreshProjections: async () => {},
  }
  const statusSource = {
    getSnapshot() { statusReads++; return status },
    subscribe(listener) { statusListeners.add(listener); return () => statusListeners.delete(listener) },
  }
  const office = createOfficeStore('root', sessions, statusSource)
  const first = office.getSnapshot()
  assert.equal(office.getSnapshot(), first)
  assert.equal(listReads, 1)
  assert.equal(statusReads, 1)
  let published = 0
  const unsubscribe = office.subscribe(() => { published++ })
  assert.equal(published, 0)
  status = new Map([['root', { running: false }], ['child', { running: false }]])
  for (const listener of statusListeners) listener()
  assert.equal(published, 1)
  assert.notEqual(office.getSnapshot(), first)
  assert.equal(office.getSnapshot().busy.has('child'), false)
  unsubscribe()
})

test('a selected nested session resolves to the main office root', () => {
  const list = fixture()
  list.byId.selected = { origin: 'subagent', parentId: 'child', running: false }
  list.ids.push('selected')
  list.projectionsBySession.selected = ready({})
  const sessions = { list: { getSnapshot: () => list, subscribe: () => () => {} }, refreshProjections: async () => {} }
  const status = { getSnapshot: () => new Map(), subscribe: () => () => {} }
  assert.equal(createOfficeStore('selected', sessions, status).getSnapshot().rootId, 'root')
})

test('a fresh ready projection clears a previous refresh error', async () => {
  const list = fixture()
  list.projectionsBySession.child = { state: 'idle', values: {} }
  const listListeners = new Set()
  const status = new Map([['root', { running: false }], ['child', { running: true }]])
  const sessions = {
    list: {
      getSnapshot: () => list,
      subscribe(listener) { listListeners.add(listener); return () => listListeners.delete(listener) },
    },
    refreshProjections: async () => { throw new Error('temporary failure') },
  }
  const statusSource = { getSnapshot: () => status, subscribe: () => () => {} }
  const office = createOfficeStore('root', sessions, statusSource)
  const unsubscribe = office.subscribe(() => {})
  await new Promise(resolve => setImmediate(resolve))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(office.getSnapshot().error, true)

  list.projectionsBySession.child = ready({
    workPets: { active: false, since: null, tool: null, parallel: 0, ended: null },
  })
  for (const listener of listListeners) listener()

  assert.equal(office.getSnapshot().error, false)
  unsubscribe()
})

test('projection refresh retries stop after the bounded attempt count', async () => {
  const list = fixture()
  list.projectionsBySession.child = { state: 'idle', values: {} }
  let calls = 0
  const sessions = {
    list: { getSnapshot: () => list, subscribe: () => () => {} },
    refreshProjections: async () => {
      calls++
      throw new Error('temporary failure')
    },
  }
  const status = { getSnapshot: () => new Map([['child', { running: true }]]), subscribe: () => () => {} }
  const office = createOfficeStore('root', sessions, status)
  const unsubscribe = office.subscribe(() => {})
  await new Promise(resolve => setTimeout(resolve, 1000))

  assert.equal(calls, 3)
  assert.equal(office.getSnapshot().error, true)
  unsubscribe()
})

test('turnId flows through active activity and ended outcomes', () => {
  const list = fixture()
  list.projectionsBySession.child = ready({
    workPets: { active: true, since: 10, turnId: 4, tool: 'read', parallel: 1, ended: null },
  })
  let status = new Map([['root', { running: false }], ['child', { running: true }]])
  const statusListeners = new Set()
  const sessions = {
    list: { getSnapshot: () => list, subscribe: () => () => {} },
    refreshProjections: async () => {},
  }
  const statusSource = {
    getSnapshot: () => status,
    subscribe(listener) { statusListeners.add(listener); return () => statusListeners.delete(listener) },
  }
  const office = createOfficeStore('root', sessions, statusSource)
  const first = office.getSnapshot()
  assert.equal(first.busy.get('child').activity.turnId, 4)
  assert.equal(office.getSnapshot(), first)
  office.subscribe(() => {})
  list.projectionsBySession.child = ready({
    workPets: { active: false, since: 10, turnId: 4, tool: null, parallel: 0, ended: 'done' },
  })
  status = new Map([['root', { running: false }], ['child', { running: false }]])
  for (const listener of statusListeners) listener()
  assert.deepEqual(office.getSnapshot().outcomes.get('child'), { ended: 'done', since: 10, turnId: 4 })
  assert.equal(office.getSnapshot().busy.has('child'), false)
})

test('store plans seats, standby lobby, overflow and stable personas', () => {
  const count = 9
  const children = Array.from({ length: count }, (_, index) => ({
    id: 'c' + (index + 1), mode: 'one-shot', name: 'agent-' + (index + 1), createdAt: index,
  }))
  const byId = { root: { origin: 'main', running: false, projectionValues: {} } }
  const projectionsBySession = {
    root: ready({ subagentCatalog: children }),
  }
  for (const child of children) {
    byId[child.id] = { origin: 'subagent', parentId: 'root', running: true, projectionValues: {} }
    projectionsBySession[child.id] = ready({
      workPets: { active: true, since: 10, turnId: 1, tool: 'read', parallel: 1, ended: null },
    })
  }
  const list = { byId, ids: ['root', ...children.map(child => child.id)], projectionsBySession }
  let status = new Map([['root', { running: false }], ...children.map(child => [child.id, { running: true }])])
  const statusListeners = new Set()
  const sessions = { list: { getSnapshot: () => list, subscribe: () => () => {} }, refreshProjections: async () => {} }
  const statusSource = {
    getSnapshot: () => status,
    subscribe(listener) { statusListeners.add(listener); return () => statusListeners.delete(listener) },
  }
  const office = createOfficeStore('root', sessions, statusSource, { manifest })
  const first = office.getSnapshot()
  assert.deepEqual(first.seats, { main: null, sub1: 'c1', sub2: 'c2', sub3: 'c3', sub4: 'c4', sub5: 'c5' })
  assert.deepEqual(first.placements.standby, { 'standby-1': 'c6', 'standby-2': 'c7', 'standby-3': 'c8' })
  assert.deepEqual(first.placements.standbyOrder, ['c6', 'c7', 'c8'])
  assert.deepEqual(first.placements.overflow, ['c9'])
  assert.deepEqual(Object.fromEntries(first.personas), {
    c1: 'marvis', c2: 'marvis', c3: 'marvis', c4: 'marvis', c5: 'marvis',
    c6: 'marvis', c7: 'marvis', c8: 'marvis', c9: 'marvis',
  })
  assert.equal(office.getSnapshot(), first)

  office.subscribe(() => {})
  projectionsBySession.c1 = ready({
    workPets: { active: false, since: 10, turnId: 1, tool: null, parallel: 0, ended: 'done' },
  })
  status = new Map(status)
  status.set('c1', { running: false })
  for (const listener of statusListeners) listener()
  const next = office.getSnapshot()
  assert.notEqual(next, first)
  assert.equal(next.placements.seats.sub1, 'c6', 'front of the waiting queue takes the freed desk')
  assert.deepEqual(next.placements.standby, { 'standby-1': 'c9', 'standby-2': 'c7', 'standby-3': 'c8' })
  assert.deepEqual(next.placements.standbyOrder, ['c7', 'c8', 'c9'])
  assert.deepEqual(next.placements.overflow, [])
  assert.equal(next.personas.get('c6'), 'marvis', 'promotion never changes an agent persona')
  assert.equal(next.personas.get('c9'), 'marvis')
  assert.equal(next.overflow.length, 0)
})

test('store reduces pendingInteraction to its wait kind before building activity', () => {
  const list = fixture()
  let kindReads = 0
  let forbiddenReads = 0
  const pending = {
    get kind() { kindReads++; return 'plan-review' },
    get questions() { forbiddenReads++; throw new Error('questions must not be read') },
    get reason() { forbiddenReads++; throw new Error('reason must not be read') },
    get displayReason() { forbiddenReads++; throw new Error('displayReason must not be read') },
    get toolName() { forbiddenReads++; throw new Error('toolName must not be read') },
  }
  const status = new Map([['root', { running: false }], ['child', { running: true, pendingInteraction: pending }]])
  const sessions = { list: { getSnapshot: () => list, subscribe: () => () => {} }, refreshProjections: async () => {} }
  const office = createOfficeStore('root', sessions, { getSnapshot: () => status, subscribe: () => () => {} })
  const snapshot = office.getSnapshot()
  assert.equal(snapshot.busy.get('child').activity.waitKind, 'plan-review')
  assert.equal(snapshot.busy.get('child').activity.waiting, true)
  assert.equal(forbiddenReads, 0)
  assert.ok(kindReads >= 1)
  assert.equal(JSON.stringify([...snapshot.busy.values()]).includes('pendingInteraction'), false)
  assert.equal(JSON.stringify([...snapshot.busy.values()]).includes('questions'), false)
})

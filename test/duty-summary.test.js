import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summarizeDuty } from '../src/client/duty-summary.js'

function office(items) {
  return { busy: new Map(items) }
}

test('an empty or missing office has no active work and no recent results', () => {
  assert.deepEqual(summarizeDuty(office([]), 0), {
    waiting: 0, working: 0, active: 0, recent: 0, allIdle: true,
  })
  assert.deepEqual(summarizeDuty(undefined, undefined), {
    waiting: 0, working: 0, active: 0, recent: 0, allIdle: true,
  })
  assert.deepEqual(summarizeDuty({ busy: null }, null), {
    waiting: 0, working: 0, active: 0, recent: 0, allIdle: true,
  })
})

test('waiting and working are mutually exclusive and preparing counts as working', () => {
  const summary = summarizeDuty(office([
    ['root', { activity: { waiting: false, active: true, action: 'terminal' } }],
    ['child-a', { activity: { waiting: true, active: true, action: 'wait' } }],
    ['child-b', { activity: { waiting: true, active: true, action: 'read' } }],
    ['child-c', { activity: { waiting: false, active: true, action: 'preparing' } }],
    ['child-d', { activity: { waiting: false, active: true, action: 'think' } }],
  ]), 0)
  assert.deepEqual(summary, { waiting: 2, working: 3, active: 5, recent: 0, allIdle: false })
})

test('recent results are counted independently from busy agents', () => {
  const empty = summarizeDuty(office([]), 2)
  assert.deepEqual(empty, { waiting: 0, working: 0, active: 0, recent: 2, allIdle: false })
  const busy = summarizeDuty(office([['a', { activity: { waiting: false, active: true, action: 'read' } }]]), 3)
  assert.equal(busy.recent, 3)
  assert.equal(busy.active, 1)
  assert.equal(busy.allIdle, false)
})

test('illegal notice counts collapse to zero and positive fractions truncate', () => {
  for (const bad of [undefined, null, NaN, Infinity, -Infinity, -1, -0.1, '2', {}, [], true]) {
    assert.equal(summarizeDuty(office([]), bad).recent, 0, String(bad))
  }
  assert.equal(summarizeDuty(office([]), 2.9).recent, 2)
  assert.equal(summarizeDuty(office([]), 0).recent, 0)
})

test('summarizeDuty does not mutate the snapshot', () => {
  const items = [['root', { activity: { waiting: true } }]]
  const snapshot = office(items)
  summarizeDuty(snapshot, 1)
  assert.equal(snapshot.busy.size, 1)
  assert.equal(snapshot.busy.get('root').activity.waiting, true)
})

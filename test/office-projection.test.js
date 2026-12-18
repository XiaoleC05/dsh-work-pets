import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, endKind, init, stateSchema, view, viewSchema, MAX_OPEN_CALLS, STATE_VERSION, workPetsProjection } from '../src/host/office-projection.js'
import { leadingCategory, toolCategory } from '../src/host/tool-category.js'

const ev = (type, data, time = 1000) => ({ type, seq: 1, time, data })
const fold = events => events.reduce(apply, init())
const call = (callId, name, time) => ev('tool/call', { turn: 1, step: 1, callId, name, arguments: { command: 'rm -rf /secret/path' } }, time)
const result = (toolCallId, time) => ev('tool/result', { turn: 1, step: 1, message: { role: 'tool', toolCallId, content: 'secret body', isError: true } }, time)

test('tool categories', () => {
  assert.equal(toolCategory('pwsh'), 'terminal')
  assert.equal(toolCategory('execute_bash'), 'terminal')
  assert.equal(toolCategory('mcp__terminal__terminal_exec'), 'terminal')
  assert.equal(toolCategory('edit'), 'write')
  assert.equal(toolCategory('grep'), 'read')
  assert.equal(toolCategory('web_fetch'), 'net')
  assert.equal(toolCategory('timeline_tasks'), 'work')
  assert.equal(toolCategory(undefined), 'work')
  assert.equal(leadingCategory(['net', 'read', 'write']), 'write')
  assert.equal(leadingCategory(['read', 'terminal']), 'terminal')
  assert.equal(leadingCategory([]), null)
})

test('unrelated events keep the state reference', () => {
  const state = fold([ev('turn/start', { turn: 1 })])
  assert.equal(apply(state, ev('assistant/delta', { text: 'x' })), state)
  assert.equal(apply(state, result('missing')), state)
})

test('parallel calls pair by toolCallId and pick the leading category', () => {
  let state = fold([ev('turn/start', { turn: 1 }, 10), call('a', 'read', 20), call('b', 'pwsh', 30)])
  assert.deepEqual(view(state), { active: true, turnId: 1, since: 10, tool: 'terminal', parallel: 2, ended: null, endedAt: null })
  state = apply(state, result('b', 40))
  assert.equal(view(state).tool, 'read')
  assert.equal(apply(state, call('a', 'write', 50)), state, 'duplicate call id ignored')
  state = apply(state, result('a', 60))
  assert.equal(view(state).tool, null)
  assert.equal(view(state).parallel, 0)
})

test('turn end kinds', () => {
  const cases = { completed: 'done', forked: 'done', error: 'failed', 'max-tokens': 'failed', aborted: 'cancelled', interrupted: 'cancelled', blocked: 'blocked', unknown: 'failed' }
  for (const [kind, expected] of Object.entries(cases)) assert.equal(endKind({ kind }), expected)
  const state = fold([ev('turn/start', {}, 1), call('a', 'read', 2), ev('turn/end', { turn: 1, reason: { kind: 'aborted' } }, 3)])
  assert.deepEqual(view(state), { active: false, turnId: 1, since: 1, tool: null, parallel: 0, ended: 'cancelled', endedAt: 3 })
})

test('missing result is cleared by the next turn', () => {
  const state = fold([ev('turn/start', {}, 1), call('a', 'read', 2), ev('turn/start', {}, 5)])
  assert.deepEqual(state.calls, {})
})

test('state and view hold no payloads and pass the schemas', () => {
  const state = fold([ev('turn/start', {}, 1), call('a', 'pwsh', 2)])
  const text = JSON.stringify([state, view(state)])
  for (const secret of ['rm -rf', 'secret', 'pwsh', 'command']) assert.ok(!text.includes(secret), secret)
  assert.equal(stateSchema.parse(JSON.parse(JSON.stringify(state))).turn, true)
  assert.equal(viewSchema.parse(view(state)).tool, 'terminal')
  assert.equal(view(state), view(state), 'view reference is stable')
})

test('schemas reject extra or malformed fields', () => {
  const good = { turn: false, turnId: 0, since: null, calls: {}, ended: null, endedAt: null }
  assert.throws(() => stateSchema.parse({ ...good, command: 'x' }))
  assert.throws(() => stateSchema.parse({ ...good, toString: 'x' }), 'prototype keys are not fields')
  assert.throws(() => stateSchema.parse({ ...good, calls: { a: 'shell' } }))
  assert.throws(() => stateSchema.parse({ ...good, ended: 'weird' }))
  assert.throws(() => viewSchema.parse({ active: true, turnId: 1, since: 1, tool: 'read', parallel: 1, ended: null, endedAt: null, path: '/x' }))
})

test('open call table is bounded', () => {
  let state = fold([ev('turn/start', {}, 1)])
  for (let i = 0; i < MAX_OPEN_CALLS + 5; i++) state = apply(state, call(`c${i}`, 'read', 2))
  assert.equal(Object.keys(state.calls).length, MAX_OPEN_CALLS)
  stateSchema.parse(state)
})

test('calls outside a turn are ignored', () => {
  const state = init()
  assert.equal(apply(state, call('a', 'read', 1)), state)
})

test('same-millisecond turn/start events still get distinct turnIds', () => {
  const ids = []
  let state = init()
  assert.equal(state.turnId, 0)
  assert.equal(view(state).turnId, 0)
  for (let i = 0; i < 3; i++) {
    state = apply(state, ev('turn/start', {}, 1000))
    ids.push(state.turnId)
    assert.equal(view(state).turnId, state.turnId)
  }
  assert.deepEqual(ids, [1, 2, 3])
})

test('turnId increments only on turn/start and survives the end of a turn', () => {
  let state = apply(init(), ev('turn/start', {}, 10))
  state = apply(state, call('a', 'read', 20))
  assert.equal(state.turnId, 1, 'tool/call keeps turnId')
  state = apply(state, result('a', 30))
  assert.equal(state.turnId, 1, 'tool/result keeps turnId')
  state = apply(state, ev('turn/end', { reason: { kind: 'completed' } }, 40))
  assert.equal(state.turnId, 1, 'turn/end keeps turnId')
  const ended = state
  assert.equal(view(ended).turnId, 1, 'ended view keeps the latest turnId')
  assert.equal(apply(ended, ev('assistant/delta', { text: 'x' }, 50)), ended)
  state = apply(ended, ev('turn/start', {}, 1000))
  assert.equal(state.turnId, 2, 'next turn continues from the ended turn')
  assert.equal(view(state).turnId, 2)
  assert.equal(view(ended).turnId, 1, 'cached older view keeps its own turnId')
  assert.equal(view(state), view(state), 'view reference is still stable')
})

test('schemas reject malformed, missing or negative turnId', () => {
  const goodState = { turn: false, turnId: 0, since: null, calls: {}, ended: null, endedAt: null }
  const goodView = { active: false, turnId: 0, since: null, tool: null, parallel: 0, ended: null, endedAt: null }
  assert.equal(stateSchema.parse(goodState).turnId, 0)
  assert.equal(viewSchema.parse(goodView).turnId, 0)
  for (const bad of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '1', null, undefined]) {
    assert.throws(() => stateSchema.parse({ ...goodState, turnId: bad }), TypeError, `state turnId ${String(bad)}`)
    assert.throws(() => viewSchema.parse({ ...goodView, turnId: bad }), TypeError, `view turnId ${String(bad)}`)
  }
  const { turnId: _stateTurnId, ...stateWithoutTurnId } = goodState
  const { turnId: _viewTurnId, ...viewWithoutTurnId } = goodView
  assert.throws(() => stateSchema.parse(stateWithoutTurnId), TypeError, 'state turnId is required')
  assert.throws(() => viewSchema.parse(viewWithoutTurnId), TypeError, 'view turnId is required')
})

test('state version is 2 for the wire shape change', () => {
  assert.equal(STATE_VERSION, 2)
  assert.equal(workPetsProjection.stateVersion, 2)
  assert.equal(workPetsProjection.stateSchema, stateSchema)
  assert.equal(workPetsProjection.wire.viewSchema, viewSchema)
  const state = fold([ev('turn/start', {}, 1)])
  assert.equal(stateSchema.parse(state).turnId, 1)
  assert.equal(viewSchema.parse(view(state)).turnId, 1)
})

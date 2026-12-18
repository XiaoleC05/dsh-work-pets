import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, endKind, init, stateSchema, view, viewSchema, MAX_OPEN_CALLS, STATE_VERSION, workPetsProjection } from '../src/host/office-projection.js'
import { leadingCategory, toolCategory } from '../src/host/tool-category.js'

const ev = (type, data, time = 1000, extra = {}) => ({ type, seq: 1, time, data, ...extra })
const fold = events => events.reduce(apply, init())
const call = (callId, name, time) => ev('tool/call', { turn: 1, step: 1, callId, name, arguments: { command: 'rm -rf /secret/path' } }, time)
const result = (toolCallId, time, { isError = true, surfaceOp = 'append', data = {} } = {}) => ev(
  'tool/result',
  { turn: 1, step: 1, message: { role: 'tool', toolCallId, content: 'secret body', isError }, ...data },
  time,
  surfaceOp === 'omit' ? {} : { surfaceOp },
)

const IDLE_STATE = {
  turn: false, turnId: 0, since: null, calls: {}, ended: null, endedAt: null,
  hostTurn: null, step: null, stepSince: null, stepCount: 0, callCount: 0, failedCount: 0,
}
const IDLE_VIEW = {
  active: false, turnId: 0, since: null, tool: null, parallel: 0, ended: null, endedAt: null,
  hostTurn: null, step: null, stepSince: null, stepCount: 0, callCount: 0, failedCount: 0,
}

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

test('init is the zeroed v3 state and view', () => {
  assert.deepEqual(init(), IDLE_STATE)
  assert.deepEqual(view(init()), IDLE_VIEW)
  assert.equal(view(init()), view(init()), 'idle view is cached')
  assert.equal(stateSchema.parse(init()), init())
  assert.equal(viewSchema.parse(view(init())).failedCount, 0)
})

test('unrelated events keep the state reference', () => {
  const state = fold([ev('turn/start', { turn: 1 })])
  assert.equal(apply(state, ev('assistant/delta', { text: 'x' })), state)
  assert.equal(apply(state, ev('assistant/message', { message: { content: 'secret' } })), state)
  assert.equal(apply(state, result('missing', 50, { isError: false })), state, 'success result without an open call is a no-op')
  assert.equal(apply(state, result('missing', 51, { surfaceOp: 'omit' })), state, 'missing surfaceOp never counts')
  assert.equal(apply(state, result('missing', 52, { surfaceOp: { op: 'replace', startSeq: 1, endSeq: 1 } })), state, 'replace never counts')
})

test('parallel calls pair by toolCallId and pick the leading category', () => {
  let state = fold([ev('turn/start', { turn: 1 }, 10), call('a', 'read', 20), call('b', 'pwsh', 30)])
  assert.deepEqual(view(state), { ...IDLE_VIEW, active: true, turnId: 1, since: 10, tool: 'terminal', parallel: 2, hostTurn: 1, callCount: 2 })
  state = apply(state, result('b', 40))
  assert.equal(view(state).tool, 'read')
  assert.equal(view(state).failedCount, 1)
  const beforeDuplicate = state
  state = apply(state, call('a', 'write', 50))
  assert.notEqual(state, beforeDuplicate, 'a repeated tool/call event still increments callCount')
  assert.equal(state.calls, beforeDuplicate.calls, 'open-call table is unchanged by a duplicate')
  assert.equal(view(state).tool, 'read')
  assert.equal(view(state).parallel, 1)
  assert.equal(view(state).callCount, beforeDuplicate.callCount + 1)
  state = apply(state, result('a', 60))
  assert.deepEqual(view(state), { ...IDLE_VIEW, active: true, turnId: 1, since: 10, hostTurn: 1, callCount: 3, failedCount: 2 })
})

test('turn end kinds preserve counters and clear step state', () => {
  const cases = { completed: 'done', forked: 'done', error: 'failed', 'max-tokens': 'failed', aborted: 'cancelled', interrupted: 'cancelled', blocked: 'blocked', unknown: 'failed' }
  for (const [kind, expected] of Object.entries(cases)) assert.equal(endKind({ kind }), expected)
  const state = fold([
    ev('turn/start', { turn: 4 }, 1),
    ev('step/start', { turn: 4, step: 1 }, 2),
    call('a', 'read', 3),
    ev('turn/end', { turn: 4, reason: { kind: 'aborted' } }, 4),
  ])
  assert.deepEqual(view(state), { ...IDLE_VIEW, turnId: 1, since: 1, ended: 'cancelled', endedAt: 4, hostTurn: 4, stepCount: 1, callCount: 1 })
})

test('hostTurn records only a legal turn/start.turn and survives until the next turn', () => {
  let state = apply(init(), ev('turn/start', { turn: 7 }, 10))
  assert.equal(state.hostTurn, 7)
  assert.equal(view(state).hostTurn, 7)
  state = apply(state, ev('step/start', { turn: 7, step: 1 }, 11))
  state = apply(state, call('a', 'read', 12))
  state = apply(state, result('a', 13))
  state = apply(state, ev('turn/end', { turn: 7, reason: { kind: 'completed' } }, 14))
  assert.equal(state.hostTurn, 7, 'hostTurn survives turn end')
  assert.equal(view(state).hostTurn, 7)
  assert.equal(state.stepCount, 1)
  assert.equal(state.callCount, 1)
  assert.equal(state.failedCount, 1)
  for (const [turn, expected] of [
    [undefined, null], [-1, null], [1.5, null], ['2', null], [true, null],
    [Number.MAX_SAFE_INTEGER + 1, null], [0, 0], [9, 9],
  ]) {
    const started = apply(init(), ev('turn/start', turn === undefined ? {} : { turn }, 20))
    assert.equal(started.hostTurn, expected, `hostTurn for ${String(turn)}`)
    assert.equal(view(started).hostTurn, expected)
    stateSchema.parse(started)
  }
})

test('step lifecycle tracks the current step and clears only a matching step end', () => {
  let state = fold([ev('turn/start', { turn: 3 }, 10)])
  assert.equal(state.step, null)
  assert.equal(state.stepSince, null)
  assert.equal(state.stepCount, 0)

  state = apply(state, ev('step/start', { turn: 3, step: 1 }, 11))
  assert.deepEqual({ step: state.step, stepSince: state.stepSince, stepCount: state.stepCount }, { step: 1, stepSince: 11, stepCount: 1 })

  state = apply(state, ev('step/start', { turn: 3, step: 2 }, 20))
  assert.equal(state.step, 2)
  assert.equal(state.stepSince, 20)
  assert.equal(state.stepCount, 2)
  assert.equal(apply(state, ev('step/end', { turn: 3, step: 1 }, 25)), state, 'a stale step end is ignored')

  state = apply(state, ev('step/end', { turn: 3, step: 2 }, 30))
  assert.deepEqual({ step: state.step, stepSince: state.stepSince, stepCount: state.stepCount }, { step: null, stepSince: null, stepCount: 2 })
  assert.equal(apply(state, ev('step/end', { turn: 3, step: 2 }, 31)), state, 'an already cleared step end is a no-op')

  state = apply(state, ev('step/start', { turn: 3, step: -1 }, 40))
  assert.equal(state.step, null, 'an invalid step number becomes null')
  assert.equal(state.stepSince, 40)
  assert.equal(state.stepCount, 3)
  assert.equal(view(state).step, null)
  assert.equal(view(state).stepSince, 40)
  assert.equal(view(state).stepCount, 3)

  state = apply(state, ev('step/end', { turn: 3, step: 99 }, 45))
  assert.equal(state.step, null)
  assert.equal(state.stepSince, null, 'a turn with no current step still clears stepSince')
  assert.equal(state.stepCount, 3)

  state = apply(state, ev('step/start', { turn: 3, step: 3 }, 50))
  assert.equal(state.step, 3)
  assert.equal(state.stepSince, 50)
  assert.equal(state.stepCount, 4)
  const stepView = view(state)
  assert.equal(stepView.step, 3)
  assert.equal(stepView.stepSince, 50)
  assert.equal(stepView.stepCount, 4)

  const ended = apply(state, ev('turn/end', { turn: 3, reason: { kind: 'completed' } }, 60))
  assert.equal(ended.step, null)
  assert.equal(ended.stepSince, null)
  assert.equal(ended.stepCount, 4)
  assert.equal(view(ended).step, null)
  assert.equal(view(ended).stepCount, 4)
  assert.equal(view(state), stepView, 'an older state keeps its cached view')
  assert.equal(stepView.step, 3)
  stateSchema.parse(ended)
  viewSchema.parse(view(ended))
})

test('callCount counts every in-turn tool/call even beyond the bounded open-call table', () => {
  let state = fold([ev('turn/start', { turn: 1 }, 1)])
  for (let i = 0; i < MAX_OPEN_CALLS + 5; i++) state = apply(state, call(`c${i}`, 'read', 2 + i))
  assert.equal(Object.keys(state.calls).length, MAX_OPEN_CALLS)
  assert.equal(state.callCount, MAX_OPEN_CALLS + 5)
  assert.equal(view(state).parallel, MAX_OPEN_CALLS)
  assert.equal(view(state).callCount, MAX_OPEN_CALLS + 5)

  const callsBefore = state.calls
  const counted = state.callCount
  state = apply(state, call('c0', 'write', 100))
  assert.equal(state.callCount, counted + 1, 'a duplicate call event still counts')
  assert.equal(state.calls, callsBefore, 'a duplicate call does not rewrite the open-call table')

  state = apply(state, call('bad id with spaces', 'read', 101))
  assert.equal(state.callCount, counted + 2, 'an invalid call id still counts')
  assert.equal(state.calls, callsBefore, 'an invalid call id is not tracked as open')

  state = apply(state, ev('tool/call', { turn: 1, step: 1, name: 'read' }, 102))
  assert.equal(state.callCount, counted + 3, 'a missing callId still counts')
  assert.equal(state.calls, callsBefore)

  state = apply(state, ev('tool/call', { turn: 1, step: 1, callId: 123, name: 'read' }, 103))
  assert.equal(state.callCount, counted + 4, 'a non-string callId still counts')
  assert.equal(state.calls, callsBefore)
  assert.equal(Object.keys(state.calls).length, MAX_OPEN_CALLS)

  stateSchema.parse(state)
  viewSchema.parse(view(state))
})

test('append error results count failures without a matching tool/call', () => {
  let state = fold([ev('turn/start', { turn: 1 }, 1)])
  state = apply(state, result('ghost', 2))
  assert.equal(state.failedCount, 1)
  assert.equal(state.callCount, 0)
  assert.equal(state.turn, true)
  assert.equal(view(state).failedCount, 1)
  assert.equal(Object.hasOwn(state.calls, 'ghost'), false)

  state = apply(state, result('ghost-2', 3))
  assert.equal(state.failedCount, 2, 'each append error result counts independently of open calls')
  assert.equal(Object.keys(state.calls).length, 0)
  stateSchema.parse(state)
  viewSchema.parse(view(state))
})

test('paired append results clear open calls and only isError true increments failedCount', () => {
  let state = fold([ev('turn/start', { turn: 1 }, 1), call('a', 'read', 2)])
  state = apply(state, result('a', 3, { isError: false }))
  assert.equal(Object.hasOwn(state.calls, 'a'), false)
  assert.equal(state.failedCount, 0, 'a successful append result clears its call without counting a failure')
  assert.equal(state.callCount, 1)

  state = apply(state, call('b', 'pwsh', 4))
  state = apply(state, result('b', 5))
  assert.equal(Object.hasOwn(state.calls, 'b'), false)
  assert.equal(state.failedCount, 1)
  assert.equal(view(state).parallel, 0)
  assert.equal(view(state).tool, null)
  stateSchema.parse(state)
  viewSchema.parse(view(state))
})

test('only append error results count; replacements and missing surfaceOp never double count', () => {
  let state = fold([ev('turn/start', { turn: 1 }, 1), call('a', 'read', 2)])
  state = apply(state, result('a', 3))
  assert.equal(state.failedCount, 1)
  assert.equal(Object.hasOwn(state.calls, 'a'), false)
  const settled = state

  const replace = { op: 'replace', startSeq: 1, endSeq: 3 }
  assert.equal(apply(settled, result('a', 4, { surfaceOp: replace })), settled, 'a replace result is ignored')
  assert.equal(apply(settled, result('a', 5, { surfaceOp: 'omit' })), settled, 'a result without surfaceOp is not counted')

  const truthyError = ev('tool/result', {
    turn: 1, step: 1, message: { role: 'tool', toolCallId: 'ghost', content: 'secret body', isError: 1 },
  }, 6, { surfaceOp: 'append' })
  assert.equal(apply(settled, truthyError), settled, 'a truthy but non-boolean isError is not a failure')

  const missingFlag = ev('tool/result', {
    turn: 1, step: 1, message: { role: 'tool', toolCallId: 'ghost', content: 'secret body' },
  }, 7, { surfaceOp: 'append' })
  assert.equal(apply(settled, missingFlag), settled, 'an absent isError is not a failure')

  let open = fold([ev('turn/start', { turn: 1 }, 1), call('b', 'read', 2)])
  open = apply(open, result('b', 3, { surfaceOp: 'omit' }))
  assert.equal(Object.hasOwn(open.calls, 'b'), false, 'open-call cleanup still pairs by toolCallId without surfaceOp')
  assert.equal(open.failedCount, 0)

  let openReplace = fold([ev('turn/start', { turn: 1 }, 1), call('c', 'read', 2)])
  openReplace = apply(openReplace, result('c', 3, { surfaceOp: replace }))
  assert.equal(Object.hasOwn(openReplace.calls, 'c'), false, 'open-call cleanup still pairs by toolCallId on replace')
  assert.equal(openReplace.failedCount, 0)
})

test('in-turn events outside a turn leave state unchanged', () => {
  const idle = init()
  assert.equal(apply(idle, call('a', 'read', 1)), idle)
  assert.equal(apply(idle, ev('step/start', { turn: 1, step: 1 }, 2)), idle)
  assert.equal(apply(idle, ev('step/end', { turn: 1, step: 1 }, 3)), idle)
  assert.equal(apply(idle, result('ghost', 4)), idle)

  const ended = fold([ev('turn/start', { turn: 1 }, 1), ev('turn/end', { turn: 1, reason: { kind: 'completed' } }, 2)])
  assert.equal(ended.turn, false)
  assert.equal(apply(ended, call('a', 'read', 3)), ended)
  assert.equal(apply(ended, ev('step/start', { turn: 1, step: 1 }, 4)), ended)
  assert.equal(apply(ended, ev('step/end', { turn: 1, step: 1 }, 5)), ended)
  assert.equal(apply(ended, result('ghost', 6)), ended)
  assert.equal(ended.stepCount, 0)
  assert.equal(ended.callCount, 0)
  assert.equal(ended.failedCount, 0)
})

test('missing result is cleared and counters reset by the next turn', () => {
  let state = fold([ev('turn/start', {}, 1), call('a', 'read', 2), ev('step/start', { turn: 1, step: 1 }, 3)])
  state = apply(state, ev('turn/start', { turn: 2 }, 5))
  assert.deepEqual(state.calls, {})
  assert.equal(state.callCount, 0)
  assert.equal(state.failedCount, 0)
  assert.equal(state.stepCount, 0)
  assert.equal(state.step, null)
  assert.equal(state.stepSince, null)
  assert.equal(state.ended, null)
  assert.equal(state.endedAt, null)
  assert.equal(state.hostTurn, 2)
})

test('state and view hold no payloads and pass the schemas', () => {
  let state = fold([ev('turn/start', { turn: 1 }, 1), call('a', 'pwsh', 2), ev('step/start', { turn: 1, step: 1 }, 3)])
  state = apply(state, result('a', 4, {
    data: {
      error: { name: 'Boom', code: 'E', reason: 'secret error reason' },
      meta: { path: '/secret/meta/path', diff: 'secret diff' },
    },
  }))
  state = apply(state, ev('turn/end', {
    turn: 1,
    reason: { kind: 'error', error: { message: 'secret failure message', code: 'UNKNOWN' }, reason: 'secret hook cause' },
  }, 5))
  const text = JSON.stringify([state, view(state)])
  for (const forbidden of ['rm -rf', 'secret', 'pwsh', 'command', 'arguments', 'content', 'meta', 'error', 'reason', 'diff', 'Boom']) {
    assert.ok(!text.includes(forbidden), forbidden)
  }
  assert.equal(stateSchema.parse(JSON.parse(JSON.stringify(state))).turn, false)
  assert.equal(viewSchema.parse(view(state)).failedCount, 1)
  assert.equal(view(state), view(state), 'view reference is stable')
})

test('fold never reads payload or reason details', () => {
  let state = apply(init(), ev('turn/start', { turn: 1 }, 1))

  const callData = { turn: 1, step: 1, callId: 'a', name: 'read' }
  Object.defineProperty(callData, 'arguments', { enumerable: true, get() { throw new Error('arguments read') } })
  state = apply(state, ev('tool/call', callData, 2))
  assert.equal(view(state).tool, 'read')
  assert.equal(state.callCount, 1)

  const message = { role: 'tool', toolCallId: 'a', isError: true }
  Object.defineProperty(message, 'content', { enumerable: true, get() { throw new Error('content read') } })
  Object.defineProperty(message, 'source', { enumerable: true, get() { throw new Error('source read') } })
  const resultData = { turn: 1, step: 1, message }
  Object.defineProperty(resultData, 'error', { enumerable: true, get() { throw new Error('error read') } })
  Object.defineProperty(resultData, 'meta', { enumerable: true, get() { throw new Error('meta read') } })
  state = apply(state, ev('tool/result', resultData, 3, { surfaceOp: 'append' }))
  assert.equal(state.failedCount, 1)
  assert.equal(Object.hasOwn(state.calls, 'a'), false)

  const reason = { kind: 'error' }
  Object.defineProperty(reason, 'error', { enumerable: true, get() { throw new Error('reason.error read') } })
  Object.defineProperty(reason, 'reason', { enumerable: true, get() { throw new Error('reason.reason read') } })
  state = apply(state, ev('turn/end', { turn: 1, reason }, 4))
  assert.equal(view(state).ended, 'failed')
  stateSchema.parse(state)
  viewSchema.parse(view(state))
})

test('schemas reject extra or malformed fields', () => {
  for (const bad of [null, undefined, [], 'x', 1]) {
    assert.throws(() => stateSchema.parse(bad), TypeError)
    assert.throws(() => viewSchema.parse(bad), TypeError)
  }
  assert.throws(() => stateSchema.parse({ ...IDLE_STATE, command: 'x' }))
  assert.throws(() => stateSchema.parse({ ...IDLE_STATE, toString: 'x' }), 'prototype keys are not fields')
  assert.throws(() => stateSchema.parse({ ...IDLE_STATE, calls: { a: 'shell' } }))
  assert.throws(() => stateSchema.parse({ ...IDLE_STATE, ended: 'weird' }))
  assert.throws(() => viewSchema.parse({ ...IDLE_VIEW, path: '/x' }))
  assert.throws(() => viewSchema.parse({ ...IDLE_VIEW, parallel: MAX_OPEN_CALLS + 1 }))
  assert.equal(viewSchema.parse({ ...IDLE_VIEW, parallel: MAX_OPEN_CALLS }).parallel, MAX_OPEN_CALLS)
})

test('schemas validate nullable tracker fields and required counters', () => {
  for (const field of ['hostTurn', 'step', 'stepSince']) {
    for (const good of [null, 0, 7, Number.MAX_SAFE_INTEGER]) {
      assert.equal(stateSchema.parse({ ...IDLE_STATE, [field]: good })[field], good, `state ${field}=${String(good)}`)
      assert.equal(viewSchema.parse({ ...IDLE_VIEW, [field]: good })[field], good, `view ${field}=${String(good)}`)
    }
    for (const bad of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '1', true, undefined]) {
      assert.throws(() => stateSchema.parse({ ...IDLE_STATE, [field]: bad }), TypeError, `state ${field}=${String(bad)}`)
      assert.throws(() => viewSchema.parse({ ...IDLE_VIEW, [field]: bad }), TypeError, `view ${field}=${String(bad)}`)
    }
    const { [field]: _stateField, ...stateWithout } = IDLE_STATE
    const { [field]: _viewField, ...viewWithout } = IDLE_VIEW
    assert.throws(() => stateSchema.parse(stateWithout), TypeError, `state ${field} is required`)
    assert.throws(() => viewSchema.parse(viewWithout), TypeError, `view ${field} is required`)
  }
  for (const field of ['stepCount', 'callCount', 'failedCount']) {
    for (const good of [0, 5, Number.MAX_SAFE_INTEGER]) {
      assert.equal(stateSchema.parse({ ...IDLE_STATE, [field]: good })[field], good, `state ${field}=${String(good)}`)
      assert.equal(viewSchema.parse({ ...IDLE_VIEW, [field]: good })[field], good, `view ${field}=${String(good)}`)
    }
    for (const bad of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '0', null, undefined, true]) {
      assert.throws(() => stateSchema.parse({ ...IDLE_STATE, [field]: bad }), TypeError, `state ${field}=${String(bad)}`)
      assert.throws(() => viewSchema.parse({ ...IDLE_VIEW, [field]: bad }), TypeError, `view ${field}=${String(bad)}`)
    }
    const { [field]: _stateField, ...stateWithout } = IDLE_STATE
    const { [field]: _viewField, ...viewWithout } = IDLE_VIEW
    assert.throws(() => stateSchema.parse(stateWithout), TypeError, `state ${field} is required`)
    assert.throws(() => viewSchema.parse(viewWithout), TypeError, `view ${field} is required`)
  }
})

test('same-millisecond turn/start events still get distinct turnIds', () => {
  const ids = []
  let state = init()
  assert.equal(state.turnId, 0)
  assert.equal(view(state).turnId, 0)
  for (let i = 0; i < 3; i++) {
    state = apply(state, ev('turn/start', { turn: i + 1 }, 1000))
    ids.push(state.turnId)
    assert.equal(view(state).turnId, state.turnId)
  }
  assert.deepEqual(ids, [1, 2, 3])
  assert.equal(view(state).hostTurn, 3)
})

test('turnId increments only on turn/start and survives the end of a turn', () => {
  let state = apply(init(), ev('turn/start', { turn: 4 }, 10))
  state = apply(state, call('a', 'read', 20))
  assert.equal(state.turnId, 1, 'tool/call keeps turnId')
  state = apply(state, result('a', 30))
  assert.equal(state.turnId, 1, 'tool/result keeps turnId')
  assert.equal(state.failedCount, 1)
  state = apply(state, ev('turn/end', { reason: { kind: 'completed' } }, 40))
  assert.equal(state.turnId, 1, 'turn/end keeps turnId')
  assert.equal(state.failedCount, 1, 'turn/end preserves counters')
  assert.equal(state.callCount, 1)
  const ended = state
  assert.equal(view(ended).turnId, 1, 'ended view keeps the latest turnId')
  assert.equal(view(ended).failedCount, 1)
  assert.equal(apply(ended, ev('assistant/delta', { text: 'x' }, 50)), ended)
  state = apply(ended, ev('turn/start', {}, 1000))
  assert.equal(state.turnId, 2, 'next turn continues from the ended turn')
  assert.equal(state.hostTurn, null, 'a missing turn number clears hostTurn')
  assert.equal(state.failedCount, 0, 'counters reset on the next turn')
  assert.equal(view(state).turnId, 2)
  assert.equal(view(ended).turnId, 1, 'cached older view keeps its own turnId')
  assert.equal(view(state), view(state), 'view reference is still stable')
})

test('schemas reject malformed, missing or negative turnId', () => {
  assert.equal(stateSchema.parse(IDLE_STATE).turnId, 0)
  assert.equal(viewSchema.parse(IDLE_VIEW).turnId, 0)
  for (const bad of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '1', null, undefined]) {
    assert.throws(() => stateSchema.parse({ ...IDLE_STATE, turnId: bad }), TypeError, `state turnId ${String(bad)}`)
    assert.throws(() => viewSchema.parse({ ...IDLE_VIEW, turnId: bad }), TypeError, `view turnId ${String(bad)}`)
  }
  const { turnId: _stateTurnId, ...stateWithoutTurnId } = IDLE_STATE
  const { turnId: _viewTurnId, ...viewWithoutTurnId } = IDLE_VIEW
  assert.throws(() => stateSchema.parse(stateWithoutTurnId), TypeError, 'state turnId is required')
  assert.throws(() => viewSchema.parse(viewWithoutTurnId), TypeError, 'view turnId is required')
})

test('views cache per state and older states keep their own view', () => {
  let state = fold([ev('turn/start', { turn: 1 }, 10), call('a', 'read', 20)])
  const first = view(state)
  assert.equal(view(state), first)
  state = apply(state, result('a', 30))
  const second = view(state)
  assert.notEqual(second, first)
  assert.equal(view(state), second)
  assert.equal(view(init()), view(init()))
  assert.equal(first.parallel, 1)
  assert.equal(first.failedCount, 0)
  assert.equal(second.parallel, 0)
  assert.equal(second.failedCount, 1)
  const ignored = apply(state, ev('assistant/delta', { text: 'x' }, 40))
  assert.equal(ignored, state)
  assert.equal(view(ignored), second)
})

test('state version is 3 for the tracker fields and fold semantics change', () => {
  assert.equal(STATE_VERSION, 3)
  assert.equal(workPetsProjection.stateVersion, 3)
  assert.equal(workPetsProjection.stateSchema, stateSchema)
  assert.equal(workPetsProjection.wire.viewSchema, viewSchema)
  assert.equal(workPetsProjection.init, init)
  assert.equal(workPetsProjection.apply, apply)
  assert.equal(workPetsProjection.wire.view, view)
  const state = fold([ev('turn/start', { turn: 1 }, 1)])
  assert.equal(stateSchema.parse(state).turnId, 1)
  assert.equal(viewSchema.parse(view(state)).turnId, 1)
  assert.equal(view(state).hostTurn, 1)
})

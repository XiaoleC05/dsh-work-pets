import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  actorAction, departure, nextTransition, sameOutcome, sameTurn, transitionPlan,
} from '../src/client/motion.js'

test('actor poses follow real activity and terminal transitions', () => {
  assert.equal(actorAction('terminal', 'enter'), 'terminal')
  assert.equal(actorAction('wait', 'enter'), 'wait')
  assert.equal(actorAction('preparing', undefined), 'think')
  assert.equal(actorAction('read', undefined), 'read')
  assert.equal(actorAction('read', 'leave'), 'work')
  assert.equal(actorAction('read', 'cheer'), 'cheer')
  assert.equal(actorAction('read', 'fail'), 'fail')
})

test('completion poses continue into the exit route', () => {
  assert.equal(nextTransition('cheer'), 'leave')
  assert.equal(nextTransition('fail'), 'leave')
  assert.equal(nextTransition('leave'), null)
  assert.equal(nextTransition('enter'), null)
})

test('same-millisecond turns stay distinct when turnId exists', () => {
  const previous = { activity: { since: 100, turnId: 1 } }
  assert.equal(departure(previous, { since: 100, turnId: 2, ended: 'done' }), 'leave')
  assert.equal(departure(previous, { since: 100, turnId: 1, ended: 'done' }), 'cheer')
  assert.equal(departure(previous, { since: 100, turnId: 1, ended: 'failed' }), 'fail')
  assert.equal(departure(previous, { since: 100, turnId: 1, ended: 'cancelled' }), 'leave')
  assert.equal(sameTurn(previous.activity, { since: 100, turnId: 1 }), true)
  assert.equal(sameTurn(previous.activity, { since: 100, turnId: 2 }), false)
})

test('departure falls back to since for legacy views without turnId', () => {
  const previous = { activity: { since: null } }
  assert.equal(departure(previous, { since: 100, ended: 'done' }), 'cheer')
  assert.equal(departure(previous, { since: 100, ended: 'failed' }), 'fail')
  assert.equal(departure(previous, { since: 100, ended: 'cancelled' }), 'leave')
  const dated = { activity: { since: 50 } }
  assert.equal(departure(dated, { since: 50, ended: 'done' }), 'cheer')
  assert.equal(departure(dated, { since: 60, ended: 'done' }), 'leave')
})

test('outcome equality prefers turnId, then falls back to ended + since', () => {
  assert.equal(sameOutcome({ ended: 'done', since: 1, turnId: 1 }, { ended: 'done', since: 1, turnId: 1 }), true)
  assert.equal(sameOutcome({ ended: 'done', since: 1, turnId: 1 }, { ended: 'done', since: 1, turnId: 2 }), false)
  assert.equal(sameOutcome({ ended: 'done', since: 1, turnId: 1 }, { ended: 'failed', since: 1, turnId: 1 }), false)
  assert.equal(sameOutcome({ ended: 'done', since: 4 }, { ended: 'done', since: 4 }), true)
  assert.equal(sameOutcome({ ended: 'done', since: 4 }, { ended: 'done', since: 5 }), false)
  assert.equal(sameOutcome(null, { ended: 'done', since: 4 }), false)
})

test('transition plans use smooth easing instead of stepped pixel frames', () => {
  const enter = transitionPlan('enter')
  assert.equal(enter.name, 'wp-enter')
  assert.equal(enter.duration, 760)
  assert.match(enter.animation, /^wp-enter 760ms cubic-bezier\(0\.2, 0\.72, 0\.18, 1\) 0ms both$/)
  assert.equal(/steps\(/.test(enter.animation), false)
  assert.ok(enter.fallbackMs >= enter.duration + 900)
  const delayed = transitionPlan('enter', false, 120)
  assert.match(delayed.animation, / 120ms both$/)
  assert.ok(delayed.fallbackMs >= delayed.duration + delayed.delay + 900)
  assert.equal(transitionPlan('cheer').name, 'wp-cheer')
  assert.equal(transitionPlan('fail').name, 'wp-fail')
})

test('reduced motion disables transition animation without losing the transition', () => {
  const plan = transitionPlan('leave', true, 90)
  assert.equal(plan.name, 'wp-leave')
  assert.equal(plan.duration, 680)
  assert.equal(plan.animation, 'none')
  assert.equal(plan.fallbackMs, 480)
  assert.deepEqual(transitionPlan(null), { name: null, duration: 0, delay: 0, animation: 'none', fallbackMs: 0 })
})

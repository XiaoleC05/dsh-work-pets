/** `workPets` session projection: turn identity/phase, tool category and per-turn counters only, no payloads. */
import { CATEGORY_PRIORITY, leadingCategory, toolCategory } from './tool-category.js'

export const PROJECTION_KEY = 'workPets'
export const STATE_VERSION = 3
/** Bounds the call table if results never arrive. */
export const MAX_OPEN_CALLS = 32

const END_KINDS = ['done', 'failed', 'cancelled', 'blocked']
const CALL_ID = /^[\w.:-]{1,128}$/

/** Fold `turn/end.reason.kind` into a coarse outcome. */
export function endKind(reason) {
  switch (reason?.kind) {
    case 'completed':
    case 'forked': return 'done'
    case 'error':
    case 'max-tokens': return 'failed'
    case 'aborted':
    case 'interrupted': return 'cancelled'
    case 'blocked': return 'blocked'
    default: return 'failed'
  }
}

const isNonNegativeSafeInt = value => Number.isSafeInteger(value) && value >= 0
const nullable = check => value => value === null || check(value)
const increment = value => value < Number.MAX_SAFE_INTEGER ? value + 1 : value

function strictObject(fields, name) {
  return {
    parse(value) {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new TypeError(`${name}: not an object`)
      for (const key of Object.keys(value)) if (!Object.hasOwn(fields, key)) throw new TypeError(`${name}: unexpected field ${key}`)
      for (const [key, check] of Object.entries(fields)) {
        if (!check(value[key])) throw new TypeError(`${name}: invalid ${key}`)
      }
      return value
    },
  }
}

const isCategory = value => CATEGORY_PRIORITY.includes(value)
const isCalls = value => typeof value === 'object' && value !== null && !Array.isArray(value)
  && Object.keys(value).length <= MAX_OPEN_CALLS
  && Object.entries(value).every(([id, category]) => CALL_ID.test(id) && isCategory(category))

export const stateSchema = strictObject({
  turn: value => typeof value === 'boolean',
  turnId: isNonNegativeSafeInt,
  since: nullable(isNonNegativeSafeInt),
  calls: isCalls,
  ended: nullable(value => END_KINDS.includes(value)),
  endedAt: nullable(isNonNegativeSafeInt),
  hostTurn: nullable(isNonNegativeSafeInt),
  step: nullable(isNonNegativeSafeInt),
  stepSince: nullable(isNonNegativeSafeInt),
  stepCount: isNonNegativeSafeInt,
  callCount: isNonNegativeSafeInt,
  failedCount: isNonNegativeSafeInt,
}, 'workPets state')

export const viewSchema = strictObject({
  active: value => typeof value === 'boolean',
  turnId: isNonNegativeSafeInt,
  since: nullable(isNonNegativeSafeInt),
  tool: nullable(isCategory),
  parallel: value => Number.isSafeInteger(value) && value >= 0 && value <= MAX_OPEN_CALLS,
  ended: nullable(value => END_KINDS.includes(value)),
  endedAt: nullable(isNonNegativeSafeInt),
  hostTurn: nullable(isNonNegativeSafeInt),
  step: nullable(isNonNegativeSafeInt),
  stepSince: nullable(isNonNegativeSafeInt),
  stepCount: isNonNegativeSafeInt,
  callCount: isNonNegativeSafeInt,
  failedCount: isNonNegativeSafeInt,
}, 'workPets view')

const IDLE = Object.freeze({
  turn: false, turnId: 0, since: null, calls: Object.freeze({}), ended: null, endedAt: null,
  hostTurn: null, step: null, stepSince: null, stepCount: 0, callCount: 0, failedCount: 0,
})

/** Initial state for an empty log. */
export const init = () => IDLE

/**
 * Pure fold. Unrelated events return the same reference.
 * @param {object} state - prior state.
 * @param {{type: string, time: number, data: any, surfaceOp?: any}} event - committed event.
 */
export function apply(state, event) {
  const time = isNonNegativeSafeInt(event?.time) ? event.time : 0
  switch (event?.type) {
    case 'turn/start': {
      // turnId 只在开新回合时递增；同一毫秒内的连续回合仍可区分。
      const hostTurn = isNonNegativeSafeInt(event.data?.turn) ? event.data.turn : null
      return {
        turn: true, turnId: state.turnId + 1, since: time, calls: {}, ended: null, endedAt: null,
        hostTurn, step: null, stepSince: null, stepCount: 0, callCount: 0, failedCount: 0,
      }
    }
    case 'turn/end':
      // since 与计数保留到下一回合，便于算耗时和摘要；step 边界随回合结束关闭。
      return {
        ...state, turn: false, calls: {}, ended: endKind(event.data?.reason), endedAt: time,
        step: null, stepSince: null,
      }
    case 'step/start': {
      if (!state.turn) return state
      const step = isNonNegativeSafeInt(event.data?.step) ? event.data.step : null
      return { ...state, step, stepSince: time, stepCount: increment(state.stepCount) }
    }
    case 'step/end': {
      if (!state.turn) return state
      if (state.step !== null && event.data?.step !== state.step) return state
      if (state.step === null && state.stepSince === null) return state
      return { ...state, step: null, stepSince: null }
    }
    case 'tool/call': {
      if (!state.turn) return state
      const next = { ...state, callCount: increment(state.callCount) }
      const id = event.data?.callId
      if (typeof id !== 'string' || !CALL_ID.test(id) || id in state.calls) return next
      if (Object.keys(state.calls).length >= MAX_OPEN_CALLS) return next
      // Store only the category; the name and arguments stay out of the state.
      return { ...next, calls: { ...state.calls, [id]: toolCategory(event.data.name) } }
    }
    case 'tool/result': {
      if (!state.turn) return state
      const id = event.data?.message?.toolCallId
      const tracked = typeof id === 'string' && id in state.calls
      const failed = event.surfaceOp === 'append' && event.data?.message?.isError === true
      if (!tracked && !failed) return state
      if (!tracked) return { ...state, failedCount: increment(state.failedCount) }
      const { [id]: _done, ...calls } = state.calls
      return { ...state, calls, ...(failed ? { failedCount: increment(state.failedCount) } : {}) }
    }
    default:
      return state
  }
}

const views = new WeakMap()

/** State → wire view; same state yields the same view reference. */
export function view(state) {
  const cached = views.get(state)
  if (cached !== undefined) return cached
  const categories = Object.values(state.calls)
  const next = {
    active: state.turn,
    turnId: state.turnId,
    since: state.since,
    tool: state.turn ? leadingCategory(categories) : null,
    parallel: state.turn ? categories.length : 0,
    ended: state.ended,
    endedAt: state.endedAt,
    hostTurn: state.hostTurn,
    step: state.step,
    stepSince: state.stepSince,
    stepCount: state.stepCount,
    callCount: state.callCount,
    failedCount: state.failedCount,
  }
  views.set(state, next)
  return next
}

/** Definition for `ctx.sessionProjections.register`. */
export const workPetsProjection = {
  key: PROJECTION_KEY,
  stateSchema,
  stateVersion: STATE_VERSION,
  init,
  apply,
  wire: { viewSchema, view },
}

/**
 * In-memory duty activity derived by diffing consecutive office snapshots.
 * Only observation time (observedAt) is available here; it is recorded as the
 * client's clock, never presented as a host event timestamp.
 */

export const MAX_ACTIVITY_ENTRIES = 30
export const ACTIVITY_PREVIEW_COUNT = 5

const ACTIVITY_OUTCOMES = new Set(['done', 'failed', 'cancelled', 'blocked'])

function activityMap() {
  return Object.create(null)
}

function activityBusyEntries(busy) {
  if (!busy) return []
  if (typeof busy.entries === 'function') return Array.from(busy.entries())
  if (typeof busy === 'object') return Object.keys(busy).map(id => [id, busy[id]])
  return []
}

function activityBusyHas(busy, id) {
  if (!busy) return false
  if (typeof busy.has === 'function') return busy.has(id)
  return typeof busy === 'object' && Object.prototype.hasOwnProperty.call(busy, id)
}

function activityOutcome(outcomes, id) {
  if (!outcomes) return undefined
  if (typeof outcomes.get === 'function') return outcomes.get(id)
  return typeof outcomes === 'object' ? outcomes[id] : undefined
}

/** Keep only the minimal already-public agent fields. */
function pickActivityAgent(agent, fallbackId) {
  const picked = { id: typeof agent?.id === 'string' ? agent.id : (fallbackId ?? '') }
  if (agent?.parentId !== undefined) picked.parentId = agent.parentId
  if (agent?.depth !== undefined) picked.depth = agent.depth
  if (agent?.mode !== undefined) picked.mode = agent.mode
  if (typeof agent?.name === 'string') picked.name = agent.name
  if (typeof agent?.label === 'string') picked.label = agent.label
  return picked
}

function sameActivityAgent(a, b) {
  if (a === b) return true
  if (!a || !b) return false
  return a.id === b.id && a.parentId === b.parentId && a.depth === b.depth
    && a.mode === b.mode && a.name === b.name && a.label === b.label
}

function sameActivityTracked(a, b) {
  const left = Object.keys(a ?? {})
  const right = Object.keys(b ?? {})
  if (left.length !== right.length) return false
  for (const id of left) {
    const one = a[id]
    const two = b[id]
    if (!two || one?.present !== two.present || one?.waiting !== two.waiting || one?.turnId !== two.turnId
      || !sameActivityAgent(one?.agent, two?.agent)) return false
  }
  return true
}

function activityTurnId(activity) {
  return Number.isSafeInteger(activity?.turnId) && activity.turnId >= 0 ? activity.turnId : null
}

function baselineTracked(office) {
  const tracked = activityMap()
  for (const [id, item] of activityBusyEntries(office?.busy)) {
    if (typeof id !== 'string' || id === '') continue
    tracked[id] = {
      present: true,
      waiting: item?.activity?.waiting === true,
      turnId: activityTurnId(item?.activity),
      agent: pickActivityAgent(item?.agent, id),
    }
  }
  return tracked
}

export function createActivityLog() {
  return { rootId: null, entries: [], tracked: activityMap(), seq: 0 }
}

/**
 * Fold one office snapshot into the bounded activity log. The first snapshot
 * and every root switch only establish a baseline. No event is invented for
 * an agent that disappears without an observed outcome.
 */
export function reduceActivityLog(state, office, observedAt) {
  const prev = state ?? createActivityLog()
  const rootId = office?.rootId ?? null
  if (prev.rootId === null || prev.rootId !== rootId) {
    return { rootId, entries: [], tracked: baselineTracked(office), seq: 0 }
  }

  const at = Number.isFinite(observedAt) ? observedAt : 0
  const tracked = activityMap()
  const events = []
  const busy = office?.busy

  for (const [id, item] of activityBusyEntries(busy)) {
    if (typeof id !== 'string' || id === '') continue
    const activity = item?.activity ?? {}
    const waiting = activity.waiting === true
    const turnId = activityTurnId(activity)
    const old = prev.tracked?.[id]
    const agent = pickActivityAgent(item?.agent, id)
    if (!old || old.present !== true) {
      events.push({ type: waiting ? 'waiting' : 'arrived', agent })
    } else if (waiting && !old.waiting) {
      events.push({ type: 'waiting', agent })
    } else if (!waiting && old.waiting) {
      events.push({ type: 'resumed', agent })
    } else if (!waiting && !old.waiting && turnId !== null && old.turnId !== null && turnId !== old.turnId) {
      events.push({ type: 'newTurn', agent })
    }
    tracked[id] = { present: true, waiting, turnId, agent: old?.present === true && old.agent ? old.agent : agent }
  }

  for (const id of Object.keys(prev.tracked ?? {})) {
    const old = prev.tracked[id]
    if (!old?.present) continue
    if (activityBusyHas(busy, id)) continue
    const outcome = activityOutcome(office?.outcomes, id)
    if (outcome && ACTIVITY_OUTCOMES.has(outcome.ended)) {
      events.push({ type: 'outcome', ended: outcome.ended, agent: old.agent ?? pickActivityAgent(null, id) })
    }
  }

  if (events.length === 0) {
    if (sameActivityTracked(prev.tracked, tracked)) return prev
    return { ...prev, tracked }
  }

  let seq = Number.isSafeInteger(prev.seq) && prev.seq >= 0 ? prev.seq : 0
  const fresh = []
  for (const event of events) {
    seq++
    fresh.push({ key: 'wp-activity-' + seq, at, ...event })
  }
  const entries = [...fresh.reverse(), ...(Array.isArray(prev.entries) ? prev.entries : [])]
    .slice(0, MAX_ACTIVITY_ENTRIES)
  return { rootId, entries, tracked, seq }
}

/** Clear only the visible history; keep the baseline so nothing is re-emitted. */
export function clearActivityEntries(state) {
  if (!state || !Array.isArray(state.entries) || state.entries.length === 0) return state
  return { ...state, entries: [] }
}

/** Local wall-clock time for the observation timestamp. */
export function formatClock(at) {
  const date = new Date(Number.isFinite(at) ? at : 0)
  const pad = value => String(value).padStart(2, '0')
  return pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds())
}

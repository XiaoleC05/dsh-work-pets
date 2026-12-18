export const SUB_SEATS = ['sub1', 'sub2', 'sub3', 'sub4', 'sub5']
export const STANDBY_COUNT = 3
const TOOL_ACTIONS = { terminal: 'terminal', write: 'write', read: 'read', net: 'net', work: 'work' }
const SEAT_WAIT_KINDS = new Set(['approval', 'question', 'plan-review', 'other'])
const SEAT_FALLBACK_SPECIES = ['capybara', 'owl', 'beaver', 'fox', 'frog', 'duck']

export function pendingWaitKind(pending) {
  if (pending === undefined || pending === null) return null
  return SEAT_WAIT_KINDS.has(pending?.kind) ? pending.kind : 'other'
}

function seatWaitKind(status) {
  return pendingWaitKind(status?.pendingInteraction)
}

function seatNonNegativeInt(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0
}

function seatOptionalInt(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null
}

export function activityOf(status, view) {
  const waiting = typeof status?.waiting === 'boolean'
    ? status.waiting
    : status?.pendingInteraction !== undefined && status?.pendingInteraction !== null
  const suppliedWaitKind = status !== null && typeof status === 'object'
    && Object.prototype.hasOwnProperty.call(status, 'waitKind')
  const running = status?.running ?? view?.active ?? false
  const active = waiting || running === true
  const tool = view?.tool ?? null
  let action = 'idle'
  if (waiting) action = 'wait'
  else if (active && !view?.active) action = 'preparing'
  else if (active) action = tool === null ? 'think' : (TOOL_ACTIONS[tool] ?? 'work')
  return {
    active,
    action,
    waiting,
    parallel: active && view?.active ? view.parallel : 0,
    turnId: Number.isSafeInteger(view?.turnId) && view.turnId >= 0 ? view.turnId : null,
    since: active && !view?.active ? null : (view?.since ?? null),
    ended: active ? null : (view?.ended ?? null),
    waitKind: suppliedWaitKind
      ? (status.waitKind === null || SEAT_WAIT_KINDS.has(status.waitKind) ? status.waitKind : 'other')
      : seatWaitKind(status),
    callCount: seatNonNegativeInt(view?.callCount),
    failedCount: seatNonNegativeInt(view?.failedCount),
    hostTurn: seatOptionalInt(view?.hostTurn),
    step: seatOptionalInt(view?.step),
    stepCount: seatNonNegativeInt(view?.stepCount),
    stepSince: seatOptionalInt(view?.stepSince),
  }
}

function seatUniqueIds(values) {
  const result = []
  if (!Array.isArray(values)) return result
  const seen = new Set()
  for (const value of values) {
    if (typeof value !== 'string' || value === '' || seen.has(value)) continue
    seen.add(value)
    result.push(value)
  }
  return result
}

function seatNormalizeSlots(standbySlots) {
  const result = []
  if (!Array.isArray(standbySlots)) return result
  const seen = new Set()
  for (const raw of standbySlots) {
    const id = typeof raw === 'string' ? raw : raw?.id
    if (typeof id !== 'string' || id === '' || seen.has(id)) continue
    seen.add(id)
    result.push(id)
    if (result.length >= STANDBY_COUNT) break
  }
  return result
}

function seatStandbyOf(standby, slot) {
  if (!standby || typeof standby !== 'object') return null
  if (standby instanceof Map) return standby.get(slot) ?? null
  return standby[slot] ?? null
}

function seatStringArray(value) {
  return Array.isArray(value) ? value.filter(item => typeof item === 'string') : []
}

/**
 * Allocate sub-agent seats, up to three standby spots, and the remaining overflow queue.
 *
 * - Previous seat owners who are still active never move.
 * - Waiting priority is previous.standbyOrder, then previous overflow, then new candidates.
 * - Existing standby occupants keep their slot while it exists; new waiters fill free slots
 *   in queue order. A free desk is filled from the front of the waiting queue.
 * - `previous` may be a full placement or a legacy bare seat map.
 * - `overflow` only contains candidates without a desk or standby slot.
 * - At most STANDBY_COUNT unique slots are used; inputs are never mutated.
 *
 * @returns {{seats: Record<string,string|null>, standby: Record<string,string|null>, standbyOrder: string[], overflow: string[]}}
 */
export function planPlacements(previous, candidates, standbySlots = []) {
  const slots = seatNormalizeSlots(standbySlots)
  const shaped = previous !== null && typeof previous === 'object'
    && previous.seats !== null && typeof previous.seats === 'object'
  const rawPrevSeats = shaped ? previous.seats : previous
  const prevSeats = rawPrevSeats !== null && typeof rawPrevSeats === 'object' ? rawPrevSeats : {}
  const prevStandby = shaped && previous.standby !== null && typeof previous.standby === 'object'
    ? previous.standby
    : {}
  const prevOverflow = shaped ? seatStringArray(previous.overflow) : []
  const prevStandbyOrder = shaped ? seatStringArray(previous.standbyOrder) : []

  const wanted = seatUniqueIds(candidates)
  const present = new Set(wanted)

  // 1. Keep previous seat owners who are still present; first seat wins duplicates.
  const seats = {}
  const seated = new Set()
  for (const seat of SUB_SEATS) {
    const id = prevSeats[seat] ?? null
    if (id !== null && present.has(id) && !seated.has(id)) {
      seats[seat] = id
      seated.add(id)
    } else {
      seats[seat] = null
    }
  }

  // 2. Rebuild the waiting queue in priority order, then append new candidates.
  const queue = []
  const queued = new Set()
  const enqueue = id => {
    if (typeof id !== 'string' || !present.has(id) || seated.has(id) || queued.has(id)) return
    queued.add(id)
    queue.push(id)
  }
  for (const id of prevStandbyOrder) enqueue(id)
  for (const slot of slots) enqueue(seatStandbyOf(prevStandby, slot))
  for (const id of prevOverflow) enqueue(id)
  for (const id of wanted) enqueue(id)

  // 3. Empty seats are filled from the front of the queue.
  let cursor = 0
  for (const seat of SUB_SEATS) {
    if (seats[seat] === null && cursor < queue.length) seats[seat] = queue[cursor++]
  }
  const waiting = queue.slice(cursor)

  // 4. Keep standby occupants in their previous slot when possible; then fill free slots.
  const standby = {}
  const placed = new Set()
  for (const slot of slots) standby[slot] = null
  for (const slot of slots) {
    const id = seatStandbyOf(prevStandby, slot)
    if (id !== null && waiting.includes(id) && !placed.has(id)) {
      standby[slot] = id
      placed.add(id)
    }
  }
  for (const id of waiting) {
    if (placed.has(id)) continue
    const free = slots.find(slot => standby[slot] === null)
    if (free === undefined) break
    standby[free] = id
    placed.add(id)
  }

  return {
    seats,
    standby,
    standbyOrder: waiting.filter(id => placed.has(id)),
    overflow: waiting.filter(id => !placed.has(id)),
  }
}

/** Legacy five-seat planner: identical output for callers without standby slots. */
export function planSeats(previous, candidates) {
  const { seats, overflow } = planPlacements({ seats: previous ?? {} }, candidates, [])
  return { seats, overflow }
}

export function sameSeats(a, b) {
  return SUB_SEATS.every(seat => (a?.[seat] ?? null) === (b?.[seat] ?? null))
}

function seatSameList(a, b) {
  const left = Array.isArray(a) ? a : []
  const right = Array.isArray(b) ? b : []
  return left.length === right.length && left.every((value, index) => value === right[index])
}

/** Field-wise placement equality; missing fields normalize to empty/null. */
export function samePlacements(a, b) {
  if (!sameSeats(a?.seats, b?.seats)) return false
  const leftStandby = a?.standby && typeof a.standby === 'object' ? a.standby : {}
  const rightStandby = b?.standby && typeof b.standby === 'object' ? b.standby : {}
  const keys = new Set([...Object.keys(leftStandby), ...Object.keys(rightStandby)])
  for (const key of keys) {
    if ((leftStandby[key] ?? null) !== (rightStandby[key] ?? null)) return false
  }
  return seatSameList(a?.standbyOrder, b?.standbyOrder) && seatSameList(a?.overflow, b?.overflow)
}

function seatActiveIds(activeIds) {
  const ids = []
  const seen = new Set()
  let rootHint
  const add = id => {
    if (typeof id !== 'string' || id === '' || seen.has(id)) return
    seen.add(id)
    ids.push(id)
  }
  if (activeIds instanceof Map) {
    if (Object.hasOwn(activeIds, 'rootId')) rootHint = activeIds.rootId
    for (const [id, value] of activeIds) {
      add(id)
      if (value && typeof value === 'object'
        && (value.isRoot === true || value.role === 'root' || value.role === 'main'
          || value.depth === 0 || value.agent?.isRoot === true || value.agent?.depth === 0)) {
        rootHint = id
      }
    }
  } else if (Array.isArray(activeIds)) {
    if (Object.hasOwn(activeIds, 'rootId')) rootHint = activeIds.rootId
    for (const value of activeIds) {
      if (typeof value === 'string') {
        add(value)
        continue
      }
      if (!value || typeof value !== 'object') continue
      const id = typeof value.id === 'string' ? value.id : value.agent?.id
      if (typeof id !== 'string') continue
      add(id)
      if (value.isRoot === true || value.role === 'root' || value.role === 'main'
        || value.depth === 0 || value.agent?.isRoot === true || value.agent?.depth === 0) {
        rootHint = id
      }
    }
  } else if (activeIds && typeof activeIds === 'object' && Array.isArray(activeIds.ids)) {
    const nested = seatActiveIds(activeIds.ids)
    return {
      ids: nested.ids,
      rootHint: Object.hasOwn(activeIds, 'rootId') ? activeIds.rootId : nested.rootHint,
    }
  }
  return { ids, rootHint }
}

function seatPersonaEntries(previous) {
  const entries = []
  const seen = new Set()
  const source = previous instanceof Map ? previous.entries() : Object.entries(previous ?? {})
  for (const [id, raw] of source) {
    if (typeof id !== 'string' || id === '' || seen.has(id)) continue
    const species = typeof raw === 'string' ? raw : raw?.species
    if (typeof species !== 'string' || species === '') continue
    seen.add(id)
    entries.push([id, species])
  }
  return entries
}

/**
 * Stable actor personas: agentId -> species.
 *
 * The root uses the main seat's species (capybara in the shipped manifest). Children draw
 * from the remaining actor keys, preferring the least-used species among current active
 * children and breaking ties by manifest actor order. Existing assignments, including
 * inactive ones kept by the caller, never change. Pass an empty Map after a root switch.
 *
 * activeIds is normally an ordered list of ids with the active root first when present.
 * To identify a root that is not first, pass a fourth rootId, attach activeIds.rootId, or
 * use entries {id, isRoot:true} / {id, depth:0} (or a Map of busy items with agent.depth).
 * The optional fourth argument may be null to state explicitly that the root is inactive.
 *
 * @returns {Map<string,string>} new map containing previous entries plus new allocations.
 */
export function planPersonas(manifest, activeIds, previous, rootId) {
  const { ids, rootHint } = seatActiveIds(activeIds)
  const entries = seatPersonaEntries(previous)
  const assigned = new Map(entries)
  const actorKeys = manifest?.actors && typeof manifest.actors === 'object' && !Array.isArray(manifest.actors)
    ? Object.keys(manifest.actors)
    : []
  const mainSeat = Array.isArray(manifest?.seats)
    ? manifest.seats.find(seat => seat?.role === 'main' || seat?.id === 'main')
    : undefined
  const mainSpecies = typeof mainSeat?.species === 'string' && mainSeat.species !== '' ? mainSeat.species : null

  let rootSpecies
  let pool
  if (actorKeys.length > 0) {
    if (mainSpecies !== null && actorKeys.includes(mainSpecies)) rootSpecies = mainSpecies
    else if (actorKeys.includes('capybara')) rootSpecies = 'capybara'
    else rootSpecies = actorKeys[0]
    pool = actorKeys.filter(species => species !== rootSpecies)
  } else {
    rootSpecies = mainSpecies ?? SEAT_FALLBACK_SPECIES[0]
    pool = SEAT_FALLBACK_SPECIES.filter(species => species !== rootSpecies)
  }

  let resolvedRoot
  if (rootId !== undefined) {
    resolvedRoot = typeof rootId === 'string' && rootId !== '' ? rootId : null
  } else if (rootHint !== undefined) {
    resolvedRoot = typeof rootHint === 'string' && rootHint !== '' ? rootHint : null
  } else {
    const rememberedRoot = entries.find(([, species]) => species === rootSpecies)
    resolvedRoot = rememberedRoot ? rememberedRoot[0] : (ids[0] ?? null)
  }

  const usage = new Map()
  for (const id of ids) {
    if (id === resolvedRoot) continue
    const species = assigned.get(id)
    if (pool.includes(species)) usage.set(species, (usage.get(species) ?? 0) + 1)
  }

  for (const id of ids) {
    if (id === resolvedRoot) {
      assigned.set(id, rootSpecies)
      continue
    }
    if (assigned.has(id)) continue
    let species = rootSpecies
    if (pool.length > 0) {
      species = pool[0]
      let least = usage.get(species) ?? 0
      for (let index = 1; index < pool.length; index++) {
        const candidate = pool[index]
        const count = usage.get(candidate) ?? 0
        if (count < least) {
          species = candidate
          least = count
        }
      }
      usage.set(species, least + 1)
    }
    assigned.set(id, species)
  }
  return assigned
}

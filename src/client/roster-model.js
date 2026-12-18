/** Pure selectors for the duty roster. No locale, DOM or React dependencies. */

export const ROSTER_SEAT_ORDER = Object.freeze(['main', 'sub1', 'sub2', 'sub3', 'sub4', 'sub5'])

function rosterBusyHas(busy, id) {
  if (!busy || typeof id !== 'string' || id === '') return false
  if (typeof busy.has === 'function') return busy.has(id)
  return Object.prototype.hasOwnProperty.call(busy, id)
}

function rosterBusyGet(busy, id) {
  if (!rosterBusyHas(busy, id)) return undefined
  if (typeof busy.get === 'function') return busy.get(id)
  return busy[id]
}

function rosterBusyIds(busy) {
  if (!busy) return []
  if (typeof busy.keys === 'function') return Array.from(busy.keys())
  if (typeof busy === 'object') return Object.keys(busy)
  return []
}

function rosterRowOf(busy, id, placement) {
  const item = rosterBusyGet(busy, id)
  if (!item) return null
  const seatId = placement.kind === 'seat' ? (placement.seatId ?? null) : null
  const spotId = placement.kind === 'standby' ? (placement.spotId ?? null) : null
  return {
    id,
    agent: item.agent,
    activity: item.activity,
    seatId,
    spotId,
    placement: { ...placement },
  }
}

/**
 * Stable on-duty row order. With spatial placements: the six seats
 * (main, sub1..sub5), then standby slots in placements.standbyOrder, then
 * placements.overflow (the queue of agents that are on duty but not on stage),
 * then any remaining busy agents. Older snapshots fall back to office.seats and
 * office.overflow. Duplicate ids are kept once, with the earliest bucket
 * winning. Order never depends on status, so rows do not jump while the user is
 * pointing at or tabbing through them.
 *
 * Each row carries `placement: { kind: 'seat', seatId } |
 * { kind: 'standby', spotId } | { kind: 'queue' }`; top-level seatId/spotId
 * mirror the placement ids (null when not applicable).
 */
export function buildRoster(office, options = {}) {
  const busy = office?.busy
  const order = Array.isArray(options?.seatOrder) ? options.seatOrder : ROSTER_SEAT_ORDER
  const rows = []
  const seen = new Set()
  const placements = office?.placements && typeof office.placements === 'object' ? office.placements : null

  const push = (id, placement) => {
    if (typeof id !== 'string' || id === '' || seen.has(id)) return
    if (!rosterBusyHas(busy, id)) return
    const row = rosterRowOf(busy, id, placement)
    if (!row) return
    seen.add(id)
    rows.push(row)
  }

  const seats = (placements?.seats && typeof placements.seats === 'object' ? placements.seats : null)
    ?? (office?.seats && typeof office.seats === 'object' ? office.seats : null)
  if (seats && typeof seats === 'object') {
    for (const seatId of order) push(seats[seatId], { kind: 'seat', seatId })
  }

  if (placements) {
    const standby = placements.standby && typeof placements.standby === 'object' ? placements.standby : null
    const spotByAgent = new Map()
    if (standby) {
      for (const spotId of Object.keys(standby)) {
        const id = standby[spotId]
        if (typeof id === 'string' && id !== '' && !spotByAgent.has(id)) spotByAgent.set(id, spotId)
      }
    }
    const standbyOrder = Array.isArray(placements.standbyOrder)
      ? placements.standbyOrder
      : (standby ? Object.values(standby) : [])
    for (const id of standbyOrder) {
      push(id, { kind: 'standby', spotId: spotByAgent.get(id) ?? null })
    }
    if (Array.isArray(placements.overflow)) {
      for (const id of placements.overflow) push(id, { kind: 'queue' })
    }
  } else if (Array.isArray(office?.overflow)) {
    for (const id of office.overflow) push(id, { kind: 'queue' })
  }
  for (const id of rosterBusyIds(busy)) push(id, { kind: 'queue' })
  return rows
}

/** Map an activity to a locale key and a tone kind ('wait' | 'run'). */
export function rosterStatus(activity) {
  if (activity?.waiting === true) return { key: 'wait', tone: 'wait' }
  const action = typeof activity?.action === 'string' && activity.action !== '' ? activity.action : 'think'
  return { key: action, tone: 'run' }
}

/** Normalize a roster search term: NFKC, trim, then lower-case. */
export function normalizeRosterQuery(value) {
  return String(value ?? '').normalize('NFKC').trim().toLowerCase()
}

/**
 * Filter roster rows by status and by an agent name substring. Without any
 * effective filter the original rows array is returned by reference.
 */
export function filterRoster(rows, criteria, nameOf) {
  if (!Array.isArray(rows)) return []
  const filter = criteria?.status === 'waiting' || criteria?.status === 'working' ? criteria.status : 'all'
  const query = normalizeRosterQuery(criteria?.query)
  if (filter === 'all' && query === '') return rows
  const nameFor = typeof nameOf === 'function' ? nameOf : row => row?.name ?? row?.agent?.name ?? row?.agent?.label ?? ''
  return rows.filter(row => {
    const waiting = row?.activity?.waiting === true
    if (filter === 'waiting' && !waiting) return false
    if (filter === 'working' && waiting) return false
    if (query === '') return true
    const name = normalizeRosterQuery(nameFor(row))
    return name.includes(query)
  })
}

/** Counts for the filter chips; waiting and working partition all rows. */
export function countRoster(rows) {
  let all = 0
  let waiting = 0
  if (Array.isArray(rows)) {
    for (const row of rows) {
      all++
      if (row?.activity?.waiting === true) waiting++
    }
  }
  return { all, waiting, working: all - waiting }
}

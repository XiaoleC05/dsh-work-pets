import { projectPoint } from '../shared/iso.js'

/** 名字避让范围包含动作边缘和回退图形。 */
export const ACTOR_FOOTPRINT = Object.freeze({ width: 88, height: 112 })
export const STAGE_SPRITE = Object.freeze({ width: 80, height: 102 })
/** 共享椅子图层：背面视角，画在画布左上角，按座位锚点定位在角色前面。rise 为盒顶高出座位锚点的像素，ahead 为领先角色的深度。 */
export const STAGE_CHAIR = Object.freeze({ width: 84, height: 57, rise: 34, ahead: 0.3 })
/** 桌面显示器：位于桌子后缘中线，屏幕朝向观众。屏幕矩形相对显示器原点。 */
export const DESK_MONITOR = Object.freeze({ centerX: 0.5, offsetY: 0, screenX: -38, screenY: -20, screenWidth: 76, screenHeight: 41 })
const ACTOR_TARGET = { width: 76, height: 89, minimum: 24 }
const LABEL_HEIGHT = 22
const LABEL_GAP = 6
const FRONT_NAMEPLATE_MIN_WIDTH = 0
export const TWO_LINE_MIN_WIDTH = 420
const MIN_PLATE_WIDTH = 48
const BAY_SPACING = MIN_PLATE_WIDTH + 2
const STAGE_LABEL_MARGIN = 4
const LEGACY_PROJECTION = Object.freeze({ tileWidth: 72, tileHeight: 36, originX: 480, originY: 132, elevation: 45 })

/** 舞台各层 z-index。世界对象的 z-index 由 depthZIndex 计算，必须低于前景与标签。 */
export const STAGE_Z = Object.freeze({ worldBase: 1, depthScale: 4, foreground: 94, chips: 96 })

/** 深度 → 整型 z-index；接入动态深度时用它给按钮/桌子 svg 赋值。 */
export function depthZIndex(depth) {
  const value = Number.isFinite(depth) ? depth : 0
  return STAGE_Z.worldBase + Math.round(value * STAGE_Z.depthScale)
}

export function actorDepth(seat, projection) {
  return projectPoint(seat.cell, projection ?? LEGACY_PROJECTION).depth + 0.02
}

export function deskDepth(seat, projection) {
  const { desk } = seat
  return projectPoint({ x: desk.x + desk.width / 2, y: desk.y + desk.depth / 2 }, projection ?? LEGACY_PROJECTION).depth
}

export function actorAnchor(seat, projection) {
  return projectPoint({ x: seat.cell.x, y: seat.cell.y, z: 0 }, projection)
}

/** 椅子盒子与深度：水平中心对齐座位锚点，深度略大于同座角色（椅子在角色前面）。 */
export function chairPlacement(seat, projection) {
  const anchor = actorAnchor(seat, projection)
  const depth = anchor.depth + STAGE_CHAIR.ahead
  return {
    left: anchor.x - STAGE_CHAIR.width / 2,
    top: anchor.y - STAGE_CHAIR.rise,
    width: STAGE_CHAIR.width,
    height: STAGE_CHAIR.height,
    depth,
  }
}

/** 显示器屏幕在舞台坐标中的矩形，运行时在这里叠加当前工作内容。 */
export function deskScreenRect(seat, projection) {
  const p = projection ?? LEGACY_PROJECTION
  const deskX = p.originX + seat.desk.x * p.tileWidth
  const deskW = seat.desk.width * p.tileWidth
  const top = p.originY + seat.desk.y * p.tileHeight - seat.desk.height * p.elevation
  return {
    left: deskX + deskW * DESK_MONITOR.centerX + DESK_MONITOR.screenX,
    top: top + DESK_MONITOR.offsetY + DESK_MONITOR.screenY,
    width: DESK_MONITOR.screenWidth,
    height: DESK_MONITOR.screenHeight,
  }
}

export function actorStageBounds(anchor, scale) {
  const width = Math.max(ACTOR_TARGET.minimum, ACTOR_TARGET.width * scale)
  const height = Math.max(ACTOR_TARGET.minimum, ACTOR_TARGET.height * scale)
  return { left: anchor.x * scale - width / 2, top: anchor.y * scale - height, width, height }
}

function overlaps(a, b) {
  return a.left < b.left + b.width && a.left + a.width > b.left
    && a.top < b.top + b.height && a.top + a.height > b.top
}

function frontNameplate(actor, scale, projection, stageWidth) {
  const desk = actor.seat?.desk
  const twoLine = stageWidth >= TWO_LINE_MIN_WIDTH
  const width = Math.max(MIN_PLATE_WIDTH, Math.round((desk ? 96 : 84) * scale))
  const height = twoLine ? 30 : (scale < 0.55 ? 16 : 18)
  if (desk) {
    // 名牌贴在椅子背面中央；高度固定，所以按椅背中线上下居中。
    return {
      left: actor.anchor.x * scale - width / 2,
      top: (actor.anchor.y - STAGE_CHAIR.rise / 2) * scale - height / 2,
      width, height, kind: 'desk', twoLine,
    }
  }
  return {
    left: actor.anchor.x * scale - width / 2,
    top: actor.anchor.y * scale + Math.max(1, 4 * scale), width, height, kind: 'standby', twoLine,
  }
}

// Share any shortage of space between the two ends of a row.
function separate(boxes, axis, pitch) {
  boxes.sort((a, b) => a[axis] - b[axis])
  let shift = 0
  for (let i = 1; i < boxes.length; i++) {
    const gap = Math.max(0, boxes[i - 1][axis] + pitch - boxes[i][axis])
    boxes[i][axis] += gap
    shift = Math.max(shift, gap)
  }
  for (const box of boxes) box[axis] -= shift / 2
}

// Reserve each occupied bay even when its label is hidden.
function bayCenters(actors, scale) {
  const bays = actors.filter(actor => actor.placement?.kind === 'standby' && (actor.item.phase || 'present') === 'present')
    .map(actor => ({ id: actor.agentId, x: actor.anchor.x * scale }))
  separate(bays, 'x', BAY_SPACING)
  return new Map(bays.map(bay => [bay.id, bay.x]))
}

export function compactTouchPads(actors, scale) {
  const size = 44
  const pads = new Map()
  if (scale * ACTOR_TARGET.width >= size) return pads
  const centers = bayCenters(actors, scale)
  const rows = new Map()
  for (const { agentId, anchor, item } of actors) {
    if ((item.phase || 'present') !== 'present') continue
    const row = rows.get(anchor.y) ?? { top: (anchor.y - 38) * scale - size / 2, members: [] }
    row.members.push({ agentId, left: (centers.get(agentId) ?? anchor.x * scale) - size / 2 })
    rows.set(anchor.y, row)
  }
  separate([...rows.values()], 'top', size + 1)
  for (const { top, members } of rows.values()) {
    for (const { agentId, left } of members) pads.set(agentId, { left, top, width: size, height: size })
  }
  return pads
}

export function placeStageLabels(actors, selected, scale, stageWidth, stageHeight, projection) {
  const front = projection?.mode === 'front'
  const labelEveryone = front && stageWidth >= FRONT_NAMEPLATE_MIN_WIDTH
  const painted = actors.map(({ anchor }) => ({
    left: (anchor.x - ACTOR_FOOTPRINT.width / 2) * scale,
    top: (anchor.y - ACTOR_FOOTPRINT.height) * scale,
    width: ACTOR_FOOTPRINT.width * scale, height: ACTOR_FOOTPRINT.height * scale,
  }))
  const hitAreas = actors.map(({ anchor }) => actorStageBounds(anchor, scale))
  const order = actors.map((actor, index) => ({ actor, index }))
    .filter(({ actor }) => (actor.item.phase || 'present') === 'present'
      && (actor.agentId === selected || actor.item.activity?.waiting || labelEveryone))
    .sort((a, b) => Number(b.actor.agentId === selected) - Number(a.actor.agentId === selected))
  const centers = front ? bayCenters(actors, scale) : null
  const width = Math.min(120, Math.max(64, Math.round(stageWidth * 0.21)))
  const height = LABEL_HEIGHT
  const labels = new Map()
  const fits = (box, ownerIndex = -1) => box.left >= STAGE_LABEL_MARGIN && box.top >= STAGE_LABEL_MARGIN
    && box.left + box.width <= stageWidth - STAGE_LABEL_MARGIN
    && box.top + box.height <= stageHeight - STAGE_LABEL_MARGIN
    && !painted.some((other, index) => index !== ownerIndex && overlaps(box, other))
    && !hitAreas.some((other, index) => index !== ownerIndex && overlaps(box, other))
    && ![...labels.values()].some(other => overlaps(box, other))
  for (const { actor, index } of order) {
    if (front) {
      const box = frontNameplate(actor, scale, projection, stageWidth)
      const bay = centers.get(actor.agentId)
      if (bay !== undefined) box.left = bay - box.width / 2
      if (fits(box, index)) labels.set(actor.agentId, box)
      continue
    }
    const figure = painted[index]
    const center = figure.left + figure.width / 2
    const middle = figure.top + (figure.height - height) / 2
    const above = Math.max(4, figure.top - height - LABEL_GAP)
    const below = Math.min(stageHeight - height - 4, figure.top + figure.height + LABEL_GAP)
    const left = figure.left - width - LABEL_GAP
    const right = figure.left + figure.width + LABEL_GAP
    const positions = [
      [center - width / 2, above], [right, middle], [left, middle],
      [right, figure.top], [left, figure.top],
      [center - width / 2, below], [right, below], [left, below],
    ]
    for (const [x, y] of positions) {
      const box = { left: Math.max(4, Math.min(x, stageWidth - width - 4)), top: y, width, height }
      if (!fits(box)) continue
      labels.set(actor.agentId, box)
      break
    }
  }
  return labels
}

/** 入座/离场用屏幕空间位移，不做像素网格取整。旧版直线位移；新运行时用 navigation.js 的路线。 */
export function travelPlan(seat, manifest) {
  const projection = manifest.stage.projection
  const anchor = actorAnchor(seat, projection)
  const door = projectPoint({ x: manifest.entrance.x, y: manifest.entrance.y, z: 0 }, projection)
  const dx = door.x - anchor.x
  const dy = door.y - anchor.y
  const distance = Math.hypot(dx, dy)
  return {
    dx,
    dy,
    distance,
    duration: Math.round(Math.max(620, Math.min(1050, distance * 2))),
  }
}

/** 连续缩放：贴合容器宽度，最大 1 倍，避免整数倍像素台阶。 */
export function fitStageScale(availableWidth, stageWidth) {
  if (!Number.isFinite(availableWidth) || availableWidth <= 0 || !Number.isFinite(stageWidth) || stageWidth <= 0) return 1
  return Math.min(1, Math.max(0.2, availableWidth / stageWidth))
}

export function actorArtPath(manifest, species, action) {
  const clip = manifest.actors?.[species]?.art?.clips?.[action]
  return typeof clip === 'string' && clip !== '' ? clip : null
}

function stageHasBackdrop(manifest) {
  return typeof manifest.stage?.art?.backdrop === 'string' && manifest.stage.art.backdrop !== ''
}

function stageChairObject(manifest, seat, order) {
  const path = manifest.stage?.art?.chair
  if (typeof path !== 'string' || path === '') return null
  const box = chairPlacement(seat, manifest.stage.projection)
  return {
    kind: 'chair', key: 'chair:' + seat.id, seat, art: path, ...box, zIndex: depthZIndex(box.depth), order,
  }
}

function stageDeskObject(manifest, seat, hasBackdrop, order) {
  const path = manifest.stage?.art?.desks?.[seat.id]
  const art = typeof path === 'string' && path !== '' ? path : null
  if (hasBackdrop && art === null) return null
  const depth = deskDepth(seat, manifest.stage.projection)
  return { kind: 'desk', key: 'desk:' + seat.id, seat, art, depth, zIndex: depthZIndex(depth), order }
}

function stageStandbyNodes(manifest) {
  const nodes = manifest.navigation?.nodes
  return Array.isArray(nodes) ? nodes.filter(node => node?.kind === 'standby') : []
}

function stageStandbyOf(standby, slotId) {
  if (!standby || typeof standby !== 'object') return null
  if (standby instanceof Map) return standby.get(slotId) ?? null
  return standby[slotId] ?? null
}

function stageSpeciesLookup(lookup, agentId) {
  let source = lookup
  if (source && typeof source === 'object' && !(source instanceof Map)) {
    if (source.speciesById !== undefined) source = source.speciesById
    else if (source.personas !== undefined) source = source.personas
  }
  let raw
  if (typeof source === 'function') raw = source(agentId)
  else if (source instanceof Map) raw = source.get(agentId)
  else if (source && typeof source === 'object') raw = source[agentId]
  if (typeof raw === 'string' && raw !== '') return raw
  if (raw && typeof raw === 'object' && typeof raw.species === 'string' && raw.species !== '') return raw.species
  return null
}

function stageSpeciesOf(speciesById, agentId, item, seat) {
  const mapped = stageSpeciesLookup(speciesById, agentId)
  if (mapped !== null) return mapped
  const persona = item?.persona
  const fromPersona = typeof persona === 'string' ? persona : persona?.species
  if (typeof fromPersona === 'string' && fromPersona !== '') return fromPersona
  if (typeof item?.species === 'string' && item.species !== '') return item.species
  const fromAgent = item?.agent?.persona
  const fromAgentPersona = typeof fromAgent === 'string' ? fromAgent : fromAgent?.species
  if (typeof fromAgentPersona === 'string' && fromAgentPersona !== '') return fromAgentPersona
  return seat?.species ?? null
}

function stageNormalizePlacement(placement, seatsById, slotsById) {
  if (!placement || typeof placement !== 'object') return null
  if (placement.kind === 'seat') {
    const seatId = typeof placement.seatId === 'string' ? placement.seatId : placement.id
    const seat = seatsById.get(seatId)
    if (seat === undefined) return null
    return { placement: { kind: 'seat', seatId }, seat, slot: null }
  }
  if (placement.kind === 'standby') {
    const spotId = typeof placement.spotId === 'string' ? placement.spotId : placement.id
    const slot = slotsById.get(spotId)
    if (slot === undefined) return null
    return { placement: { kind: 'standby', spotId }, seat: null, slot }
  }
  return null
}

function stageFirstString(...values) {
  return values.find(value => typeof value === 'string' && value !== '') ?? null
}

/** Transition records may carry an explicit placement or a seat/slot hint. */
function stagePlacementHint(item, seatsById, slotsById) {
  const transition = item?.transition && typeof item.transition === 'object' ? item.transition : null
  for (const candidate of [item?.placement, transition?.placement, transition?.from, transition?.origin]) {
    const normalized = stageNormalizePlacement(candidate, seatsById, slotsById)
    if (normalized !== null) return normalized
  }
  const nodeHint = stageFirstString(
    transition?.nodeId,
    transition?.fromNodeId,
    typeof transition?.from === 'string' ? transition.from : null,
    item?.nodeId,
  )
  if (nodeHint !== null && nodeHint.startsWith('desk-') && seatsById.has(nodeHint.slice(5))) {
    const seatId = nodeHint.slice(5)
    return { placement: { kind: 'seat', seatId }, seat: seatsById.get(seatId), slot: null }
  }
  if (nodeHint !== null && slotsById.has(nodeHint)) {
    return { placement: { kind: 'standby', spotId: nodeHint }, seat: null, slot: slotsById.get(nodeHint) }
  }
  const seatHint = stageFirstString(
    transition?.seatId,
    transition?.seat,
    item?.seatId,
    item?.seat,
    typeof item?.seat?.id === 'string' ? item.seat.id : null,
    typeof transition?.seat?.id === 'string' ? transition.seat.id : null,
  )
  if (seatHint !== null && seatsById.has(seatHint)) {
    return { placement: { kind: 'seat', seatId: seatHint }, seat: seatsById.get(seatHint), slot: null }
  }
  const slotHint = stageFirstString(
    transition?.spotId,
    transition?.slotId,
    transition?.standby,
    item?.spotId,
    item?.slotId,
    item?.standbyId,
  )
  if (slotHint !== null && slotsById.has(slotHint)) {
    return { placement: { kind: 'standby', spotId: slotHint }, seat: null, slot: slotsById.get(slotHint) }
  }
  return null
}

function stageItemOf(items, id) {
  if (items instanceof Map) return items.get(id) ?? null
  return items?.[id] ?? null
}

function stageItemsEntries(items) {
  if (items instanceof Map) return items.entries()
  if (items && typeof items === 'object') return Object.entries(items)
  return []
}

function stageSortObjects(objects) {
  objects.sort((left, right) => {
    if (left.depth !== right.depth) return left.depth - right.depth
    if (left.order !== right.order) return left.order - right.order
    return left.key < right.key ? -1 : left.key > right.key ? 1 : 0
  })
  return objects
}

/**
 * 旧调用兼容：buildStageObjects(manifest, seatMap, items)。
 * seatMap 是 { main, sub1..sub5 }，items 是 id→actor item 的 Map。
 * 新运行时请传 plan：buildStageObjects(manifest, plan, items, speciesById)。
 */
function stageBuildLegacyObjects(manifest, seatMap, items) {
  const hasBackdrop = stageHasBackdrop(manifest)
  const objects = []
  let order = 0
  for (const seat of manifest.seats) {
    const chair = stageChairObject(manifest, seat, order)
    if (chair !== null) {
      objects.push(chair)
      order++
    }
    const desk = stageDeskObject(manifest, seat, hasBackdrop, order)
    if (desk !== null) {
      objects.push(desk)
      order++
    }
    const id = seatMap instanceof Map ? seatMap.get(seat.id) : seatMap?.[seat.id]
    const item = id ? stageItemOf(items, id) : null
    if (item) {
      const agentId = item.agent?.id ?? id
      const anchor = actorAnchor(seat, manifest.stage.projection)
      const depth = actorDepth(seat, manifest.stage.projection)
      objects.push({
        kind: 'actor',
        key: 'actor:' + agentId,
        agentId,
        item,
        seat,
        species: stageSpeciesOf(undefined, agentId, item, seat),
        placement: { kind: 'seat', seatId: seat.id },
        slotId: null,
        nodeId: 'desk-' + seat.id,
        anchor,
        point: { x: anchor.x, y: anchor.y },
        depth,
        zIndex: depthZIndex(depth),
        order: order++,
      })
    }
  }
  return stageSortObjects(objects)
}

/**
 * 新 API：buildStageObjects(manifest, plan, items, speciesById)
 * - plan: { seats: { main, sub1..sub5 }, standby: { standby-1..3 } }（也接受 Map standby）
 * - items: id→actor item 的 Map，包含 busy 与 transition；离开的 transition 可用
 *   item.placement / item.transition.placement 或 transition.seat / slotId 指定仍要显示的锚点。
 * - speciesById: agentId→species 的 Map/普通对象/函数，实体可为 species 或 {species}；
 *   未提供时读取 item.persona / item.species，最后回退工位主题（仅工位）。
 * 返回按 depth 升序稳定排列的 desk/actor objects；actor 的 key 始终按 agentId 生成，
 * 不随工位/候场位变化，供 React 保留焦点与动画节点。
 */
function stageBuildPlanObjects(manifest, plan, items, speciesById) {
  const projection = manifest.stage.projection
  const hasBackdrop = stageHasBackdrop(manifest)
  const seatsById = new Map(manifest.seats.map(seat => [seat.id, seat]))
  const slots = stageStandbyNodes(manifest)
  const slotsById = new Map(slots.map(slot => [slot.id, slot]))
  const planSeats = plan.seats && typeof plan.seats === 'object' ? plan.seats : {}
  const planStandby = plan.standby ?? plan.slots ?? {}
  const objects = []
  let order = 0
  const rendered = new Set()

  const pushActor = (placedId, normalized, providedItem) => {
    if (typeof placedId !== 'string' || placedId === '' || rendered.has(placedId)) return
    const item = providedItem ?? stageItemOf(items, placedId)
    if (!item) return
    const agentId = typeof item.agent?.id === 'string' && item.agent.id !== '' ? item.agent.id : placedId
    if (rendered.has(agentId)) return
    rendered.add(placedId)
    rendered.add(agentId)
    const { placement, seat, slot } = normalized
    const anchor = slot !== null
      ? projectPoint({ x: slot.x, y: slot.y, z: 0 }, projection)
      : actorAnchor(seat, projection)
    const depth = anchor.depth + 0.02
    objects.push({
      kind: 'actor',
      key: 'actor:' + agentId,
      agentId,
      item,
      species: stageSpeciesOf(speciesById, agentId, item, seat),
      placement,
      seat: seat ?? null,
      slotId: slot?.id ?? null,
      nodeId: placement.kind === 'seat' ? 'desk-' + placement.seatId : placement.spotId,
      anchor,
      point: { x: anchor.x, y: anchor.y },
      depth,
      zIndex: depthZIndex(depth),
      order: order++,
    })
  }

  for (const seat of manifest.seats) {
    const chair = stageChairObject(manifest, seat, order)
    if (chair !== null) {
      objects.push(chair)
      order++
    }
    const desk = stageDeskObject(manifest, seat, hasBackdrop, order)
    if (desk !== null) {
      objects.push(desk)
      order++
    }
    const id = planSeats[seat.id] ?? (seat.role === 'main' ? plan.main ?? null : null)
    if (typeof id === 'string' && id !== '') {
      pushActor(id, { placement: { kind: 'seat', seatId: seat.id }, seat, slot: null })
    }
  }
  for (const slot of slots) {
    const id = stageStandbyOf(planStandby, slot.id)
    if (typeof id === 'string' && id !== '') {
      pushActor(id, { placement: { kind: 'standby', spotId: slot.id }, seat: null, slot })
    }
  }

  // Leaving/transition records not in the new plan still render when they name an anchor.
  for (const [entryId, item] of stageItemsEntries(items)) {
    const agentId = typeof item?.agent?.id === 'string' && item.agent.id !== '' ? item.agent.id : entryId
    if (rendered.has(entryId) || rendered.has(agentId)) continue
    const normalized = stagePlacementHint(item, seatsById, slotsById)
    if (normalized === null) continue
    pushActor(agentId, normalized, item)
  }

  return stageSortObjects(objects)
}

/**
 * 画家算法对象表。兼容旧的 (manifest, seatMap, items) 调用；新调用为
 * (manifest, plan, items, speciesById)。返回的 desk/actor 对象均带 depth 与 zIndex；
 * 有整幅背景美术时不再生成占位桌子。
 */
export function buildStageObjects(manifest, planOrSeatMap, items, speciesById) {
  const isPlan = planOrSeatMap !== null && typeof planOrSeatMap === 'object'
    && (Object.hasOwn(planOrSeatMap, 'seats') || Object.hasOwn(planOrSeatMap, 'standby'))
  if (isPlan) return stageBuildPlanObjects(manifest, planOrSeatMap, items, speciesById)
  return stageBuildLegacyObjects(manifest, planOrSeatMap, items)
}

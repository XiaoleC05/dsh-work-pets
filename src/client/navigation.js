/**
 * 空间引擎 v2 的纯图寻路与路线几何。
 * 节点坐标在世界格上；动画点/边权在逻辑屏幕像素上（960×560 舞台坐标系）。
 */
import { projectPoint } from '../shared/iso.js'

const NAV_EPSILON = 1e-9
const NAV_MIN_DURATION_MS = 520
const NAV_MAX_DURATION_MS = 1300
const NAV_MS_PER_PIXEL = 1.5

function navUnknownGraph(graph) {
  return !graph || !(graph.nodes instanceof Map) || !(graph.adjacency instanceof Map)
}

function navProject(graph, x, y) {
  const point = projectPoint({ x, y, z: 0 }, graph.projection)
  return { x: point.x, y: point.y }
}

function navComparePaths(a, b) {
  const length = Math.min(a.length, b.length)
  for (let index = 0; index < length; index++) {
    if (a[index] < b[index]) return -1
    if (a[index] > b[index]) return 1
  }
  return a.length - b.length
}

function navIsBetter(cost, path, otherCost, otherPath) {
  if (cost < otherCost - NAV_EPSILON) return true
  if (Math.abs(cost - otherCost) > NAV_EPSILON) return false
  return navComparePaths(path, otherPath) < 0
}

function navDuration(lengthPx) {
  if (!(lengthPx > 0)) return 0
  return Math.min(
    NAV_MAX_DURATION_MS,
    Math.max(NAV_MIN_DURATION_MS, Math.round(lengthPx * NAV_MS_PER_PIXEL)),
  )
}

function navSamePoint(a, b) {
  return Math.abs(a.x - b.x) <= NAV_EPSILON && Math.abs(a.y - b.y) <= NAV_EPSILON
}

function navMakeRoute(graph, from, to, nodeIds, worldPoints) {
  const points = worldPoints.map(point => navProject(graph, point.x, point.y))
  const cumulative = [0]
  let lengthPx = 0
  for (let index = 1; index < points.length; index++) {
    lengthPx += Math.hypot(
      points[index].x - points[index - 1].x,
      points[index].y - points[index - 1].y,
    )
    cumulative.push(lengthPx)
  }
  const offsets = lengthPx > 0
    ? cumulative.map(value => value / lengthPx)
    : cumulative.map(() => 0)
  if (offsets.length > 0) offsets[offsets.length - 1] = lengthPx > 0 ? 1 : 0
  return {
    from,
    to,
    nodeIds: nodeIds.slice(),
    worldPoints: worldPoints.map(point => ({ x: point.x, y: point.y })),
    points,
    offsets,
    lengthPx,
    durationMs: navDuration(lengthPx),
  }
}

function navResolvePlacement(graph, placement) {
  if (!graph || !placement || typeof placement !== 'object') return null
  if (placement.kind === 'entrance') {
    const node = graph.nodes.get('entrance')
    if (!node || node.kind !== 'entrance') return null
    return { nodeId: 'entrance', seatPoint: null }
  }
  if (placement.kind === 'standby') {
    const node = graph.nodes.get(placement.spotId)
    if (!node || node.kind !== 'standby') return null
    return { nodeId: node.id, seatPoint: null }
  }
  if (placement.kind === 'seat') {
    const seat = graph.seats instanceof Map
      ? graph.seats.get(placement.seatId)
      : graph.seats?.[placement.seatId]
    const node = graph.nodes.get(`desk-${placement.seatId}`)
    if (!seat || !node || node.kind !== 'desk') return null
    return { nodeId: node.id, seatPoint: { x: seat.x, y: seat.y } }
  }
  return null
}

function navPixel(value) {
  if (Math.abs(value) < 0.0005) return '0px'
  return Number(value.toFixed(3)) + 'px'
}

/**
 * Compile a manifest's navigation nodes/edges into an undirected weighted graph.
 * Edge weight is the logical screen-space length; adjacency is sorted by node id.
 * @returns {{nodes: Map<string,{id:string,kind:string,x:number,y:number}>, adjacency: Map<string,{to:string,cost:number}[]>, projection: object, seats: Map<string,{x:number,y:number}>}}
 */
export function compileNavigation(manifest) {
  const nodesList = manifest?.navigation?.nodes
  const edgesList = manifest?.navigation?.edges
  if (!Array.isArray(nodesList) || nodesList.length === 0) {
    throw new TypeError('navigation.nodes: must be a non-empty array')
  }
  if (!Array.isArray(edgesList)) throw new TypeError('navigation.edges: must be an array')
  const projection = { ...(manifest.stage?.projection ?? {}) }
  const graph = { nodes: new Map(), adjacency: new Map(), projection, seats: new Map() }
  for (const node of nodesList) {
    if (!node || typeof node.id !== 'string' || graph.nodes.has(node.id)) {
      throw new TypeError('navigation.nodes: invalid or duplicate node')
    }
    graph.nodes.set(node.id, { id: node.id, kind: node.kind, x: node.x, y: node.y })
    graph.adjacency.set(node.id, [])
  }
  for (const edge of edgesList) {
    if (!edge || !graph.nodes.has(edge.from) || !graph.nodes.has(edge.to) || edge.from === edge.to) {
      throw new TypeError('navigation.edges: invalid edge')
    }
    const a = graph.nodes.get(edge.from)
    const b = graph.nodes.get(edge.to)
    const pointA = navProject(graph, a.x, a.y)
    const pointB = navProject(graph, b.x, b.y)
    const cost = Math.hypot(pointB.x - pointA.x, pointB.y - pointA.y)
    graph.adjacency.get(a.id).push({ to: b.id, cost })
    graph.adjacency.get(b.id).push({ to: a.id, cost })
  }
  for (const list of graph.adjacency.values()) {
    list.sort((left, right) => (left.to < right.to ? -1 : left.to > right.to ? 1 : 0))
  }
  for (const seat of Array.isArray(manifest.seats) ? manifest.seats : []) {
    if (seat?.id && seat.cell) graph.seats.set(seat.id, { x: seat.cell.x, y: seat.cell.y })
  }
  return graph
}

/**
 * Dense Dijkstra on the compiled graph. Equal-cost paths break by node-id sequence,
 * then by hop count. Unknown or disconnected endpoints return null.
 * @returns {{nodeIds:string[], cost:number}|null}
 */
export function shortestPath(graph, fromId, toId) {
  if (navUnknownGraph(graph) || !graph.nodes.has(fromId) || !graph.nodes.has(toId)) return null
  if (fromId === toId) return { nodeIds: [fromId], cost: 0 }
  const distance = new Map([[fromId, 0]])
  const paths = new Map([[fromId, [fromId]]])
  const done = new Set()
  for (;;) {
    let current = null
    for (const [id, cost] of distance) {
      if (done.has(id)) continue
      if (current === null || navIsBetter(cost, paths.get(id), distance.get(current), paths.get(current))) {
        current = id
      }
    }
    if (current === null) break
    done.add(current)
    if (current === toId) break
    for (const edge of graph.adjacency.get(current) ?? []) {
      if (!graph.nodes.has(edge.to) || done.has(edge.to) || !Number.isFinite(edge.cost) || edge.cost < 0) continue
      const nextCost = distance.get(current) + edge.cost
      const nextPath = paths.get(current).concat(edge.to)
      const previousCost = distance.get(edge.to)
      if (previousCost === undefined || navIsBetter(nextCost, nextPath, previousCost, paths.get(edge.to))) {
        distance.set(edge.to, nextCost)
        paths.set(edge.to, nextPath)
      }
    }
  }
  if (!distance.has(toId) || !done.has(toId)) return null
  return { nodeIds: paths.get(toId).slice(), cost: distance.get(toId) }
}

/**
 * Route between two graph nodes, expressed in world and logical screen coordinates.
 * @returns {{from:string,to:string,nodeIds:string[],worldPoints:{x:number,y:number}[],points:{x:number,y:number}[],offsets:number[],lengthPx:number,durationMs:number}|null}
 */
export function buildRoute(graph, fromId, toId) {
  if (navUnknownGraph(graph) || typeof fromId !== 'string' || typeof toId !== 'string') return null
  const found = shortestPath(graph, fromId, toId)
  if (found === null) return null
  const worldPoints = found.nodeIds.map(id => {
    const node = graph.nodes.get(id)
    return { x: node.x, y: node.y }
  })
  return navMakeRoute(graph, fromId, toId, found.nodeIds, worldPoints)
}

/**
 * Travel route between placements:
 * {kind:'entrance'} | {kind:'seat', seatId} | {kind:'standby', spotId}.
 * Seat routes use desk-<seatId> as their graph endpoint and append/prepend seat.cell
 * when it differs from the node coordinate. Unknown placements return null.
 * `from` and `to` are the resolved graph node ids.
 * @returns {{from:string,to:string,nodeIds:string[],worldPoints:{x:number,y:number}[],points:{x:number,y:number}[],offsets:number[],lengthPx:number,durationMs:number}|null}
 */
export function planTravel(graph, fromPlacement, toPlacement) {
  if (navUnknownGraph(graph)) return null
  const from = navResolvePlacement(graph, fromPlacement)
  const to = navResolvePlacement(graph, toPlacement)
  if (from === null || to === null) return null
  const fromNode = graph.nodes.get(from.nodeId)
  const toNode = graph.nodes.get(to.nodeId)
  if (from.nodeId === to.nodeId) {
    const anchor = from.seatPoint ?? to.seatPoint ?? { x: fromNode.x, y: fromNode.y }
    return navMakeRoute(graph, from.nodeId, to.nodeId, [from.nodeId], [{ x: anchor.x, y: anchor.y }])
  }
  const found = shortestPath(graph, from.nodeId, to.nodeId)
  if (found === null) return null
  const worldPoints = found.nodeIds.map(id => {
    const node = graph.nodes.get(id)
    return { x: node.x, y: node.y }
  })
  if (from.seatPoint !== null && !navSamePoint(from.seatPoint, worldPoints[0])) {
    worldPoints.unshift({ x: from.seatPoint.x, y: from.seatPoint.y })
  }
  const last = worldPoints[worldPoints.length - 1]
  if (to.seatPoint !== null && !navSamePoint(to.seatPoint, last)) {
    worldPoints.push({ x: to.seatPoint.x, y: to.seatPoint.y })
  }
  return navMakeRoute(graph, from.nodeId, to.nodeId, found.nodeIds, worldPoints)
}

/**
 * Logical screen point at an arc-length progress in [0, 1]. Progress is clamped;
 * a zero-length route always returns its single point.
 */
export function routePointAt(route, progress) {
  const points = route?.points
  if (!Array.isArray(points) || points.length === 0) return null
  if (points.length === 1) return { x: points[0].x, y: points[0].y }
  let value = Number(progress)
  if (!Number.isFinite(value)) value = 0
  value = Math.max(0, Math.min(1, value))
  if (value === 0) return { x: points[0].x, y: points[0].y }
  if (value === 1) return { x: points[points.length - 1].x, y: points[points.length - 1].y }
  const offsets = route.offsets
  if (!Array.isArray(offsets) || offsets.length !== points.length || !(offsets[offsets.length - 1] > 0)) {
    return { x: points[0].x, y: points[0].y }
  }
  let index = 1
  while (index < offsets.length - 1 && offsets[index] < value) index++
  const startOffset = offsets[index - 1]
  const endOffset = offsets[index]
  const span = endOffset - startOffset
  const local = span > 0 ? (value - startOffset) / span : 0
  const start = points[index - 1]
  const end = points[index]
  return {
    x: start.x + (end.x - start.x) * local,
    y: start.y + (end.y - start.y) * local,
  }
}

/**
 * WAAPI keyframes relative to the route's start or end anchor.
 * Keys animate the actor button itself; the Tooltip bubble remains a sibling.
 * Unknown baseNodeId returns null.
 * @returns {{offset:number,transform:string}[]|null}
 */
export function routeKeyframes(route, baseNodeId, scale = 1) {
  const points = route?.points
  if (!Array.isArray(points) || points.length === 0) return null
  let base = null
  if (route.from === route.to || baseNodeId === route.from) base = points[0]
  else if (baseNodeId === route.to) base = points[points.length - 1]
  if (base === null) return null
  const factor = Number.isFinite(scale) && scale > 0 ? scale : 1
  return points.map((point, index) => {
    const offset = Array.isArray(route.offsets) && route.offsets.length === points.length
      ? route.offsets[index]
      : (points.length === 1 ? 0 : index / (points.length - 1))
    return {
      offset,
      transform: `translate3d(${navPixel((point.x - base.x) * factor)}, ${navPixel((point.y - base.y) * factor)}, 0)`,
    }
  })
}

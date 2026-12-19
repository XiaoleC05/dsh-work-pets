import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { projectPoint } from '../src/shared/iso.js'
import {
  buildRoute, compileNavigation, planTravel, routeKeyframes, routePointAt, shortestPath,
} from '../src/client/navigation.js'

const manifest = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'))
const graph = compileNavigation(manifest)

function near(actual, expected, epsilon = 0.05) {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} != ${expected}`)
}

function translateOf(frame) {
  const match = /^translate3d\((-?[\d.]+)px, (-?[\d.]+)px, 0\)$/.exec(frame.transform)
  assert.ok(match, frame.transform)
  return [Number(match[1]), Number(match[2])]
}

test('compileNavigation indexes nodes, undirected screen-length edges and seats', () => {
  assert.equal(graph.nodes.size, 25)
  assert.deepEqual(manifest.navigation.nodes.map(node => node.kind).reduce((counts, kind) => {
    counts[kind] = (counts[kind] ?? 0) + 1
    return counts
  }, {}), { entrance: 1, corridor: 15, standby: 3, desk: 6 })
  let degreeSum = 0
  for (const [id, edges] of graph.adjacency) {
    assert.equal(graph.nodes.has(id), true)
    degreeSum += edges.length
    for (let index = 1; index < edges.length; index++) assert.ok(edges[index - 1].to < edges[index].to)
    for (const edge of edges) {
      const a = graph.nodes.get(id)
      const b = graph.nodes.get(edge.to)
      const pa = projectPoint({ x: a.x, y: a.y, z: 0 }, manifest.stage.projection)
      const pb = projectPoint({ x: b.x, y: b.y, z: 0 }, manifest.stage.projection)
      near(edge.cost, Math.hypot(pb.x - pa.x, pb.y - pa.y), 1e-9)
    }
  }
  assert.equal(graph.nodes.size, 25)
  assert.equal(degreeSum / 2, 24)
  assert.deepEqual(graph.seats.get('sub4'), { x: 6.55, y: 8.5 })
  assert.equal(graph.nodes.get('entrance').x, manifest.entrance.x)
  for (const seat of manifest.seats) {
    const node = graph.nodes.get('desk-' + seat.id)
    assert.deepEqual([node.x, node.y], [seat.cell.x, seat.cell.y])
  }
})

test('shortestPath follows the planned walk routes and reports screen-pixel costs', () => {
  const main = shortestPath(graph, 'entrance', 'desk-main')
  assert.deepEqual(main.nodeIds, [
    'entrance', 'foyer-east', 'foyer-bay-3', 'foyer-junction', 'corridor-central-south',
    'corridor-central-mid', 'central-crossing', 'corridor-central-north', 'aisle-back-west', 'desk-main',
  ])
  near(main.cost, 845.88)

  const sub5 = shortestPath(graph, 'desk-sub5', 'entrance')
  assert.deepEqual(sub5.nodeIds, [
    'desk-sub5', 'aisle-front-east', 'corridor-central-south', 'foyer-junction', 'foyer-bay-3', 'foyer-east', 'entrance',
  ])
  near(sub5.cost, 544.77)

  const promote = shortestPath(graph, 'standby-2', 'desk-sub4')
  assert.deepEqual(promote.nodeIds, [
    'standby-2', 'foyer-bay-2', 'foyer-junction', 'corridor-central-south', 'aisle-front-west', 'desk-sub4',
  ])
  near(promote.cost, 401.84)

  const standby = shortestPath(graph, 'entrance', 'standby-1')
  assert.deepEqual(standby.nodeIds, ['entrance', 'foyer-east', 'foyer-bay-3', 'foyer-junction', 'foyer-bay-2', 'foyer-bay-1', 'standby-1'])
  near(standby.cost, 463.16)
})

test('shortestPath handles same nodes, unknown nodes, disconnected graphs and ties', () => {
  assert.deepEqual(shortestPath(graph, 'desk-main', 'desk-main'), { nodeIds: ['desk-main'], cost: 0 })
  assert.equal(shortestPath(graph, 'desk-main', 'nowhere'), null)
  assert.equal(shortestPath(graph, 'nowhere', 'desk-main'), null)
  assert.equal(shortestPath(null, 'a', 'b'), null)

  const makeGraph = ids => ({
    nodes: new Map(ids.map(id => [id, { id, kind: 'corridor', x: 0, y: 0 }])),
    adjacency: new Map(ids.map(id => [id, []])),
  })
  const severed = makeGraph(['a', 'b'])
  assert.equal(shortestPath(severed, 'a', 'b'), null)

  // Equal-cost diamond: a-b-d beats a-c-d because the node sequence is lexicographically smaller.
  const diamond = {
    nodes: new Map(['a', 'b', 'c', 'd'].map(id => [id, { id, kind: 'corridor', x: 0, y: 0 }])),
    adjacency: new Map([
      ['a', [{ to: 'c', cost: 1 }, { to: 'b', cost: 1 }]],
      ['b', [{ to: 'a', cost: 1 }, { to: 'd', cost: 1 }]],
      ['c', [{ to: 'a', cost: 1 }, { to: 'd', cost: 1 }]],
      ['d', [{ to: 'b', cost: 1 }, { to: 'c', cost: 1 }]],
    ]),
  }
  assert.deepEqual(shortestPath(diamond, 'a', 'd'), { nodeIds: ['a', 'b', 'd'], cost: 2 })
})

test('buildRoute returns world/screen points, cumulative offsets, length and clamped duration', () => {
  const route = buildRoute(graph, 'entrance', 'desk-main')
  assert.equal(route.from, 'entrance')
  assert.equal(route.to, 'desk-main')
  assert.equal(route.nodeIds.length, 10)
  assert.deepEqual(route.worldPoints[0], { x: 12.95, y: 11.15 })
  assert.deepEqual(route.worldPoints.at(-1), { x: 6.55, y: 2.8 })
  near(route.lengthPx, 845.88)
  assert.equal(route.durationMs, 1269)
  assert.equal(route.offsets.length, route.points.length)
  assert.equal(route.offsets[0], 0)
  assert.equal(route.offsets.at(-1), 1)
  for (let index = 1; index < route.offsets.length; index++) assert.ok(route.offsets[index] >= route.offsets[index - 1])
  for (let index = 0; index < route.points.length; index++) {
    const projected = projectPoint({ ...route.worldPoints[index], z: 0 }, manifest.stage.projection)
    near(route.points[index].x, projected.x, 1e-9)
    near(route.points[index].y, projected.y, 1e-9)
  }

  const reverse = buildRoute(graph, 'desk-main', 'entrance')
  assert.deepEqual(reverse.nodeIds, [...route.nodeIds].reverse())
  near(reverse.lengthPx, route.lengthPx, 1e-9)
  assert.equal(reverse.durationMs, route.durationMs)

  const short = buildRoute(graph, 'entrance', 'standby-3')
  near(short.lengthPx, 209.96)
  assert.equal(short.durationMs, 520)
  assert.equal(buildRoute(graph, 'entrance', 'nowhere'), null)
  assert.equal(buildRoute(graph, null, 'entrance'), null)

  const same = buildRoute(graph, 'desk-sub1', 'desk-sub1')
  assert.deepEqual(same.nodeIds, ['desk-sub1'])
  assert.equal(same.points.length, 1)
  assert.deepEqual(same.offsets, [0])
  assert.equal(same.lengthPx, 0)
  assert.equal(same.durationMs, 0)
})

test('planTravel resolves entrance, seat and standby placements in both directions', () => {
  const enter = planTravel(graph, { kind: 'entrance' }, { kind: 'seat', seatId: 'sub1' })
  assert.equal(enter.from, 'entrance')
  assert.equal(enter.to, 'desk-sub1')
  assert.deepEqual(enter.nodeIds, [
    'entrance', 'foyer-east', 'foyer-bay-3', 'foyer-junction', 'corridor-central-south',
    'corridor-central-mid', 'central-crossing', 'corridor-central-north', 'aisle-back-east', 'desk-sub1',
  ])
  assert.deepEqual(enter.worldPoints.at(-1), { x: 11.05, y: 2.8 })
  near(enter.points.at(-1).x, 693, 1e-9)
  near(enter.points.at(-1).y, 187.6, 1e-9)
  near(enter.lengthPx, 841.17)
  assert.equal(enter.durationMs, 1262)

  const leave = planTravel(graph, { kind: 'seat', seatId: 'sub1' }, { kind: 'entrance' })
  assert.equal(leave.from, 'desk-sub1')
  assert.equal(leave.to, 'entrance')
  assert.deepEqual(leave.nodeIds, [...enter.nodeIds].reverse())
  assert.deepEqual(leave.worldPoints[0], { x: 11.05, y: 2.8 })
  assert.deepEqual(leave.worldPoints.at(-1), { x: 12.95, y: 11.15 })
  near(leave.points[0].x, 693, 1e-9)
  near(leave.points[0].y, 187.6, 1e-9)
  near(leave.lengthPx, enter.lengthPx, 1e-9)
  assert.equal(leave.durationMs, enter.durationMs)

  const promote = planTravel(graph, { kind: 'standby', spotId: 'standby-2' }, { kind: 'seat', seatId: 'sub4' })
  assert.equal(promote.from, 'standby-2')
  assert.equal(promote.to, 'desk-sub4')
  assert.deepEqual(promote.nodeIds, [
    'standby-2', 'foyer-bay-2', 'foyer-junction', 'corridor-central-south', 'aisle-front-west', 'desk-sub4',
  ])
  near(promote.lengthPx, 401.84)
  assert.equal(promote.durationMs, 603)

  const toStandby = planTravel(graph, { kind: 'entrance' }, { kind: 'standby', spotId: 'standby-3' })
  assert.deepEqual(toStandby.nodeIds, ['entrance', 'foyer-east', 'foyer-bay-3', 'standby-3'])
  near(toStandby.lengthPx, 209.96)
  assert.equal(toStandby.durationMs, 520)
})

test('planTravel returns zero-length routes for identical placements and null for unknown ones', () => {
  for (const placement of [
    { kind: 'entrance' },
    { kind: 'standby', spotId: 'standby-2' },
    { kind: 'seat', seatId: 'sub2' },
  ]) {
    const route = planTravel(graph, placement, placement)
    assert.ok(route)
    assert.equal(route.nodeIds.length, 1)
    assert.equal(route.points.length, 1)
    assert.equal(route.lengthPx, 0)
    assert.equal(route.durationMs, 0)
    assert.deepEqual(route.offsets, [0])
  }
  const sameSeat = planTravel(graph, { kind: 'seat', seatId: 'sub2' }, { kind: 'seat', seatId: 'sub2' })
  assert.deepEqual(sameSeat.worldPoints, [{ x: 6.55, y: 5.65 }])
  assert.deepEqual(sameSeat.nodeIds, ['desk-sub2'])

  for (const [from, to] of [
    [null, { kind: 'entrance' }],
    [{ kind: 'entrance' }, undefined],
    [{ kind: 'seat', seatId: 'missing' }, { kind: 'entrance' }],
    [{ kind: 'entrance' }, { kind: 'standby', spotId: 'desk-main' }],
    [{ kind: 'standby', spotId: 'missing' }, { kind: 'entrance' }],
    [{ kind: 'unknown' }, { kind: 'entrance' }],
  ]) assert.equal(planTravel(graph, from, to), null)
})

test('planTravel prepends/appends seat.cell when the desk node differs and keeps idempotent zero paths', () => {
  const moved = structuredClone(manifest)
  moved.seats.find(seat => seat.id === 'sub1').cell = { x: 4.7, y: 2.4 }
  const movedGraph = compileNavigation(moved)
  const anchor = projectPoint({ x: 4.7, y: 2.4, z: 0 }, moved.stage.projection)

  const enter = planTravel(movedGraph, { kind: 'entrance' }, { kind: 'seat', seatId: 'sub1' })
  assert.equal(enter.to, 'desk-sub1')
  assert.deepEqual(enter.nodeIds.at(-1), 'desk-sub1')
  assert.deepEqual(enter.worldPoints.at(-2), { x: 11.05, y: 2.8 })
  assert.deepEqual(enter.worldPoints.at(-1), { x: 4.7, y: 2.4 })
  near(enter.points.at(-1).x, anchor.x, 1e-9)
  near(enter.points.at(-1).y, anchor.y, 1e-9)

  const leave = planTravel(movedGraph, { kind: 'seat', seatId: 'sub1' }, { kind: 'entrance' })
  assert.equal(leave.from, 'desk-sub1')
  assert.deepEqual(leave.nodeIds[0], 'desk-sub1')
  assert.deepEqual(leave.worldPoints[0], { x: 4.7, y: 2.4 })
  assert.deepEqual(leave.worldPoints[1], { x: 11.05, y: 2.8 })
  near(leave.points[0].x, anchor.x, 1e-9)
  near(leave.points[0].y, anchor.y, 1e-9)

  const stay = planTravel(movedGraph, { kind: 'seat', seatId: 'sub1' }, { kind: 'seat', seatId: 'sub1' })
  assert.equal(stay.lengthPx, 0)
  assert.deepEqual(stay.worldPoints, [{ x: 4.7, y: 2.4 }])
  assert.equal(stay.durationMs, 0)
})

test('routePointAt is arc-length parameterized, clamped, and handles zero-length routes', () => {
  const route = buildRoute(graph, 'entrance', 'desk-sub4')
  assert.deepEqual(routePointAt(route, 0), route.points[0])
  assert.deepEqual(routePointAt(route, 1), route.points.at(-1))
  assert.deepEqual(routePointAt(route, -5), route.points[0])
  assert.deepEqual(routePointAt(route, 5), route.points.at(-1))
  assert.deepEqual(routePointAt(route, Number.NaN), route.points[0])
  for (let index = 0; index < route.points.length; index++) {
    const point = routePointAt(route, route.offsets[index])
    near(point.x, route.points[index].x, 1e-6)
    near(point.y, route.points[index].y, 1e-6)
  }
  const middle = routePointAt(route, 0.5)
  // Constant screen speed: progress .5 lands at half the polyline length, not the chord midpoint.
  let remaining = route.lengthPx / 2
  let expected = null
  for (let index = 1; index < route.points.length; index++) {
    const start = route.points[index - 1]
    const end = route.points[index]
    const segment = Math.hypot(end.x - start.x, end.y - start.y)
    if (remaining <= segment && segment > 0) {
      const local = remaining / segment
      expected = { x: start.x + (end.x - start.x) * local, y: start.y + (end.y - start.y) * local }
      break
    }
    remaining -= segment
  }
  assert.ok(expected)
  near(middle.x, expected.x, 0.01)
  near(middle.y, expected.y, 0.01)
  let firstHalf = 0
  let previous = route.points[0]
  for (const point of route.points.slice(1)) {
    if (firstHalf + Math.hypot(point.x - previous.x, point.y - previous.y) > route.lengthPx / 2) break
    firstHalf += Math.hypot(point.x - previous.x, point.y - previous.y)
    previous = point
  }
  firstHalf += Math.hypot(middle.x - previous.x, middle.y - previous.y)
  near(firstHalf, route.lengthPx / 2, 0.01)

  const zero = buildRoute(graph, 'entrance', 'entrance')
  assert.deepEqual(routePointAt(zero, 0.5), zero.points[0])
  assert.equal(routePointAt(null, 0.5), null)
})

test('routeKeyframes are relative to the route start or end anchor and honor scale', () => {
  const enter = planTravel(graph, { kind: 'entrance' }, { kind: 'seat', seatId: 'sub4' })
  const enterFrames = routeKeyframes(enter, enter.to, 1)
  assert.equal(enterFrames.length, enter.points.length)
  assert.deepEqual(enterFrames.map(frame => frame.offset), enter.offsets)
  const destination = enter.points.at(-1)
  const [firstX, firstY] = translateOf(enterFrames[0])
  near(firstX, enter.points[0].x - destination.x, 0.002)
  near(firstY, enter.points[0].y - destination.y, 0.002)
  assert.deepEqual(translateOf(enterFrames.at(-1)), [0, 0])

  const half = routeKeyframes(enter, enter.to, 0.5)
  const [halfX, halfY] = translateOf(half[0])
  near(halfX, firstX * 0.5, 0.002)
  near(halfY, firstY * 0.5, 0.002)

  const leave = planTravel(graph, { kind: 'seat', seatId: 'sub4' }, { kind: 'entrance' })
  const leaveFrames = routeKeyframes(leave, leave.from, 1)
  assert.deepEqual(translateOf(leaveFrames[0]), [0, 0])
  const origin = leave.points[0]
  const [endX, endY] = translateOf(leaveFrames.at(-1))
  near(endX, leave.points.at(-1).x - origin.x, 0.002)
  near(endY, leave.points.at(-1).y - origin.y, 0.002)

  const zero = buildRoute(graph, 'entrance', 'entrance')
  assert.deepEqual(routeKeyframes(zero, 'entrance', 1), [{ offset: 0, transform: 'translate3d(0px, 0px, 0)' }])
  assert.equal(routeKeyframes(enter, 'not-on-route', 1), null)
  assert.equal(routeKeyframes(enter, null, 1), null)
  assert.equal(routeKeyframes(null, 'entrance', 1), null)
})

test('every navigation edge avoids desk interiors and the tea, fitness and rest zones', () => {
  const obstacles = [
    ...manifest.seats.map(seat => ({ id: 'desk:' + seat.id, rect: seat.desk })),
    ...manifest.zones.filter(zone => !['office', 'standby'].includes(zone.kind))
      .map(zone => ({ id: 'zone:' + zone.id, rect: zone.rect })),
  ]
  const nodeById = new Map(manifest.navigation.nodes.map(node => [node.id, node]))
  // Liang–Barsky: true only when a segment passes through the rectangle interior.
  const hitsInterior = (start, end, rect) => {
    let low = 0
    let high = 1
    const dx = end.x - start.x
    const dy = end.y - start.y
    const tests = [
      [-dx, start.x - rect.x],
      [dx, rect.x + rect.width - start.x],
      [-dy, start.y - rect.y],
      [dy, rect.y + rect.depth - start.y],
    ]
    for (const [p, q] of tests) {
      if (Math.abs(p) <= 1e-9) {
        if (q <= 0) return false
        continue
      }
      const t = q / p
      if (p < 0) {
        if (t > high) return false
        if (t > low) low = t
      } else {
        if (t < low) return false
        if (t < high) high = t
      }
    }
    return high - low > 1e-9
  }
  for (const edge of manifest.navigation.edges) {
    const start = nodeById.get(edge.from)
    const end = nodeById.get(edge.to)
    assert.ok(start && end, `${edge.from} -> ${edge.to}`)
    for (const obstacle of obstacles) {
      assert.equal(hitsInterior(start, end, obstacle.rect), false, `${edge.from} -> ${edge.to} enters ${obstacle.id}`)
    }
  }
  assert.equal(obstacles.length, 9)
})

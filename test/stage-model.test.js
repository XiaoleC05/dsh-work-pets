import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { projectPoint } from '../src/shared/iso.js'
import { ACTOR_HEIGHT, HEAD_TOP_Y } from '../scripts/art/actors.mjs'
import {
  STAGE_SPRITE, STAGE_Z, actorAnchor, actorArtPath, actorDepth, actorStageBounds, buildStageObjects, chairPlacement, depthZIndex,
  deskDepth, deskScreenRect, compactTouchPads, fitStageScale, placeStageLabels, travelPlan,
} from '../src/client/stage-model.js'

const shipped = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'))
const manifest = structuredClone(shipped)
manifest.stage.art = { backdrop: null, foreground: null }
for (const actor of Object.values(manifest.actors)) actor.art = null
const act = action => ({ active: true, action, waiting: false, parallel: 1, since: 1, turnId: 1, ended: null })
const item = id => ({ agent: { id, depth: id === 'root' ? 0 : 1 }, activity: act('think'), todos: null })
const fullSeats = { main: 'root', sub1: 'a', sub2: 'b', sub3: 'c', sub4: 'd', sub5: 'e' }
const fullItems = () => new Map([
  ['root', item('root')], ['a', item('a')], ['b', item('b')],
  ['c', item('c')], ['d', item('d')], ['e', item('e')],
])

test('desks sit behind their own actors by world depth', () => {
  for (const seat of manifest.seats) {
    assert.ok(deskDepth(seat, manifest.stage.projection) < actorDepth(seat, manifest.stage.projection), seat.id)
  }
  const anchor = actorAnchor(manifest.seats[0], manifest.stage.projection)
  assert.ok(Math.abs(anchor.x - 423) < 1e-9)
  assert.ok(Math.abs(anchor.y - 187.6) < 1e-9)
  assert.ok(Math.abs(anchor.depth - 2.8) < 1e-9)
})

test('all six chairs stand in front of their occupants with the desk behind, even across a handover', () => {
  for (const plan of [fullSeats, { seats: fullSeats }]) {
    const objects = buildStageObjects(shipped, plan, fullItems())
    const chairs = objects.filter(object => object.kind === 'chair')
    assert.equal(chairs.length, shipped.seats.length)
    for (const chair of chairs) {
      const { id } = chair.seat
      const actor = objects.find(object => object.agentId === fullSeats[id])
      const desk = objects.find(object => object.key === 'desk:' + id)
      assert.equal(chair.key, 'chair:' + id)
      assert.equal(chair.art, 'stage/chair.svg')
      assert.equal(chair.left + chair.width / 2, actor.anchor.x)
      assert.ok(chair.top > actor.anchor.y - 89 && chair.top < actor.anchor.y, id)
      assert.ok(desk.zIndex < actor.zIndex && actor.zIndex < chair.zIndex, id)
    }
  }
  const empty = buildStageObjects(shipped, { seats: {} }, new Map())
  assert.equal(empty.filter(object => object.kind === 'chair').length, 6)
  const items = fullItems()
  items.set('departing', { ...item('departing'), phase: 'leave', placement: { kind: 'seat', seatId: 'sub1' } })
  const atDesk = buildStageObjects(shipped, { seats: fullSeats }, items).filter(o => o.seat.id === 'sub1')
  assert.deepEqual(atDesk.map(o => o.kind), ['desk', 'actor', 'actor', 'chair'])
})

test('the monitor screen stays above the seated head and the chair covers the body', () => {
  for (const seat of shipped.seats) {
    const { id, cell, desk } = seat
    const p = shipped.stage.projection
    const anchor = projectPoint(cell, p)
    const screen = deskScreenRect(seat, p)
    const headTop = anchor.y - STAGE_SPRITE.height + (HEAD_TOP_Y / ACTOR_HEIGHT) * STAGE_SPRITE.height
    assert.ok(screen.top + screen.height <= headTop, id + ' screen bottom ' + (screen.top + screen.height) + ' vs head top ' + headTop)
    const chair = chairPlacement(seat, p)
    assert.equal(chair.left + chair.width / 2, anchor.x)
    assert.ok(chair.top >= headTop && chair.top < anchor.y, id)
    assert.ok(desk.y + desk.depth <= cell.y, id + ' desk stays behind the seat')
  }
})

test('stage objects are painter-sorted and include only occupied actors', () => {
  const objects = buildStageObjects(manifest, fullSeats, fullItems())
  assert.equal(objects.length, 12)
  for (let i = 1; i < objects.length; i++) assert.ok(objects[i - 1].depth <= objects[i].depth)
  const actorKeys = objects.filter(object => object.kind === 'actor').map(object => object.key)
  assert.deepEqual(actorKeys, ['actor:root', 'actor:a', 'actor:b', 'actor:c', 'actor:d', 'actor:e'])
  for (const seat of manifest.seats) {
    const actorIndex = objects.findIndex(object => object.kind === 'actor' && object.seat.id === seat.id)
    const deskIndex = objects.findIndex(object => object.kind === 'desk' && object.seat.id === seat.id)
    assert.ok(actorIndex >= 0 && deskIndex < actorIndex, seat.id)
  }
  const partial = buildStageObjects(manifest, { ...fullSeats, sub2: null, sub5: null }, fullItems())
  assert.equal(partial.filter(object => object.kind === 'desk').length, 6)
  assert.equal(partial.filter(object => object.kind === 'actor').length, 4)
})

test('a full backdrop art slot replaces fallback desk objects', () => {
  const art = structuredClone(manifest)
  art.stage.art.backdrop = 'stage/backdrop.webp'
  const objects = buildStageObjects(art, fullSeats, fullItems())
  assert.equal(objects.length, 6)
  assert.equal(objects.every(object => object.kind === 'actor'), true)
  assert.equal(objects.some(object => object.key.startsWith('desk:')), false)
})

test('a painted desk stays behind its seated actor and behind a nearer actor', () => {
  const art = structuredClone(manifest)
  art.stage.art = { backdrop: 'stage/backdrop.svg', desks: { main: 'stage/desks/main.svg' } }
  for (const plan of [fullSeats, { seats: fullSeats }]) {
    const objects = buildStageObjects(art, plan, fullItems())
    const desks = objects.filter(object => object.kind === 'desk')
    assert.equal(desks.length, 1)
    const [desk] = desks
    assert.equal(desk.key, 'desk:main')
    assert.equal(desk.art, 'stage/desks/main.svg')
    assert.ok(desk.zIndex < objects.find(object => object.agentId === 'root').zIndex)
    assert.ok(desk.zIndex < objects.find(object => object.agentId === 'c').zIndex)
  }
})

test('travel plans are continuous screen-space vectors from the entrance', () => {
  const main = travelPlan(manifest.seats[0], manifest)
  assert.equal(Number(main.dx.toFixed(1)), 384)
  assert.equal(Number(main.dy.toFixed(1)), 434.2)
  assert.equal(main.duration, 1050)
  for (const seat of manifest.seats) {
    const plan = travelPlan(seat, manifest)
    assert.ok(plan.duration >= 620 && plan.duration <= 1050)
    assert.ok(Number.isInteger(plan.duration))
    assert.ok(Math.abs(plan.distance - Math.hypot(plan.dx, plan.dy)) < 1e-9)
  }
})

test('stage scale is continuous and capped at 1x instead of integer pixel steps', () => {
  assert.equal(fitStageScale(480, 960), 0.5)
  assert.equal(fitStageScale(600, 960), 0.625)
  assert.equal(fitStageScale(960, 960), 1)
  assert.equal(fitStageScale(2000, 960), 1)
  assert.equal(fitStageScale(96, 960), 0.2)
  assert.equal(fitStageScale(0, 960), 1)
  assert.equal(fitStageScale(Number.NaN, 960), 1)
})

test('actor art clips are optional and fall back when an action is missing', () => {
  const art = structuredClone(manifest)
  assert.equal(actorArtPath(art, 'marvis', 'think'), null)
  art.actors.marvis.art = { clips: { think: 'actors/marvis/think.webp' } }
  assert.equal(actorArtPath(art, 'marvis', 'think'), 'actors/marvis/think.webp')
  assert.equal(actorArtPath(art, 'marvis', 'wait'), null)
  assert.equal(actorArtPath(art, 'unknown', 'think'), null)
})

function near(actual, expected, epsilon = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} != ${expected}`)
}

const allIds = ['root', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
const standbyPlan = {
  seats: { main: 'root', sub1: 'a', sub2: 'b', sub3: 'c', sub4: 'd', sub5: 'e' },
  standby: { 'standby-1': 'f', 'standby-2': 'g', 'standby-3': 'h' },
}
const standbyItems = () => new Map(allIds.map(id => [id, item(id)]))
const standbySpecies = new Map(allIds.map(id => [id, 'marvis']))

test('painted targets cover the face and feet without touching the diagonally adjacent row', () => {
  const anchors = manifest.seats.map(seat => actorAnchor(seat, manifest.stage.projection))
  for (const width of [276, 296, 336, 396, 536, 936, 960]) {
    const scale = fitStageScale(width, manifest.stage.width)
    const targets = anchors.map(anchor => actorStageBounds(anchor, scale))
    for (const [i, bounds] of targets.entries()) {
      const foot = anchors[i].y * scale
      near(bounds.top + bounds.height, foot)
      assert.ok(bounds.top <= foot - STAGE_SPRITE.height * scale * 0.83)
      assert.ok(bounds.width >= 24 && bounds.height >= 24)
    }
    for (const [back, front] of [[0, 4], [1, 5]]) {
      assert.ok(targets[back].top + targets[back].height <= targets[front].top)
    }
  }
})

test('waiting and selected labels stay inside the stage and outside other hit areas', () => {
  const items = standbyItems()
  items.get('b').activity.waiting = true
  items.get('f').activity.waiting = true
  items.get('h').activity.waiting = true
  items.get('h').phase = 'promote'
  const actors = buildStageObjects(manifest, standbyPlan, items, standbySpecies).filter(object => object.kind === 'actor')
  const overlaps = (a, b) => a.left < b.left + b.width && a.left + a.width > b.left
    && a.top < b.top + b.height && a.top + a.height > b.top
  for (const width of [276, 336, 536, 936]) {
    const scale = fitStageScale(width, manifest.stage.width)
    const height = Math.round(manifest.stage.height * scale)
    const labels = [...placeStageLabels(actors, 'root', scale, width, height)]
    assert.deepEqual(labels.map(([id]) => id).sort(), ['b', 'f', 'root'])
    for (const [id, label] of labels) {
      assert.ok(label.left >= 0 && label.left + label.width <= width, id)
      assert.ok(label.top >= 0 && label.top + label.height <= height, id)
      assert.ok(actors.every(actor => !overlaps(label, actorStageBounds(actor.anchor, scale))), id)
      assert.ok(labels.every(([otherId, other]) => id === otherId || !overlaps(label, other)), id)
    }
  }
})

test('front office anchors names at occupied desks and waiting bays', () => {
  const items = standbyItems()
  items.get('b').activity.waiting = true
  items.get('f').activity.waiting = true
  items.get('e').phase = 'enter'
  const actors = buildStageObjects(manifest, standbyPlan, items, standbySpecies).filter(object => object.kind === 'actor')
  const { width: stageWidth, height: stageHeight, projection } = manifest.stage
  for (const width of [276, 336, 536, 559, 560, 936]) {
    const scale = fitStageScale(width, stageWidth)
    const labels = placeStageLabels(actors, 'h', scale, width, stageHeight * scale, projection)
    const expected = ['root', 'a', 'b', 'c', 'd', 'f', 'g', 'h']
    assert.deepEqual([...labels.keys()].sort(), expected.sort(), width)
    for (const [id, label] of labels) {
      const owner = actors.find(actor => actor.agentId === id)
      if (owner.seat) near(label.left + label.width / 2, owner.anchor.x * scale)
      else assert.ok(Math.abs(label.left + label.width / 2 - owner.anchor.x * scale) < label.width / 2, id)
      assert.equal(label.kind, owner.seat ? 'desk' : 'standby')
      assert.equal(label.twoLine, width >= 420, id + ' at ' + width)
      if (owner.seat) near(label.top + label.height / 2, (owner.anchor.y - 17) * scale)
      else assert.ok(label.top > owner.anchor.y * scale, id)
      assert.ok(label.top + label.height < stageHeight * scale)
    }
  }
})

test('wide waiting bay plates have separate clickable spaces even when all three need attention', () => {
  const items = standbyItems()
  for (const actor of items.values()) actor.activity.waiting = true
  const actors = buildStageObjects(manifest, standbyPlan, items, standbySpecies).filter(object => object.kind === 'actor')
  for (const width of [276, 336, 396, 536, 560, 744, 940]) {
    const scale = fitStageScale(width, manifest.stage.width)
    const labels = placeStageLabels(actors, 'g', scale, width, manifest.stage.height * scale, manifest.stage.projection)
    assert.equal(labels.size, 9, 'all waiting people should be identifiable at ' + width)
    const bays = ['f', 'g', 'h'].map(id => labels.get(id))
    assert.ok(bays[0].left + bays[0].width + 1 <= bays[1].left, 'first and second at ' + width)
    assert.ok(bays[1].left + bays[1].width + 1 <= bays[2].left, 'second and third at ' + width)
  }
})

test('compact touch pads stay separate without changing body targets or following departing actors', () => {
  const items = standbyItems()
  const actors = buildStageObjects(manifest, standbyPlan, items, standbySpecies).filter(obj => obj.kind === 'actor')
  for (const width of [259, 276, 336, 396, 536]) {
    const scale = fitStageScale(width, manifest.stage.width)
    const pads = compactTouchPads(actors, scale)
    assert.equal(pads.size, 9)
    for (const [id, a] of pads) {
      assert.ok(a.left >= 0 && a.top >= 0 && a.left + a.width <= width && a.top + a.height <= manifest.stage.height * scale)
      assert.equal(a.width, 44)
      assert.equal(a.height, 44)
      for (const [other, b] of pads) {
        if (id === other) continue
        assert.ok(Math.abs(a.left - b.left) >= 44 || Math.abs(a.top - b.top) >= 44, id + ' and ' + other)
      }
    }
  }
  assert.equal(compactTouchPads(actors, 1).size, 0)
  items.get('f').phase = 'leave'
  assert.equal(compactTouchPads(actors, 0.35).has('f'), false)
})

test('changing focus cannot move a waiting name into another touch target', () => {
  const items = standbyItems()
  items.get('f').activity.waiting = true
  const actors = buildStageObjects(manifest, standbyPlan, items, standbySpecies).filter(obj => obj.kind === 'actor')
  for (const width of [276, 296, 336, 396, 536]) {
    const scale = fitStageScale(width, manifest.stage.width)
    const pads = compactTouchPads(actors, scale)
    const labels = selected => placeStageLabels(actors, selected, scale, width, manifest.stage.height * scale, manifest.stage.projection)
    const waiting = labels(null).get('f')
    for (const id of ['f', 'g', 'h']) {
      const visible = labels(id)
      assert.deepEqual(visible.get('f'), waiting)
      for (const [name, plate] of visible) {
        for (const [other, pad] of pads) {
          if (other === name) continue
          assert.ok(plate.left + plate.width <= pad.left || plate.left >= pad.left + pad.width
            || plate.top >= pad.top + pad.height || plate.top + plate.height <= pad.top, width + ' ' + name + ' and ' + other)
        }
      }
    }
  }
})

test('z-index helpers keep world objects below foreground, chips and tooltips', () => {
  assert.deepEqual(STAGE_Z, { worldBase: 1, depthScale: 4, foreground: 94, chips: 96 })
  assert.equal(depthZIndex(4.22), 18)
  assert.equal(depthZIndex(4.89), 21)
  assert.equal(depthZIndex(0), 1)
  assert.equal(depthZIndex(Number.NaN), 1)
  assert.ok(STAGE_Z.foreground < 100 && STAGE_Z.chips < 100)
  for (const seat of manifest.seats) {
    assert.ok(depthZIndex(deskDepth(seat, manifest.stage.projection)) < depthZIndex(actorDepth(seat, manifest.stage.projection)), seat.id)
    assert.ok(depthZIndex(deskDepth(seat, manifest.stage.projection)) < STAGE_Z.foreground, seat.id)
  }
  for (const node of manifest.navigation.nodes) {
    assert.ok(depthZIndex(node.y + 0.02) < STAGE_Z.foreground, node.id)
  }
})

test('new buildStageObjects renders six seats plus three standby actors with stable depth and z-index', () => {
  const items = standbyItems()
  const objects = buildStageObjects(manifest, standbyPlan, items, standbySpecies)
  const desks = objects.filter(object => object.kind === 'desk')
  const actors = objects.filter(object => object.kind === 'actor')
  assert.equal(desks.length, 6)
  assert.equal(actors.length, 9)
  assert.equal(objects.length, 15)
  assert.equal(new Set(objects.map(object => object.key)).size, objects.length)

  for (let index = 1; index < objects.length; index++) {
    const left = objects[index - 1]
    const right = objects[index]
    assert.ok(left.depth <= right.depth, `${left.key} before ${right.key}`)
    if (left.depth === right.depth) assert.ok(left.order < right.order)
  }
  for (const object of objects) {
    assert.equal(object.zIndex, depthZIndex(object.depth), object.key)
    assert.ok(object.zIndex < STAGE_Z.foreground)
  }

  const byKey = new Map(objects.map(object => [object.key, object]))
  for (const seat of manifest.seats) {
    const actor = actors.find(object => object.placement.kind === 'seat' && object.placement.seatId === seat.id)
    assert.ok(actor, seat.id)
    assert.equal(actor.agentId, standbyPlan.seats[seat.id])
    assert.equal(actor.key, 'actor:' + actor.agentId)
    assert.equal(actor.nodeId, 'desk-' + seat.id)
    assert.equal(actor.placement.kind, 'seat')
    assert.equal(actor.seat.id, seat.id)
    assert.equal(actor.species, standbySpecies.get(actor.agentId))
    assert.equal(actor.anchor.x, actorAnchor(seat, manifest.stage.projection).x)
    assert.equal(actor.anchor.y, actorAnchor(seat, manifest.stage.projection).y)
    assert.deepEqual(actor.point, { x: actor.anchor.x, y: actor.anchor.y })
    assert.equal(actor.depth, actorDepth(seat, manifest.stage.projection))
    assert.equal(actor.item, items.get(actor.agentId))
    assert.equal(byKey.has(actor.key), true)
  }

  for (const [index, node] of manifest.navigation.nodes.filter(node => node.kind === 'standby').entries()) {
    const actorId = standbyPlan.standby[node.id]
    const actor = actors.find(object => object.agentId === actorId)
    assert.ok(actor, node.id)
    const projected = projectPoint({ x: node.x, y: node.y, z: 0 }, manifest.stage.projection)
    assert.equal(actor.key, 'actor:' + actorId)
    assert.equal(actor.nodeId, node.id)
    assert.deepEqual(actor.placement, { kind: 'standby', spotId: node.id })
    assert.equal(actor.seat, null)
    assert.equal(actor.slotId, node.id)
    assert.equal(actor.species, standbySpecies.get(actorId))
    near(actor.anchor.x, projected.x)
    near(actor.anchor.y, projected.y)
    assert.deepEqual(actor.point, { x: actor.anchor.x, y: actor.anchor.y })
    near(actor.depth, projected.depth + 0.02)
    assert.equal(actor.zIndex, depthZIndex(projected.depth + 0.02))
    assert.ok(index < 3)
  }

  // 单一物种：座位主题与角色 persona 都是 marvis。
  const b = actors.find(object => object.agentId === 'b')
  assert.equal(manifest.seats.find(seat => seat.id === 'sub2').species, 'marvis')
  assert.equal(b.species, 'marvis')
  assert.equal(byKey.get('desk:sub2').seat.species, 'marvis')
})

test('new buildStageObjects reads persona/species fallbacks and lookup shapes', () => {
  const plan = {
    seats: { main: 'root', sub1: 'a', sub2: null, sub3: null, sub4: null, sub5: null },
    standby: { 'standby-1': 'f', 'standby-2': 'g', 'standby-3': null },
  }
  const items = new Map([
    ['root', item('root')],
    ['a', { ...item('a'), persona: { species: 'duck' } }],
    ['f', { ...item('f'), species: 'fox' }],
    ['g', { ...item('g'), agent: { id: 'g', depth: 1, persona: { species: 'beaver' } } }],
  ])
  const fromFields = buildStageObjects(manifest, plan, items)
  assert.equal(fromFields.find(object => object.agentId === 'a').species, 'duck')
  assert.equal(fromFields.find(object => object.agentId === 'root').species, 'marvis')
  assert.equal(fromFields.find(object => object.agentId === 'f').species, 'fox')
  assert.equal(fromFields.find(object => object.agentId === 'g').species, 'beaver')

  const byObject = buildStageObjects(manifest, plan, items, { root: { species: 'capybara' }, a: 'frog' })
  assert.equal(byObject.find(object => object.agentId === 'a').species, 'frog')
  const byFunction = buildStageObjects(manifest, plan, items, id => (id === 'a' ? 'beaver' : undefined))
  assert.equal(byFunction.find(object => object.agentId === 'a').species, 'beaver')
  const wrapped = buildStageObjects(manifest, plan, items, { personas: new Map([['a', { species: 'fox' }]]) })
  assert.equal(wrapped.find(object => object.agentId === 'a').species, 'fox')
})

test('new buildStageObjects keeps departing transition actors alongside a backfilled seat', () => {
  const plan = { seats: { main: null, sub1: 'new', sub2: null, sub3: null, sub4: null, sub5: null }, standby: {} }
  const items = new Map([
    ['new', item('new')],
    ['old', { agent: { id: 'old', depth: 1 }, activity: act('work'), todos: null, transition: { action: 'leave', seat: 'sub1' } }],
    ['old-standby', { agent: { id: 'old-standby', depth: 1 }, activity: act('work'), todos: null, transition: { action: 'leave', placement: { kind: 'standby', spotId: 'standby-2' } } }],
    ['old-node', { agent: { id: 'old-node', depth: 1 }, activity: act('work'), todos: null, transition: { action: 'leave', from: 'standby-3' } }],
    ['overflow', { agent: { id: 'overflow', depth: 1 }, activity: act('think'), todos: null }],
  ])
  const species = new Map([['new', 'frog'], ['old', 'duck'], ['old-standby', 'fox'], ['old-node', 'beaver']])
  const objects = buildStageObjects(manifest, plan, items, species)
  const actors = objects.filter(object => object.kind === 'actor')
  assert.deepEqual(actors.map(object => object.agentId).sort(), ['new', 'old', 'old-node', 'old-standby'])
  const seat = manifest.seats.find(item => item.id === 'sub1')
  const leaving = actors.find(object => object.agentId === 'old')
  const arriving = actors.find(object => object.agentId === 'new')
  assert.equal(leaving.item.transition.action, 'leave')
  assert.deepEqual(leaving.placement, { kind: 'seat', seatId: 'sub1' })
  assert.equal(leaving.seat.id, 'sub1')
  assert.equal(leaving.depth, actorDepth(seat, manifest.stage.projection))
  assert.equal(leaving.species, 'duck')
  assert.equal(arriving.seat.id, 'sub1')
  assert.equal(arriving.depth, actorDepth(seat, manifest.stage.projection))
  assert.equal(arriving.species, 'frog')
  assert.equal(new Set(actors.map(object => object.key)).size, 4)
  assert.equal(actors.some(object => object.agentId === 'overflow'), false)

  const standby = actors.find(object => object.agentId === 'old-standby')
  assert.deepEqual(standby.placement, { kind: 'standby', spotId: 'standby-2' })
  assert.equal(standby.slotId, 'standby-2')
  assert.equal(standby.nodeId, 'standby-2')
  const fromNode = actors.find(object => object.agentId === 'old-node')
  assert.deepEqual(fromNode.placement, { kind: 'standby', spotId: 'standby-3' })
  assert.equal(fromNode.slotId, 'standby-3')
})

test('new buildStageObjects omits desks with a backdrop and handles empty plans', () => {
  const art = structuredClone(manifest)
  art.stage.art.backdrop = 'stage/backdrop.webp'
  const objects = buildStageObjects(art, standbyPlan, standbyItems(), standbySpecies)
  assert.equal(objects.some(object => object.kind === 'desk'), false)
  assert.equal(objects.filter(object => object.kind === 'actor').length, 9)
  for (const object of objects) assert.ok(object.zIndex < STAGE_Z.foreground)

  const empty = buildStageObjects(manifest, { seats: { main: null }, standby: {} }, new Map(), new Map())
  assert.equal(empty.length, 6)
  assert.equal(empty.every(object => object.kind === 'desk'), true)
  assert.equal(empty.every(object => object.zIndex === depthZIndex(object.depth)), true)
})

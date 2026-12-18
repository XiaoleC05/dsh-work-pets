import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  actorAnchor, actorArtPath, actorDepth, buildStageObjects, deskDepth, fitStageScale, travelPlan,
} from '../src/client/stage-model.js'

const manifest = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'))
const act = action => ({ active: true, action, waiting: false, parallel: 1, since: 1, turnId: 1, ended: null })
const item = id => ({ agent: { id, depth: id === 'root' ? 0 : 1 }, activity: act('think'), todos: null })
const fullSeats = { main: 'root', sub1: 'a', sub2: 'b', sub3: 'c', sub4: 'd', sub5: 'e' }
const fullItems = () => new Map([
  ['root', item('root')], ['a', item('a')], ['b', item('b')],
  ['c', item('c')], ['d', item('d')], ['e', item('e')],
])

test('desks sit in front of their own actors by world depth', () => {
  for (const seat of manifest.seats) {
    assert.ok(deskDepth(seat) > actorDepth(seat), seat.id)
  }
  const anchor = actorAnchor(manifest.seats[0], manifest.stage.projection)
  assert.ok(Math.abs(anchor.x - 465.6) < 1e-9)
  assert.ok(Math.abs(anchor.y - 207.6) < 1e-9)
  assert.ok(Math.abs(anchor.depth - 4.2) < 1e-9)
})

test('stage objects are painter-sorted and include only occupied actors', () => {
  const objects = buildStageObjects(manifest, fullSeats, fullItems())
  assert.equal(objects.length, 12)
  for (let i = 1; i < objects.length; i++) assert.ok(objects[i - 1].depth <= objects[i].depth)
  const actorKeys = objects.filter(object => object.kind === 'actor').map(object => object.key)
  assert.deepEqual(actorKeys, ['actor:root', 'actor:c', 'actor:a', 'actor:d', 'actor:b', 'actor:e'])
  for (const seat of manifest.seats) {
    const actorIndex = objects.findIndex(object => object.kind === 'actor' && object.seat.id === seat.id)
    const deskIndex = objects.findIndex(object => object.kind === 'desk' && object.seat.id === seat.id)
    assert.ok(actorIndex >= 0 && deskIndex > actorIndex, seat.id)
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

test('travel plans are continuous screen-space vectors from the entrance', () => {
  const main = travelPlan(manifest.seats[0], manifest)
  assert.equal(Number(main.dx.toFixed(1)), 79.2)
  assert.equal(Number(main.dy.toFixed(1)), 293.4)
  assert.equal(main.duration, 620)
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
  assert.equal(actorArtPath(art, 'capybara', 'think'), null)
  art.actors.capybara.art = { clips: { think: 'actors/capybara/think.webp' } }
  assert.equal(actorArtPath(art, 'capybara', 'think'), 'actors/capybara/think.webp')
  assert.equal(actorArtPath(art, 'capybara', 'wait'), null)
  assert.equal(actorArtPath(art, 'unknown', 'think'), null)
})

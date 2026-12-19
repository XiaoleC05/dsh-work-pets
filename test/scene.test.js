import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  ACTION_NAMES, FRONT_SCENE_STYLE, MANIFEST_VERSION, assetMime, collectArtEntries,
  collectAssetRefs, isSafeAssetPath, validateManifest,
} from '../src/shared/scene.js'

const manifest = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'))
const copy = () => structuredClone(manifest)
const errorsOf = value => validateManifest(value).errors.join('\n')

test('the shipped manifest is a valid v3 front 2.5D layout', () => {
  assert.equal(manifest.version, MANIFEST_VERSION)
  assert.equal(manifest.version, 3)
  assert.equal(manifest.style, FRONT_SCENE_STYLE)
  assert.deepEqual(validateManifest(manifest), { ok: true, errors: [] })
  assert.deepEqual(manifest.seats.map(seat => seat.id), ['main', 'sub1', 'sub2', 'sub3', 'sub4', 'sub5'])
  assert.deepEqual(manifest.seats.map(seat => seat.role), ['main', 'sub', 'sub', 'sub', 'sub', 'sub'])
  assert.equal(manifest.seats.length, 6)
  assert.equal(manifest.seats.every(seat => Math.abs(seat.cell.x - (seat.desk.x + seat.desk.width / 2)) < 1e-9), true)
  assert.ok(manifest.zones.length >= 5)
  assert.equal(manifest.zones.some(zone => zone.kind === 'standby'), true)
  assert.equal(manifest.stage.art.backdrop, 'stage/backdrop.svg')
  assert.equal(manifest.stage.art.foreground, 'stage/foreground.svg')
  assert.equal(Object.keys(manifest.stage.art.desks).length, 6)
  assert.deepEqual(ACTION_NAMES, ['think', 'read', 'write', 'terminal', 'net', 'work', 'wait', 'cheer', 'fail'])
})

test('the room places three facilities at left and six desks in two aligned columns', () => {
  const { zones, seats, navigation } = manifest
  const facilities = zones.filter(zone => ['tea', 'fitness', 'rest'].includes(zone.kind))
  assert.deepEqual(facilities.map(zone => zone.kind), ['tea', 'fitness', 'rest'])
  for (let i = 0; i < facilities.length; i++) {
    const { rect } = facilities[i]
    assert.ok(rect.x + rect.width < Math.min(...seats.map(seat => seat.desk.x)))
    if (i > 0) assert.ok(rect.y > facilities[i - 1].rect.y + facilities[i - 1].rect.depth)
  }
  assert.deepEqual(seats.map(({ cell }) => [cell.x, cell.y]), [
    [6.55, 2.8], [11.05, 2.8], [6.55, 5.65], [11.05, 5.65], [6.55, 8.5], [11.05, 8.5],
  ])
  const aisle = navigation.nodes.filter(node => node.id.startsWith('corridor-central-'))
  assert.equal(new Set(aisle.map(node => node.x)).size, 1)
  assert.ok(aisle.every(node => node.x > 7.7 && node.x < 9.9))
})

test('the projection agrees with the scene style while legacy isometric manifests remain valid', () => {
  const old = copy()
  old.style = 'isometric-2.5d'
  assert.match(errorsOf(old), /projection.mode: must match the scene style/)
  delete old.stage.projection.mode
  assert.deepEqual(validateManifest(old), { ok: true, errors: [] })
  const wrong = copy()
  wrong.stage.projection.mode = 'side'
  assert.match(errorsOf(wrong), /projection.mode: unknown mode/)
})

test('v1 pixel manifests, v2 manifests and unknown top-level fields are rejected', () => {
  const legacy = copy()
  legacy.version = 1
  legacy.style = 'pixel'
  legacy.scene = { width: 204, height: 160 }
  const errors = errorsOf(legacy)
  assert.match(errors, /version: must be 3/)
  assert.match(errors, /style: must be isometric-2\.5d/)
  assert.match(errors, /unexpected field scene/)

  const previous = copy()
  previous.version = 2
  assert.match(errorsOf(previous), /version: must be 3/)

  const unknown = copy()
  unknown.extra = true
  assert.match(errorsOf(unknown), /manifest: unexpected field extra/)
})

test('seats require the six canonical stations and in-world geometry', () => {
  const short = copy()
  short.seats.pop()
  assert.match(errorsOf(short), /seats: must contain exactly 6/)
  const swapped = copy()
  ;[swapped.seats[1], swapped.seats[2]] = [swapped.seats[2], swapped.seats[1]]
  assert.match(errorsOf(swapped), /seats\[1\]\.id: expected sub1/)
  const role = copy()
  role.seats[1].role = 'main'
  assert.match(errorsOf(role), /seats\[1\]\.role: must match seat id/)
  const outside = copy()
  outside.seats[0].desk.x = 13
  assert.match(errorsOf(outside), /seats\[0\]\.desk: out of world columns/)
  const badHeight = copy()
  badHeight.seats[0].desk.height = 0
  assert.match(errorsOf(badHeight), /seats\[0\]\.desk\.height: must be positive/)
  const unknownSpecies = copy()
  unknownSpecies.seats[0].species = 'dragon'
  assert.match(errorsOf(unknownSpecies), /actors\.dragon: missing actor/)
})

test('zones and entrance stay within the world and use known kinds', () => {
  const duplicate = copy()
  duplicate.zones[1].id = duplicate.zones[0].id
  assert.match(errorsOf(duplicate), /zones\[1\]\.id: missing or duplicate/)
  const kind = copy()
  kind.zones[1].kind = 'pool'
  assert.match(errorsOf(kind), /zones\[1\]\.kind: unknown zone kind pool/)
  const outside = copy()
  outside.zones[2].rect.width = 14
  assert.match(errorsOf(outside), /zones\[2\]\.rect: out of world columns/)
  const entrance = copy()
  entrance.entrance.x = 15
  assert.match(errorsOf(entrance), /entrance: out of world bounds/)
  const label = copy()
  label.zones[0].labelAt = { x: 0.2, y: 9.99 }
  assert.equal(validateManifest(label).ok, true)
})

test('actor tones, clip action names and asset paths are validated', () => {
  const tone = copy()
  delete tone.actors.marvis.tone.accent
  assert.match(errorsOf(tone), /actors\.marvis\.tone\.accent: required/)
  const clip = copy()
  clip.actors.marvis.art = { clips: { dance: 'actors/marvis.webp' } }
  assert.match(errorsOf(clip), /actors\.marvis\.art\.clips\.dance: unknown action/)
  for (const path of ['../escape.webp', '/actors/a.webp', 'actors\\a.webp', 'https://x/a.webp', 'actors/a.exe', 'actors//a.webp', 'actors/./a.webp']) {
    const bad = copy()
    bad.stage.art.backdrop = path
    assert.match(errorsOf(bad), /stage\.art\.backdrop/, path)
    assert.equal(isSafeAssetPath(path), false, path)
  }
  assert.equal(isSafeAssetPath('stage/backdrop.webp'), true)
  assert.equal(assetMime('actors/Capybara.WEBP'), 'image/webp')
  assert.equal(assetMime('actors/capybara.gif'), 'image/gif')
  assert.equal(assetMime('actors/capybara.bmp'), null)
})

test('collectArtEntries lists slots in order and deduplicates paths for inlining', () => {
  const art = copy()
  art.stage.art = { backdrop: 'stage/backdrop.webp', foreground: 'stage/foreground.webp', desks: { main: 'stage/main.webp' } }
  for (const actor of Object.values(art.actors)) actor.art = null
  art.actors.marvis.art = {
    clips: { think: 'actors/marvis/think.webp', wait: 'actors/shared.webp' },
  }
  art.actors.extra = {
    labelKey: 'animal_extra',
    tone: { ...art.actors.marvis.tone },
    art: { clips: { read: 'actors/shared.webp', wait: 'actors/extra-wait.gif' } },
  }
  assert.deepEqual(collectArtEntries(art).map(entry => [entry.role, entry.owner, entry.action ?? null, entry.path]), [
    ['backdrop', 'stage', null, 'stage/backdrop.webp'],
    ['foreground', 'stage', null, 'stage/foreground.webp'],
    ['desk', 'desk:main', null, 'stage/main.webp'],
    ['clip', 'actor:marvis', 'think', 'actors/marvis/think.webp'],
    ['clip', 'actor:marvis', 'wait', 'actors/shared.webp'],
    ['clip', 'actor:extra', 'read', 'actors/shared.webp'],
    ['clip', 'actor:extra', 'wait', 'actors/extra-wait.gif'],
  ])
  assert.deepEqual(collectAssetRefs(art), [
    'stage/backdrop.webp', 'stage/foreground.webp', 'stage/main.webp', 'actors/marvis/think.webp',
    'actors/shared.webp', 'actors/extra-wait.gif',
  ])
  assert.deepEqual(validateManifest(art), { ok: true, errors: [] })
  art.stage.art = { backdrop: null, foreground: null }
  for (const actor of Object.values(art.actors)) actor.art = null
  assert.deepEqual(collectAssetRefs(art), [])
  assert.equal(validateManifest(art).ok, true)
})

test('the shared chair is optional and uses the same path rules as the other stage art', () => {
  const art = copy()
  assert.equal(art.stage.art.chair, 'stage/chair.svg')
  assert.equal(collectArtEntries(art).filter(entry => entry.role === 'chair').length, 1)
  art.stage.art.chair = '../outside.svg'
  assert.match(errorsOf(art), /stage\.art\.chair: unsafe asset path/)
  delete art.stage.art.chair
  assert.deepEqual(validateManifest(art), { ok: true, errors: [] })
  assert.ok(!collectAssetRefs(art).includes('stage/chair.svg'))
})

test('a painted desk must name a canonical seat and a safe asset path', () => {
  const art = copy()
  art.stage.art.desks = { imaginary: 'stage/main.svg', sub1: '../outside.svg' }
  assert.match(errorsOf(art), /stage\.art\.desks: unexpected field imaginary/)
  assert.match(errorsOf(art), /stage\.art\.desks\.sub1: unsafe asset path/)
  art.stage.art.desks = ['stage/main.svg']
  assert.match(errorsOf(art), /stage\.art\.desks: not an object/)
})

test('shipped v3 navigation has 25 nodes, 24 edges and aligned entrance/desk anchors', () => {
  assert.equal(manifest.navigation.nodes.length, 25)
  assert.equal(manifest.navigation.edges.length, 24)
  assert.equal(manifest.navigation.nodes.filter(node => node.kind === 'entrance').length, 1)
  assert.equal(manifest.navigation.nodes.filter(node => node.kind === 'corridor').length, 15)
  assert.equal(manifest.navigation.nodes.filter(node => node.kind === 'standby').length, 3)
  assert.equal(manifest.navigation.nodes.filter(node => node.kind === 'desk').length, 6)
  const entrance = manifest.navigation.nodes.find(node => node.id === 'entrance')
  assert.deepEqual({ x: entrance.x, y: entrance.y }, manifest.entrance)
  for (const seat of manifest.seats) {
    const node = manifest.navigation.nodes.find(item => item.id === `desk-${seat.id}`)
    assert.equal(node.kind, 'desk')
    assert.deepEqual({ x: node.x, y: node.y }, seat.cell)
  }
  assert.deepEqual(
    manifest.navigation.nodes.filter(node => node.kind === 'standby').map(node => node.id),
    ['standby-1', 'standby-2', 'standby-3'],
  )
  assert.deepEqual(manifest.zones.find(zone => zone.kind === 'standby'), {
    id: 'standby',
    kind: 'standby',
    labelKey: 'zone_standby',
    rect: { x: 4.32, y: 9.95, width: 6.72, depth: 1.79 },
    labelAt: { x: 4.62, y: 10.05 },
  })
})

test('navigation container and node records reject missing data, unknown fields and bad ids/kinds', () => {
  const noNavigation = copy()
  delete noNavigation.navigation
  assert.match(errorsOf(noNavigation), /navigation: not an object/)

  const extraNavigation = copy()
  extraNavigation.navigation.extra = true
  assert.match(errorsOf(extraNavigation), /navigation: unexpected field extra/)

  const emptyNodes = copy()
  emptyNodes.navigation.nodes = []
  const emptyErrors = errorsOf(emptyNodes)
  assert.match(emptyErrors, /navigation\.nodes: must be a non-empty array/)
  assert.match(emptyErrors, /entrance node is required/)

  const extraNode = copy()
  extraNode.navigation.nodes[1].label = 'Foyer'
  assert.match(errorsOf(extraNode), /navigation\.nodes\[1\]: unexpected field label/)

  const nonRecord = copy()
  nonRecord.navigation.nodes[0] = 'entrance'
  assert.match(errorsOf(nonRecord), /navigation\.nodes\[0\]: not an object/)

  const duplicate = copy()
  duplicate.navigation.nodes[1].id = 'entrance'
  assert.match(errorsOf(duplicate), /duplicate node entrance/)

  const badId = copy()
  badId.navigation.nodes[1].id = 'Foyer Spine'
  assert.match(errorsOf(badId), /must be lowercase kebab-case/)

  const badKind = copy()
  badKind.navigation.nodes[1].kind = 'stairs'
  assert.match(errorsOf(badKind), /unknown node kind stairs/)

  const badX = copy()
  badX.navigation.nodes[1].x = '10'
  assert.match(errorsOf(badX), /navigation\.nodes\[1\]\.x: not a finite number/)

  const outside = copy()
  outside.navigation.nodes[1].y = 12.5
  assert.match(errorsOf(outside), /navigation\.nodes\[1\]: out of world bounds/)

  const negative = copy()
  negative.navigation.nodes[1].x = -0.1
  assert.match(errorsOf(negative), /navigation\.nodes\[1\]: out of world bounds/)
})

test('navigation requires one aligned entrance node and canonical aligned desk nodes', () => {
  const entranceMismatch = copy()
  entranceMismatch.navigation.nodes.find(node => node.id === 'entrance').x += 0.01
  assert.match(errorsOf(entranceMismatch), /navigation\.nodes\.entrance: must match entrance/)

  const missingEntrance = copy()
  missingEntrance.navigation.nodes = missingEntrance.navigation.nodes.filter(node => node.kind !== 'entrance')
  assert.match(errorsOf(missingEntrance), /entrance node is required/)

  const wrongEntranceName = copy()
  wrongEntranceName.navigation.nodes.find(node => node.id === 'entrance').id = 'door'
  assert.match(errorsOf(wrongEntranceName), /entrance node must be named entrance/)

  const wrongEntranceKind = copy()
  wrongEntranceKind.navigation.nodes.find(node => node.id === 'entrance').kind = 'corridor'
  const kindErrors = errorsOf(wrongEntranceKind)
  assert.match(kindErrors, /navigation\.nodes\.entrance\.kind: must be entrance/)
  assert.match(kindErrors, /entrance node is required/)

  const twoEntrances = copy()
  twoEntrances.navigation.nodes.find(node => node.id === 'foyer-east').kind = 'entrance'
  assert.match(errorsOf(twoEntrances), /only one entrance node is allowed/)

  const deskMismatch = copy()
  deskMismatch.navigation.nodes.find(node => node.id === 'desk-sub1').x += 0.01
  assert.match(errorsOf(deskMismatch), /navigation\.nodes\.desk-sub1: must match seats\.sub1\.cell/)

  const missingDesk = copy()
  missingDesk.navigation.nodes = missingDesk.navigation.nodes.filter(node => node.id !== 'desk-sub2')
  assert.match(errorsOf(missingDesk), /missing desk-sub2/)

  const wrongDeskKind = copy()
  wrongDeskKind.navigation.nodes.find(node => node.id === 'desk-sub3').kind = 'corridor'
  assert.match(errorsOf(wrongDeskKind), /navigation\.nodes\.desk-sub3\.kind: must be desk/)

  const extraDesk = copy()
  extraDesk.navigation.nodes.push({ id: 'desk-sub9', kind: 'desk', x: 5, y: 5 })
  extraDesk.navigation.edges.push({ from: 'entrance', to: 'desk-sub9' })
  assert.match(errorsOf(extraDesk), /unknown desk node/)
})

test('navigation allows at most three standby nodes and validates every edge', () => {
  const fourStandby = copy()
  fourStandby.navigation.nodes.push({ id: 'standby-4', kind: 'standby', x: 7, y: 9.6 })
  fourStandby.navigation.edges.push({ from: 'entrance', to: 'standby-4' })
  assert.match(errorsOf(fourStandby), /at most 3 standby nodes are allowed/)

  const noStandby = copy()
  noStandby.navigation.edges = noStandby.navigation.edges.filter(edge => !edge.from.startsWith('standby-') && !edge.to.startsWith('standby-'))
  noStandby.navigation.nodes = noStandby.navigation.nodes.filter(node => node.kind !== 'standby')
  assert.deepEqual(validateManifest(noStandby), { ok: true, errors: [] })

  const edgesNotArray = copy()
  edgesNotArray.navigation.edges = {}
  assert.match(errorsOf(edgesNotArray), /navigation\.edges: must be an array/)

  const extraEdgeField = copy()
  extraEdgeField.navigation.edges[0].cost = 1
  assert.match(errorsOf(extraEdgeField), /navigation\.edges\[0\]: unexpected field cost/)

  const nonRecordEdge = copy()
  nonRecordEdge.navigation.edges[0] = ['entrance', 'foyer-east']
  assert.match(errorsOf(nonRecordEdge), /navigation\.edges\[0\]: not an object/)

  const missingTo = copy()
  missingTo.navigation.edges.push({ from: 'entrance' })
  assert.match(errorsOf(missingTo), /navigation\.edges\[24\]\.to: required/)

  const unknownFrom = copy()
  unknownFrom.navigation.edges.push({ from: 'nowhere', to: 'foyer-east' })
  assert.match(errorsOf(unknownFrom), /navigation\.edges\[24\]\.from: unknown node nowhere/)

  const unknownTo = copy()
  unknownTo.navigation.edges.push({ from: 'entrance', to: 'nowhere' })
  assert.match(errorsOf(unknownTo), /navigation\.edges\[24\]\.to: unknown node nowhere/)

  const selfLoop = copy()
  selfLoop.navigation.edges.push({ from: 'entrance', to: 'entrance' })
  assert.match(errorsOf(selfLoop), /self-loop entrance is not allowed/)

  const duplicate = copy()
  duplicate.navigation.edges.push({ from: 'foyer-east', to: 'entrance' })
  assert.match(errorsOf(duplicate), /duplicate edge foyer-east-entrance/)

  const duplicateSameDirection = copy()
  duplicateSameDirection.navigation.edges.push({ from: 'entrance', to: 'foyer-east' })
  assert.match(errorsOf(duplicateSameDirection), /duplicate edge/)

  const disconnected = copy()
  disconnected.navigation.edges = disconnected.navigation.edges.filter(edge => !(
    (edge.from === 'entrance' && edge.to === 'foyer-east')
    || (edge.from === 'foyer-east' && edge.to === 'entrance')
  ))
  const disconnectedErrors = errorsOf(disconnected)
  assert.match(disconnectedErrors, /navigation\.nodes\.foyer-east: unreachable from entrance/)
  assert.match(disconnectedErrors, /navigation\.nodes\.desk-main: unreachable from entrance/)
})

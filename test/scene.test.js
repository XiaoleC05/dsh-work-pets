import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  ACTION_NAMES, MANIFEST_VERSION, SCENE_STYLE, assetMime, collectArtEntries,
  collectAssetRefs, isSafeAssetPath, validateManifest,
} from '../src/shared/scene.js'

const manifest = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'))
const copy = () => structuredClone(manifest)
const errorsOf = value => validateManifest(value).errors.join('\n')

test('the shipped manifest is a valid v2 isometric 2.5D layout', () => {
  assert.equal(manifest.version, MANIFEST_VERSION)
  assert.equal(manifest.version, 2)
  assert.equal(manifest.style, SCENE_STYLE)
  assert.deepEqual(validateManifest(manifest), { ok: true, errors: [] })
  assert.deepEqual(manifest.seats.map(seat => seat.id), ['main', 'sub1', 'sub2', 'sub3', 'sub4', 'sub5'])
  assert.deepEqual(manifest.seats.map(seat => seat.role), ['main', 'sub', 'sub', 'sub', 'sub', 'sub'])
  assert.equal(manifest.seats.length, 6)
  assert.equal(manifest.seats.every(seat => Math.abs(seat.cell.x - (seat.desk.x + seat.desk.width / 2)) < 1e-9), true)
  assert.ok(manifest.zones.length >= 4)
  assert.equal(manifest.stage.art.backdrop, null)
  assert.equal(manifest.stage.art.foreground, null)
  assert.equal(manifest.actors[manifest.seats[0].species].art, null)
  assert.deepEqual(ACTION_NAMES, ['think', 'read', 'write', 'terminal', 'net', 'work', 'wait', 'cheer', 'fail'])
})

test('v1 pixel manifests and unknown top-level fields are rejected', () => {
  const legacy = copy()
  legacy.version = 1
  legacy.style = 'pixel'
  legacy.scene = { width: 204, height: 160 }
  const errors = errorsOf(legacy)
  assert.match(errors, /version: must be 2/)
  assert.match(errors, /style: must be isometric-2\.5d/)
  assert.match(errors, /unexpected field scene/)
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
  outside.seats[0].desk.x = 11.5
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
  outside.zones[2].rect.width = 5
  assert.match(errorsOf(outside), /zones\[2\]\.rect: out of world columns/)
  const entrance = copy()
  entrance.entrance.x = 13
  assert.match(errorsOf(entrance), /entrance: out of world bounds/)
  const label = copy()
  label.zones[0].labelAt = { x: 0.2, y: 9.99 }
  assert.equal(validateManifest(label).ok, true)
})

test('actor tones, clip action names and asset paths are validated', () => {
  const tone = copy()
  delete tone.actors.capybara.tone.accent
  assert.match(errorsOf(tone), /actors\.capybara\.tone\.accent: required/)
  const clip = copy()
  clip.actors.capybara.art = { clips: { dance: 'actors/capybara.webp' } }
  assert.match(errorsOf(clip), /actors\.capybara\.art\.clips\.dance: unknown action/)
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
  art.stage.art = { backdrop: 'stage/backdrop.webp', foreground: 'stage/foreground.webp' }
  art.actors.capybara.art = {
    clips: { think: 'actors/capybara/think.webp', wait: 'actors/shared.webp' },
  }
  art.actors.owl.art = { clips: { read: 'actors/shared.webp', wait: 'actors/owl-wait.gif' } }
  assert.deepEqual(collectArtEntries(art).map(entry => [entry.role, entry.owner, entry.action ?? null, entry.path]), [
    ['backdrop', 'stage', null, 'stage/backdrop.webp'],
    ['foreground', 'stage', null, 'stage/foreground.webp'],
    ['clip', 'actor:capybara', 'think', 'actors/capybara/think.webp'],
    ['clip', 'actor:capybara', 'wait', 'actors/shared.webp'],
    ['clip', 'actor:owl', 'read', 'actors/shared.webp'],
    ['clip', 'actor:owl', 'wait', 'actors/owl-wait.gif'],
  ])
  assert.deepEqual(collectAssetRefs(art), [
    'stage/backdrop.webp', 'stage/foreground.webp', 'actors/capybara/think.webp',
    'actors/shared.webp', 'actors/owl-wait.gif',
  ])
  assert.deepEqual(validateManifest(art), { ok: true, errors: [] })
  assert.deepEqual(collectAssetRefs(manifest), [])
})

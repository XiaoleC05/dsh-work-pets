import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { generateArt } from '../scripts/generate-art.mjs'
import { drawPreview } from '../scripts/art/preview.mjs'
import { ACTION_NAMES, collectArtEntries } from '../src/shared/scene.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#d6b38c"/></svg>\n'
const shippedManifest = JSON.parse(readFileSync(join(root, 'assets', 'manifest.json'), 'utf8'))

function run(tmp, script) {
  return spawnSync(process.execPath, [join('scripts', script)], { cwd: tmp, encoding: 'utf8' })
}

test('optional backdrop, foreground and actor clips pass validation and are inlined', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'work-pets-art-'))
  try {
    for (const dir of ['src', 'scripts', 'locale']) cpSync(join(root, dir), join(tmp, dir), { recursive: true })
    cpSync(join(root, 'package.json'), join(tmp, 'package.json'))
    const manifestPath = join(tmp, 'assets', 'manifest.json')
    const manifest = structuredClone(shippedManifest)
    for (const actor of Object.values(manifest.actors)) actor.art = null
    manifest.stage.art = { backdrop: 'stage/backdrop.svg', foreground: 'stage/foreground.svg' }
    manifest.actors.capybara.art = {
      clips: {
        think: 'actors/capybara/think.svg',
        wait: 'actors/capybara/wait.svg',
      },
    }
    mkdirSync(join(tmp, 'assets', 'stage'), { recursive: true })
    mkdirSync(join(tmp, 'assets', 'actors', 'capybara'), { recursive: true })
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
    for (const file of ['stage/backdrop.svg', 'stage/foreground.svg', 'actors/capybara/think.svg', 'actors/capybara/wait.svg']) {
      writeFileSync(join(tmp, 'assets', ...file.split('/')), SVG)
    }

    const checked = run(tmp, 'check-assets.mjs')
    assert.equal(checked.status, 0, checked.stderr)
    assert.match(checked.stdout, /assets: 4 refs, 5 files, \d+ B/)

    const built = run(tmp, 'build-client.mjs')
    assert.equal(built.status, 0, built.stderr)
    assert.match(built.stdout, /4 art refs/)
    const bundle = readFileSync(join(tmp, 'client.js'), 'utf8')
    for (const ref of ['stage/backdrop.svg', 'stage/foreground.svg', 'actors/capybara/think.svg', 'actors/capybara/wait.svg']) {
      assert.ok(bundle.includes(JSON.stringify(ref) + ':"data:image/svg+xml;base64,'), ref)
    }
    assert.ok(bundle.includes('"backdrop": "stage/backdrop.svg"'))

    unlinkSync(join(tmp, 'assets', 'stage', 'foreground.svg'))
    const missing = run(tmp, 'check-assets.mjs')
    assert.notEqual(missing.status, 0)
    assert.match(missing.stderr, /missing asset: stage\/foreground\.svg/)

    writeFileSync(join(tmp, 'assets', 'stage', 'foreground.svg'), SVG)
    writeFileSync(join(tmp, 'assets', 'stage', 'unused.svg'), SVG)
    const unreferenced = run(tmp, 'check-assets.mjs')
    assert.notEqual(unreferenced.status, 0)
    assert.match(unreferenced.stderr, /unreferenced asset: stage\/unused\.svg/)
    unlinkSync(join(tmp, 'assets', 'stage', 'unused.svg'))

    const badManifest = structuredClone(manifest)
    badManifest.actors.capybara.art.clips = { dance: 'actors/capybara/think.svg' }
    writeFileSync(manifestPath, JSON.stringify(badManifest, null, 2))
    const rejected = run(tmp, 'build-client.mjs')
    assert.notEqual(rejected.status, 0)
    assert.match(rejected.stderr, /unknown action/)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('the bundle ships two room layers, six painted desks and nine poses per species', () => {
  const entries = collectArtEntries(shippedManifest)
  assert.equal(entries.length, 62)
  assert.equal(new Set(entries.map(entry => entry.path)).size, entries.length)
  assert.deepEqual(entries.map(entry => entry.role).slice(0, 8), ['backdrop', 'foreground', ...Array(6).fill('desk')])
  for (const [species, actor] of Object.entries(shippedManifest.actors)) {
    assert.deepEqual(Object.keys(actor.art.clips), ACTION_NAMES)
    for (const [action, path] of Object.entries(actor.art.clips)) {
      assert.equal(path, 'actors/' + species + '/' + action + '.svg')
    }
  }
})

test('the shipped drawings match their editable source and do not load external resources', () => {
  const art = generateArt(shippedManifest)
  for (const [path, drawing] of art) {
    assert.equal(readFileSync(join(root, 'assets', path), 'utf8'), drawing, path)
    const viewBox = path.startsWith('stage/') ? '0 0 960 560' : '0 0 86 110'
    assert.ok(drawing.includes('viewBox="' + viewBox + '"'), path)
    assert.equal(/<(?:image|script|foreignObject)\b|\son[a-z]+\s*=|https?:\/\/(?!www\.w3\.org\/2000\/svg")/i.test(drawing), false, path)
  }
})

test('both localized details use a self-contained, reproducible preview', () => {
  const preview = readFileSync(join(root, 'docs', 'preview.svg'), 'utf8')
  assert.equal(preview, drawPreview(shippedManifest, generateArt(shippedManifest)))
  assert.match(preview, /width="640" height="300" viewBox="0 0 640 300"/)
  const ids = Array.from(preview.matchAll(/\bid="([^"]+)"/g), match => match[1])
  assert.equal(new Set(ids).size, ids.length)
  for (const [, id] of preview.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(id), id)
  for (const locale of ['en', 'zh']) {
    const meta = JSON.parse(readFileSync(join(root, 'locale', locale + '.json'), 'utf8')).meta
    const detail = readFileSync(join(root, meta.detail), 'utf8').trim()
    assert.match(detail, /^!\[[^\]\r\n]+\]\(preview\.svg\)$/)
  }
})

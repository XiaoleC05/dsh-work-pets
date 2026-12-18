import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { collectAssetRefs, validateManifest } from '../src/shared/scene.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const built = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const manifest = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'))
const zh = JSON.parse(readFileSync(new URL('../locale/zh.json', import.meta.url), 'utf8'))
const en = JSON.parse(readFileSync(new URL('../locale/en.json', import.meta.url), 'utf8'))

function walk(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap(name => {
    const full = join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

test('the generated client renders the isometric stage and never uses pixelated sprites', () => {
  for (const marker of [
    'isometric-2.5d', 'wp-backdrop-svg', 'wp-actor-button', 'wp-actor-art',
    'wp-actor-travel', 'wp-cheer', 'wp-clay', 'wp-portrait-fallback',
    'wp-duty-bar', 'wp-duty-stats', 'wp-roster', 'wp-activity', 'wp-shortcut-help',
    'wp-stage-foreground', 'wp-office-console-head', 'routeKeyframes', 'depthZIndex',
    'summarizeDuty', 'reduceActivityLog', 'buildRoster',
  ]) assert.ok(built.includes(marker), marker)
  for (const forbidden of [
    'imageRendering', 'image-rendering', 'pixelated', 'wp-frames-', 'wp-travel-x', 'background-position-x',
    '@keyframes wp-enter', '@keyframes wp-leave',
    'scene-back.png', 'desk-main-on.png', 'animals/capybara.png',
  ]) assert.equal(built.includes(forbidden), false, forbidden)
  assert.equal(/steps\(\d+\s*,\s*(end|start)\)/.test(built), false, 'no stepped pixel frame animation')
  assert.match(built, /cubic-bezier\(0\.2, 0\.72, 0\.18, 1\)/)
  assert.match(built, /prefers-reduced-motion:reduce/)
  assert.equal((built.match(/require\(['"]react['"]\)/g) || []).length, 1, 'React is required once by the bundle wrapper')
  assert.equal(/\b(?:eval|Function)\s*\(/.test(built), false, 'bundle keeps no dynamic code execution')
  assert.equal(/\bimport\s*\(/.test(built), false, 'bundle has no dynamic imports')
})

test('source, scripts and locale copy no longer draw or describe pixel sprites', () => {
  const own = [
    ...walk(join(root, 'src')), ...walk(join(root, 'scripts')),
    join(root, 'locale/zh.json'), join(root, 'locale/en.json'),
  ].filter(file => /\.(m?js|json)$/.test(file))
  for (const file of own) {
    const text = readFileSync(file, 'utf8')
    assert.equal(/imageRendering|image-rendering|pixelated/.test(text), false, file)
    if (file.endsWith('locale/zh.json')) assert.equal(text.includes('像素'), false, file)
    if (file.endsWith('locale/en.json')) assert.equal(/pixel/i.test(text), false, file)
  }
  assert.ok(!existsSync(join(root, 'art')), 'legacy pixel art generator folder is gone')
  assert.ok(!existsSync(join(root, 'scripts/build-assets.mjs')), 'legacy pixel asset generator is gone')
  assert.ok(!existsSync(join(root, 'src/client/locales.js')), 'stale duplicate locale module is gone')
})

test('manifest zone labels resolve in both shipped locales and all assets are declared', () => {
  assert.deepEqual(validateManifest(manifest), { ok: true, errors: [] })
  for (const key of [...manifest.zones.map(zone => zone.labelKey), 'zone_entrance']) {
    assert.equal(typeof zh[key], 'string', 'zh ' + key)
    assert.equal(typeof en[key], 'string', 'en ' + key)
  }
  const refs = new Set(collectAssetRefs(manifest))
  const files = walk(join(root, 'assets'))
  for (const file of files) {
    const rel = file.slice(join(root, 'assets').length + 1).replaceAll('\\', '/')
    if (rel === 'manifest.json') continue
    assert.ok(refs.has(rel), 'unreferenced asset ' + rel)
  }
  for (const ref of refs) {
    assert.ok(existsSync(join(root, 'assets', ...ref.split('/'))), 'missing asset ' + ref)
  }
})

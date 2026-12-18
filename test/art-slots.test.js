import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#d6b38c"/></svg>\n'

function run(tmp, script) {
  return spawnSync(process.execPath, [join('scripts', script)], { cwd: tmp, encoding: 'utf8' })
}

test('optional backdrop, foreground and actor clips pass validation and are inlined', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'work-pets-art-'))
  try {
    for (const dir of ['src', 'scripts', 'locale']) cpSync(join(root, dir), join(tmp, dir), { recursive: true })
    cpSync(join(root, 'assets'), join(tmp, 'assets'), { recursive: true })
    cpSync(join(root, 'package.json'), join(tmp, 'package.json'))
    const manifestPath = join(tmp, 'assets', 'manifest.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    manifest.stage.art = { backdrop: 'stage/backdrop.svg', foreground: 'stage/foreground.svg' }
    manifest.actors.capybara.art = {
      clips: {
        think: 'actors/capybara/think.svg',
        wait: 'actors/capybara/wait.svg',
      },
    }
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
    mkdirSync(join(tmp, 'assets', 'stage'), { recursive: true })
    mkdirSync(join(tmp, 'assets', 'actors', 'capybara'), { recursive: true })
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

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))

function copyProject(dest) {
  for (const dir of ['src', 'scripts', 'locale', 'assets']) cpSync(join(root, dir), join(dest, dir), { recursive: true })
  cpSync(join(root, 'package.json'), join(dest, 'package.json'))
}

function toCrlf(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) { toCrlf(full); continue }
    if (!/\.(m?js|json)$/.test(entry)) continue
    const lf = readFileSync(full, 'utf8').replace(/\r\n?/g, '\n')
    writeFileSync(full, lf.replace(/\n/g, '\r\n'))
  }
}

test('client.js is byte-identical from LF and CRLF checkouts', () => {
  const lf = mkdtempSync(join(tmpdir(), 'work-pets-lf-'))
  const crlf = mkdtempSync(join(tmpdir(), 'work-pets-crlf-'))
  try {
    copyProject(lf)
    copyProject(crlf)
    toCrlf(join(crlf, 'src'))
    toCrlf(join(crlf, 'scripts'))
    toCrlf(join(crlf, 'locale'))
    toCrlf(join(crlf, 'assets'))
    toCrlf(crlf)
    for (const dir of [lf, crlf]) {
      const result = spawnSync(process.execPath, [join('scripts', 'build-client.mjs')], { cwd: dir, encoding: 'utf8' })
      assert.equal(result.status, 0, result.stderr || result.stdout)
    }
    assert.ok(readFileSync(join(crlf, 'src', 'client', 'client-runtime.js'), 'utf8').includes('\r\n'))
    assert.ok(readFileSync(join(crlf, 'assets', 'manifest.json'), 'utf8').includes('\r\n'))
    const a = readFileSync(join(lf, 'client.js'))
    const b = readFileSync(join(crlf, 'client.js'))
    assert.equal(a.equals(b), true, 'LF and CRLF builds differ')
    assert.equal(a.toString('utf8').includes('\r'), false)
  } finally {
    rmSync(lf, { recursive: true, force: true })
    rmSync(crlf, { recursive: true, force: true })
  }
})

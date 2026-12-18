#!/usr/bin/env node
// 校验 assets/manifest.json v2 与可选美术素材。只读，不生成或改写素材。
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { collectArtEntries, isSafeAssetPath, validateManifest } from '../src/shared/scene.js'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const ASSETS = join(ROOT, 'assets')
const BUDGET = 3 * 1024 * 1024
const errors = []
let manifest
try {
  manifest = JSON.parse(readFileSync(join(ASSETS, 'manifest.json'), 'utf8'))
} catch (error) {
  console.error('assets/manifest.json: ' + error.message)
  process.exit(1)
}
const checked = validateManifest(manifest)
for (const error of checked.errors) errors.push('manifest: ' + error)

const entries = collectArtEntries(manifest)
const referenced = new Set()
for (const entry of entries) {
  if (!isSafeAssetPath(entry.path)) continue
  referenced.add(entry.path)
  const file = join(ASSETS, ...entry.path.split('/'))
  if (!existsSync(file)) {
    errors.push('missing asset: ' + entry.path + ' (' + entry.role + ' / ' + entry.owner + ')')
    continue
  }
  if (!statSync(file).isFile()) errors.push('not a file: ' + entry.path)
}

function walk(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap(name => {
    const full = join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

const files = existsSync(ASSETS) ? walk(ASSETS) : []
for (const file of files) {
  const rel = relative(ASSETS, file).replaceAll('\\', '/')
  if (rel !== 'manifest.json' && !referenced.has(rel)) {
    errors.push('unreferenced asset: ' + rel)
  }
}
const total = files.reduce((sum, file) => sum + statSync(file).size, 0)
if (total > BUDGET) errors.push('assets total ' + total + ' B > ' + BUDGET + ' B')

if (errors.length) {
  for (const error of errors) console.error(error)
  process.exit(1)
}
console.log(
  'assets: ' + entries.length + ' refs, ' + files.length + ' files, ' + total + ' B / ' + BUDGET + ' B',
)

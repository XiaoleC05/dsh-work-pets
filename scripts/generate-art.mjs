#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ACTION_NAMES, collectAssetRefs, validateManifest } from '../src/shared/scene.js'
import { drawActor } from './art/actors.mjs'
import { drawStage } from './art/stage.mjs'
import { drawPreview } from './art/preview.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const assetsDir = join(root, 'assets')

export function generateArt(manifest) {
  const checked = validateManifest(manifest)
  if (!checked.ok) throw new Error(checked.errors.join('\n'))
  const stage = drawStage(manifest)
  const paths = manifest.stage.art ?? {}
  const art = new Map([[paths.backdrop, stage.backdrop], [paths.foreground, stage.foreground]])
  if (paths.chair) art.set(paths.chair, stage.chair)
  for (const [seat, image] of Object.entries(stage.desks)) art.set(paths.desks?.[seat], image)
  for (const [species, actor] of Object.entries(manifest.actors)) {
    for (const action of ACTION_NAMES) {
      art.set(actor.art?.clips[action], drawActor(species, actor.tone, action))
    }
  }
  const expected = 2 + (paths.chair ? 1 : 0) + manifest.seats.length + Object.keys(manifest.actors).length * ACTION_NAMES.length
  const refs = collectAssetRefs(manifest)
  if (art.size !== expected || art.size !== refs.length
    || [...art.keys()].some(path => typeof path !== 'string' || !path.endsWith('.svg') || !refs.includes(path))) {
    throw new Error('Art requires a distinct SVG path for every stage layer, desk and actor pose')
  }
  return art
}

function main() {
  const options = process.argv.slice(2)
  if (options.length > 1 || (options.length === 1 && options[0] !== '--check')) {
    throw new Error('Usage: node scripts/generate-art.mjs [--check]')
  }
  const check = options[0] === '--check'
  const manifest = JSON.parse(readFileSync(join(assetsDir, 'manifest.json'), 'utf8'))
  const art = generateArt(manifest)
  const outdated = []
  const files = new Map([...art].map(([path, source]) => [join(assetsDir, ...path.split('/')), source]))
  files.set(join(root, 'docs', 'preview.svg'), drawPreview(manifest, art))
  for (const [file, source] of files) {
    if (check) {
      try {
        if (readFileSync(file, 'utf8') !== source) outdated.push(file)
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
        outdated.push(file)
      }
    } else {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, source)
    }
  }
  if (outdated.length > 0) throw new Error('Regenerate these assets with npm run art:generate:\n' + outdated.join('\n'))
  console.log('art: ' + art.size + ' SVG assets and one preview ' + (check ? 'match their source' : 'generated'))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()

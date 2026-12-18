/**
 * 2.5D 场景清单（assets/manifest.json v2）的纯校验与素材索引。
 * 不碰 DOM，可被构建脚本与客户端共用。
 */

export const MANIFEST_VERSION = 2
export const SCENE_STYLE = 'isometric-2.5d'
export const ACTION_NAMES = ['think', 'read', 'write', 'terminal', 'net', 'work', 'wait', 'cheer', 'fail']
export const ASSET_MIME = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.apng': 'image/apng',
  '.avif': 'image/avif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
}

const SCENE_ZONE_KINDS = ['office', 'tea', 'fitness', 'rest']
const SCENE_SEAT_IDS = ['main', 'sub1', 'sub2', 'sub3', 'sub4', 'sub5']
const SCENE_TONE_KEYS = ['fur', 'furLight', 'furDark', 'belly', 'accent', 'ink']

const sceneIsRecord = value => typeof value === 'object' && value !== null && !Array.isArray(value)
const sceneIsText = value => typeof value === 'string' && value.trim() !== ''
const sceneIsFinite = value => Number.isFinite(value)
const sceneIsPositive = value => Number.isFinite(value) && value > 0

function sceneKeys(value, allowed, at, errors) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) errors.push(`${at}: unexpected field ${key}`)
  }
}

function sceneRect(value, world, at, errors, allowed = ['x', 'y', 'width', 'depth']) {
  if (!sceneIsRecord(value)) {
    errors.push(`${at}: not a rectangle`)
    return false
  }
  sceneKeys(value, allowed, at, errors)
  for (const field of ['x', 'y', 'width', 'depth']) {
    if (!sceneIsFinite(value[field])) errors.push(`${at}.${field}: not a finite number`)
  }
  if (!sceneIsPositive(value.width) || !sceneIsPositive(value.depth)) {
    errors.push(`${at}: width and depth must be positive`)
  }
  if (sceneIsFinite(value.x) && sceneIsFinite(value.width) && (value.x < 0 || value.x + value.width > world.columns + 1e-9)) {
    errors.push(`${at}: out of world columns`)
  }
  if (sceneIsFinite(value.y) && sceneIsFinite(value.depth) && (value.y < 0 || value.y + value.depth > world.rows + 1e-9)) {
    errors.push(`${at}: out of world rows`)
  }
  return true
}

function scenePoint(value, world, at, errors, allowed = ['x', 'y']) {
  if (!sceneIsRecord(value)) {
    errors.push(`${at}: not a point`)
    return
  }
  sceneKeys(value, allowed, at, errors)
  if (!sceneIsFinite(value.x) || !sceneIsFinite(value.y)) {
    errors.push(`${at}: x/y must be finite numbers`)
    return
  }
  if (value.x < 0 || value.x > world.columns || value.y < 0 || value.y > world.rows) {
    errors.push(`${at}: out of world bounds`)
  }
}

function sceneAssetPath(value, at, errors) {
  if (value === null || value === undefined) return
  if (!sceneIsText(value)) {
    errors.push(`${at}: expected a non-empty asset path or null`)
    return
  }
  if (!isSafeAssetPath(value)) errors.push(`${at}: unsafe asset path ${value}`)
  else if (!assetMime(value)) errors.push(`${at}: unsupported asset extension ${value}`)
}

/** 只允许 assets/ 下的相对路径，且扩展名在白名单内。 */
export function isSafeAssetPath(path) {
  if (!sceneIsText(path) || path.includes('\\') || path.startsWith('/') || /^[a-z]+:/i.test(path)) return false
  if (/[?#\0]/.test(path)) return false
  const parts = path.split('/')
  if (parts.some(part => part === '' || part === '.' || part === '..')) return false
  return Boolean(assetMime(path))
}

export function assetMime(path) {
  if (typeof path !== 'string') return null
  const dot = path.lastIndexOf('.')
  if (dot < 0) return null
  return ASSET_MIME[path.slice(dot).toLowerCase()] ?? null
}

/** 列出清单引用的所有美术槽，按清单顺序。 */
export function collectArtEntries(manifest) {
  const entries = []
  const art = manifest?.stage?.art
  if (art?.backdrop) entries.push({ path: art.backdrop, role: 'backdrop', owner: 'stage' })
  if (art?.foreground) entries.push({ path: art.foreground, role: 'foreground', owner: 'stage' })
  for (const [species, actor] of Object.entries(manifest?.actors ?? {})) {
    const clips = actor?.art?.clips
    if (!sceneIsRecord(clips)) continue
    for (const [action, path] of Object.entries(clips)) {
      if (typeof path === 'string' && path !== '') {
        entries.push({ path, role: 'clip', owner: `actor:${species}`, action })
      }
    }
  }
  return entries
}

export function collectAssetRefs(manifest) {
  return [...new Set(collectArtEntries(manifest).map(entry => entry.path))]
}

/**
 * 校验清单结构与素材路径。返回全部错误，不抛异常。
 * @returns {{ok: boolean, errors: string[]}}
 */
export function validateManifest(manifest) {
  const errors = []
  if (!sceneIsRecord(manifest)) return { ok: false, errors: ['manifest: not an object'] }
  sceneKeys(manifest, ['version', 'style', 'stage', 'zones', 'entrance', 'seats', 'actors'], 'manifest', errors)
  if (manifest.version !== MANIFEST_VERSION) errors.push(`manifest.version: must be ${MANIFEST_VERSION}`)
  if (manifest.style !== SCENE_STYLE) errors.push(`manifest.style: must be ${SCENE_STYLE}`)

  const stage = manifest.stage
  const world = { columns: 0, rows: 0 }
  if (!sceneIsRecord(stage)) {
    errors.push('stage: not an object')
  } else {
    sceneKeys(stage, ['width', 'height', 'projection', 'world', 'wallHeight', 'slabHeight', 'art'], 'stage', errors)
    if (!sceneIsPositive(stage.width) || !sceneIsPositive(stage.height)) errors.push('stage: width/height must be positive')
    if (!sceneIsPositive(stage.wallHeight)) errors.push('stage.wallHeight: must be positive')
    if (!sceneIsPositive(stage.slabHeight)) errors.push('stage.slabHeight: must be positive')
    if (sceneIsRecord(stage.world)) {
      sceneKeys(stage.world, ['columns', 'rows'], 'stage.world', errors)
      if (!Number.isInteger(stage.world.columns) || stage.world.columns <= 0) errors.push('stage.world.columns: must be a positive integer')
      if (!Number.isInteger(stage.world.rows) || stage.world.rows <= 0) errors.push('stage.world.rows: must be a positive integer')
      if (Number.isInteger(stage.world.columns)) world.columns = stage.world.columns
      if (Number.isInteger(stage.world.rows)) world.rows = stage.world.rows
    } else errors.push('stage.world: not an object')
    const projection = stage.projection
    if (!sceneIsRecord(projection)) {
      errors.push('stage.projection: not an object')
    } else {
      sceneKeys(projection, ['tileWidth', 'tileHeight', 'originX', 'originY', 'elevation'], 'stage.projection', errors)
      for (const field of ['tileWidth', 'tileHeight', 'elevation']) {
        if (!sceneIsPositive(projection[field])) errors.push(`stage.projection.${field}: must be positive`)
      }
      for (const field of ['originX', 'originY']) {
        if (!sceneIsFinite(projection[field])) errors.push(`stage.projection.${field}: must be finite`)
      }
    }
    if (stage.art !== undefined) {
      if (!sceneIsRecord(stage.art)) errors.push('stage.art: not an object')
      else {
        sceneKeys(stage.art, ['backdrop', 'foreground'], 'stage.art', errors)
        sceneAssetPath(stage.art.backdrop, 'stage.art.backdrop', errors)
        sceneAssetPath(stage.art.foreground, 'stage.art.foreground', errors)
      }
    }
  }

  if (!Array.isArray(manifest.zones) || manifest.zones.length === 0) {
    errors.push('zones: must be a non-empty array')
  } else {
    const ids = new Set()
    manifest.zones.forEach((zone, index) => {
      const at = `zones[${index}]`
      if (!sceneIsRecord(zone)) {
        errors.push(`${at}: not an object`)
        return
      }
      sceneKeys(zone, ['id', 'kind', 'labelKey', 'rect', 'labelAt'], at, errors)
      if (!sceneIsText(zone.id) || ids.has(zone.id)) errors.push(`${at}.id: missing or duplicate`)
      else ids.add(zone.id)
      if (!SCENE_ZONE_KINDS.includes(zone.kind)) errors.push(`${at}.kind: unknown zone kind ${String(zone.kind)}`)
      if (!sceneIsText(zone.labelKey)) errors.push(`${at}.labelKey: required`)
      sceneRect(zone.rect, world, `${at}.rect`, errors)
      if (zone.labelAt !== undefined) scenePoint(zone.labelAt, world, `${at}.labelAt`, errors)
    })
  }

  scenePoint(manifest.entrance, world, 'entrance', errors)

  if (!Array.isArray(manifest.seats) || manifest.seats.length !== SCENE_SEAT_IDS.length) {
    errors.push(`seats: must contain exactly ${SCENE_SEAT_IDS.length} entries`)
  } else {
    const speciesSet = new Set()
    manifest.seats.forEach((seat, index) => {
      const at = `seats[${index}]`
      if (!sceneIsRecord(seat)) {
        errors.push(`${at}: not an object`)
        return
      }
      sceneKeys(seat, ['id', 'role', 'species', 'cell', 'desk'], at, errors)
      if (seat.id !== SCENE_SEAT_IDS[index]) errors.push(`${at}.id: expected ${SCENE_SEAT_IDS[index]}`)
      if (seat.role !== (seat.id === 'main' ? 'main' : 'sub')) errors.push(`${at}.role: must match seat id`)
      if (!sceneIsText(seat.species) || speciesSet.has(seat.species)) errors.push(`${at}.species: missing or duplicate`)
      else speciesSet.add(seat.species)
      scenePoint(seat.cell, world, `${at}.cell`, errors)
      if (!sceneIsRecord(seat.desk)) {
        errors.push(`${at}.desk: not an object`)
      } else {
        sceneKeys(seat.desk, ['x', 'y', 'width', 'depth', 'height'], `${at}.desk`, errors)
        sceneRect(seat.desk, world, `${at}.desk`, errors, ['x', 'y', 'width', 'depth', 'height'])
        if (!sceneIsPositive(seat.desk.height)) errors.push(`${at}.desk.height: must be positive`)
      }
    })
  }

  if (!sceneIsRecord(manifest.actors)) {
    errors.push('actors: not an object')
  } else {
    for (const [species, actor] of Object.entries(manifest.actors)) {
      const at = `actors.${species}`
      if (!sceneIsRecord(actor)) {
        errors.push(`${at}: not an object`)
        continue
      }
      sceneKeys(actor, ['labelKey', 'tone', 'art'], at, errors)
      if (!sceneIsText(actor.labelKey)) errors.push(`${at}.labelKey: required`)
      if (!sceneIsRecord(actor.tone)) errors.push(`${at}.tone: not an object`)
      else {
        sceneKeys(actor.tone, SCENE_TONE_KEYS, `${at}.tone`, errors)
        for (const key of SCENE_TONE_KEYS) {
          if (!sceneIsText(actor.tone[key])) errors.push(`${at}.tone.${key}: required`)
        }
      }
      if (actor.art !== null && actor.art !== undefined) {
        if (!sceneIsRecord(actor.art)) errors.push(`${at}.art: expected object or null`)
        else {
          sceneKeys(actor.art, ['clips'], `${at}.art`, errors)
          if (!sceneIsRecord(actor.art.clips)) errors.push(`${at}.art.clips: not an object`)
          else {
            for (const [action, path] of Object.entries(actor.art.clips)) {
              if (!ACTION_NAMES.includes(action)) errors.push(`${at}.art.clips.${action}: unknown action`)
              sceneAssetPath(path, `${at}.art.clips.${action}`, errors)
            }
          }
        }
      }
    }
    for (const seat of manifest.seats ?? []) {
      if (sceneIsRecord(seat) && sceneIsText(seat.species) && !Object.hasOwn(manifest.actors, seat.species)) {
        errors.push(`actors.${seat.species}: missing actor for ${seat.id}`)
      }
    }
  }

  return { ok: errors.length === 0, errors }
}

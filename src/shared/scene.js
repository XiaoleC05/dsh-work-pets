/**
 * 2.5D 场景清单（assets/manifest.json v3）的纯校验与素材索引。
 * 不碰 DOM，可被构建脚本与客户端共用。
 */

export const MANIFEST_VERSION = 3
export const SCENE_STYLE = 'isometric-2.5d'
export const FRONT_SCENE_STYLE = 'front-2.5d'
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

const SCENE_ZONE_KINDS = ['office', 'tea', 'fitness', 'rest', 'standby']
const SCENE_SEAT_IDS = ['main', 'sub1', 'sub2', 'sub3', 'sub4', 'sub5']
const SCENE_TONE_KEYS = ['fur', 'furLight', 'furDark', 'belly', 'accent', 'ink']
const SCENE_NODE_KINDS = ['entrance', 'corridor', 'standby', 'desk']
const SCENE_NODE_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const SCENE_MAX_STANDBY = 3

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

/** Validate the v3 walk graph against the stage, entrance and seat cells. */
function sceneNavigation(manifest, world, errors) {
  const navigation = manifest.navigation
  if (!sceneIsRecord(navigation)) {
    errors.push('navigation: not an object')
    return
  }
  sceneKeys(navigation, ['nodes', 'edges'], 'navigation', errors)

  const nodes = new Map()
  const nodeList = []
  if (!Array.isArray(navigation.nodes) || navigation.nodes.length === 0) {
    errors.push('navigation.nodes: must be a non-empty array')
  } else {
    navigation.nodes.forEach((node, index) => {
      const at = `navigation.nodes[${index}]`
      if (!sceneIsRecord(node)) {
        errors.push(`${at}: not an object`)
        return
      }
      sceneKeys(node, ['id', 'kind', 'x', 'y'], at, errors)
      const idValid = sceneIsText(node.id) && SCENE_NODE_ID.test(node.id)
      if (!idValid) {
        if (sceneIsText(node.id)) errors.push(`${at}.id: must be lowercase kebab-case`)
        else errors.push(`${at}.id: required`)
      } else if (nodes.has(node.id)) {
        errors.push(`${at}.id: duplicate node ${node.id}`)
      }
      if (!SCENE_NODE_KINDS.includes(node.kind)) errors.push(`${at}.kind: unknown node kind ${String(node.kind)}`)
      if (!sceneIsFinite(node.x)) errors.push(`${at}.x: not a finite number`)
      if (!sceneIsFinite(node.y)) errors.push(`${at}.y: not a finite number`)
      if (sceneIsFinite(node.x) && sceneIsFinite(node.y)
        && (node.x < 0 || node.x > world.columns || node.y < 0 || node.y > world.rows)) {
        errors.push(`${at}: out of world bounds`)
      }
      if (idValid && !nodes.has(node.id)) {
        nodes.set(node.id, node)
        nodeList.push(node)
      }
    })
  }

  const entranceNodes = nodeList.filter(node => node.kind === 'entrance')
  if (entranceNodes.length === 0) errors.push('navigation.nodes: entrance node is required')
  else if (entranceNodes.length > 1) errors.push('navigation.nodes: only one entrance node is allowed')
  for (const node of nodeList) {
    if (node.kind === 'entrance' && node.id !== 'entrance') {
      errors.push(`navigation.nodes.${node.id}.id: entrance node must be named entrance`)
    }
    if (node.id === 'entrance' && node.kind !== 'entrance') {
      errors.push(`navigation.nodes.${node.id}.kind: must be entrance`)
    }
  }
  if (entranceNodes.length === 1 && entranceNodes[0].id === 'entrance'
    && sceneIsRecord(manifest.entrance)
    && sceneIsFinite(entranceNodes[0].x) && sceneIsFinite(entranceNodes[0].y)
    && sceneIsFinite(manifest.entrance.x) && sceneIsFinite(manifest.entrance.y)
    && (Math.abs(entranceNodes[0].x - manifest.entrance.x) > 1e-9
      || Math.abs(entranceNodes[0].y - manifest.entrance.y) > 1e-9)) {
    errors.push('navigation.nodes.entrance: must match entrance')
  }

  const standbyCount = nodeList.filter(node => node.kind === 'standby').length
  if (standbyCount > SCENE_MAX_STANDBY) {
    errors.push(`navigation.nodes: at most ${SCENE_MAX_STANDBY} standby nodes are allowed`)
  }

  const seatCells = new Map()
  for (const seat of Array.isArray(manifest.seats) ? manifest.seats : []) {
    if (sceneIsRecord(seat) && sceneIsText(seat.id) && sceneIsRecord(seat.cell)
      && sceneIsFinite(seat.cell.x) && sceneIsFinite(seat.cell.y)) {
      seatCells.set(seat.id, seat.cell)
    }
  }
  for (const seatId of SCENE_SEAT_IDS) {
    const id = `desk-${seatId}`
    const node = nodes.get(id)
    if (node === undefined) {
      errors.push(`navigation.nodes: missing ${id}`)
      continue
    }
    if (node.kind !== 'desk') {
      errors.push(`navigation.nodes.${id}.kind: must be desk`)
      continue
    }
    const cell = seatCells.get(seatId)
    if (cell !== undefined && sceneIsFinite(node.x) && sceneIsFinite(node.y)
      && (Math.abs(node.x - cell.x) > 1e-9 || Math.abs(node.y - cell.y) > 1e-9)) {
      errors.push(`navigation.nodes.${id}: must match seats.${seatId}.cell`)
    }
  }
  for (const node of nodeList) {
    if (node.kind === 'desk' && !SCENE_SEAT_IDS.some(seatId => node.id === `desk-${seatId}`)) {
      errors.push(`navigation.nodes.${node.id}.id: unknown desk node`)
    }
  }

  const reachable = new Map()
  for (const id of nodes.keys()) reachable.set(id, new Set())
  if (!Array.isArray(navigation.edges)) {
    errors.push('navigation.edges: must be an array')
  } else {
    const edgeKeys = new Set()
    navigation.edges.forEach((edge, index) => {
      const at = `navigation.edges[${index}]`
      if (!sceneIsRecord(edge)) {
        errors.push(`${at}: not an object`)
        return
      }
      sceneKeys(edge, ['from', 'to'], at, errors)
      const fromOk = sceneIsText(edge.from)
      const toOk = sceneIsText(edge.to)
      if (!fromOk) errors.push(`${at}.from: required`)
      if (!toOk) errors.push(`${at}.to: required`)
      if (!fromOk || !toOk) return
      if (!nodes.has(edge.from)) errors.push(`${at}.from: unknown node ${edge.from}`)
      if (!nodes.has(edge.to)) errors.push(`${at}.to: unknown node ${edge.to}`)
      if (edge.from === edge.to) {
        errors.push(`${at}: self-loop ${edge.from} is not allowed`)
        return
      }
      const key = edge.from < edge.to ? `${edge.from}\0${edge.to}` : `${edge.to}\0${edge.from}`
      if (edgeKeys.has(key)) {
        errors.push(`${at}: duplicate edge ${edge.from}-${edge.to}`)
        return
      }
      edgeKeys.add(key)
      if (nodes.has(edge.from) && nodes.has(edge.to)) {
        reachable.get(edge.from).add(edge.to)
        reachable.get(edge.to).add(edge.from)
      }
    })
  }
  if (nodes.has('entrance')) {
    const seen = new Set(['entrance'])
    const queue = ['entrance']
    for (let cursor = 0; cursor < queue.length; cursor++) {
      for (const next of reachable.get(queue[cursor]) ?? []) {
        if (seen.has(next)) continue
        seen.add(next)
        queue.push(next)
      }
    }
    for (const id of nodes.keys()) {
      if (!seen.has(id)) errors.push(`navigation.nodes.${id}: unreachable from entrance`)
    }
  }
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
  for (const seatId of SCENE_SEAT_IDS) {
    const path = art?.desks?.[seatId]
    if (typeof path === 'string' && path !== '') entries.push({ path, role: 'desk', owner: `desk:${seatId}` })
  }
  if (typeof art?.chair === 'string' && art.chair !== '') entries.push({ path: art.chair, role: 'chair', owner: 'stage' })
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
  sceneKeys(manifest, ['version', 'style', 'stage', 'zones', 'entrance', 'navigation', 'seats', 'actors'], 'manifest', errors)
  if (manifest.version !== MANIFEST_VERSION) errors.push(`manifest.version: must be ${MANIFEST_VERSION}`)
  if (![SCENE_STYLE, FRONT_SCENE_STYLE].includes(manifest.style)) {
    errors.push(`manifest.style: must be ${SCENE_STYLE} or ${FRONT_SCENE_STYLE}`)
  }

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
      sceneKeys(projection, ['mode', 'tileWidth', 'tileHeight', 'originX', 'originY', 'elevation'], 'stage.projection', errors)
      if (projection.mode !== undefined && projection.mode !== 'front') errors.push('stage.projection.mode: unknown mode')
      if ((manifest.style === FRONT_SCENE_STYLE) !== (projection.mode === 'front')) {
        errors.push('stage.projection.mode: must match the scene style')
      }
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
        sceneKeys(stage.art, ['backdrop', 'foreground', 'chair', 'desks'], 'stage.art', errors)
        sceneAssetPath(stage.art.backdrop, 'stage.art.backdrop', errors)
        sceneAssetPath(stage.art.foreground, 'stage.art.foreground', errors)
        sceneAssetPath(stage.art.chair, 'stage.art.chair', errors)
        if (stage.art.desks !== undefined) {
          if (!sceneIsRecord(stage.art.desks)) errors.push('stage.art.desks: not an object')
          else {
            sceneKeys(stage.art.desks, SCENE_SEAT_IDS, 'stage.art.desks', errors)
            for (const [seatId, path] of Object.entries(stage.art.desks)) {
              sceneAssetPath(path, `stage.art.desks.${seatId}`, errors)
            }
          }
        }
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

  sceneNavigation(manifest, world, errors)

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

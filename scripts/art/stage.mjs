import { STAGE_CHAIR } from '../../src/client/stage-model.js'
import { box, curve, dot, group, ink, oval, px, stroke, svg, tag } from './svg.mjs'
import {
  at, commonDefinitions, fade, floorGrain, line, makeStudioGeometry, palette, plant, radial,
  seed, shadow, slab, warm, xy,
} from './studio-kit.mjs'
import { deskChair, fitnessStation, loungeStation, paintDesk, teaStation } from './studio-fixtures.mjs'

const { light, brass } = palette

const zoneRules = {
  tea: { color: '#6e7e72', accent: '#b7b18a', fixture: teaStation },
  fitness: { color: '#606e74', accent: '#a5b5a3', fixture: fitnessStation },
  rest: { color: '#75665c', accent: '#c09f7e', fixture: loungeStation },
}

function facility(id, r, style) {
  const { x, y, w } = r
  const ledge = box(-4, 0, w - 5, 27, 2, ink('bay-header'))
    + box(-4, 1, w - 6, 25, 1, ink('wood-grain'), { opacity: 0.52 })
    + box(-6, -3, w, 6, 1.5, ink('wood'))
    + line(-4, -2, w - 8, -2, '#edcb9e', 0.9, { opacity: 0.72 })
    + line(3, 9, 3, 23, style.accent, 2.5)
    + box(w - 18, 3, 6, 24, 0.8, style.color)
    + line(-3, 26, w - 6, 26, '#232925', 2)
    + curve('M-4 27H202L218 42H12Z', '#1b1917', { opacity: 0.26 })
  return group(at(ledge, x, y) + style.fixture(r), { id: 'zone-' + id })
}

function tileSeams(r) {
  const { x, y, w, h } = r
  const depthRows = [48, 100, 157, 216, 282, 354, 432]
  const horizontal = depthRows.filter(row => row < h).map(row =>
    line(x + 1, y + row, x + w - 1, y + row, '#101a1e', 1.05, { opacity: 0.42 })
      + line(x + 1, y + row + 1.1, x + w - 1, y + row + 1.1, '#aaa394', 0.54, { opacity: 0.14 }),
  )
  const vertical = Array.from({ length: 9 }, (_, i) => {
    const origin = x + (i + 0.52) * w / 9
    const end = origin + (origin - x - w / 2) * 0.18
    return line(origin, y, end, y + h, '#11191a', 0.74, { opacity: 0.37 })
  })
  return horizontal.concat(vertical).join('')
}

function wall(x, y, w) {
  const random = seed(924)
  const slats = Array.from({ length: Math.floor(w / 11.5) }, (_, i) => {
    const left = 2 + i * 11.5
    return box(left, 1, 9.7, 43, 0.75, i % 3 === 0 ? '#86634f' : '#685141',
      { opacity: 0.22 + random() * 0.42 })
      + line(left + 9.8, 2, left + 9.8, 42, '#322e2b', 0.85)
  }).join('')
  const lightSpacing = [55, w * 0.53, w - 42]
  return at(box(-1, -4, w + 2, 52, 4.2, '#14191a')
    + box(0, 0, w, 45, 3, ink('slatted-wall')) + slats
    + box(0, 1, w, 43, 2.5, ink('wood-grain'), { opacity: 0.43 })
    + box(0, 40, w, 5, 1, '#202423')
    + lightSpacing.map(pos => warm(pos, 46, 62, 47, 0.57)
      + box(pos - 24, 38, 48, 6, 1.6, '#202523')
      + box(pos - 18, 42, 36, 2, 0.54, '#ebc993')).join('')
    + line(1, 3, w - 1, 3, '#bd9c71', 0.75, { opacity: 0.59 })
    + line(1, 45, w - 1, 45, '#c59c6d', 0.8, { opacity: 0.64 }), x, y)
}

function panelFixtures(x, y) {
  return at(box(0, 0, 81, 31, 3.2, '#342e28', { stroke: '#aa8c6a', 'stroke-width': 0.7 })
    + box(4, 4, 73, 23, 1.65, '#514b3f')
    + curve('M8 23L25 13L42 18L58 10L72 16L72 24Z', '#939478', { opacity: 0.76 })
    + curve('M9 25L33 17L48 21L59 16L73 23V26H9Z', '#69796e')
    + dot(34, 12, 3.2, '#e1b780')
    + stroke('M11 23h60', '#b29c78', 0.58, { opacity: 0.68 }), x, y)
}

function passage({ x, y, w, h }) {
  return group(
    box(x, y, w, h, 5, '#242b2c', { opacity: 0.52 })
    + box(x + 4, y + 4, w - 8, h - 8, 3, ink('aisle'), { opacity: 0.7 })
    + line(x + 5.9, y + 8, x + 5.9, y + h - 8, '#cbb188', 0.65, { opacity: 0.41 })
    + line(x + w - 5.8, y + 8, x + w - 5.8, y + h - 8, '#cbb188', 0.65, { opacity: 0.41 })
    + Array.from({ length: 5 }, (_, i) => {
      const cy = y + 36 + i * 76
      return stroke('M' + xy(x + w / 2 - 4, cy + 1.2) + 'l4-2.7 4 2.7', '#adb19a', 1, { opacity: 0.48 })
    }).join(''),
  { id: 'central-aisle' })
}

function standbyZone(manifest, geometry, r) {
  const { x, y, w, h } = r
  const points = manifest.navigation.nodes.filter(node => node.kind === 'standby')
  const trim = box(x, y, w, h, 5, ink('lobby-floor'), { stroke: '#7a7467', 'stroke-width': 0.8 })
    + box(x + 10, y + 34, w - 20, h - 42, 4, '#5f5e56', { opacity: 0.25 })
    + line(x + 10, y + 7, x + 28, y + 7, '#a19b85', 1.55)
    + line(x + 8, y + 32, x + w - 8, y + 32, '#aca38b', 0.6, { opacity: 0.52 })
  const bays = points.map((node, i) => {
    const p = geometry.point(node.x, node.y)
    return group(shadow(p.x, p.y + 4, 46, 16, 0.86)
      + box(p.x - 37, p.y - 27, 74, 45, 6, ink('waiting-mat'), { stroke: '#857965', 'stroke-width': 0.7 })
      + box(p.x - 32, p.y - 22, 64, 35, 4.4, 'none',
        { stroke: '#c7ab80', 'stroke-width': 0.7, 'stroke-dasharray': '2 2', opacity: 0.7 })
      + oval(p.x, p.y, 23, 8, '#544e46', { opacity: 0.35 })
      + box(p.x - 13, p.y + 7.3, 26, 2.5, 1.25, i === 0 ? '#d9ba8f' : '#a8a084', { opacity: 0.77 }),
    { id: node.id })
  }).join('')
  return group(trim + bays, { id: 'zone-standby' })
}

function drawEntrance(geometry, entrance) {
  const { x, y } = geometry.point(entrance.x, entrance.y)
  return group(at(
    shadow(1, 10, 46, 17, 0.84)
    + warm(0, 8, 61, 37, 0.78)
    + box(-32, -15, 64, 34, 2.8, '#414b48')
    + box(-29, -12, 58, 29, 2.1, 'none', { stroke: '#ac9d78', 'stroke-width': 0.65, 'stroke-dasharray': '1 2' })
    + Array.from({ length: 9 }, (_, i) => line(-25, -9 + i * 2.7, 24, -9 + i * 2.7, '#7b8475', 0.48, { opacity: 0.58 })).join('')
    + box(-35, 17, 70, 5, 1.3, ink('dark-metal'))
    + line(-32, 18.9, 32, 18.9, '#d7ae76', 0.7)
    + stroke('M-5 0l5-4 5 4M-5 5l5-4 5 4', '#dac696', 1.55, { opacity: 0.86 }),
  x, y), { id: 'entry-mat' })
}

export function drawStage(manifest) {
  const { width, height, projection } = manifest.stage
  const world = makeStudioGeometry(projection)
  const room = manifest.zones.find(zone => zone.kind === 'office')
  const floor = world.rect(room.rect)
  const standby = world.rect(manifest.zones.find(zone => zone.kind === 'standby').rect)
  const foyer = { x: floor.x, y: floor.y + floor.h - 18, w: floor.w, h: 123 }
  const floorY = floor.y + floor.h
  const defs = commonDefinitions() + [
    fade('canvas', '#212324', '#181d20'),
    radial('ambient', [['0%', '#a5805c', 0.27], ['50%', '#89654c', 0.13], ['100%', '#52432e', 0]], { cx: '55%', cy: '54%', r: '74%' }),
    fade('stone', '#d3c1a6', '#968677', '82%', '100%'),
    fade('stone-wall', '#b4a282', '#786a56'),
    fade('slatted-wall', '#464136', '#383332', '94%', '100%'),
    fade('bay-header', '#52493d', '#332e29', '20%', '95%'),
    fade('wing-floor', '#544e42', '#2c3636', '56%', '100%'),
    radial('window-glow', [['0%', '#ffdf9a', 0.24], ['78%', '#d9a776', 0.06], ['100%', '#f4bc8b', 0]]),
    fade('room-floor', '#514d43', '#343b3b', '45%', '100%'),
    fade('aisle', '#414740', '#333c3e'),
    fade('waiting-mat', '#7d7668', '#4d5554'),
    fade('lobby-floor', '#44443d', '#343b39'),
    floorGrain('floor-speck', '#d0b797', 0.3),
    tag('clipPath', { id: 'office-floor-clip' }, box(floor.x, floor.y, floor.w, floor.h, 4.5, '#fff')),
  ].join('')
  const wing = { x: 37, y: floor.y, w: floor.x - 37, h: floor.h + 105 }
  const continuousFloor = box(wing.x, wing.y, wing.w + 3, wing.h, 3, ink('wing-floor'))
    + tileSeams(wing) + box(wing.x, wing.y, wing.w, wing.h, 0, ink('floor-speck'))
    + wall(wing.x, wing.y - 35, wing.w + 2)
    + line(wing.x, wing.y + 11, wing.x, wing.y + wing.h, '#9b8266', 2.3)
    + oval(wing.x + 69, wing.y + 63, 151, 128, ink('window-glow'))
    + shadow(209, height - 60, 89, 17, 0.86)
  const office = group(
    box(floor.x, floor.y, floor.w, floor.h, 4.5, ink('room-floor'), { stroke: '#777061', 'stroke-width': 0.9 })
    + group(tileSeams(floor) + box(floor.x, floor.y, floor.w, floor.h, 0, ink('floor-speck')),
      { 'clip-path': ink('office-floor-clip') })
    + wall(floor.x, floor.y - 35, floor.w)
    + panelFixtures(floor.x + floor.w * 0.46, floor.y - 29)
    + passage({ x: world.point(8.31, 0).x, y: floor.y + 13, w: 62, h: floor.h - 17 })
    + line(floor.x + floor.w - 2, floor.y + 13, floor.x + floor.w - 2, floorY, '#b5a58c', 1.3, { opacity: 0.35 })
    + oval(floor.x + 128, floor.y + 127, 235, 176, ink('window-glow'), { opacity: 0.62 })
    + plant(floor.x + floor.w - 17, floor.y + 66, 0.79, '#a98b70')
    + plant(floor.x + 18, floor.y + floor.h - 34, 0.66, '#7d8776'),
  { id: 'zone-office' })
  const deskLights = manifest.seats.map((seat, i) => {
    const p = world.point(seat.cell.x, seat.cell.y)
    const r = world.rect(seat.desk)
    return group(
      warm(p.x - 26, p.y - 15, 138, 104, i % 2 === 0 ? 0.83 : 0.65)
      + at(curve('M-63 1L64 1L98 32H-34Z', '#151719', { opacity: 0.27 })
        + stroke('M-59 3L-26 35M65 3L96 34', '#131819', 5, { opacity: 0.28 }), p.x, p.y + 15)
      + box(r.x + 3, r.y + 22, r.w - 6, 22, 3.35, '#483d32', { opacity: 0.23 })
      + line(r.x + 14, r.y + 43, r.x + r.w - 11, r.y + 43, '#b6a587', 0.58, { opacity: 0.4 }),
    { id: 'desk-light-' + seat.id })
  }).join('')
  // 共享椅子画在画布左上角，运行时按座位裁出盒子。
  const chair = svg(width, height, commonDefinitions(), deskChair(STAGE_CHAIR.originX, STAGE_CHAIR.originY, 0))
  const frame = box(0, 0, width, height, 0, ink('canvas'))
    + box(0, 0, width, height, 0, ink('ambient'))
    + box(24, 22, width - 48, height - 44, 8, '#232727', { 'fill-opacity': 0.37, stroke: '#897b65', 'stroke-width': 0.85, 'stroke-opacity': 0.63 })
    + box(29, 27, width - 58, height - 54, 5, 'none', { stroke: '#151a1c', 'stroke-width': 1 })
    + continuousFloor
    + line(38, height - 38.5, floor.x, height - 38.5, '#777162', 0.58, { opacity: 0.74 })
    + plant(122, height - 55, 0.92, '#8e7c6d')
    + slab(150, height - 83, 98, 17, 5, [ink('wood'), '#595244', light, ink('wood-grain')])
    + box(160, height - 64, 6, 16, 1, '#545a51') + box(235, height - 64, 6, 16, 1, '#545a51')
    + box(190, height - 90, 36, 15, 2, '#53685e')
    + line(191, height - 80, 224, height - 80, '#b6a488', 0.7, { opacity: 0.82 })
  const facilities = manifest.zones.filter(zone => zoneRules[zone.kind])
    .map(zone => facility(zone.id, world.rect(zone.rect), zoneRules[zone.kind])).join('')
  const front = group(
    box(foyer.x, foyer.y, foyer.w, foyer.h, 4.5, '#333938', { stroke: '#7b7669', 'stroke-width': 0.8 })
    + box(foyer.x, foyer.y, foyer.w, foyer.h, 4.5, ink('floor-speck'))
    + line(foyer.x + 5, foyer.y + 6, foyer.x + foyer.w - 6, foyer.y + 6, '#777869', 0.63, { opacity: 0.66 })
    + standbyZone(manifest, world, standby)
    + drawEntrance(world, manifest.entrance)
    + plant(foyer.x + foyer.w + 36, height - 61, 0.71, '#897663'),
  { id: 'foyer' })
  const backdrop = svg(width, height, defs, frame + facilities + office + deskLights + front)
  const foreground = svg(width, height, '', group(
    line(35, height - 26, width - 36, height - 26, '#0e1112', 4.5, { opacity: 0.63 })
    + line(43, height - 28, width - 43, height - 28, '#b79a71', 0.65, { opacity: 0.48 })
    + line(foyer.x + 5, foyer.y + foyer.h, foyer.x + foyer.w - 5, foyer.y + foyer.h, brass, 0.86, { opacity: 0.52 }),
  { id: 'front-edge' }))
  const deskDefs = commonDefinitions() + fade('stone', '#e2d3b7', '#a28d78', '85%', '100%')
    + radial('screen-light', [['0%', '#9edfed', 0.46], ['72%', '#78c3cc', 0.12], ['100%', '#68c4ce', 0]])
  const desks = Object.fromEntries(manifest.seats.map((seat, i) => [
    seat.id, svg(width, height, deskDefs, paintDesk(manifest, seat, i, world)),
  ]))
  return { backdrop, foreground, desks, chair }
}

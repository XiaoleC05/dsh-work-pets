import { projectPoint } from '../../src/shared/iso.js'
import { box, curve, dot, gradient, group, ink, oval, px, stroke, tag } from './svg.mjs'

export const palette = {
  black: '#151719', charcoal: '#222729', slate: '#343a3a', line: '#8b8980',
  light: '#f6dec0', brass: '#bb9564', woodDark: '#513d35', woodLight: '#b0835f',
  steel: '#899692', sage: '#606e62', glass: '#91b3af', cloth: '#a5846e',
}

export const xy = (x, y) => px(x) + ' ' + px(y)
export const at = (content, x, y) => group(content, { transform: 'translate(' + xy(x, y) + ')' })
export const line = (x1, y1, x2, y2, color, width, attrs) =>
  stroke('M' + xy(x1, y1) + 'L' + xy(x2, y2), color, width, attrs)

export const linear = (id, colors, x2 = '0%', y2 = '100%') =>
  gradient('linearGradient', id, { x1: '0%', x2, y1: '0%', y2 }, colors)
export const fade = (id, a, b, x2, y2) => linear(id, [['0%', a], ['100%', b]], x2, y2)
export const radial = (id, colors, attrs = {}) => gradient('radialGradient', id, attrs, colors)
export const shadow = (x, y, rx, ry, opacity = 1) => oval(x, y, rx, ry, ink('shadow'), { opacity })
export const warm = (x, y, rx, ry, opacity = 1) => oval(x, y, rx, ry, ink('pool'), { opacity })

export function seed(start) {
  let value = start >>> 0
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0
    return value / 2 ** 32
  }
}

export function floorGrain(id, color, opacity) {
  const next = seed(614)
  const flecks = Array.from({ length: 110 }, () => {
    const x = next() * 124
    const y = next() * 96
    return next() > 0.48
      ? dot(x, y, 0.16 + next() * 0.57, color, { opacity: next() * opacity })
      : line(x, y, x + 2 + next() * 5, y + 0.35, color, 0.4, { opacity: next() * opacity })
  })
  return tag('pattern', { id, width: 124, height: 96, patternUnits: 'userSpaceOnUse' }, flecks.join(''))
}

export function veneer(id, color, opacity = 0.24) {
  const next = seed(1256)
  const fibres = Array.from({ length: 34 }, (_, i) => {
    const y = i * 2.05
    const x = next() * 31 - 22
    const amp = (next() - 0.5) * 5
    return stroke('M' + xy(x, y) + 'q25 ' + px(amp) + ' 55 0t59 0', color, 0.35 + next() * 0.68, {
      opacity: opacity * (0.35 + next() * 0.65),
    })
  }).join('')
  return tag('pattern', { id, width: 89, height: 70, patternUnits: 'userSpaceOnUse' }, fibres)
}

export function makeStudioGeometry(projection) {
  const point = (x, y, z = 0) => projectPoint({ x, y, z }, projection)
  const rect = (r, z = 0) => {
    const a = point(r.x, r.y, z)
    return { x: a.x, y: a.y, w: r.width * projection.tileWidth, h: r.depth * projection.tileHeight }
  }
  return { point, rect }
}

export function metalButton(x, y, dark = false) {
  return dot(x, y + 0.5, 2.3, '#242827') + dot(x, y, 1.65, dark ? '#839491' : '#d3bd9d')
}

export function slab(x, y, w, d, thickness, colors, corner = 3) {
  const [top, front, highlight, texture] = colors
  return box(x + 1.5, y + 2, w, d + thickness, corner, '#1b1b19', { opacity: 0.51 })
    + box(x, y + d - 3, w, thickness + 3, corner, front)
    + box(x, y, w, d, corner, top)
    + (texture ? box(x, y, w, d, corner, texture) : '')
    + line(x + corner, y + d - 1, x + w - corner, y + d - 1, highlight, 1, { opacity: 0.52 })
}

export const commonDefinitions = () => [
  radial('shadow', [['0%', '#100d0b', 0.88], ['48%', '#110e0d', 0.53], ['100%', '#0e0d0d', 0]]),
  radial('pool', [['0%', '#ffd7a3', 0.42], ['48%', '#cf9761', 0.19], ['100%', '#c98a55', 0]]),
  fade('metal', '#aeb6ab', '#444d4c', '95%', '100%'),
  fade('dark-metal', '#717b76', '#2c3433', '90%', '100%'),
  fade('steel-soft', '#a7b2ab', '#545b59', '100%', '75%'),
  fade('leather', '#a0836c', '#534840', '75%', '100%'),
  fade('wood', '#bb9673', '#71503d', '100%', '80%'),
  fade('wood-front', '#87634e', '#543f35'),
  fade('felt', '#41524d', '#293432', '80%', '100%'),
  fade('screen', '#39474b', '#10181c', '88%', '100%'),
  fade('leaf', '#a0a476', '#495e4b', '85%', '100%'),
  fade('copper', '#d6ae81', '#76503f', '97%', '63%'),
  floorGrain('material-grain', '#f3d8b7', 0.26),
  veneer('wood-grain', '#312520'),
].join('')

export function plant(x, y, size = 1, pot = '#a78670') {
  const branches = [
    ['M0-12Q-6-30-22-40', 'M-9-29C-22-24-31-36-29-46C-18-46-11-40-9-29Z'],
    ['M1-11Q-5-38-1-53', 'M-2-38C-11-47-8-60-1-65C7-57 6-47-2-38Z'],
    ['M1-12Q9-33 23-45', 'M6-32C7-43 16-52 28-51C28-41 17-33 6-32Z'],
    ['M2-13Q13-22 28-28', 'M9-21C16-32 29-33 36-29C29-21 23-17 9-21Z'],
  ]
  return group(shadow(5, 2, 25, 12, 0.88)
    + curve('M-15-17L-11 1Q-2 7 11 1L16-17Z', pot)
    + curve('M-15-17L-11 1Q-2 6 1 4L1-17Z', '#f4c7a1', { opacity: 0.19 })
    + oval(0, -17.6, 16.2, 6.6, '#c6ad91')
    + oval(0, -18.4, 12.6, 4.2, '#302923')
    + branches.map(([branch, leaf]) => stroke(branch, '#788668', 1.35)
      + curve(leaf, ink('leaf'), { stroke: '#a5ab81', 'stroke-width': 0.55 })).join('')
    + stroke('M-26-43l10 9m15-24l-1 13m25-33v0m-1 34l-11 8m17 7l-13 6', '#bbba89', 0.55, { opacity: 0.5 }),
  { transform: 'translate(' + xy(x, y) + ') scale(' + size + ')' })
}

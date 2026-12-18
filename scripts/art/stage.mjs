import { projectPoint } from '../../src/shared/iso.js'
import { box, curve, dot, gradient, group, ink, oval, px, stroke, svg, tag } from './svg.mjs'

const pair = point => px(point.x) + ' ' + px(point.y)
const edge = points => 'M' + points.map(pair).join('L')
const linear = (id, colors) => gradient('linearGradient', id, { x1: '0%', y1: '0%', x2: '92%', y2: '100%' }, colors)
const radial = (id, colors, attrs = {}) => gradient('radialGradient', id, attrs, colors)
const solid = (points, color, attrs) => curve(edge(points) + 'Z', color, attrs)

function rounded(points, radius) {
  if (radius === 0) return edge(points) + 'Z'
  const approach = (from, to) => {
    const ratio = Math.min(0.46, radius / Math.hypot(to.x - from.x, to.y - from.y))
    return { x: from.x + (to.x - from.x) * ratio, y: from.y + (to.y - from.y) * ratio }
  }
  let path = 'M' + pair(approach(points[0], points[1]))
  for (let step = 1; step <= points.length; step++) {
    const i = step % points.length
    const corner = points[i]
    path += 'L' + pair(approach(corner, points[i === 0 ? points.length - 1 : i - 1]))
      + 'Q' + pair(corner) + ' ' + pair(approach(corner, points[(i + 1) % points.length]))
  }
  return path + 'Z'
}

const rect = (x, y, width, depth) => ({ x, y, width, depth })

export function drawStage(manifest) {
  const { stage, zones, seats, navigation, entrance } = manifest
  const { width, height, projection, world, wallHeight, slabHeight } = stage
  const p = (x, y, z = 0) => projectPoint({ x, y, z }, projection)
  const quad = (r, z = 0) => [
    p(r.x, r.y, z), p(r.x + r.width, r.y, z),
    p(r.x + r.width, r.y + r.depth, z), p(r.x, r.y + r.depth, z),
  ]
  const plane = (r, z, fill, radius = 0, attrs) => curve(rounded(quad(r, z), radius), fill, attrs)
  const segment = (points, color, size, attrs) => stroke(edge(points), color, size, attrs)
  const onWall = (axis, from, to, bottom, top, inset = 0) => {
    const point = (u, z) => axis === 'x' ? p(u, inset, z) : p(inset, u, z)
    return [point(from, bottom), point(to, bottom), point(to, top), point(from, top)]
  }
  const wall = (axis, from, to, bottom, top, color, radius = 0, inset = 0) =>
    curve(rounded(onWall(axis, from, to, bottom, top, inset), radius), color)
  const shadow = (x, y, rx, ry, opacity = 0.72) => oval(x + 5, y + 4, rx, ry, ink('contact'), { opacity })

  function block(r, baseZ, topZ, colors, radius = 3) {
    const low = quad(r, baseZ)
    const high = quad(r, topZ)
    const [top, front, side, highlight = '#fff4dc'] = colors
    return solid([high[1], high[2], low[2], low[1]], side)
      + solid([high[3], high[2], low[2], low[3]], front)
      + curve(rounded(high, radius), top, { stroke: highlight, 'stroke-width': 0.78, 'stroke-linejoin': 'round' })
  }

  const floorRect = rect(0, 0, world.columns, world.rows)
  const floor = quad(floorRect)
  const under = quad(floorRect, -slabHeight)
  const light = (id, start, end) => linear(id, [['0%', start], ['100%', end]])
  const contact = radial('contact', [['0%', '#4a3022', 0.42], ['56%', '#644537', 0.2], ['100%', '#644537', 0]])
  const backgroundDefs = [
    light('surround', '#fdf6e9', '#dec9b3'),
    radial('morning', [['0%', '#fffdf6', 0.8], ['100%', '#fffdf6', 0]], { cx: '78%', cy: '19%', r: '59%' }),
    light('plaster-rose', '#f3e2cc', '#d1b499'), light('plaster-cream', '#fff7e6', '#e3cbb0'),
    light('maple-floor', '#fae9cd', '#dbb68d'), light('slab-warm', '#d4ad88', '#97664f'),
    light('slab-shade', '#ba8e71', '#825b4b'), light('sky', '#75a9b6', '#e4eecf'),
    light('walnut', '#c89565', '#a36a4b'), light('desk-chair', '#a6b9aa', '#567d74'),
    light('tea-wood', '#d2b987', '#b38c62'), light('sage', '#b2c7a4', '#688f79'),
    light('linen', '#fff4d7', '#d6b48e'), light('plum', '#deb8b3', '#b47677'),
    light('slate', '#77969a', '#354f57'), light('clay', '#ecb58e', '#ac695a'),
    light('teapot', '#f2c386', '#b7654e'), light('leaf', '#b8ca86', '#4e8067'),
    light('leaf-dark', '#96b37e', '#356c62'), contact,
    radial('floor-light', [['0%', '#ffe8b7', 0.5], ['100%', '#ffe8b7', 0]]),
    tag('clipPath', { id: 'floor-clip' }, solid(floor, '#fff')),
  ].join('')

  function floorboards() {
    const rows = []
    const joinColors = ['#ae805e', '#fdf2dc', '#b98965', '#fff4d9']
    for (let index = 1; index < world.rows * 2; index++) {
      const y = index / 2
      rows.push(segment([p(0, y), p(world.columns, y)], joinColors[index % 4], 0.85, { opacity: 0.31 }))
      for (let x = 0.83 + (index % 3) * 0.64; x < world.columns; x += 2.36) {
        rows.push(segment([p(x, y - 0.5), p(x, y)], '#b38059', 0.75, { opacity: 0.21 }))
        rows.push(segment([p(x + 0.2, y - 0.23), p(Math.min(world.columns, x + 0.92), y - 0.23)],
          '#fff3da', 0.95, { opacity: 0.35 }))
      }
    }
    return rows.join('')
  }

  function window(from, to, variant) {
    const low = 0.77
    const high = 1.48
    const inside = onWall('x', from + 0.107, to - 0.107, low + 0.065, high - 0.065, 0.035)
    const [a, b, c, d] = inside
    const f = (u, v) => ({
      x: a.x + (b.x - a.x) * u + (d.x - a.x) * v,
      y: a.y + (b.y - a.y) * u + (d.y - a.y) * v,
    })
    const casing = wall('x', from - 0.07, to + 0.09, low - 0.08, high + 0.07, '#ae876a', 4.5, 0.03)
      + wall('x', from, to, low, high, '#fff4dc', 4.5, 0.06)
    return group(casing + solid([a, b, c, d], ink('sky'))
      + solid([f(0, 0), f(1, 0), f(1, 0.22), f(0.71, 0.33), f(0.44, 0.25),
        f(0.18, variant === 1 ? 0.48 : 0.4), f(0, 0.24)], '#a8bfa4', { opacity: 0.73 })
      + (variant === 1 ? dot(f(0.70, 0.65).x, f(0.70, 0.65).y, 3.6, '#fff3b5') : '')
      + segment([f(0.08, 0.66), f(0.43, 0.97)], '#ecfaf4', 1.5, { opacity: 0.65 })
      + segment([f(0.56, 0.02), f(0.56, 0.99)], '#faead4', 3.6)
      + segment([f(0, 0.43), f(1, 0.43)], '#faead4', 2.4)
      + block(rect(from - 0.07, 0.04, to - from + 0.16, 0.14), low - 0.06, low,
        ['#fff1d2', '#d5b396', '#ae8a71'], 3))
  }

  function frame(from, to, tones, motif) {
    const low = 0.75
    const high = 1.37
    const mid = (from + to) / 2
    const mark = p(0.046, mid, 1.065)
    const art = motif === 'leaf'
      ? stroke('M-2 10Q0 2 8-9M2 4Q-7-3-10-3M5 0Q12-4 13-8', tones[1], 2.7)
        + oval(-8, -4, 4, 2.8, tones[1]) + oval(10, -6, 4.5, 2.8, tones[1])
      : motif === 'hills'
        ? curve('M-13 4Q-7-14 1 0Q6-8 13-5L13 6L-13 12Z', tones[1])
          + dot(-5, -8, 3.6, '#fff1c4')
        : curve('M-12-4Q-4-14 0-5T12-8L12-1Q4 6-1 0T-12 4Z', tones[1])
          + stroke('M-11 9L12 0', '#fff4d0', 1.3)
    return wall('y', from - 0.035, to + 0.035, low - 0.03, high + 0.045, '#ac836b', 3, 0.018)
      + wall('y', from, to, low, high, '#f9ead0', 3, 0.04)
      + wall('y', from + 0.10, to - 0.10, low + 0.073, high - 0.073, tones[0], 2, 0.044)
      + group(art, { transform: 'translate(' + pair(mark) + ')' })
  }

  const carpetColors = {
    office: ['#f4dfba', '#fff0d3', '#ad8b67'],
    tea: ['#9fbca0', '#d7e5bf', '#6b9a80'],
    fitness: ['#93acb9', '#cbdfde', '#647f9e'],
    rest: ['#d3a5a0', '#f0c7b9', '#a97173'],
    standby: ['#b6a7bf', '#e6d4e3', '#857999'],
  }

  function rug(zone) {
    const [fill, stitch, binding] = carpetColors[zone.kind]
    const r = zone.rect
    const inset = zone.kind === 'office' ? 0.125 : 0.09
    const inner = rect(r.x + inset, r.y + inset, r.width - 2 * inset, r.depth - 2 * inset)
    const seams = Array.from({ length: Math.floor(r.width / 0.35) }, (_, i) => {
      const x = r.x + 0.16 + i * 0.35
      return segment([p(x, r.y + r.depth - 0.02, 0.01), p(x, r.y + r.depth + 0.036, 0.01)], stitch, 1.4, { opacity: 0.72 })
    }).join('')
    return group(plane(r, 0.01, fill, 8, { stroke: binding, 'stroke-width': 1.1 })
      + plane(inner, 0.013, 'none', 5, { stroke: stitch, 'stroke-width': 1.35, 'stroke-dasharray': '2 3', opacity: 0.78 })
      + seams, { id: 'zone-' + zone.id })
  }

  function plant(x, y, scale, variant) {
    const point = p(x, y)
    const stems = 'M0-13Q-7-27-17-38M1-13Q-3-36 0-53M1-14Q8-33 22-42M0-12Q15-25 23-24'
    return group(
      shadow(0, 0, 26, 10)
      + curve('M-15-13Q-11 8 0 7Q11 6 15-13Z', ink(variant === 'sage' ? 'sage' : 'clay'))
      + oval(0, -13, 15, 6, variant === 'sage' ? '#b7c6a2' : '#da9074')
      + oval(0, -13.5, 11.7, 4, '#685547')
      + stroke(stems, '#608569', 2.1)
      + curve('M-3-24Q-28-25-27-47Q-12-47-3-24Z', ink('leaf-dark'))
      + curve('M-1-32Q-14-51 1-65Q12-49-1-32Z', ink('leaf'))
      + curve('M4-28Q9-48 28-48Q23-30 4-28Z', ink('leaf'))
      + curve('M4-15Q15-31 29-29Q25-15 4-15Z', ink('leaf-dark'))
      + stroke('M-21-42Q-15-35-9-32M0-58L0-41M23-43Q16-38 11-33', '#cfdb9f', 1.1, { opacity: 0.68 }),
      { transform: 'translate(' + pair(point) + ') scale(' + scale + ')' },
    )
  }

  function teaRoom() {
    const counter = rect(9.35, 1.05, 1.85, 0.64)
    const top = 0.83
    const pot = p(10.23, 1.34, top)
    const cup = (x, y) => group(
      oval(0, 0, 5.8, 2.3, '#e6d7a9') + stroke('M4-8Q10-8 7-4L4-3', '#ffecc4', 1.7)
      + curve('M-4.4-8.8L-3.4-2.5Q0.3 0 3.9-2.5L5-8.8Z', '#fbdfb2')
      + oval(0.15, -9, 4.8, 2.25, '#fff5cf') + oval(0.15, -9, 3.2, 1.3, '#b67c57'),
      { transform: 'translate(' + pair(p(x, y, top + 0.035)) + ')' },
    )
    return group(
      shadow(p(10.3, 1.45).x, p(10.3, 1.45).y, 55, 19)
      + block(counter, 0, top - 0.10, [ink('sage'), '#789783', '#54796a', '#d7d1a8'], 5)
      + block(counter, top - 0.12, top, [ink('linen'), '#a98061', '#88634f'], 5)
      + segment([p(9.53, 1.695, 0.47), p(11.02, 1.695, 0.47)], '#c9ceb0', 1.4, { opacity: 0.74 })
      + segment([p(10.22, 1.70, 0.23), p(10.22, 1.70, 0.69)], '#4e7265', 1.25, { opacity: 0.6 })
      + segment([p(9.78, 1.71, 0.58), p(9.92, 1.71, 0.58)], '#e7ca93', 3.2)
      + segment([p(10.66, 1.71, 0.58), p(10.80, 1.71, 0.58)], '#e7ca93', 3.2)
      + plane(rect(9.90, 1.17, 1.03, 0.4), top + 0.01, '#729784', 4, { stroke: '#d8deb2', 'stroke-width': 1 })
      + group(oval(2, 1, 16, 5.5, ink('contact'))
        + stroke('M-9-13Q-23-21-20-9Q-18-4-11-4', '#aa604b', 4)
        + curve('M8-12Q15-12 17-21L21-20Q20-8 9-5Z', '#c78360')
        + curve('M-12-12C-12-23 12-24 13-12C16 2-15 3-12-12Z', ink('teapot'))
        + oval(0, -19, 9, 3.4, '#e7ae7e') + dot(0, -23, 2.5, '#a25b4a')
        + stroke('M-8-16Q-7-19-3-19', '#ffe0a4', 1.65), { transform: 'translate(' + pair(pot) + ')' })
      + cup(10.66, 1.28) + cup(10.83, 1.49),
      { id: 'tea-counter' },
    )
  }

  function fitnessRoom() {
    const track = rect(9.3, 5.45, 1.86, 0.62)
    const console = rect(10.83, 5.42, 0.35, 0.66)
    const weights = [p(9.86, 7.43, 0.10), p(10.41, 7.43, 0.10)].map((point, i) =>
      group(oval(2.2, 4, 16, 5, ink('contact'))
        + stroke('M-8 4L8-4', '#d9b98f', 3.6)
        + oval(-8, 4, 5.4, 7.1, i ? '#59758c' : '#b47d6a', { transform: 'rotate(-20 -8 4)' })
        + oval(8, -4, 5.25, 6.8, i ? '#86a5b8' : '#d69d80', { transform: 'rotate(-20 8 -4)' })
        + stroke('M7-8L10-4', i ? '#b9cbd2' : '#f2c6a2', 1.4),
      { transform: 'translate(' + pair(point) + ')' }),
    ).join('')
    return group(
      shadow(p(10.23, 5.78).x, p(10.23, 5.78).y, 51, 16)
      + block(track, 0.02, 0.16, [ink('slate'), '#435a64', '#334752', '#bdc8bd'], 6)
      + plane(rect(9.43, 5.55, 1.28, 0.42), 0.17, '#405665', 4)
      + segment([p(9.51, 5.64, 0.175), p(10.60, 5.64, 0.175)], '#8ba0a7', 1.2, { opacity: 0.65 })
      + segment([p(10.98, 5.45, 0.17), p(10.84, 5.45, 0.81), p(10.39, 5.45, 0.81)], '#516973', 5.1)
      + segment([p(11.00, 6.01, 0.17), p(10.84, 6.01, 0.81), p(10.39, 6.01, 0.81)], '#78939b', 5.3)
      + block(console, 0.79, 0.88, [ink('slate'), '#445c67', '#344b56', '#b1c6c4'], 4)
      + plane(rect(10.91, 5.63, 0.16, 0.23), 0.89, '#afd0bd', 2)
      + plane(rect(9.18, 6.86, 1.13, 0.87), 0.02, '#6b91a7', 4, { stroke: '#d5e1d6', 'stroke-width': 1.2 })
      + block(rect(9.33, 6.95, 0.34, 0.36), 0.02, 0.11, ['#f8e4ca', '#d1b69f', '#b9a397'], 4)
      + weights,
      { id: 'treadmill-and-weights' },
    )
  }

  function lounge() {
    const cushion = ['#e5b5ad', '#c18c88', '#a56d71', '#f5d2ba']
    const trim = [ink('plum'), '#ae7775', '#946063', '#eac2a9']
    const tray = rect(3.42, 8.62, 0.55, 0.52)
    const endTable = p(tray.x + 0.32, tray.y + 0.21, 0.39)
    return group(
      shadow(p(2.20, 8.83).x, p(2.20, 8.83).y, 57, 20)
      + block(rect(1.02, 8.28, 2.13, 0.91), 0.05, 0.40, trim, 7)
      + block(rect(1.02, 8.25, 2.13, 0.24), 0.36, 0.88, trim, 8)
      + block(rect(1.19, 8.52, 0.84, 0.61), 0.36, 0.51, cushion, 6)
      + block(rect(2.08, 8.52, 0.86, 0.61), 0.36, 0.51, cushion, 6)
      + block(rect(0.90, 8.44, 0.28, 0.74), 0.29, 0.67, trim, 6)
      + block(rect(2.97, 8.44, 0.28, 0.74), 0.28, 0.67, trim, 6)
      + block(rect(1.32, 8.50, 0.38, 0.27), 0.50, 0.70, ['#f0d0a4', '#ccac89', '#bd967b'], 5)
      + block(rect(2.50, 8.49, 0.34, 0.28), 0.51, 0.67, ['#aabaa2', '#8d9c86', '#728a77'], 5)
      + block(tray, 0, 0.35, [ink('walnut'), '#9a7058', '#875e4d'], 6)
      + block(tray, 0.32, 0.41, [ink('linen'), '#bea07f', '#9d785f'], 6)
      + group(oval(0, 0, 5.4, 2.3, '#c6a387') + box(-3.5, -7, 7, 6.3, 1.8, '#eee4c1')
        + oval(0, -7, 3.6, 1.5, '#a88161'), { transform: 'translate(' + pair(endTable) + ')' }),
      { id: 'lounge-sofa' },
    )
  }

  function waitingSpots() {
    return navigation.nodes.filter(node => node.kind === 'standby').map(node => {
      const point = p(node.x, node.y)
      return group(
        oval(point.x, point.y, 15.2, 7.3, '#8e7b9c', { opacity: 0.5 })
        + oval(point.x, point.y - 1, 13, 6.4, '#d4bfd6', { stroke: '#eedde6', 'stroke-width': 1.3 })
        + oval(point.x, point.y - 1, 8.7, 4.1, 'none', { stroke: '#f7e6d8', 'stroke-width': 1, 'stroke-dasharray': '1 1.7' }),
        { id: node.id },
      )
    }).join('')
  }

  function deskChair(seat) {
    const { x, y } = seat.cell
    const point = p(x, y)
    return group(
      shadow(point.x, point.y, 19, 7.6, 0.57)
      + block(rect(x - 0.29, y - 0.23, 0.58, 0.46), 0, 0.26,
        [ink('desk-chair'), '#496860', '#405d57', '#beccad'], 5.5)
      + block(rect(x - 0.30, y - 0.26, 0.60, 0.12), 0.21, 0.52,
        [ink('desk-chair'), '#7d9b88', '#51766c', '#d0d4a9'], 5),
      { id: 'chair-' + seat.id },
    )
  }

  const floorLips = [
    solid([floor[1], floor[2], under[2], under[1]], ink('slab-shade')),
    solid([floor[2], floor[3], under[3], under[2]], ink('slab-warm')),
    segment([p(world.columns, 0.28, -0.22), p(world.columns, world.rows - 0.09, -0.22)],
      '#805745', 1.15, { opacity: 0.41 }),
    segment([p(0.18, world.rows, -0.22), p(world.columns - 0.1, world.rows, -0.22)],
      '#845a49', 1.3, { opacity: 0.34 }),
  ].join('')
  const backdrop = svg(width, height, backgroundDefs,
    box(0, 0, width, height, 0, ink('surround'))
    + box(0, 0, width, height, 0, ink('morning'))
    + oval(552, 488, 415, 62, ink('contact'), { opacity: 0.72 })
    + wall('y', 0, world.rows, 0, wallHeight, ink('plaster-rose'), 3)
    + wall('x', 0, world.columns, 0, wallHeight, ink('plaster-cream'), 3)
    + segment([p(0, world.rows, wallHeight), p(0, 0, wallHeight), p(world.columns, 0, wallHeight)],
      '#fff5e4', 3.2, { opacity: 0.9 })
    + segment([p(0, 0, 0.08), p(0, 0, wallHeight - 0.03)], '#c4a18b', 2, { opacity: 0.42 })
    + group(window(1.22, 3.07, 0) + window(3.70, 5.55, 1) + window(6.18, 8.04, 2), { id: 'windows' })
    + group(frame(1.76, 3.29, ['#adc0ad', '#5a866c'], 'leaf')
      + frame(4.37, 5.88, ['#d6bc99', '#b67771'], 'hills')
      + frame(6.72, 8.24, ['#b6b4c9', '#758e97'], 'water'), { id: 'wall-prints' })
    + floorLips
    + solid(floor, ink('maple-floor'))
    + group(floorboards() + oval(632, 231, 310, 185, ink('floor-light')), { 'clip-path': ink('floor-clip') })
    + wall('x', 0, world.columns, 0, 0.14, '#dbc3a8', 0, 0.035)
    + wall('y', 0, world.rows, 0, 0.14, '#c7a98f', 0, 0.034)
    + zones.map(rug).join('')
    + group([
      plane(rect(entrance.x - 0.53, entrance.y - 0.35, 1.04, 0.67), 0.014, '#b98469', 4),
      plane(rect(entrance.x - 0.44, entrance.y - 0.28, 0.86, 0.53), 0.02, '#d8ad85', 3, { stroke: '#f0cfaa', 'stroke-width': 1.2 }),
      segment([p(entrance.x - 0.21, entrance.y, 0.023), p(entrance.x + 0.25, entrance.y, 0.023)], '#f3dfbc', 1.9),
    ].join(''), { id: 'entry-mat' })
    + waitingSpots()
    + seats.map(deskChair).join('')
    + teaRoom()
    + plant(8.24, 1.23, 0.96, 'clay')
    + fitnessRoom()
    + lounge()
    + plant(4.14, 9.08, 0.83, 'sage'),
  )

  const foreground = svg(width, height, '',
    group(
      segment([p(world.columns, 0.26, -0.045), p(world.columns, world.rows, -0.045), p(0.25, world.rows, -0.045)],
        '#f0cba0', 2.4, { opacity: 0.77 })
      + segment([p(10.63, world.rows, -0.12), p(11.37, world.rows, -0.12)], '#f8dec1', 2.6, { opacity: 0.8 }),
      { id: 'front-edge' },
    ),
  )

  const deskDefs = [
    light('honey-oak', '#f2d4a3', '#c89065'), light('chestnut', '#be8b64', '#8f5946'),
    light('shell', '#8f9b92', '#526a6b'), light('glass', '#44636c', '#273d46'), contact,
  ].join('')

  function desk(seat) {
    const d = seat.desk
    const h = d.height
    const wood = [ink('honey-oak'), ink('chestnut'), '#9d6a51', '#fbe3b6']
    const accent = manifest.actors[seat.species].tone.accent
    const center = p(d.x + d.width / 2, d.y + d.depth / 2)
    const monitorX = d.x + d.width * 0.64
    const monitorY = d.y + d.depth * 0.28
    const monitorW = 0.57
    const monitorFace = (inset, bottom, top) => [
      p(monitorX + inset, monitorY + 0.118, h + bottom),
      p(monitorX + monitorW - inset, monitorY + 0.118, h + bottom),
      p(monitorX + monitorW - inset, monitorY + 0.118, h + top),
      p(monitorX + inset, monitorY + 0.118, h + top),
    ]
    const mug = p(d.x + 0.20, d.y + d.depth * 0.44, h)
    const mainNotes = seat.role === 'main'
      ? plane(rect(d.x + 0.47, d.y + 0.11, 0.33, 0.23), h + 0.028, '#fff0ce', 1.6) : ''
    return svg(width, height, deskDefs,
      group(
        shadow(center.x, center.y + 3, 46, 15, 0.91)
        + block(rect(d.x + 0.08, d.y + 0.08, 0.15, d.depth - 0.14), 0.015, h - 0.07, wood, 2)
        + block(rect(d.x + d.width - 0.22, d.y + 0.08, 0.15, d.depth - 0.14), 0.015, h - 0.07, wood, 2)
        + block(rect(d.x + 0.11, d.y + d.depth - 0.12, d.width - 0.22, 0.10), h - 0.26, h - 0.07,
          ['#be8e67', '#b1805e', '#94634f'], 2)
        + block(d, h - 0.10, h, wood, 4.9)
        + segment([p(d.x + 0.16, d.y + 0.54, h + 0.008), p(d.x + d.width - 0.17, d.y + 0.54, h + 0.008)],
          '#a77756', 0.85, { opacity: 0.35 })
        + plane(rect(d.x + 0.40, d.y + 0.26, 0.53, 0.24), h + 0.012, accent, 3.2, { opacity: 0.69 })
        + plane(rect(d.x + 0.49, d.y + 0.28, 0.33, 0.14), h + 0.02, '#f4e4c6', 2)
        + mainNotes
        + group(
          oval(1, 0.8, 6.5, 2.5, ink('contact')) + stroke('M4-6Q9.5-5.6 6-2L4-2', '#f6dfb1', 1.4)
          + curve('M-4-7L-3.6-1.5Q0 1 4-1.5L4.4-7Z', '#e9cb9e')
          + oval(0.2, -7, 4.3, 1.82, '#fff0ce') + oval(0.1, -7.1, 2.9, 1.1, '#a67456'),
          { transform: 'translate(' + pair(mug) + ')' },
        )
        + block(rect(monitorX + 0.16, monitorY - 0.06, 0.27, 0.23), h + 0.004, h + 0.045,
          ['#b6b1a0', '#6c796f', '#607272'], 2)
        + block(rect(monitorX + 0.21, monitorY + 0.006, 0.12, 0.09), h + 0.038, h + 0.23,
          [ink('shell'), '#5d706c', '#41565a'], 2)
        + block(rect(monitorX, monitorY, monitorW, 0.11), h + 0.136, h + 0.53,
          [ink('shell'), '#38525a', '#283d45', '#a9b5a5'], 3.2)
        + curve(rounded(monitorFace(0.059, 0.187, 0.486), 2.5), ink('glass'))
        + segment([p(monitorX + 0.11, monitorY + 0.119, h + 0.455), p(monitorX + 0.35, monitorY + 0.119, h + 0.455)],
          '#9ec2b7', 0.85, { opacity: 0.48 }),
        { id: 'desk-' + seat.id },
      ),
    )
  }

  return {
    backdrop, foreground,
    desks: Object.fromEntries(seats.map(seat => [seat.id, desk(seat)])),
  }
}

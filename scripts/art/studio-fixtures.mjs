import { box, curve, dot, group, ink, oval, px, stroke } from './svg.mjs'
import { at, line, palette, plant, seed, shadow, slab, warm, xy } from './studio-kit.mjs'

const { brass, light } = palette

function crockery(x, y, fill, size = 1, handle = true) {
  const cup = shadow(1.5, 3.1, 9, 3.7, 0.75)
    + (handle ? stroke('M4-10c8-3 7 6 0 6', '#c19573', 1.7) : '')
    + curve('M-5.8-11L-4.1-1.8Q0 1.4 4.1-1.8L5.8-11Z', fill)
    + oval(0, -10.8, 5.8, 2.45, '#e5c7a2')
    + oval(0, -10.8, 4.1, 1.48, '#795342')
    + line(-3, -8.1, -2.4, -3.3, '#f4dabc', 0.6, { opacity: 0.63 })
  return group(cup, { transform: 'translate(' + xy(x, y) + ') scale(' + size + ')' })
}

function coffeeMachine(x, y) {
  return at(shadow(33, 37, 42, 19, 0.9)
    + box(3, 0, 61, 34, 3.5, '#121616')
    + box(1, -14, 64, 38, 4.5, ink('metal'))
    + box(0, -6, 66, 28, 4, ink('dark-metal'), { stroke: '#8e998d', 'stroke-width': 0.65 })
    + box(0, -10, 66, 9, 2, ink('steel-soft'))
    + box(8, 6, 49, 18, 2, '#121717')
    + box(5, 26, 57, 8, 2, ink('metal'))
    + box(5, 29, 57, 4.8, 1, '#4b514e')
    + Array.from({ length: 12 }, (_, i) => line(9 + i * 4.3, 29, 9 + i * 4.3, 32, '#9c9e87', 0.55, { opacity: 0.68 })).join('')
    + box(12, 3, 14, 6, 1.4, '#5a645c')
    + box(38, 3, 14, 6, 1.4, '#696d61')
    + box(27, -4, 12, 5, 1.25, '#202e2d')
    + line(29, -1.5, 35, -1.5, '#bfd3b4', 0.95)
    + dot(53, -1.9, 1.4, '#d5a775')
    + dot(57, -1.9, 1.4, '#5f675a')
    + line(20, 9, 18, 14, '#a7a794', 2)
    + line(45, 9, 45, 13, '#a7a794', 2)
    + crockery(32.5, 27, '#b69374', 0.86)
    + oval(15, -12, 9, 3, '#505b57')
    + oval(15, -14.1, 8.4, 2.2, '#b39b80')
    + oval(49, -12, 8, 2.9, '#505b57')
    + oval(49, -13.9, 7.4, 2.15, '#b39b80'),
  x, y)
}

export function teaStation({ x, y, w, h }) {
  return at(
    shadow(w * 0.53, h * 0.84, w * 0.62, 28, 0.95)
    + warm(w * 0.5, h * 0.66, w * 0.62, 51, 0.92)
    + box(8, 32, w - 16, 55, 2.5, '#302f2a')
    + box(9, 33, w - 18, 54, 2.5, ink('stone-wall'))
    + Array.from({ length: 8 }, (_, i) =>
      line(12 + i * (w - 24) / 7, 35, 12 + i * (w - 24) / 7, 86, '#242423', 0.65, { opacity: 0.58 }),
    ).join('')
    + line(11, 60, w - 11, 60, '#a19679', 0.55, { opacity: 0.48 })
    + box(9, 29, w - 18, 6, 1.5, '#272823')
    + box(13, 34.2, w - 26, 1.9, 0.6, '#f3ca86')
    + box(18, 70, w - 36, 57, 3, '#362c27')
    + box(18, 81, w - 36, 41, 2, ink('wood-front'))
    + box(18, 81, w - 36, 41, 2, ink('wood-grain'))
    + box(22, 118, w - 44, 7, 1.2, '#322725')
    + Array.from({ length: 4 }, (_, i) => {
      const left = 20 + (w - 40) / 4 * i
      return line(left, 85, left, 120, '#4e3932', 0.85)
        + line(left + 11.6, 94, left + 19.6, 94, brass, 1.6)
        + line(left + 11.6, 93.6, left + 19.6, 93.6, '#e4ba86', 0.45)
    }).join('')
    + slab(14, 65, w - 28, 20, 4.5, [ink('stone'), '#a2937b', light, ink('material-grain')])
    + box(23, 74, 71, 7, 2, '#71614e')
    + line(25, 75, 90, 75, '#ad9073', 0.7)
    + coffeeMachine(w - 93, 61)
    + crockery(34, 75, '#9c7660', 0.93)
    + crockery(49, 76, '#788679', 0.97)
    + crockery(65, 76, '#9c7660', 0.82)
    + crockery(79, 75.7, '#b5a087', 0.82)
    + box(29, 46, 38, 3, 1.3, '#a28562')
    + stroke('M30 47L25 53m40-6 5 6', '#655c4a', 1.05)
    + box(34, 38, 10, 8, 1.4, '#ded0ab')
    + box(46, 37, 12, 8.5, 1.3, '#ada891')
    + line(34, 39, 44, 39, '#756d57', 0.6)
    + line(47, 39, 57, 39, '#686c59', 0.7)
    + line(27, 122, w - 27, 122, '#e8b372', 1.05, { opacity: 0.5 }),
  x, y)
}

function dumbbell(x, y, color, size = 1) {
  return group(shadow(0, 3, 17, 5, 0.76)
    + line(-9, 2, 9, -3, '#a3a7a0', 3)
    + oval(-9, 2.4, 5.2, 6.3, color, { transform: 'rotate(-15 -9 2.4)' })
    + oval(9, -2.8, 5.5, 6.4, color, { transform: 'rotate(-16 9 -2.8)' })
    + stroke('M-12-.5q1-3 4-3m13-2q1-3 4-3', '#b6b3a3', 0.72, { opacity: 0.82 }),
  { transform: 'translate(' + xy(x, y) + ') scale(' + size + ')' })
}

export function fitnessStation({ x, y, w, h }) {
  const belt = 'M36 99L59 68H151L167 99Z'
  return group(at(
    warm(w * 0.48, h * 0.70, w * 0.57, 50, 0.7)
    + box(17, 61, w - 33, 70, 5, ink('felt'), { stroke: '#6d7668', 'stroke-width': 0.8 })
    + box(20, 65, w - 39, 62, 4, 'none', { stroke: '#9a9e83', 'stroke-width': 0.9, 'stroke-dasharray': '2 3', opacity: 0.53 })
    + shadow(94, 101, 77, 18, 0.95)
    + curve('M30 95L53 65H151L174 95V105Q174 109 167 111H36Q30 109 30 105Z', '#555b56')
    + curve('M30 95L53 65H151L174 95L166 104H36Z', ink('dark-metal'), { stroke: '#8b8f7c', 'stroke-width': 0.85 })
    + curve(belt, '#292f30', { stroke: '#12181a', 'stroke-width': 1.25 })
    + Array.from({ length: 7 }, (_, i) => {
      const t = i / 7
      return line(58 - 22 * t, 70 + t * 29, 151 + 15 * t, 70 + t * 29, '#676d65', 0.5, { opacity: 0.7 })
    }).join('')
    + line(52, 69, 33, 97, '#899386', 2.3)
    + line(152, 68, 170, 97, '#a1a99b', 2.1)
    + stroke('M50 68L47 38Q46 33 50 32H64m87 36 2-30q1-5-3-6h-14', '#949989', 3.8)
    + stroke('M48 36L60 30H85m66 5-12-5h-22', '#5b6460', 3.1)
    + stroke('M61 33q0-5 7-7h59q7 1 8 7l-13 10h-51Z', '#566361', 1.65)
    + curve('M64 30Q69 25 76 25H123Q130 25 133 29L123 39H73Z', ink('screen'))
    + box(85, 29, 25, 5, 1.35, '#6a938b')
    + line(89, 31.5, 103, 31.5, '#b0c3a2', 0.7)
    + dot(77, 33, 1.4, '#969d82') + dot(119, 32.7, 1.2, '#c99372')
    + oval(40, 107, 7, 3, '#2d3534') + oval(162, 107, 7, 3, '#2d3534')
    + dumbbell(180, 113, '#8b7869', 0.79)
    + dumbbell(169, 123, '#7c8e86', 0.7)
    + box(185, 48, 13, 18, 2.7, '#778a83')
    + box(188, 45, 7, 5, 1.1, '#b3beaf')
    + line(186.5, 51, 186.5, 61, '#b9c8b4', 0.8, { opacity: 0.48 }),
  x, y), { id: 'treadmill-and-weights' })
}

function fabricPillow(x, y, rotation, color) {
  const fabric = curve('M1 1Q16-3 26 1Q30 8 28 17Q18 20 2 16Q-3 8 1 1Z', color,
    { stroke: '#5e554a', 'stroke-width': 0.8 })
    + stroke('M2.2 2.4Q17-0.6 26 2.4M3 14.3Q16 18 25.6 15', '#e9c7a5', 0.48, { opacity: 0.66 })
    + stroke('M6 5L3 9m22-4 2 4m-9 4 4 2', '#403f32', 0.5, { opacity: 0.55 })
  return group(fabric, { transform: 'translate(' + xy(x, y) + ') rotate(' + rotation + ')' })
}

export function loungeStation({ x, y, w, h }) {
  return group(at(
    warm(w * 0.49, h * 0.67, w * 0.59, 55, 0.75)
    + box(12, 63, w - 24, 64, 8, '#655e57')
    + box(17, 68, w - 34, 54, 6, '#7c725e', { stroke: '#c9b28b', 'stroke-width': 0.6, 'stroke-dasharray': '1.2 2.5' })
    + box(18, 67, w - 36, 55, 6, ink('material-grain'))
    + shadow(85, 98, 77, 19, 0.96)
    + box(29, 95, 5, 12, 1.4, '#48443c') + box(126, 95, 5, 12, 1.4, '#48443c')
    + box(24, 60, 114, 36, 6, '#514943')
    + box(24, 50, 114, 44, 7, ink('leather'), { stroke: '#aa9179', 'stroke-width': 0.75 })
    + box(28, 53, 106, 23, 4, '#8b7361')
    + line(80, 57, 80, 76, '#68584c', 1.05)
    + box(34, 73, 44, 15, 3.1, '#b09178') + box(82, 73, 46, 15, 3.1, '#b09178')
    + box(34, 74, 44, 13, 3.1, ink('material-grain')) + box(82, 74, 46, 13, 3.1, ink('material-grain'))
    + box(24, 65, 11, 28, 3.5, ink('leather')) + box(127, 65, 11, 28, 3.5, ink('leather'))
    + line(35, 88, 126, 88, '#ceb391', 0.63, { opacity: 0.7 })
    + fabricPillow(40, 60, -11, '#717f72')
    + fabricPillow(101, 59, 9, '#ba9573')
    + shadow(166, 110, 29, 12, 0.92)
    + box(162, 96, 4.3, 11, 1.25, '#77533e') + box(181, 94, 3.8, 9, 1.25, '#77533e')
    + oval(170, 96.1, 22, 11, '#795742')
    + oval(170, 93.5, 22.5, 10.6, ink('wood'), { stroke: '#d3aa7e', 'stroke-width': 0.62 })
    + box(158, 87.4, 13, 7.2, 1.3, '#556e65', { transform: 'rotate(-9 158 87.4)' })
    + line(159, 92, 169.7, 90.6, '#d6c5a1', 0.62)
    + crockery(179, 91, '#af8062', 0.68)
    + plant(w - 22, 78, 0.65, '#8c7a6e')
    + stroke('M148 66V37q0-5 5-5h13', '#8c8874', 1.65)
    + curve('M158 30H172L176 39H155Z', '#b19978')
    + line(156, 38.5, 175, 38.5, '#f1cf9b', 1.3)
    + warm(164, 56, 26, 26, 0.58),
  x, y), { id: 'lounge-sofa' })
}

export function deskChair(cx, cy, rotation = 0) {
  return group(at(
    shadow(3, 8, 49, 20, 0.92)
    + stroke('M0-5V10m0-2-18 10m18-10 18 10m-18-10-25 4m25-4 24 1', '#252b2b', 2.8)
    + stroke('M0 8L-18 17m18-9 18 9m-18-9-24 3m24-3 23 0', '#7e8276', 0.73)
    + [-23, -17, 17, 23].map((x, i) => oval(x, i === 0 || i === 3 ? 13 : 18, 3.6, 2.1, '#0f1416')).join('')
    + box(-18, -14, 36, 21, 7, '#292f2e')
    + box(-18, -18, 36, 22, 7, ink('felt'), { stroke: '#697a6d', 'stroke-width': 0.66 })
    + stroke('M-16-10Q0-16 16-10', '#a49780', 0.52, { opacity: 0.56 })
    + curve('M-21-7L-23-31Q-22-37-16-38Q0-42 16-38Q22-37 23-31L21-7Q1-1-21-7Z', '#313b37')
    + curve('M-19-8L-20-31Q-19-35-14-36Q0-40 14-36Q20-35 20-31L19-8Q0-4-19-8Z', ink('felt'))
    + curve('M-19-8L-20-31Q-19-35-14-36Q0-40 14-36Q20-35 20-31L19-8Q0-4-19-8Z',
      ink('material-grain'))
    + line(-14, -32, 14, -32, '#738173', 0.62, { opacity: 0.52 })
    + stroke('M-22-15h-7v13m51-13h7v13', '#929687', 2.35)
    + stroke('M-31-16h12m38 0h12', '#3f4a44', 3.7), 0, 0),
  { transform: 'translate(' + xy(cx, cy) + ') rotate(' + rotation + ')' })
}

function deskLamp(x, y, i) {
  const color = i % 2 ? '#b68b62' : '#a09273'
  return at(warm(12, 4, 41, 19, 0.85)
    + shadow(3, -2, 14, 5, 0.82)
    + oval(0, -1.5, 8.9, 3.8, '#43483f')
    + oval(0, -3, 8.1, 3, color)
    + stroke('M0-4V-31Q0-36 5-36H15', '#62665b', 2.6)
    + stroke('M-0.6-7V-31Q-1-35 5-35h9', '#c1a57c', 0.95)
    + curve('M10-40h14l5 7H6Z', ink('copper'))
    + line(7, -33.3, 28, -33.3, '#fff1bd', 1.85)
    + curve('M8-32.7L-2-7Q13-1 37-10L26-32.7Z', '#ffd59b', { opacity: 0.23 })
    + warm(17, -21, 32, 26, 0.86), x, y)
}

function screen(x, y, index) {
  const sheen = ['#9fdbcf', '#bfcba3', '#a2c9e0'][index % 3]
  const windows = [
    stroke('M-18-22l3 2-3 2m5 0h7m-12 5h14', sheen, 1.4)
      + box(1, -16, 4, 5, 0.5, '#aacfa6'),
    box(-18, -24, 12, 13, 1, '#476d73')
      + curve('M-17-13L-13-19L-10-15L-7-17V-12Z', '#a8caba')
      + stroke('M-2-23h18m-18 4h15m-15 4h9', sheen, 1.1),
    stroke('M-18-13L-12-18L-6-16L1-22L9-18L17-25', sheen, 1.4)
      + dot(1, -22, 1.7, '#e1bc84') + dot(17, -25, 1.7, '#a9cfbf'),
  ]
  const corner = 2.8
  return at(shadow(2, 10, 34, 11, 0.79)
    + box(-13, 8, 26, 6.5, 2, ink('metal'))
    + box(-5, -10, 10, 22, 1.5, ink('dark-metal'))
    + box(-26, -34, 54, 34, corner, '#272d2d')
    + box(-27, -35, 54, 34, corner, ink('metal'), { stroke: '#d6cead', 'stroke-width': 0.62 })
    + box(-24.8, -32.4, 49.6, 28, 1.5, ink('screen'))
    + curve('M-24-31.6H23.6V-26L-24-13Z', '#b6d0c1', { opacity: 0.11 })
    + line(-19.8, -28.6, 19, -28.6, sheen, 0.65, { opacity: 0.36 })
    + group(windows[index % windows.length], { opacity: 0.79 })
    + line(-21, -7.8, 19.75, -7.8, '#748c84', 0.45, { opacity: 0.46 })
    + dot(20.8, -2.2, 0.95, '#9fae94')
    + line(-3, -1.8, 3, -1.8, '#676e65', 0.52),
  x, y)
}

function keyboard(x, y) {
  return at(box(-18, -3, 36, 10, 1.8, '#686f66')
    + box(-18, -4.6, 36, 10, 1.75, '#b8b6a2')
    + Array.from({ length: 3 }, (_, row) =>
      Array.from({ length: 11 }, (_, col) => box(-15.5 + col * 2.83, -2.9 + row * 1.87, 1.9, 0.98, 0.2, '#626c64',
        { opacity: 0.64 })).join(''),
    ).join('')
    + line(-5.7, 3.56, 7.6, 3.56, '#65716a', 0.72)
    + oval(25.5, 0, 3.9, 5.2, '#a8a894')
    + line(25.5, -3, 25.5, -1.5, '#697069', 0.55), x, y)
}

function notebook(x, y, index) {
  const colors = ['#78958a', '#aa856b', '#9e9971', '#788f98', '#a4917d', '#83917e']
  return group(box(-12, -7, 24, 13, 1.65, '#161f1e', { opacity: 0.46 })
    + box(-12, -8, 24, 13, 1.4, '#dbbea0')
    + box(-12, -8.9, 24, 12, 1.6, colors[index])
    + box(-12, -8.9, 3, 12, 0.8, '#5e6b5d', { opacity: 0.76 })
    + line(-5, -4.9, 5.6, -4.9, '#dec8a5', 0.55)
    + line(11.9, -7.2, 15.9, 4.7, '#d1a275', 1.8)
    + line(15.8, 4.2, 16.5, 6.3, '#615b4c', 0.6),
  { transform: 'translate(' + xy(x, y) + ') rotate(-7)' })
}

export function paintDesk(manifest, seat, index, geometry) {
  const { x, y, w, h } = geometry.rect(seat.desk)
  const height = seat.desk.height * manifest.stage.projection.elevation
  const top = y - height
  const deskNumber = seat.role === 'main' ? 'main' : 'standard'
  const fiber = seed(index + 104)
  const details = Array.from({ length: 11 }, (_, j) => {
    const sx = 3 + fiber() * (w * 0.78)
    const sy = 3 + fiber() * 9
    return stroke('M' + xy(sx, h - sy) + 'q' + px(8 + fiber() * 17) + ' -1 ' + px(16 + fiber() * 21) + ' 0',
      j % 2 ? '#e9bf91' : '#634c3c', 0.49, { opacity: 0.36 })
  }).join('')
  const counter = slab(0, 0, w, h, 6, [ink('stone'), ink('wood-front'), '#efc89a', ink('material-grain')])
  const steel = [
    box(4, h - 2, 5, height - 5, 1.5, ink('dark-metal')),
    box(w - 11, h - 2, 6, height - 5, 1.5, ink('metal')),
    box(9, h + height - 6, 5, 2.6, 0.8, '#141818'),
    box(w - 12, h + height - 6, 8, 2.6, 0.8, '#252626'),
    box(6, h + 2, w - 12, 6, 1.2, ink('wood-front')),
    line(6, h + 8, w - 6, h + 8, '#ac8261', 0.65, { opacity: 0.62 }),
    box(w - 43, h + 7, 27, height - 12, 2.5, ink('wood-front')),
    box(w - 42, h + 7.9, 24.8, height - 14, 1.6, ink('wood-grain')),
    line(w - 41, h + 18, w - 18.4, h + 18, '#342923', 0.6),
    line(w - 34, h + 14, w - 24, h + 14, brass, 1.4),
    line(w - 34, h + 22, w - 24, h + 22, '#c2a17c', 1),
  ].join('')
  return group(
    shadow(x + w / 2 + 8, y + h - 2, w * 0.75, 30)
    + shadow(x + 10, y + h - 4, 17, 4.8, 0.94)
    + shadow(x + w - 13, y + h - 4, 21, 5, 0.88)
    + at(steel + counter + details
      + box(w - 66, h - 16, 50, 14, 3.2, ink('felt'), { stroke: '#7f8978', 'stroke-width': 0.64 })
      + deskLamp(17.8, h - 10, index)
      + notebook(29, h - 10, index)
      + keyboard(w - 45, h - 8.5)
      + oval(w - 40, 28, 45, 25, ink('screen-light'))
      + screen(w - 32, 14.5, index)
      + crockery(21.9, h - 20, '#a88a6e', 0.81)
      + (seat.role === 'main' ? at(box(0, -6, 16, 7, 1.25, '#b89870')
        + box(1, -5, 14, 5, 1, '#4a645b')
        + line(3.1, -2.7, 12.6, -2.7, '#bcb38e', 0.48), 47, h - 3.1) : '')
      + (index === 1 || index === 4 ? at(box(-5, -5, 9, 9, 1.4, '#555e59')
        + stroke('M-3-3h4m-4 2h4m-4 2h4', '#8a9182', 0.56), w - 10.5, 12.3) : '')
      + line(3, h + 4.7, w - 4, h + 4.7, light, 0.7, { opacity: 0.55 })
      + dot(w - 6, h + 2.4, 0.85, '#cab086'), x, top),
    { id: 'desk-' + seat.id, 'data-kind': deskNumber },
  )
}

import { box, curve, dot, gradient, group, ink, oval, stroke, svg } from './svg.mjs'

export const ACTOR_WIDTH = 86
export const ACTOR_HEIGHT = 110

const poses = {
  think: { head: [-1, -1, -4], left: [22, 85], right: [60, 58] },
  read: { head: [1, 4, 4], left: [21, 80], right: [66, 79], gaze: [0, 2] },
  write: { head: [2, 3, 4], left: [23, 81], right: [59, 74], gaze: [1, 2] },
  terminal: { head: [1, 2, 1], left: [22, 87], right: [63, 85], gaze: [0, 1] },
  net: { head: [2, -1, 4], left: [20, 85], right: [62, 72], gaze: [2, -1] },
  work: { head: [0, 0, -1], left: [22, 88], right: [63, 81] },
  wait: { head: [0, -2, -3], left: [27, 80], right: [57, 82], gaze: [0, -1] },
  cheer: { head: [0, -3, -4], left: [14, 56], right: [73, 53], expression: 'joy' },
  fail: { head: [1, 5, 5], left: [20, 91], right: [61, 88], expression: 'sad', gaze: [-1, 2] },
}

const speciesArt = {
  capybara: { garment: '#5e7f74', feet: '#785344', height: 0, shape: 'M22 62Q27 54 43 55Q63 55 65 73L66 92Q65 103 43 104Q19 104 19 91Z' },
  owl: { garment: '#8e7f9b', feet: '#755647', height: 2, shape: 'M19 63Q39 49 62 61Q76 77 63 98Q45 109 24 99Q14 88 19 63Z' },
  beaver: { garment: '#618376', feet: '#6b473b', height: 0, shape: 'M21 64Q31 53 47 54Q64 59 69 79Q75 104 46 105Q18 105 17 92Z' },
  fox: { garment: '#748c93', feet: '#8c4939', height: -1, shape: 'M23 61Q41 53 61 61Q67 70 64 90Q62 103 43 104Q21 103 21 90Z' },
  frog: { garment: '#a28965', feet: '#567b62', height: 3, shape: 'M17 73Q24 58 44 60Q66 60 72 77Q80 98 55 104Q25 109 16 94Z' },
  duck: { garment: '#768f9d', feet: '#c17b4e', height: -1, shape: 'M27 60Q47 55 61 64Q72 77 69 89Q64 106 40 104Q23 102 17 94Q13 85 27 60Z' },
}

const line = (d, width = 1.5, color = '#472e28', attrs) => stroke(d, color, width, attrs)

function eye(x, y, look, rx = 2.7, ry = 4.1) {
  const { expression, gaze = [0, 0] } = look
  if (expression === 'joy') return line('M' + (x - rx - 0.7) + ' ' + y + 'q' + (rx + 0.7) + ' -4 ' + (2 * rx + 1.4) + ' 0', 1.85, ink('deep'))
  const cx = x + gaze[0]
  const cy = y + gaze[1]
  return oval(cx, cy, rx, ry, ink('deep')) + dot(cx - rx * 0.3, cy - ry * 0.42, rx * 0.36, '#fff1d7')
    + (expression === 'sad' ? line('M' + (x - 3.8) + ' ' + (y - 5) + 'l5 -1.8', 1.35, ink('deep')) : '')
}

function mouth(x, y, { expression }, size = 1) {
  const path = expression === 'joy'
    ? curve('M-5-1Q0 1 5-1Q5 6 0 6Q-5 5-5-1Z', ink('deep')) + oval(0, 4.2, 2.6, 1.4, '#de9889')
    : expression === 'sad'
      ? line('M-4 1Q0-3 4 0', 1.65, ink('deep'))
      : line('M-3-1Q0.5 2.5 4-1', 1.6, ink('deep'))
  return group(path, { transform: 'translate(' + x + ' ' + y + ') scale(' + size + ')' })
}

function brow(x, y, width = 6) {
  return line('M' + x + ' ' + y + 'q3 -2.1 ' + width + ' -0.1', 1.2, '#fff2d2', { opacity: 0.48 })
}

function headCapybara(look) {
  return oval(27, 26, 8.2, 10.5, ink('body'), { transform: 'rotate(-21 27 26)' })
    + oval(49, 22, 6.7, 8.7, ink('body'), { transform: 'rotate(15 49 22)' })
    + oval(25.8, 24.4, 4.2, 6.1, '#b78670', { transform: 'rotate(-21 25.8 24.4)' })
    + curve('M19 37Q22 25 39 23Q55 22 62 32Q70 32 74 43L74 56Q73 68 57 72Q43 76 26 68Q12 62 14 48Z', ink('head'))
    + curve('M51 44Q58 41 70 44Q77 45 75 57Q74 70 61 70Q50 68 47 60Q45 49 51 44Z', ink('muzzle'))
    + curve('M61 46Q65 42 71 45Q75 47 72 50Q67 54 63 51Z', ink('deep'))
    + stroke('M63 46Q67 44 69 46', '#bea498', 1.12, { opacity: 0.74 })
    + oval(32, 55, 6.8, 3.7, '#cb8066', { opacity: 0.44 })
    + brow(34, 36) + eye(38, 43, look) + eye(57, 38, look, 2.35, 3.5)
    + mouth(63, 58, look)
}

function headOwl(look) {
  return curve('M14 42Q10 30 15 14Q24 19 31 26Q43 18 56 24Q63 14 73 13Q78 29 72 41Q81 61 65 72Q40 82 22 70Q10 62 14 42Z', ink('head'))
    + curve('M17 20L27 29L18 34Z', '#a28e91') + curve('M64 27L71 19L70 32Z', '#a28e91')
    + curve('M20 44C20 28 40 30 45 39C53 25 74 31 72 47C73 67 55 68 45 58C36 71 15 64 20 44Z', ink('muzzle'))
    + oval(33.3, 46.5, 9, 10.5, '#b79265')
    + oval(58.3, 44.5, 9.6, 11.3, '#c49d65')
    + oval(32.9, 45.6, 7.3, 9.1, '#e8c489')
    + oval(57.9, 43.5, 7.6, 9.4, '#efd09a')
    + eye(34, 47, look, 4.3, 5.6) + eye(59, 45, look, 4.1, 5.6)
    + curve('M39 54Q45 49 52 53L47 61Q45 63 43 61Z', ink('bill'))
    + line('M26 69q4 3 8 0m2 3q4 2 8-1m8 1q5 1 8-3', 1.3, '#9e8070', { opacity: 0.57 })
}

function headBeaver(look) {
  return dot(24, 31, 10.5, ink('body')) + dot(55, 24, 9.8, ink('body'))
    + dot(24, 30, 6.4, '#926f64') + dot(54, 23, 5.5, '#ad8872')
    + curve('M16 45Q17 30 31 27Q43 21 58 28Q70 34 71 47Q80 59 66 70Q55 78 37 74Q18 73 14 60Z', ink('head'))
    + oval(45.4, 58, 12.4, 10.3, ink('muzzle'))
    + oval(62.3, 56.7, 11.5, 10, ink('muzzle'))
    + curve('M47 48Q52 44 59 47Q65 48 63 51Q58 58 52 54Q48 53 47 48Z', ink('deep'))
    + stroke('M52 48L57 47.5', '#af8b79', 1.1)
    + brow(27, 39) + eye(32, 46, look) + eye(56, 39, look, 2.5, 3.6)
    + mouth(55, 62, look, 1.2)
    + box(49, 62.5, 5.5, 7.5, 1.8, '#fff3d5') + box(55.5, 62, 5.3, 7.5, 1.7, '#f4dcb9')
    + dot(41, 56.5, 1, '#a17f62') + dot(44.3, 59.2, 0.8, '#a17f62')
}

function headFox(look) {
  return curve('M16 38L10 11Q10 6 14 8Q26 13 35 26Q47 21 55 24Q65 10 77 6Q81 5 79 12L75 41Q79 49 77 58Q75 70 60 72Q40 78 23 70Q8 64 11 50Z', ink('head'))
    + curve('M16 16Q26 22 28 32L20 35Z', '#944b4b')
    + curve('M61 29Q67 18 75 13L72 35Z', '#9b514a')
    + curve('M13 56Q21 50 29 48Q38 47 49 62Q61 53 75 48Q81 52 77 63Q73 74 55 76Q37 79 24 71Q15 66 13 56Z', ink('muzzle'))
    + curve('M49 60Q60 54 66 52Q73 50 73 56Q71 63 60 65Q53 66 49 60Z', '#fff0d1')
    + oval(64, 55, 5.2, 3.1, ink('deep'), { transform: 'rotate(-14 64 55)' })
    + brow(27, 35) + eye(33, 43, look, 2.65, 3.4) + eye(58, 38, look, 2.45, 3.35)
    + mouth(59, 65, look, 0.9)
}

function headFrog(look) {
  return curve('M11 54Q9 44 18 37Q16 25 26 20Q36 14 45 24Q52 16 61 18Q76 20 75 36Q83 44 79 57Q75 71 52 73Q25 74 16 64Z', ink('head'))
    + oval(30, 33, 11.2, 11, '#c3d5a1') + oval(62, 31, 10.8, 10.8, '#d4dfad')
    + oval(31, 33, 7.7, 7.7, '#f3e9bf') + oval(62.4, 31.3, 7.4, 7.6, '#f8efc4')
    + eye(33, 34, look, 3.7, 4.8) + eye(64, 31, look, 3.6, 4.9)
    + oval(53, 55.8, 20.6, 10.1, '#bccc9c', { opacity: 0.70 })
    + oval(24, 53, 5.5, 3.2, '#d49b80', { opacity: 0.58 })
    + oval(73, 50, 4.1, 2.4, '#dfab8b', { opacity: 0.64 })
    + dot(52, 46, 1.18, '#5b8462') + dot(59, 45, 0.95, '#5b8462')
    + mouth(55, 56, look, 1.35)
}

function headDuck(look) {
  return curve('M17 47Q16 27 31 21Q37 17 43 18Q36 13 39 11Q45 11 48 18Q55 12 58 16Q56 20 54 23Q68 27 71 40Q75 61 60 69Q44 76 29 69Q18 63 17 47Z', ink('head'))
    + oval(42, 55, 21, 14, ink('muzzle'), { opacity: 0.58 })
    + curve('M57 49Q65 44 73 46Q81 47 83 52Q84 58 74 61Q62 64 55 58Q50 53 57 49Z', ink('bill'))
    + line('M58 56Q71 57 81 53', 1.3, '#a55b42', { opacity: 0.78 })
    + stroke('M63 49Q68 46 72 48', '#ffd89a', 1.45)
    + dot(70, 50.8, 0.9, '#9c5e41')
    + oval(34.5, 52.8, 6.5, 3.6, '#df9c70', { opacity: 0.56 })
    + brow(38, 33) + eye(44, 41.8, look, 2.8, 4.2) + eye(63, 39.8, look, 2.1, 3.35)
    + (look.expression === 'joy' ? curve('M56 56Q62 59 70 57Q66 63 61 63Z', '#ac6851') : '')
}

const heads = {
  capybara: headCapybara, owl: headOwl, beaver: headBeaver, fox: headFox, frog: headFrog, duck: headDuck,
}

function tail(species) {
  if (species === 'beaver') {
    return curve('M21 88Q9 76 4 84Q-1 92 11 103Q17 109 29 100Z', '#8d624d')
      + stroke('M6 88l15 11M5 94l8 7M11 84l13 12M8 97l8-10m-2 15l6-10', '#b28468', 1, { opacity: 0.79 })
  }
  if (species === 'fox') {
    return curve('M28 100Q16 110 5 98Q-3 91 5 83Q11 80 18 86Q17 94 28 93Z', ink('body'))
      + curve('M10 103Q0 99 1 91Q2 84 8 83Q7 93 15 95L13 98L17 101Z', ink('muzzle'))
  }
  if (species === 'duck') return curve('M26 99Q12 100 7 85Q17 90 25 81Z', ink('head'))
  if (species === 'owl') return curve('M27 92Q16 94 14 105Q22 108 35 103Z', ink('body'))
  return ''
}

function feet(species, color) {
  if (species === 'duck' || species === 'frog') {
    return curve('M25 99Q32 96 37 101Q47 103 44 107Q29 112 22 107Q19 104 25 99Z', color)
      + curve('M52 99Q61 97 65 102Q74 105 70 108Q55 111 49 108Q45 105 52 99Z', color)
      + stroke('M27 104L32 107M55 105L60 107', '#f8d4a1', 1, { opacity: 0.68 })
  }
  return oval(30, 102.5, 11.5, 6.7, color)
    + oval(55.5, 103, 11.9, 6.5, color)
    + stroke('M26 104L28 106M33 104L35 106M53 105L55 107M58 104L61 106', '#eed0b1', 0.9, { opacity: 0.56 })
}

function outfit(species, color) {
  if (species === 'beaver') {
    return curve('M28 69L34 68L39 77Q48 79 55 76L59 68L64 73Q60 79 64 92Q57 101 42 100Q28 98 28 94Q32 83 28 69Z', color)
      + box(42, 84, 13, 8, 2.5, '#437065', { stroke: '#92a58b', 'stroke-width': 0.85 })
  }
  if (species === 'owl') return curve('M24 68Q45 76 66 65L64 75Q49 81 28 74Z', color)
    + curve('M48 75L61 73L58 91L49 86Z', '#7d6d89')
    + dot(55, 79, 2.25, '#e8cb9a')
  if (species === 'duck') return curve('M29 64Q45 72 59 67L63 79Q48 89 30 76Z', color)
    + stroke('M34 74Q46 80 56 74', '#b1c5bc', 1.5) + dot(49, 79, 2.15, '#e3bc88')
  if (species === 'frog') return curve('M24 73Q45 80 68 70L67 77Q47 84 25 78Z', color)
    + box(45, 77, 9, 11, 2, '#f2d9ac', { transform: 'rotate(-8 45 77)' })
    + oval(48.8, 84.1, 2.4, 1.8, '#79947e')
  if (species === 'fox') return curve('M23 67Q42 76 65 65L65 74Q45 83 25 75Z', color)
    + curve('M41 75L47 80L41 92L37 82Z', '#4d6e79') + dot(43, 77, 2.1, '#dac7a1')
  return curve('M22 69L34 66L43 74L52 69Q61 69 66 73L63 80Q48 86 29 79Z', color)
    + line('M33 70L41 77L49 72', 1.45, '#a7b4a0')
    + box(48, 78, 10, 8.5, 1.9, '#eee0b7', { transform: 'rotate(-6 48 78)' })
}

function paw(fromX, fromY, x, y) {
  const path = 'M' + fromX + ' ' + fromY + 'Q' + x + ' ' + (y + 7) + ' ' + x + ' ' + y
  return stroke(path, ink('body'), 9.8)
    + oval(x, y, 6.3, 5.2, ink('paw'))
    + stroke('M' + (x - 2.9) + ' ' + (y - 2.15) + 'q2 -1.45 3.8 -0.65', '#ffebcb', 0.85, { opacity: 0.49 })
}

function actionProp(action) {
  switch (action) {
    case 'think':
      return oval(69.5, 9.4, 10, 6.5, '#fff1d6', { stroke: '#9e846f', 'stroke-width': 0.9 })
        + dot(60.5, 17.4, 2.2, '#e7d0ad') + dot(55.3, 21, 1.4, '#e7d0ad')
        + [65.1, 69.5, 74].map(x => dot(x, 9.7, 1.03, '#806a5a')).join('')
    case 'read':
      return curve('M17 68Q31 65 44 73Q57 66 68 65L68 84Q54 83 44 91Q33 84 19 86Z', '#547d76')
        + curve('M20 67Q33 64 44 72Q57 65 66 66L65 81Q52 81 44 87Q34 81 21 82Z', '#f9e9bf')
        + line('M44 73L44 86M24 72Q33 71 39 76M25 77Q33 76 38 80M49 75Q56 71 62 71M49 79Q56 76 60 76',
          1.12, '#c09e78')
    case 'write':
      return group(box(24, 68, 34, 20, 3, '#9b7155') + box(27, 66, 29, 19, 2.5, '#f9e6be')
        + line('M31 72H49m-18 3h16m-16 3h11', 1.05, '#b6936d')
        + line('M22 70v14m-3-12h7m-7 4h7m-7 4h7', 1.25, '#859685')
        + stroke('M49 81L64 67', '#4a796f', 3.8) + line('M48 82l3-5', 1.8, '#a77f58'),
      { transform: 'rotate(-5 43 77)' })
    case 'terminal':
      return curve('M20 82L65 82L74 87Q75 91 69 92L20 92Q13 91 13 88Z', '#aaada0')
        + curve('M23 64H62Q66 64 66 68L69 85H18L20 68Q20 64 23 64Z', '#324d51')
        + curve('M24 67H61L63 82H23Z', '#537674')
        + line('M28 72l4 3-4 3m8 1h8', 1.75, '#d3e4b0') + line('M34 88h17', 1.2, '#576e68')
    case 'net':
      return group(stroke('M57 78L62 63', '#3b665e', 6.1)
        + dot(67.1, 54.8, 11.6, '#628d82', { stroke: '#305950', 'stroke-width': 1.75 })
        + dot(67.1, 54.8, 8.2, '#e2efd4', { 'fill-opacity': 0.93 })
        + stroke('M61.5 54Q63 50 67.4 50', '#fff7e0', 1.8)
        + line('M74 36v7m-3.6-3.5h7.3', 1.5, '#efd29e'))
    case 'work':
      return group(curve('M26 69H39L44 73H60Q64 73 64 77V87Q64 90 61 90H24Q22 90 22 87V73Q22 69 26 69Z', '#537e79')
        + curve('M24 75H61Q64 75 63 79L61 89H24Q22 89 22 86Z', '#8fa99a')
        + box(36, 78, 14, 7, 1.7, '#f4e2b5') + line('M39 82h7', 1.1, '#aa8760'),
      { transform: 'rotate(7 43 79)' })
    case 'wait':
      return dot(73, 16, 11.7, '#fff1d7') + dot(73, 16, 9.85, '#c86e3b')
        + stroke('M73 10.7v5.9', '#fff6df', 2.35) + dot(73, 20.05, 1.25, '#fff6df')
    case 'cheer':
      return curve('M15 13L17 20L23 22L17 24L15 30L13 24L7 22L13 20Z', '#e3af65')
        + curve('M73 20L75 25L81 26L76 29L75 35L72 30L67 29L72 26Z', '#b8cc96')
        + stroke('M8 41l-4-4m73 7l4-4', '#edbd7f', 2.35)
        + dot(32, 7, 2.2, '#cb9787') + dot(63, 11, 1.8, '#9bb9ac')
    case 'fail':
      return group(box(27, 73, 23, 17, 2.6, '#d3b89e') + curve('M29 71h16l4 4v12H29Z', '#eee1c9')
        + line('M33 77h10m-10 4h8', 1.1, '#ba9e87')
        + stroke('M57 76l5 5m0-5l-5 5', '#a85c54', 2.15),
      { transform: 'rotate(10 43 81)' })
    default:
      throw new Error('unknown pose: ' + action)
  }
}

export function drawActor(species, tone, action) {
  const parts = speciesArt[species]
  const pose = poses[action]
  if (!parts || !pose) throw new Error('missing actor drawing: ' + species + ' / ' + action)
  const { height, shape, garment } = parts
  const [dx, dy, angle] = pose.head
  const object = actionProp(action)
  const portrait = heads[species](pose)
  const sculpt = (id, highlight, middle, shade, focus) => gradient('radialGradient', id, {
    cx: '48%', cy: '38%', fx: focus, fy: '24%', r: '72%',
  }, [['0%', highlight], ['57%', middle], ['100%', shade]])
  const definitions = [
    sculpt('head', tone.furLight, tone.fur, tone.furDark, '31%'),
    sculpt('body', tone.furLight, tone.fur, tone.furDark, '30%'),
    sculpt('paw', tone.furLight, tone.fur, tone.furDark, '20%'),
    sculpt('muzzle', '#fff2d6', tone.belly, '#c89473', '30%'),
    sculpt('bill', '#f9cd7c', '#df9f59', '#b77145', '25%'),
    gradient('radialGradient', 'floor-shadow', {}, [['0%', '#52382b', 0.40], ['100%', '#52382b', 0]]),
    gradient('linearGradient', 'deep', {}, [['0%', tone.ink], ['100%', '#41322f']]),
  ].join('')
  return svg(ACTOR_WIDTH, ACTOR_HEIGHT, definitions,
    group(
      oval(44, 105.4, 39, 4.3, ink('floor-shadow'))
      + tail(species)
      + feet(species, parts.feet)
      + curve(shape, ink('body'))
      + oval(44, 86, 16, 13.5, ink('muzzle'), { opacity: species === 'beaver' ? 0.67 : 0.86 })
      + outfit(species, garment)
      + group(portrait, { transform: 'translate(' + dx + ' ' + (dy + height) + ') rotate(' + angle + ' 44 63)' })
      + paw(25, 76, ...pose.left)
      + paw(61, 75, ...pose.right)
      + object,
      { id: species + '-' + action },
    ),
  )
}

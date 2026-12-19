import { curve, dot, gradient, group, ink, oval, stroke, svg } from './svg.mjs'

export const ACTOR_WIDTH = 86
export const ACTOR_HEIGHT = 110

/**
 * 腾讯 Marvis 吉祥物：黑色小马、白条纹鬃毛、红围脖。
 * 画成背身坐姿，头朝左；运行时按座位或候场位镜像成朝右。
 * 整体按 FIGURE_SCALE 缩小，头顶留在显示器屏幕下沿之下。
 */
const BLACK = '#141414'
const SCARF = '#e60012'
const SCARF_DARK = '#b3000e'
const RIM = { stroke: '#fff4e2', 'stroke-width': 1.5, opacity: 0.5 }
const FIGURE_SCALE = 0.75
export const FIGURE_PIVOT_Y = 108
/** 头顶在画布中的 y 坐标；舞台模型用它核对显示器屏幕不会压到头。 */
export const HEAD_TOP_Y = FIGURE_PIVOT_Y - (FIGURE_PIVOT_Y - 1) * FIGURE_SCALE

const poses = {
  think: { head: -6, left: [10, 70], right: [76, 70] },
  read: { head: 5, left: [9, 72], right: [77, 72] },
  write: { head: 4, left: [9, 72], right: [77, 72] },
  terminal: { head: 2, left: [9, 72], right: [77, 72] },
  net: { head: -3, left: [10, 70], right: [76, 70] },
  work: { head: 0, left: [9, 72], right: [77, 72] },
  wait: { head: -8, left: [10, 68], right: [76, 68] },
  cheer: { head: -10, left: [9, 30], right: [77, 30] },
  fail: { head: 10, left: [12, 78], right: [74, 78] },
}

const HEAD = 'M13 39Q8 31 15 25Q23 17 31 12L35 1L42 12Q56 13 61 25Q65 35 62 45L30 46Q19 46 13 39Z'
const TORSO = 'M15 62Q20 49 43 49Q66 49 71 62L73 96Q43 104 13 96Z'
const LEG_LEFT = 'M23 93L23 103Q23 108 28 108L34 108Q39 108 39 103L39 95Z'
const LEG_RIGHT = 'M47 95L47 103Q47 108 52 108L58 108Q63 108 63 103L63 93Z'

function head() {
  return curve(HEAD, BLACK, RIM)
    + [[41, 11.5], [46.5, 15], [51.5, 19.5], [55.5, 25], [58, 31.5], [59.5, 38]]
      .map(([x, y]) => stroke('M' + x + ' ' + y + 'l4.5 3.6', '#ffffff', 1.7)).join('')
    + oval(30, 25, 4.4, 5.6, '#ffffff')
    + dot(29.2, 25.8, 2.2, BLACK)
    + dot(15, 35, 1.1, '#6b6b6b')
}

function scarf() {
  return curve('M24 43Q43 50 63 42L64 53Q43 61 23 53Z', SCARF)
    + curve('M40 52L48 52L49 66L39 66Z', SCARF_DARK)
}

function arm(fromX, fromY, x, y) {
  const path = 'M' + fromX + ' ' + fromY + 'Q' + x + ' ' + (y + 6) + ' ' + x + ' ' + y
  return stroke(path, '#fff4e2', 12, { opacity: 0.5 })
    + stroke(path, BLACK, 9.5)
    + dot(x, y, 6.8, '#fff4e2', { opacity: 0.5 })
    + dot(x, y, 5.6, BLACK)
}

export function drawActor(species, tone, action) {
  const pose = poses[action]
  if (species !== 'marvis' || !pose) throw new Error('missing actor drawing: ' + species + ' / ' + action)
  const definitions = gradient('radialGradient', 'floor-shadow', {}, [['0%', '#52382b', 0.40], ['100%', '#52382b', 0]])
  const figure = curve(LEG_LEFT, BLACK, RIM) + curve(LEG_RIGHT, BLACK, RIM)
    + curve(TORSO, BLACK, RIM)
    + arm(20, 58, ...pose.left) + arm(66, 58, ...pose.right)
    + group(head(), { transform: 'rotate(' + pose.head + ' 43 44)' })
    + scarf()
  return svg(ACTOR_WIDTH, ACTOR_HEIGHT, definitions,
    group(
      oval(44, 105.4, 39, 4.3, ink('floor-shadow'))
      + group(figure, {
        transform: 'translate(43 ' + FIGURE_PIVOT_Y + ') scale(' + FIGURE_SCALE + ') translate(-43 ' + (-FIGURE_PIVOT_Y) + ')',
      }),
      { id: species + '-' + action },
    ),
  )
}

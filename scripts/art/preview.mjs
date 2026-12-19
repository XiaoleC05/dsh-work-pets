import { STAGE_SPRITE, actorAnchor, actorDepth, deskDepth } from '../../src/client/stage-model.js'
import { projectPoint } from '../../src/shared/iso.js'
import { ACTOR_WIDTH, ACTOR_HEIGHT } from './actors.mjs'
import { box, gradient, group, ink, px, svg, tag } from './svg.mjs'

function artwork(drawing, prefix) {
  return drawing.slice(drawing.indexOf('>') + 1, drawing.lastIndexOf('</svg>'))
    .replace(/\bid="([^"]+)"/g, (_match, id) => 'id="' + prefix + id + '"')
    .replace(/url\(#([^)]+)\)/g, (_match, id) => 'url(#' + prefix + id + ')')
}

export function drawPreview(manifest, art) {
  const scene = manifest.stage.art
  const layers = []
  const scale = Math.min(STAGE_SPRITE.width / ACTOR_WIDTH, STAGE_SPRITE.height / ACTOR_HEIGHT)
  const paintActor = (species, action, prefix, point, depth) => {
    const image = art.get(manifest.actors[species].art.clips[action])
    layers.push({ depth, image: group(artwork(image, prefix), {
      transform: 'translate(' + px(point.x) + ' ' + px(point.y) + ') scale(' + scale + ')'
        + ' translate(' + (-ACTOR_WIDTH / 2) + ' ' + (-ACTOR_HEIGHT) + ')',
    }) })
  }
  const actions = ['terminal', 'read', 'wait', 'write', 'net', 'work']
  manifest.seats.forEach((seat, i) => {
    layers.push({ depth: deskDepth(seat), image: artwork(art.get(scene.desks[seat.id]), 'desk-' + i + '-') })
    paintActor(seat.species, actions[i], 'seated-' + i + '-', actorAnchor(seat, manifest.stage.projection), actorDepth(seat))
  })
  manifest.navigation.nodes.filter(node => node.kind === 'standby').forEach((node, i) => {
    paintActor(['frog', 'owl', 'duck'][i], ['think', 'read', 'work'][i], 'waiting-' + i + '-',
      projectPoint({ ...node, z: 0 }, manifest.stage.projection), node.x + node.y + 0.02)
  })
  const stage = artwork(art.get(scene.backdrop), 'room-')
    + layers.sort((a, b) => a.depth - b.depth).map(layer => layer.image).join('')
    + artwork(art.get(scene.foreground), 'foreground-')
  const cast = ['think', 'read', 'terminal', 'net', 'wait', 'cheer']
  const details = Object.keys(manifest.actors).map((species, i) => {
    const path = manifest.actors[species].art.clips[cast[i]]
    const x = 463 + (i % 2) * 75
    const y = 32 + Math.floor(i / 2) * 79
    return box(x, y, 69, 75, 12, '#fbefd9', { 'fill-opacity': 0.65 })
      + group(artwork(art.get(path), 'cast-' + i + '-'), {
        transform: 'translate(' + (x + 6) + ' ' + (y + 1) + ') scale(.65)',
      })
  }).join('')
  return svg(640, 300,
    gradient('linearGradient', 'preview-ground', { x2: '100%', y2: '100%' }, [['0%', '#f7ead4'], ['100%', '#d8bfa8']])
    + tag('clipPath', { id: 'preview-room' }, box(25, 28, 425, 244, 16, '#fff')),
    box(0, 0, 640, 300, 18, ink('preview-ground'))
    + box(23, 26, 429, 248, 17, '#b6987d', { 'fill-opacity': 0.48 })
    + group(group(stage, { transform: 'translate(25 26) scale(.443)' }), { 'clip-path': ink('preview-room') })
    + details,
  )
}

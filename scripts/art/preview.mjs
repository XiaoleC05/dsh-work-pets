import { STAGE_SPRITE, actorAnchor, actorDepth, chairPlacement, deskDepth } from '../../src/client/stage-model.js'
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
    const projection = manifest.stage.projection
    if (scene.chair) {
      const chair = chairPlacement(seat, projection)
      layers.push({
        depth: chair.depth,
        image: group(artwork(art.get(scene.chair), 'chair-' + i + '-'), {
          transform: 'translate(' + px(chair.left) + ' ' + px(chair.top) + ')',
        }),
      })
    }
    layers.push({ depth: deskDepth(seat, projection), image: artwork(art.get(scene.desks[seat.id]), 'desk-' + i + '-') })
    paintActor(seat.species, actions[i], 'seated-' + i + '-', actorAnchor(seat, projection), actorDepth(seat, projection))
  })
  const onlySpecies = Object.keys(manifest.actors)[0]
  manifest.navigation.nodes.filter(node => node.kind === 'standby').forEach((node, i) => {
    const point = projectPoint(node, manifest.stage.projection)
    paintActor(onlySpecies, ['think', 'read', 'work'][i], 'waiting-' + i + '-', point, point.depth + 0.02)
  })
  const stage = artwork(art.get(scene.backdrop), 'room-')
    + layers.sort((a, b) => a.depth - b.depth).map(layer => layer.image).join('')
    + artwork(art.get(scene.foreground), 'foreground-')
  const cast = ['think', 'read', 'terminal', 'net', 'wait', 'cheer']
  const detailStart = 425
  const details = cast.map((action, i) => {
    const species = onlySpecies
    const path = manifest.actors[species].art.clips[action]
    const x = detailStart + (i % 2) * 88
    const y = 32 + Math.floor(i / 2) * 79
    return box(x, y, 81, 75, 8, '#414641', { stroke: '#756c5c', 'stroke-width': 0.75 })
      + group(artwork(art.get(path), 'cast-' + i + '-'), {
        transform: 'translate(' + (x + 13) + ' ' + (y + 1) + ') scale(.65)',
      })
  }).join('')
  const stageScale = Math.min(389 / manifest.stage.width, 264 / manifest.stage.height)
  const stageWidth = manifest.stage.width * stageScale
  const stageHeight = manifest.stage.height * stageScale
  const stageX = 28 + (364 - stageWidth) / 2
  const stageY = (300 - stageHeight) / 2
  return svg(640, 300,
    gradient('linearGradient', 'preview-ground', { x2: '100%', y2: '100%' }, [['0%', '#333835'], ['100%', '#1a2020']])
    + tag('clipPath', { id: 'preview-room' }, box(stageX, stageY, stageWidth, stageHeight, 9, '#fff')),
    box(0, 0, 640, 300, 14, ink('preview-ground'))
    + box(stageX - 1, stageY - 1, stageWidth + 2, stageHeight + 2, 10, '#7e735e', { 'fill-opacity': 0.65 })
    + group(group(stage, { transform: 'translate(' + px(stageX) + ' ' + px(stageY) + ') scale(' + stageScale + ')' }),
      { 'clip-path': ink('preview-room') })
    + details,
  )
}

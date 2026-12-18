import { projectPoint } from '../shared/iso.js'

/** 占位角色在逻辑舞台坐标里的基准尺寸；正式帧图按同一锚点等比替换。 */
export const ACTOR_FOOTPRINT = Object.freeze({ width: 88, height: 112 })

/** 角色绘制深度：同一工位里桌子在角色前面约 0.68 格。 */
export function actorDepth(seat) {
  return seat.cell.x + seat.cell.y + 0.02
}

export function deskDepth(seat) {
  const { desk } = seat
  return desk.x + desk.width / 2 + desk.y + desk.depth / 2
}

export function actorAnchor(seat, projection) {
  return projectPoint({ x: seat.cell.x, y: seat.cell.y, z: 0 }, projection)
}

/** 入座/离场用屏幕空间位移，不做像素网格取整。 */
export function travelPlan(seat, manifest) {
  const projection = manifest.stage.projection
  const anchor = actorAnchor(seat, projection)
  const door = projectPoint({ x: manifest.entrance.x, y: manifest.entrance.y, z: 0 }, projection)
  const dx = door.x - anchor.x
  const dy = door.y - anchor.y
  const distance = Math.hypot(dx, dy)
  return {
    dx,
    dy,
    distance,
    duration: Math.round(Math.max(620, Math.min(1050, distance * 2))),
  }
}

/** 连续缩放：贴合容器宽度，最大 1 倍，避免整数倍像素台阶。 */
export function fitStageScale(availableWidth, stageWidth) {
  if (!Number.isFinite(availableWidth) || availableWidth <= 0 || !Number.isFinite(stageWidth) || stageWidth <= 0) return 1
  return Math.min(1, Math.max(0.2, availableWidth / stageWidth))
}

export function actorArtPath(manifest, species, action) {
  const clip = manifest.actors?.[species]?.art?.clips?.[action]
  return typeof clip === 'string' && clip !== '' ? clip : null
}

/**
 * 画家算法：静态桌子与活动角色统一按世界深度升序排列。
 * 有整幅背景美术时，桌面已经画进背景，不再生成占位桌子。
 */
export function buildStageObjects(manifest, seatMap, items) {
  const hasBackdrop = typeof manifest.stage.art?.backdrop === 'string' && manifest.stage.art.backdrop !== ''
  const objects = []
  let order = 0
  for (const seat of manifest.seats) {
    if (!hasBackdrop) {
      objects.push({ kind: 'desk', key: 'desk:' + seat.id, seat, depth: deskDepth(seat), order: order++ })
    }
    const id = seatMap instanceof Map ? seatMap.get(seat.id) : seatMap?.[seat.id]
    const item = id ? items.get(id) : null
    if (item) {
      objects.push({
        kind: 'actor', key: 'actor:' + item.agent.id, seat, item,
        depth: actorDepth(seat), order: order++,
      })
    }
  }
  objects.sort((a, b) => a.depth - b.depth || a.order - b.order)
  return objects
}

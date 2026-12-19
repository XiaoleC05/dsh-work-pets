/**
 * 2.5D 投影。世界坐标以格为单位，x/y 在地面，z 向上。
 * 返回逻辑屏幕坐标（未乘响应式缩放）；depth 越大越靠近镜头。
 */
export function projectPoint(point, projection) {
  const p = projection ?? {}
  const x = Number.isFinite(point?.x) ? point.x : 0
  const y = Number.isFinite(point?.y) ? point.y : 0
  const z = Number.isFinite(point?.z) ? point.z : 0
  const tileWidth = Number.isFinite(p.tileWidth) ? p.tileWidth : 0
  const tileHeight = Number.isFinite(p.tileHeight) ? p.tileHeight : 0
  const originX = Number.isFinite(p.originX) ? p.originX : 0
  const originY = Number.isFinite(p.originY) ? p.originY : 0
  const elevation = Number.isFinite(p.elevation) ? p.elevation : 0
  if (p.mode === 'front') return {
    x: originX + x * tileWidth, y: originY + y * tileHeight - z * elevation, depth: y,
  }
  return {
    x: originX + (x - y) * (tileWidth / 2),
    y: originY + (x + y) * (tileHeight / 2) - z * elevation,
    depth: x + y,
  }
}

export function groundDepthFromY(y, projection) {
  const rowHeight = projection.mode === 'front' ? projection.tileHeight : projection.tileHeight / 2
  return (y - projection.originY) / rowHeight
}

/**
 * 地面矩形四角，顺序为后、右、前、左（x/y 增大方向）。
 * @param {{x:number,y:number,width:number,depth:number}} rect
 */
export function projectRect(rect, projection, z = 0) {
  const { x, y, width, depth } = rect
  return [
    projectPoint({ x, y, z }, projection),
    projectPoint({ x: x + width, y, z }, projection),
    projectPoint({ x: x + width, y: y + depth, z }, projection),
    projectPoint({ x, y: y + depth, z }, projection),
  ]
}

/** SVG polygon 的 points 字符串，保留亚像素以支持连续位移。 */
export function polygonPoints(points, digits = 1) {
  return points.map(point => point.x.toFixed(digits) + ',' + point.y.toFixed(digits)).join(' ')
}

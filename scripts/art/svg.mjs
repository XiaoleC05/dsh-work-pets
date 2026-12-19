export const px = value => String(Math.round(value * 100) / 100)
export const ink = id => 'url(#' + id + ')'

const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')

export function tag(name, attrs, children) {
  const fields = Object.entries(attrs).map(([key, value]) =>
    ' ' + key + '="' + escape(typeof value === 'number' ? px(value) : value) + '"',
  ).join('')
  return '<' + name + fields + (children === undefined ? '/>' : '>' + children + '</' + name + '>')
}

export const group = (children, attrs = {}) => tag('g', attrs, children)
export const curve = (d, fill, attrs = {}) => tag('path', { d, fill, ...attrs })
export const oval = (cx, cy, rx, ry, fill, attrs = {}) => tag('ellipse', { cx, cy, rx, ry, fill, ...attrs })
export const dot = (cx, cy, r, fill, attrs = {}) => tag('circle', { cx, cy, r, fill, ...attrs })
export const box = (x, y, width, height, rx, fill, attrs = {}) =>
  tag('rect', { x, y, width, height, rx, fill, ...attrs })
export const stroke = (d, color, width, attrs = {}) =>
  curve(d, 'none', { stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...attrs })

export function gradient(name, id, attrs, colors) {
  return tag(name, { id, ...attrs }, colors.map(([offset, color, opacity]) =>
    tag('stop', { offset, 'stop-color': color, ...(opacity === undefined ? {} : { 'stop-opacity': opacity }) }),
  ).join(''))
}

export function svg(width, height, definitions, children) {
  return tag('svg', { xmlns: 'http://www.w3.org/2000/svg', width, height, viewBox: '0 0 ' + width + ' ' + height },
    '\n' + tag('defs', {}, definitions) + '\n' + children + '\n') + '\n'
}

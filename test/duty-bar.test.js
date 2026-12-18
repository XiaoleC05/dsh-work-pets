import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDutyBar, DUTY_BAR_CSS } from '../src/client/duty-bar.js'

const React = {
  createElement(type, props, ...children) {
    return {
      type, props: props ?? {},
      children: children.flat(Infinity).filter(child => child !== null && child !== undefined && child !== false),
    }
  },
}
const DutyBar = createDutyBar(React)
const t = (key, vars) => vars ? key + ':' + JSON.stringify(vars) : key

function findAll(node, predicate, out = []) {
  if (!node || typeof node !== 'object') return out
  if (predicate(node)) out.push(node)
  for (const child of node.children ?? []) findAll(child, predicate, out)
  return out
}

function textOf(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (!node || typeof node !== 'object') return ''
  return (node.children ?? []).map(textOf).join('')
}

function hasClass(node, name) {
  return String(node.props?.className ?? '').split(/\s+/).includes(name)
}

test('DUTY_BAR_CSS uses only existing theme tokens and no hard-coded palette', () => {
  assert.match(DUTY_BAR_CSS, /\.wp-duty-bar\{/)
  for (const token of [
    '--dsw-alias-border-l2', '--dsw-alias-bg-layer-1', '--dsw-alias-label-primary',
    '--dsw-alias-label-secondary', '--dsw-alias-state-warn-primary',
    '--dsw-alias-state-business-primary', '--dsw-alias-state-success-primary',
    '--dsw-alias-state-error-primary',
  ]) assert.ok(DUTY_BAR_CSS.includes(token), token)
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(DUTY_BAR_CSS), false, 'no hex colours')
  assert.equal(/image-rendering|imageRendering|pixelated/i.test(DUTY_BAR_CSS), false)
  assert.match(DUTY_BAR_CSS, /flex-wrap:wrap/)
  assert.match(DUTY_BAR_CSS, /tabular-nums/)
})

test('renders a labelled overview with three dt/dd counters from the summary', () => {
  const tree = DutyBar({
    summary: { waiting: 2, working: 3, recent: 1, active: 5, allIdle: false },
    loading: false, error: false, t,
  })
  assert.equal(tree.type, 'section')
  assert.equal(tree.props.className, 'wp-duty-bar')
  assert.equal(tree.props['aria-label'], 'dutyTitle')
  assert.equal(tree.props['data-state'], 'normal')

  const dts = findAll(tree, node => node.type === 'dt')
  const dds = findAll(tree, node => node.type === 'dd')
  assert.deepEqual(dts.map(textOf), ['dutyWaiting', 'dutyWorking', 'dutyRecent'])
  assert.deepEqual(dds.map(textOf), ['2', '3', '1'])
  const stats = findAll(tree, node => node.type === 'div' && hasClass(node, 'wp-duty-stat'))
  assert.deepEqual(stats.map(node => node.props['data-kind']), ['waiting', 'working', 'recent'])
  assert.deepEqual(stats.map(node => node.type), ['div', 'div', 'div'])
  for (const dot of findAll(tree, node => hasClass(node, 'wp-duty-dot'))) {
    assert.equal(dot.props['aria-hidden'], 'true')
  }
})

test('the overview adds no focusable or interactive controls', () => {
  const tree = DutyBar({
    summary: { waiting: 1, working: 2, recent: 0, active: 3, allIdle: false },
    loading: false, error: false, t,
  })
  for (const tag of ['a', 'button', 'input', 'select', 'textarea', 'summary']) {
    assert.equal(findAll(tree, node => node.type === tag).length, 0, tag)
  }
  for (const node of findAll(tree, node => node.props && typeof node.props === 'object')) {
    assert.ok(!(typeof node.props.tabIndex === 'number' && node.props.tabIndex >= 0), 'no positive tab stop')
    for (const key of ['onClick', 'onKeyDown', 'onKeyUp', 'onFocus', 'onMouseDown']) {
      assert.equal(typeof node.props[key], 'undefined', key)
    }
    assert.notEqual(node.props.role, 'button')
  }
})

test('the polite live region announces only working and waiting counts', () => {
  const tree = DutyBar({
    summary: { waiting: 2, working: 3, recent: 1, active: 5, allIdle: false },
    loading: false, error: false, t,
  })
  const lives = findAll(tree, node => hasClass(node, 'wp-duty-live'))
  assert.equal(lives.length, 1)
  const live = lives[0]
  assert.equal(live.type, 'span')
  assert.equal(live.props.role, 'status')
  assert.equal(live.props['aria-live'], 'off', 'a visible result notice owns the announcement')
  assert.equal(live.props['aria-atomic'], 'true')
  assert.equal(textOf(live), 'dutyLive:{"working":3,"waiting":2}')
  assert.equal(textOf(live).includes('recent'), false)
  assert.equal(textOf(live).includes('"recent"'), false)
  assert.equal(typeof live.props.style, 'object')
  assert.equal(live.props.style.position, 'absolute')
  // Normal state has no other live region or qualifier.
  assert.equal(findAll(tree, node => typeof node.props?.['aria-live'] === 'string').length, 1)
  assert.equal(findAll(tree, node => hasClass(node, 'wp-duty-qualifier')).length, 0)
  const quiet = DutyBar({ summary: { waiting: 2, working: 3, recent: 0 }, t })
  assert.equal(findAll(quiet, node => hasClass(node, 'wp-duty-live'))[0].props['aria-live'], 'polite')
})

test('loading shows a polite status qualifier, but error wins with role alert', () => {
  const loadingTree = DutyBar({
    summary: { waiting: 0, working: 1, recent: 0, active: 1, allIdle: false },
    loading: true, error: false, t,
  })
  assert.equal(loadingTree.props['data-state'], 'loading')
  const loadingQualifier = findAll(loadingTree, node => hasClass(node, 'wp-duty-qualifier'))
  assert.equal(loadingQualifier.length, 1)
  assert.equal(loadingQualifier[0].props.role, 'status')
  assert.equal(loadingQualifier[0].props['aria-live'], 'polite')
  assert.equal(loadingQualifier[0].props['data-kind'], 'loading')
  assert.equal(textOf(loadingQualifier[0]), 'preparing')
  assert.equal(findAll(loadingTree, node => node.props?.role === 'alert').length, 0)

  const errorTree = DutyBar({
    summary: { waiting: 0, working: 1, recent: 0, active: 1, allIdle: false },
    loading: true, error: true, t,
  })
  assert.equal(errorTree.props['data-state'], 'error')
  const errorQualifier = findAll(errorTree, node => hasClass(node, 'wp-duty-qualifier'))
  assert.equal(errorQualifier.length, 1)
  assert.equal(errorQualifier[0].props.role, 'alert')
  assert.equal(errorQualifier[0].props['aria-live'], undefined)
  assert.equal(errorQualifier[0].props['data-kind'], 'error')
  assert.equal(textOf(errorQualifier[0]), 'projectionError')
  assert.equal(textOf(errorTree).includes('preparing'), false)
  assert.equal(findAll(errorTree, node => node.props?.role === 'alert').length, 1)
  // The polite summary remains present in both states.
  assert.equal(findAll(errorTree, node => hasClass(node, 'wp-duty-live')).length, 1)
})

test('missing or invalid counts render as zeros without throwing', () => {
  const zero = DutyBar({ summary: {}, t })
  assert.deepEqual(findAll(zero, node => node.type === 'dd').map(textOf), ['0', '0', '0'])
  const weird = DutyBar({
    summary: { waiting: -2, working: Number.NaN, recent: '4', active: 99, allIdle: false }, t,
  })
  assert.deepEqual(findAll(weird, node => node.type === 'dd').map(textOf), ['0', '0', '0'])
  const fractional = DutyBar({ summary: { waiting: 1.9, working: 2.2, recent: 2.9 }, t })
  assert.deepEqual(findAll(fractional, node => node.type === 'dd').map(textOf), ['1', '2', '2'])
  const noProps = DutyBar()
  assert.equal(noProps.props['aria-label'], 'dutyTitle')
  assert.equal(textOf(findAll(noProps, node => hasClass(node, 'wp-duty-live'))[0]), 'dutyLive')
})

test('the live text follows the displayed counts and keeps numeric zeroes explicit', () => {
  const tree = DutyBar({ summary: { waiting: 0, working: 0, recent: 3 }, t })
  const live = findAll(tree, node => hasClass(node, 'wp-duty-live'))[0]
  assert.equal(textOf(live), 'dutyLive:{"working":0,"waiting":0}')
  const dds = findAll(tree, node => node.type === 'dd').map(textOf)
  assert.deepEqual(dds, ['0', '0', '3'])
})

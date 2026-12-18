import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createActivityFeed, ACTIVITY_FEED_CSS } from '../src/client/activity-feed.js'
import { formatClock } from '../src/client/activity-log.js'

/* ---------- lightweight hook-capable React for this component ---------- */

function createHookHarness(makeComponent, initialProps) {
  const doc = { activeElement: null, focusLog: [] }
  const state = {
    props: initialProps, hookIndex: 0, values: [], refs: [], effects: [],
    pending: [], rendering: false, queued: false, tree: null,
  }
  function setValue(index, next) {
    const value = typeof next === 'function' ? next(state.values[index]) : next
    if (Object.is(value, state.values[index])) return
    state.values[index] = value
    if (state.rendering) { state.queued = true; return }
    render()
  }
  const React = {
    createElement(type, props, ...children) {
      return {
        type, props: props ?? {},
        children: children.flat(Infinity).filter(child => child !== null && child !== undefined && child !== false),
      }
    },
    useState(initial) {
      const index = state.hookIndex++
      if (!(index in state.values)) state.values[index] = typeof initial === 'function' ? initial() : initial
      return [state.values[index], next => setValue(index, next)]
    },
    useRef(initial) {
      const index = state.hookIndex++
      if (!(index in state.refs)) state.refs[index] = { current: initial }
      return state.refs[index]
    },
    useEffect(fn, deps) {
      const index = state.hookIndex++
      const previous = state.effects[index]
      const changed = !previous || deps === undefined || !previous.deps
        || deps.length !== previous.deps.length || deps.some((dep, i) => !Object.is(dep, previous.deps[i]))
      if (changed) state.pending.push({ index, fn, deps: deps ? [...deps] : deps })
    },
  }

  function materialize(vnode, parent) {
    if (vnode === null || vnode === undefined || typeof vnode === 'boolean') return null
    if (typeof vnode === 'string' || typeof vnode === 'number') return String(vnode)
    if (Array.isArray(vnode)) return vnode.map(child => materialize(child, parent)).filter(child => child !== null)
    const node = {
      type: vnode.type, props: vnode.props ?? {}, children: [], parent: parent ?? null,
      tagName: String(vnode.type).toUpperCase(),
    }
    for (const child of vnode.children ?? []) {
      const made = materialize(child, node)
      if (Array.isArray(made)) node.children.push(...made)
      else if (made !== null) node.children.push(made)
    }
    node.focus = () => { doc.activeElement = node; doc.focusLog.push(node) }
    node.select = () => {}
    return node
  }

  function walk(node, fn) {
    if (!node || typeof node !== 'object') return
    fn(node)
    for (const child of node.children ?? []) if (typeof child === 'object' && child !== null) walk(child, fn)
  }
  function collectRefs(tree) {
    const out = []
    walk(tree, node => {
      const ref = node.props?.ref
      if (ref !== undefined && ref !== null) out.push({ ref, node })
    })
    return out
  }
  function treeContains(tree, target) {
    let found = false
    walk(tree, node => { if (node === target) found = true })
    return found
  }
  function findEquivalent(tree, oldNode) {
    const oldClass = String(oldNode.props?.className ?? '').split(/\s+/).find(name => name.startsWith('wp-activity-'))
    let found = null
    walk(tree, node => {
      if (found || !oldClass) return
      if (node.type === oldNode.type && String(node.props?.className ?? '').split(/\s+/).includes(oldClass)) found = node
    })
    return found
  }
  function performRender() {
    const oldTree = state.tree
    const oldActive = doc.activeElement
    state.hookIndex = 0
    state.pending = []
    state.rendering = true
    state.tree = materialize(Component(state.props), null)
    walk(state.tree, node => {
      const ref = node.props?.ref
      if (typeof ref === 'function') ref(node)
      else if (ref && typeof ref === 'object') ref.current = node
    })
    if (oldActive && oldTree && treeContains(oldTree, oldActive)) {
      doc.activeElement = findEquivalent(state.tree, oldActive)
    }
    const pending = state.pending
    state.pending = []
    for (const item of pending) {
      const previous = state.effects[item.index]
      if (previous && typeof previous.cleanup === 'function') previous.cleanup()
      const cleanup = item.fn()
      state.effects[item.index] = { deps: item.deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined }
    }
    state.rendering = false
  }
  function render() {
    let guard = 0
    do {
      state.queued = false
      performRender()
      guard++
    } while (state.queued && guard < 40)
  }
  const Component = makeComponent(React)
  render()
  return {
    doc,
    get tree() { return state.tree },
    updateProps(patch) { state.props = { ...state.props, ...patch }; render() },
  }
}

function all(root, predicate) {
  const found = []
  const visit = node => {
    if (!node || typeof node !== 'object') return
    if (predicate(node)) found.push(node)
    for (const child of node.children ?? []) if (typeof child === 'object' && child !== null) visit(child)
  }
  visit(root)
  return found
}
function byClass(root, name) {
  return all(root, node => String(node.props?.className ?? '').split(/\s+/).includes(name))
}
function textOf(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (!node || typeof node !== 'object') return ''
  return (node.children ?? []).map(textOf).join('')
}

const dictionary = {
  activityTitle: '近期动态',
  activityHint: '仅记录打开办公室后的入座、等待与结果，关闭后清空。',
  activityEmpty: '打开办公室后的入座、等待与结果会显示在这里。',
  activityClear: '清空动态',
  activityShowAll: '显示全部 {count} 条',
  activityShowLess: '收起',
  activityArrived: '{name} 开始值班',
  activityWaiting: '{name} 等待你处理',
  activityResumed: '{name} 继续处理',
  activityNewTurn: '{name} 开始了新一轮',
  completionNotice: '{name} · {status}',
  endedDone: '已完成',
  endedFailed: '出错',
  endedCancelled: '已取消',
  endedBlocked: '被阻止',
  mainAgent: '主智能体',
}
function t(key, vars) {
  return String(dictionary[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(vars?.[name] ?? ''))
}

const AT = new Date(2024, 0, 2, 3, 4, 5).getTime()
function entry(key, type, opts = {}) {
  return {
    key, at: AT + (opts.offset ?? 0), type,
    ...(opts.ended ? { ended: opts.ended } : {}),
    agent: opts.agent ?? { id: 'agent-' + key, depth: 1, mode: 'one-shot', name: 'Agent ' + key },
  }
}
function mountFeed(entries, extra = {}) {
  const clearCalls = []
  const harness = createHookHarness(React => createActivityFeed(React), {
    entries, t, onClear: () => clearCalls.push('clear'), ...extra,
  })
  return { harness, clearCalls }
}
const timeNodes = tree => byClass(tree, 'wp-activity-time')
const itemNodes = tree => byClass(tree, 'wp-activity-item')
const moreButton = tree => byClass(tree, 'wp-activity-more')[0]
const clearButton = tree => byClass(tree, 'wp-activity-clear')[0]

test('ACTIVITY_FEED_CSS is token-only, focus-visible, coarse-pointer aware and animation-free', () => {
  for (const token of [
    '--dsw-alias-border-l2', '--dsw-alias-bg-layer-1', '--dsw-alias-label-primary',
    '--dsw-alias-label-secondary', '--dsw-alias-state-business-primary',
    '--dsw-alias-interactive-bg-hover',
  ]) assert.ok(ACTIVITY_FEED_CSS.includes(token), token)
  assert.match(ACTIVITY_FEED_CSS, /\.wp-activity-hint\{[^}]*color:var\(--dsw-alias-label-secondary\)/)
  assert.match(ACTIVITY_FEED_CSS, /\.wp-activity-time\{[^}]*color:var\(--dsw-alias-label-secondary\)/)
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(ACTIVITY_FEED_CSS), false)
  assert.equal(/image-rendering|imageRendering|pixelated/i.test(ACTIVITY_FEED_CSS), false)
  assert.match(ACTIVITY_FEED_CSS, /:focus-visible\{outline:2px solid var\(--dsw-alias-state-business-primary\)/)
  assert.match(ACTIVITY_FEED_CSS, /@media\(pointer:coarse\)/)
  assert.match(ACTIVITY_FEED_CSS, /overflow-wrap:anywhere/)
  assert.equal(/transition|animation/.test(ACTIVITY_FEED_CSS), false)
  assert.equal(/outline\s*:\s*none/i.test(ACTIVITY_FEED_CSS), false)
})

test('the empty state renders a labelled heading, hint and guidance without any live region', () => {
  const { harness } = mountFeed([])
  const tree = harness.tree
  const section = byClass(tree, 'wp-activity')[0]
  const title = byClass(tree, 'wp-activity-title')[0]
  assert.equal(section.type, 'section')
  assert.equal(section.props['aria-labelledby'], title.props.id)
  assert.equal(title.type, 'h2')
  assert.equal(title.props.tabIndex, -1)
  assert.equal(textOf(title), '近期动态')
  assert.equal(textOf(byClass(tree, 'wp-activity-count')[0]), '0')
  assert.equal(textOf(byClass(tree, 'wp-activity-hint')[0]), dictionary.activityHint)
  assert.equal(textOf(byClass(tree, 'wp-activity-empty')[0]), dictionary.activityEmpty)
  assert.equal(byClass(tree, 'wp-activity-list').length, 0)
  assert.equal(byClass(tree, 'wp-activity-clear').length, 0)
  assert.equal(byClass(tree, 'wp-activity-more').length, 0)
  assert.deepEqual(tree.children.map(child => typeof child === 'string' ? child : child.type), ['div', 'p', 'p'])
  assert.equal(all(tree, node => node.props?.['aria-live'] !== undefined || node.props?.role === 'status' || node.props?.role === 'log').length, 0)
})

test('renders newest-first rows with time elements, event copy and no live semantics', () => {
  const entries = [
    entry('k1', 'outcome', { ended: 'done', agent: { id: 'c', depth: 1, name: 'Reader' } }),
    entry('k2', 'outcome', { ended: 'failed', agent: { id: 'root', depth: 0 } }),
    entry('k3', 'newTurn', { agent: { id: 'abcdef123456', depth: 2 } }),
    entry('k4', 'resumed', { agent: { id: 'c', depth: 1, name: 'Reader' } }),
    entry('k5', 'waiting', { agent: { id: 'c', depth: 1, name: 'Reader' } }),
  ]
  const { harness } = mountFeed(entries)
  const tree = harness.tree
  assert.equal(textOf(byClass(tree, 'wp-activity-count')[0]), '5')
  const list = byClass(tree, 'wp-activity-list')[0]
  assert.equal(list.type, 'ol')
  assert.deepEqual(list.children.map(node => node.type), ['li', 'li', 'li', 'li', 'li'])
  const items = itemNodes(tree)
  assert.deepEqual(itemNodes(tree).map(node => textOf(byClass(node, 'wp-activity-text')[0])), [
    'Reader · 已完成',
    '主智能体 · 出错',
    'abcdef12 开始了新一轮',
    'Reader 继续处理',
    'Reader 等待你处理',
  ])
  const times = timeNodes(tree)
  assert.equal(times.length, 5)
  for (const time of times) {
    assert.equal(time.type, 'time')
    assert.equal(textOf(time), formatClock(AT))
    assert.equal(time.props.dateTime, new Date(AT).toISOString())
  }
  assert.deepEqual(items.map(node => node.props['data-type']), ['outcome', 'outcome', 'newTurn', 'resumed', 'waiting'])
  assert.equal(byClass(tree, 'wp-activity-more').length, 0, 'exactly five rows need no expander')
  assert.equal(all(tree, node => node.props?.['aria-live'] !== undefined || node.props?.role === 'status' || node.props?.role === 'log').length, 0)
  assert.equal(textOf(clearButton(tree)), '清空动态')
  assert.equal(clearButton(tree).type, 'button')
  assert.equal(clearButton(tree).props.type, 'button')
})

test('more than five entries preview five and the expander toggles with aria-expanded and aria-controls', () => {
  const entries = Array.from({ length: 7 }, (_, index) => entry('k' + index, 'arrived'))
  const { harness } = mountFeed(entries)
  let tree = harness.tree
  assert.equal(itemNodes(tree).length, 5)
  const list = byClass(tree, 'wp-activity-list')[0]
  let more = moreButton(tree)
  assert.equal(more.type, 'button')
  assert.equal(more.props.type, 'button')
  assert.equal(more.props['aria-expanded'], false)
  assert.equal(more.props['aria-controls'], list.props.id)
  assert.equal(textOf(more), '显示全部 7 条')
  assert.equal(textOf(byClass(tree, 'wp-activity-count')[0]), '7')
  assert.deepEqual(itemNodes(tree).map(node => textOf(byClass(node, 'wp-activity-text')[0])), [
    'Agent k0 开始值班', 'Agent k1 开始值班', 'Agent k2 开始值班', 'Agent k3 开始值班', 'Agent k4 开始值班',
  ])

  more.props.onClick({})
  tree = harness.tree
  assert.equal(itemNodes(tree).length, 7)
  more = moreButton(tree)
  assert.equal(more.props['aria-expanded'], true)
  assert.equal(textOf(more), '收起')

  more.props.onClick({})
  assert.equal(itemNodes(harness.tree).length, 5)
  assert.equal(moreButton(harness.tree).props['aria-expanded'], false)
  assert.equal(textOf(moreButton(harness.tree)), '显示全部 7 条')
})

test('shrinking below the preview collapses the expanded state for a later growth', () => {
  const entries = Array.from({ length: 7 }, (_, index) => entry('k' + index, 'arrived'))
  const { harness } = mountFeed(entries)
  moreButton(harness.tree).props.onClick({})
  assert.equal(itemNodes(harness.tree).length, 7)

  harness.updateProps({ entries: entries.slice(0, 3) })
  assert.equal(itemNodes(harness.tree).length, 3)
  assert.equal(byClass(harness.tree, 'wp-activity-more').length, 0)

  harness.updateProps({ entries })
  assert.equal(itemNodes(harness.tree).length, 5, 'the expander resets to the preview instead of auto-expanding')
  assert.equal(moreButton(harness.tree).props['aria-expanded'], false)
})

test('clearing calls onClear once, focuses the heading and leaves an empty section', () => {
  const entries = [entry('k1', 'arrived'), entry('k2', 'waiting')]
  const { harness, clearCalls } = mountFeed(entries)
  const { doc } = harness
  const heading = byClass(harness.tree, 'wp-activity-title')[0]
  clearButton(harness.tree).props.onClick({})
  assert.deepEqual(clearCalls, ['clear'])
  assert.equal(doc.activeElement, heading, 'focus moves to the heading synchronously')
  assert.equal(doc.activeElement.props.tabIndex, -1)

  harness.updateProps({ entries: [] })
  assert.equal(clearCalls.length, 1, 'the component never clears by itself')
  assert.deepEqual(itemNodes(harness.tree), [])
  assert.equal(byClass(harness.tree, 'wp-activity-clear').length, 0)
  assert.equal(textOf(byClass(harness.tree, 'wp-activity-empty')[0]), dictionary.activityEmpty)
  assert.equal(doc.activeElement, byClass(harness.tree, 'wp-activity-title')[0], 'focus follows the rerendered heading')
})

test('clear without an onClear callback is safe and still returns focus to the heading', () => {
  const { harness } = mountFeed([entry('k1', 'arrived')], { onClear: undefined })
  const heading = byClass(harness.tree, 'wp-activity-title')[0]
  clearButton(harness.tree).props.onClick({})
  assert.equal(harness.doc.activeElement, heading)
  assert.equal(itemNodes(harness.tree).length, 1)
})

test('event copy falls back safely for unknown kinds, root agents, bare ids and cancelled or blocked results', () => {
  const entries = [
    entry('a', 'outcome', { ended: 'cancelled', agent: { id: 'x', depth: 1, name: 'X' } }),
    entry('b', 'outcome', { ended: 'blocked', agent: { id: 'x', depth: 1, name: 'X' } }),
    entry('c', 'outcome', { ended: 'weird', agent: { id: 'x', depth: 1, name: 'X' } }),
    entry('d', 'mystery', { agent: { id: 'short', depth: 1 } }),
    entry('e', 'arrived', { agent: { id: 'y', depth: 0, name: '' } }),
  ]
  const { harness } = mountFeed(entries)
  assert.deepEqual(itemNodes(harness.tree).map(node => textOf(byClass(node, 'wp-activity-text')[0])), [
    'X · 已取消',
    'X · 被阻止',
    'X',
    'short',
    '主智能体 开始值班',
  ])
})

test('non-array entries are treated as empty and every view has no interactive list items', () => {
  const { harness } = mountFeed(null)
  assert.equal(textOf(byClass(harness.tree, 'wp-activity-empty')[0]), dictionary.activityEmpty)
  for (const entryList of [[entry('k1', 'arrived')], Array.from({ length: 7 }, (_, index) => entry('k' + index, 'arrived'))]) {
    const view = mountFeed(entryList).harness.tree
    for (const item of itemNodes(view)) {
      assert.equal(all(item, node => ['button', 'a', 'input', 'select', 'textarea'].includes(node.type)).length, 0)
    }
  }
})

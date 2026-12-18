import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDutyRoster, DUTY_ROSTER_CSS } from '../src/client/duty-roster.js'

/* ---------- minimal hook-capable fake React with DOM-like nodes ---------- */

function createHookHarness(makeComponent, initialProps) {
  const doc = {
    activeElement: null,
    focusLog: [],
    setActive(node) {
      if (doc.activeElement === node) return
      const old = doc.activeElement
      doc.activeElement = node
      doc.focusLog.push(node)
      if (old) {
        let cursor = old
        while (cursor) {
          if (typeof cursor.props?.onBlur === 'function') {
            cursor.props.onBlur({ target: old, currentTarget: cursor, relatedTarget: node })
          }
          cursor = cursor.parent ?? null
        }
      }
      const path = []
      let cursor = node
      while (cursor) { path.push(cursor); cursor = cursor.parent ?? null }
      for (const element of path) {
        if (typeof element.props?.onFocus === 'function') {
          element.props.onFocus({ target: node, currentTarget: element })
        }
      }
    },
  }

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

  const datasetKey = key => key.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())

  function materialize(vnode, parent) {
    if (vnode === null || vnode === undefined || typeof vnode === 'boolean') return null
    if (typeof vnode === 'string' || typeof vnode === 'number') return String(vnode)
    if (Array.isArray(vnode)) return vnode.map(child => materialize(child, parent)).filter(child => child !== null)
    const node = {
      type: vnode.type, props: vnode.props ?? {}, children: [], parent: parent ?? null,
      tagName: String(vnode.type).toUpperCase(), dataset: {},
    }
    for (const key of Object.keys(node.props)) {
      if (key.startsWith('data-')) node.dataset[datasetKey(key)] = node.props[key]
    }
    for (const child of vnode.children ?? []) {
      const made = materialize(child, node)
      if (Array.isArray(made)) node.children.push(...made)
      else if (made !== null) node.children.push(made)
    }
    node.getAttribute = name => {
      const value = node.props[name]
      return value === undefined || value === null ? null : String(value)
    }
    node.querySelector = selector => {
      const match = /^\[data-wp-roster-row="(\d+)"\]$/.exec(selector)
      if (!match) return null
      let found = null
      const visit = current => {
        if (found || !current || typeof current !== 'object') return
        if (current.props?.['data-wp-roster-row'] === match[1]) { found = current; return }
        for (const child of current.children ?? []) visit(child)
      }
      for (const child of node.children) visit(child)
      return found
    }
    node.contains = target => {
      if (target === node) return true
      for (const child of node.children ?? []) {
        if (typeof child === 'object' && child !== null && child.contains?.(target)) return true
      }
      return false
    }
    node.focus = () => doc.setActive(node)
    node.select = () => {}
    return node
  }

  function walk(node, fn) {
    if (!node || typeof node !== 'object') return
    fn(node)
    for (const child of node.children ?? []) if (typeof child === 'object' && child !== null) walk(child, fn)
  }

  function collectRefs(tree, out = []) {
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

  function applyRefs(tree, previousTree) {
    for (const { ref, node } of collectRefs(previousTree)) {
      if (treeContains(tree, node)) continue
      if (typeof ref === 'function') ref(null)
      else if (typeof ref === 'object' && ref.current === node) ref.current = null
    }
    for (const { ref, node } of collectRefs(tree)) {
      if (typeof ref === 'function') ref(node)
      else if (typeof ref === 'object') ref.current = node
    }
  }

  function findEquivalent(tree, oldNode) {
    const oldId = oldNode.props?.['data-wp-roster-id']
    const oldClass = String(oldNode.props?.className ?? '').split(/\s+/).find(name => name.startsWith('wp-roster-'))
    let found = null
    walk(tree, node => {
      if (found) return
      if (oldId !== undefined && node.props?.['data-wp-roster-id'] === oldId && node.type === oldNode.type) found = node
      else if (oldId === undefined && oldClass && node.type === oldNode.type
        && String(node.props?.className ?? '').split(/\s+/).includes(oldClass)) found = node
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
    applyRefs(state.tree, oldTree)
    if (oldActive && oldTree && treeContains(oldTree, oldActive)) {
      doc.activeElement = findEquivalent(state.tree, oldActive)
    }
    const pending = state.pending
    state.pending = []
    for (const item of pending) {
      const previous = state.effects[item.index]
      if (previous && typeof previous.cleanup === 'function') previous.cleanup()
      const cleanup = item.fn()
      state.effects[item.index] = {
        deps: item.deps,
        cleanup: typeof cleanup === 'function' ? cleanup : undefined,
      }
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
    React,
    doc,
    get tree() { return state.tree },
    updateProps(patch) {
      state.props = { ...state.props, ...patch }
      render()
    },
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
  rosterTitle: '值班名册',
  rosterCount: '{count} 位在岗',
  rosterFilters: '按状态筛选',
  rosterAll: '全部',
  rosterWaiting: '等待你',
  rosterWorking: '进行中',
  rosterSearchLabel: '按名称搜索值班智能体',
  rosterSearchPlaceholder: '搜索名称',
  rosterClearSearch: '清除搜索',
  rosterShown: '显示 {shown} / {total} 位',
  rosterOpen: '{name}，{status}，查看详情',
  rosterNoWaiting: '没有等待你处理的智能体',
  rosterNoWorking: '没有正在处理的智能体',
  rosterNoMatch: '没有匹配的智能体',
  rosterReset: '查看全部在岗智能体',
  empty: '全部工位空闲',
  preparing: '正在同步任务状态',
  projectionError: '部分智能体状态暂时不可用。',
  wait: '等待处理',
  read: '阅读中',
  write: '写入中',
  think: '思考中',
  mainAgent: '主智能体',
}
function t(key, vars) {
  return String(dictionary[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(vars?.[name] ?? ''))
}

function row(id, name, waiting = false, action = 'read', depth = 1) {
  return {
    id,
    agent: { id, name, depth, parentId: depth === 0 ? null : 'root', mode: 'one-shot' },
    activity: { active: true, waiting, action: waiting ? 'wait' : action },
    seatId: null,
    spotId: null,
    placement: { kind: 'queue' },
  }
}

const LEAD = row('lead', 'Lead', false, 'read', 0)
const REVIEWER = row('reviewer', 'Reviewer', true, 'wait')
const BUILDER = row('builder', 'Builder', false, 'write')
const rowsFixture = () => [LEAD, REVIEWER, BUILDER]

function mountRoster(rows, extra = {}) {
  const calls = []
  const searchInputRef = { current: null }
  const harness = createHookHarness(React => createDutyRoster(React), {
    rootId: 'root', rows, selectedId: null, loading: false, error: false,
    nameOf: entry => entry.agent.name, t, onSelect: (id, trigger) => calls.push([id, trigger]),
    searchInputRef, ...extra,
  })
  return { harness, calls, searchInputRef }
}

const inputOf = tree => byClass(tree, 'wp-roster-input')[0]
const rowNodes = tree => byClass(tree, 'wp-roster-row')
const rowIds = tree => rowNodes(tree).map(node => node.props['data-wp-roster-id'])
const filterButton = (tree, value) => byClass(tree, 'wp-roster-filter').find(node => node.props['data-wp-roster-filter'] === value)

test('DUTY_ROSTER_CSS is token-only, focus-visible and coarse-pointer aware', () => {
  for (const token of [
    '--dsw-alias-border-l2', '--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2',
    '--dsw-alias-label-primary', '--dsw-alias-label-secondary', '--dsw-alias-label-tertiary',
    '--dsw-alias-state-warn-primary', '--dsw-alias-state-business-primary',
    '--dsw-alias-interactive-bg-hover',
  ]) assert.ok(DUTY_ROSTER_CSS.includes(token), token)
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(DUTY_ROSTER_CSS), false, 'no hex colours')
  assert.equal(/image-rendering|imageRendering|pixelated/i.test(DUTY_ROSTER_CSS), false)
  assert.equal(/outline\s*:\s*none/i.test(DUTY_ROSTER_CSS), false, 'focus outlines are never removed')
  assert.match(DUTY_ROSTER_CSS, /:focus-visible\{outline:2px solid var\(--dsw-alias-state-business-primary\)/)
  assert.match(DUTY_ROSTER_CSS, /@media\(pointer:coarse\)/)
  assert.match(DUTY_ROSTER_CSS, /\.wp-roster-row\{[^}]*min-height:36px/)
  assert.match(DUTY_ROSTER_CSS, /\.wp-roster-row\{min-height:44px\}/)
  assert.match(DUTY_ROSTER_CSS, /font-size:16px/)
  assert.equal(/transition|animation/.test(DUTY_ROSTER_CSS), false)
})

test('renders title, counts, filter group, search, status live region and list semantics', () => {
  const { harness, searchInputRef } = mountRoster(rowsFixture())
  const tree = harness.tree
  const section = byClass(tree, 'wp-roster')[0]
  const title = byClass(tree, 'wp-roster-title')[0]
  assert.equal(section.type, 'section')
  assert.equal(section.props['aria-labelledby'], title.props.id)
  assert.equal(section.props['aria-busy'], undefined)
  assert.equal(title.type, 'h2')
  assert.equal(title.props.tabIndex, -1)
  assert.equal(textOf(title), '值班名册')
  assert.equal(textOf(byClass(tree, 'wp-roster-count')[0]), '3 位在岗')

  const group = byClass(tree, 'wp-roster-filters')[0]
  assert.equal(group.props.role, 'group')
  assert.equal(group.props['aria-label'], '按状态筛选')
  const filters = byClass(tree, 'wp-roster-filter')
  assert.deepEqual(filters.map(node => node.props['data-wp-roster-filter']), ['all', 'waiting', 'working'])
  assert.deepEqual(filters.map(node => node.props['aria-pressed']), [true, false, false])
  assert.deepEqual(filters.map(node => node.type), ['button', 'button', 'button'])
  assert.deepEqual(filters.map(textOf), ['全部3', '等待你1', '进行中2'])
  for (const filter of filters) {
    assert.equal(filter.props.type, 'button')
    assert.equal(filter.props['aria-controls'], byClass(tree, 'wp-roster-list')[0].props.id)
  }

  const input = inputOf(tree)
  assert.equal(input.type, 'input')
  assert.equal(input.props.type, 'search')
  assert.equal(input.props.value, '')
  assert.equal(input.props['aria-label'], '按名称搜索值班智能体')
  assert.equal(input.props.placeholder, '搜索名称')
  assert.equal(input.props.autoComplete, 'off')
  assert.equal(input.props.spellCheck, false)
  assert.equal(searchInputRef.current, input, 'external ref receives the search input node')
  assert.equal(byClass(tree, 'wp-roster-clear').length, 0)

  const list = byClass(tree, 'wp-roster-list')[0]
  assert.equal(list.type, 'ul')
  assert.equal(list.props.id, input.props['aria-controls'])
  assert.deepEqual(list.children.map(node => node.type), ['li', 'li', 'li'])
  const rows = rowNodes(tree)
  assert.deepEqual(rows.map(node => node.props['data-wp-roster-id']), ['lead', 'reviewer', 'builder'])
  assert.deepEqual(rows.map(node => node.props['data-wp-roster-row']), ['0', '1', '2'])
  assert.deepEqual(rows.map(node => node.props.tabIndex), [0, -1, -1])
  assert.deepEqual(rows.map(node => node.props['data-status']), ['read', 'wait', 'write'])
  assert.deepEqual(rows.map(node => node.props['data-tone']), ['run', 'wait', 'run'])
  assert.deepEqual(rows.map(node => node.props['aria-expanded']), [false, false, false])
  assert.deepEqual(rows.map(node => node.props['aria-controls']), [undefined, undefined, undefined])
  assert.deepEqual(rows.map(node => node.props['aria-label']), [
    'Lead，阅读中，查看详情', 'Reviewer，等待处理，查看详情', 'Builder，写入中，查看详情',
  ])
  assert.deepEqual(rows.map(node => node.props.type), ['button', 'button', 'button'])
  assert.deepEqual(rows.map(textOf), ['Lead阅读中', 'Reviewer等待处理', 'Builder写入中'])
  for (const rowNode of rows) {
    const dot = byClass(rowNode, 'wp-roster-dot')[0]
    assert.equal(dot.props['aria-hidden'], 'true')
    assert.equal(byClass(rowNode, 'wp-roster-name')[0].children[0], rowNode.props['aria-label'].split('，')[0])
    // Only the three span labels are interactive-free children of the row button.
    assert.deepEqual(rowNode.children.map(child => child.type), ['span', 'span', 'span'])
  }

  const live = byClass(tree, 'wp-roster-live')[0]
  assert.equal(live.type, 'span')
  assert.equal(live.props.role, undefined, 'unfiltered count changes stay silent')
  assert.equal(live.props['aria-live'], 'off')
  assert.equal(live.props['aria-atomic'], undefined)
  assert.equal(textOf(live), '显示 3 / 3 位')
  assert.equal(live.props.style.position, 'absolute')
  assert.equal(byClass(tree, 'wp-roster-empty').length, 0)
})

test('selected and detail props drive aria-expanded, aria-controls, styling and roving default', () => {
  const { harness, calls } = mountRoster(rowsFixture(), { selectedId: 'reviewer', detailId: 'wp-detail-9' })
  let rows = rowNodes(harness.tree)
  assert.deepEqual(rows.map(node => node.props.tabIndex), [-1, 0, -1])
  assert.equal(rows[1].props['aria-expanded'], true)
  assert.equal(rows[1].props['aria-controls'], 'wp-detail-9')
  assert.equal(rows[1].props['data-selected'], 'true')
  assert.equal(rows[0].props['aria-expanded'], false)
  assert.equal(rows[0].props['data-selected'], undefined)

  rows[1].props.onClick({ currentTarget: rows[1] })
  assert.deepEqual(calls, [['reviewer', rows[1]]])

  harness.updateProps({ selectedId: null })
  rows = rowNodes(harness.tree)
  assert.deepEqual(rows.map(node => node.props.tabIndex), [0, -1, -1])
  assert.deepEqual(rows.map(node => node.props['aria-expanded']), [false, false, false])
  assert.deepEqual(rows.map(node => node.props['aria-controls']), [undefined, undefined, undefined])
  assert.deepEqual(rows.map(node => node.props['data-selected']), [undefined, undefined, undefined])

  harness.updateProps({ selectedId: 'builder', detailId: undefined })
  rows = rowNodes(harness.tree)
  assert.deepEqual(rows.map(node => node.props.tabIndex), [-1, -1, 0])
  assert.equal(rows[2].props['aria-expanded'], true)
  assert.equal(rows[2].props['aria-controls'], undefined)
})

test('filter buttons update aria-pressed, visible rows, counts and the live summary', () => {
  const { harness } = mountRoster(rowsFixture())
  const { doc } = harness
  filterButton(harness.tree, 'waiting').props.onClick({})
  assert.deepEqual(rowIds(harness.tree), ['reviewer'])
  assert.deepEqual(byClass(harness.tree, 'wp-roster-filter').map(node => node.props['aria-pressed']), [false, true, false])
  const filteredLive = byClass(harness.tree, 'wp-roster-live')[0]
  assert.equal(textOf(filteredLive), '显示 1 / 3 位')
  assert.equal(filteredLive.props.role, 'status')
  assert.equal(filteredLive.props['aria-live'], 'polite')
  assert.equal(rowNodes(harness.tree)[0].props.tabIndex, 0)
  assert.equal(rowNodes(harness.tree)[0].props['data-wp-roster-row'], '0')

  filterButton(harness.tree, 'working').props.onClick({})
  assert.deepEqual(rowIds(harness.tree), ['lead', 'builder'])
  assert.deepEqual(byClass(harness.tree, 'wp-roster-filter').map(node => node.props['aria-pressed']), [false, false, true])
  assert.equal(textOf(byClass(harness.tree, 'wp-roster-live')[0]), '显示 2 / 3 位')
  assert.deepEqual(rowNodes(harness.tree).map(node => node.props['data-wp-roster-row']), ['0', '1'])

  filterButton(harness.tree, 'all').props.onClick({})
  assert.deepEqual(rowIds(harness.tree), ['lead', 'reviewer', 'builder'])
  const restoredLive = byClass(harness.tree, 'wp-roster-live')[0]
  assert.equal(textOf(restoredLive), '显示 3 / 3 位')
  assert.equal(restoredLive.props.role, undefined)
  assert.equal(restoredLive.props['aria-live'], 'off')
  assert.equal(doc.focusLog.length, 0, 'filtering does not force focus into the list')
})

test('each filter has a truthful empty state and its reset button restores all rows', () => {
  const workingOnly = mountRoster([LEAD, BUILDER])
  filterButton(workingOnly.harness.tree, 'waiting').props.onClick({})
  assert.deepEqual(rowIds(workingOnly.harness.tree), [])
  assert.equal(textOf(byClass(workingOnly.harness.tree, 'wp-roster-empty')[0]), '没有等待你处理的智能体')
  assert.equal(textOf(byClass(workingOnly.harness.tree, 'wp-roster-live')[0]), '显示 0 / 2 位')
  const resetWaiting = byClass(workingOnly.harness.tree, 'wp-roster-reset')[0]
  assert.equal(textOf(resetWaiting), '查看全部在岗智能体')
  resetWaiting.props.onClick({})
  assert.deepEqual(rowIds(workingOnly.harness.tree), ['lead', 'builder'])
  assert.deepEqual(byClass(workingOnly.harness.tree, 'wp-roster-filter').map(node => node.props['aria-pressed']), [true, false, false])
  assert.equal(workingOnly.harness.doc.activeElement, inputOf(workingOnly.harness.tree))

  const waitingOnly = mountRoster([REVIEWER])
  filterButton(waitingOnly.harness.tree, 'working').props.onClick({})
  assert.equal(textOf(byClass(waitingOnly.harness.tree, 'wp-roster-empty')[0]), '没有正在处理的智能体')
  byClass(waitingOnly.harness.tree, 'wp-roster-reset')[0].props.onClick({})
  assert.deepEqual(rowIds(waitingOnly.harness.tree), ['reviewer'])
})

test('search filters by NFKC name, shows no-match state and clears via button, Escape or reset', () => {
  const { harness } = mountRoster(rowsFixture())
  const { doc } = harness
  inputOf(harness.tree).props.onChange({ currentTarget: { value: 'rev' } })
  assert.deepEqual(rowIds(harness.tree), ['reviewer'])
  assert.equal(inputOf(harness.tree).props.value, 'rev')
  assert.equal(textOf(byClass(harness.tree, 'wp-roster-live')[0]), '显示 1 / 3 位')
  assert.equal(rowNodes(harness.tree)[0].props['data-wp-roster-row'], '0')
  const clear = byClass(harness.tree, 'wp-roster-clear')[0]
  assert.equal(clear.type, 'button')
  assert.equal(clear.props['aria-label'], '清除搜索')
  assert.equal(clear.children[0].props['aria-hidden'], 'true')

  inputOf(harness.tree).props.onChange({ currentTarget: { value: 'ＲＥＶ' } })
  assert.deepEqual(rowIds(harness.tree), ['reviewer'], 'NFKC + lower-case search')

  inputOf(harness.tree).props.onChange({ currentTarget: { value: '  nobody  ' } })
  assert.deepEqual(rowIds(harness.tree), [])
  assert.equal(textOf(byClass(harness.tree, 'wp-roster-empty')[0]), '没有匹配的智能体')
  assert.equal(textOf(byClass(harness.tree, 'wp-roster-live')[0]), '显示 0 / 3 位')
  assert.equal(inputOf(harness.tree).props.value, '  nobody  ')
  byClass(harness.tree, 'wp-roster-reset')[0].props.onClick({})
  assert.deepEqual(rowIds(harness.tree), ['lead', 'reviewer', 'builder'])
  assert.equal(inputOf(harness.tree).props.value, '')
  assert.equal(byClass(harness.tree, 'wp-roster-clear').length, 0)
  assert.equal(doc.activeElement, inputOf(harness.tree), 'reset focuses the search input')

  inputOf(harness.tree).props.onChange({ currentTarget: { value: 'lead' } })
  assert.deepEqual(rowIds(harness.tree), ['lead'])
  byClass(harness.tree, 'wp-roster-clear')[0].props.onClick({})
  assert.equal(inputOf(harness.tree).props.value, '')
  assert.deepEqual(rowIds(harness.tree), ['lead', 'reviewer', 'builder'])
  assert.equal(doc.activeElement, inputOf(harness.tree))

  inputOf(harness.tree).props.onChange({ currentTarget: { value: 'lead' } })
  let prevented = 0
  let stopped = 0
  inputOf(harness.tree).props.onKeyDown({
    key: 'Escape', preventDefault() { prevented++ }, stopPropagation() { stopped++ },
  })
  assert.equal(prevented, 1)
  assert.equal(stopped, 1)
  assert.equal(inputOf(harness.tree).props.value, '')
  assert.deepEqual(rowIds(harness.tree), ['lead', 'reviewer', 'builder'])
  assert.equal(doc.activeElement, inputOf(harness.tree))

  // Empty query does not consume Escape; the detail card's document listener decides.
  prevented = 0
  stopped = 0
  inputOf(harness.tree).props.onKeyDown({
    key: 'Escape', preventDefault() { prevented++ }, stopPropagation() { stopped++ },
  })
  assert.equal(prevented, 0)
  assert.equal(stopped, 0)

  // Another key never clears the query.
  inputOf(harness.tree).props.onChange({ currentTarget: { value: 'bui' } })
  inputOf(harness.tree).props.onKeyDown({
    key: 'Enter', preventDefault() { prevented++ }, stopPropagation() { stopped++ },
  })
  assert.equal(inputOf(harness.tree).props.value, 'bui')
  assert.equal(prevented, 0)
  assert.equal(stopped, 0)
})

test('slash focuses the search from roster controls but never steals typing or modified keys', () => {
  const { harness } = mountRoster(rowsFixture())
  const { doc } = harness
  const section = byClass(harness.tree, 'wp-roster')[0]
  let prevented = 0
  section.props.onKeyDown({
    key: '/', target: filterButton(harness.tree, 'waiting'), preventDefault() { prevented++ },
  })
  assert.equal(prevented, 1)
  assert.equal(doc.activeElement, inputOf(harness.tree))

  // In the search box a slash is ordinary text.
  const input = inputOf(harness.tree)
  input.focus()
  prevented = 0
  byClass(harness.tree, 'wp-roster')[0].props.onKeyDown({
    key: '/', target: inputOf(harness.tree), preventDefault() { prevented++ },
  })
  assert.equal(prevented, 0)
  assert.equal(doc.activeElement, inputOf(harness.tree))

  prevented = 0
  byClass(harness.tree, 'wp-roster')[0].props.onKeyDown({
    key: '/', ctrlKey: true, target: filterButton(harness.tree, 'waiting'), preventDefault() { prevented++ },
  })
  assert.equal(prevented, 0)
  prevented = 0
  byClass(harness.tree, 'wp-roster')[0].props.onKeyDown({
    key: '?', target: filterButton(harness.tree, 'waiting'), preventDefault() { prevented++ },
  })
  assert.equal(prevented, 0)
})

test('arrow keys rove focus, update the single tab stop, wrap and ignore non-row targets', () => {
  const { harness } = mountRoster(rowsFixture())
  const { doc } = harness
  rowNodes(harness.tree)[0].focus()
  assert.equal(doc.activeElement.props['data-wp-roster-id'], 'lead')
  assert.deepEqual(rowNodes(harness.tree).map(node => node.props.tabIndex), [0, -1, -1])

  let prevented = 0
  byClass(harness.tree, 'wp-roster-list')[0].props.onKeyDown({
    key: 'ArrowDown', target: rowNodes(harness.tree)[0], preventDefault() { prevented++ },
  })
  assert.equal(prevented, 1)
  assert.equal(doc.activeElement.props['data-wp-roster-id'], 'reviewer')
  assert.deepEqual(rowNodes(harness.tree).map(node => node.props.tabIndex), [-1, 0, -1])

  byClass(harness.tree, 'wp-roster-list')[0].props.onKeyDown({
    key: 'End', target: rowNodes(harness.tree)[1], preventDefault() { prevented++ },
  })
  assert.equal(doc.activeElement.props['data-wp-roster-id'], 'builder')
  assert.deepEqual(rowNodes(harness.tree).map(node => node.props.tabIndex), [-1, -1, 0])

  byClass(harness.tree, 'wp-roster-list')[0].props.onKeyDown({
    key: 'ArrowDown', target: rowNodes(harness.tree)[2], preventDefault() { prevented++ },
  })
  assert.equal(doc.activeElement.props['data-wp-roster-id'], 'lead', 'wraps from last to first')
  assert.deepEqual(rowNodes(harness.tree).map(node => node.props.tabIndex), [0, -1, -1])

  byClass(harness.tree, 'wp-roster-list')[0].props.onKeyDown({
    key: 'ArrowUp', target: rowNodes(harness.tree)[0], preventDefault() { prevented++ },
  })
  assert.equal(doc.activeElement.props['data-wp-roster-id'], 'builder', 'wraps backwards')
  assert.deepEqual(rowNodes(harness.tree).map(node => node.props.tabIndex), [-1, -1, 0])

  byClass(harness.tree, 'wp-roster-list')[0].props.onKeyDown({
    key: 'Home', target: rowNodes(harness.tree)[2], preventDefault() { prevented++ },
  })
  assert.equal(doc.activeElement.props['data-wp-roster-id'], 'lead')
  const before = prevented
  const activeBefore = doc.activeElement
  for (const event of [
    { key: 'ArrowRight', target: rowNodes(harness.tree)[0] },
    { key: 'ArrowDown', altKey: true, target: rowNodes(harness.tree)[0] },
    { key: 'Enter', target: rowNodes(harness.tree)[0] },
    { key: 'ArrowDown', target: byClass(harness.tree, 'wp-roster-list')[0] },
    { key: 'ArrowDown', target: {} },
  ]) {
    byClass(harness.tree, 'wp-roster-list')[0].props.onKeyDown({ ...event, preventDefault() { prevented++ } })
  }
  assert.equal(prevented, before, 'ignored keys do not prevent default')
  assert.equal(doc.activeElement, activeBefore)
  assert.equal(rowNodes(harness.tree)[0].props.tabIndex, 0)
})

test('a focused row that leaves moves focus to the same position, and blur outside the list stops recovery', () => {
  const { harness } = mountRoster(rowsFixture())
  const { doc } = harness
  rowNodes(harness.tree)[1].focus()
  assert.equal(doc.activeElement.props['data-wp-roster-id'], 'reviewer')
  assert.equal(rowNodes(harness.tree)[1].props.tabIndex, 0)

  harness.updateProps({ rows: [LEAD, BUILDER] })
  assert.deepEqual(rowIds(harness.tree), ['lead', 'builder'])
  assert.equal(doc.activeElement.props['data-wp-roster-id'], 'builder', 'same index takes the focus')
  assert.equal(rowNodes(harness.tree)[1].props.tabIndex, 0)

  const input = inputOf(harness.tree)
  input.focus()
  assert.equal(doc.activeElement, input)
  harness.updateProps({ rows: [LEAD] })
  assert.deepEqual(rowIds(harness.tree), ['lead'])
  assert.equal(doc.activeElement, inputOf(harness.tree), 'focus in the search box is never stolen')
})

test('when the last row leaves while focused, focus lands on the roster heading', () => {
  const { harness } = mountRoster([LEAD, REVIEWER])
  const { doc } = harness
  rowNodes(harness.tree)[1].focus()
  assert.equal(doc.activeElement.props['data-wp-roster-id'], 'reviewer')
  harness.updateProps({ rows: [] })
  const title = byClass(harness.tree, 'wp-roster-title')[0]
  assert.equal(doc.activeElement, title)
  assert.equal(title.type, 'h2')
  assert.equal(title.props.tabIndex, -1)
  assert.equal(textOf(byClass(harness.tree, 'wp-roster-empty')[0]), '全部工位空闲')
  assert.equal(byClass(harness.tree, 'wp-roster-list').length, 0)

  // A later shift starts with the default tab stop on its first row.
  harness.updateProps({ rows: [BUILDER] })
  assert.equal(rowNodes(harness.tree)[0].props.tabIndex, 0)
  assert.equal(rowNodes(harness.tree)[0].props['data-wp-roster-id'], 'builder')
})

test('root changes and empty rosters reset query, filter and roving state', () => {
  const { harness } = mountRoster(rowsFixture())
  filterButton(harness.tree, 'waiting').props.onClick({})
  inputOf(harness.tree).props.onChange({ currentTarget: { value: 'rev' } })
  assert.deepEqual(rowIds(harness.tree), ['reviewer'])

  const next = row('next', 'Next', false, 'think')
  harness.updateProps({ rootId: 'root-2', rows: [next] })
  assert.deepEqual(rowIds(harness.tree), ['next'])
  assert.equal(inputOf(harness.tree).props.value, '')
  assert.deepEqual(byClass(harness.tree, 'wp-roster-filter').map(node => node.props['aria-pressed']), [true, false, false])
  assert.equal(textOf(byClass(harness.tree, 'wp-roster-live')[0]), '显示 1 / 1 位')
  assert.equal(rowNodes(harness.tree)[0].props.tabIndex, 0)

  const waiter = row('w1', 'Waiter', true, 'wait')
  const runner = row('r1', 'Runner', false, 'read')
  const second = mountRoster([waiter, runner])
  filterButton(second.harness.tree, 'waiting').props.onClick({})
  assert.deepEqual(rowIds(second.harness.tree), ['w1'])
  second.harness.updateProps({ rows: [] })
  assert.equal(textOf(byClass(second.harness.tree, 'wp-roster-empty')[0]), '全部工位空闲')
  const fresh = row('r2', 'Runner 2', false, 'read')
  second.harness.updateProps({ rows: [fresh] })
  assert.deepEqual(rowIds(second.harness.tree), ['r2'])
  assert.deepEqual(byClass(second.harness.tree, 'wp-roster-filter').map(node => node.props['aria-pressed']), [true, false, false])
})

test('switching root while a row is focused keeps focus on the new roster instead of body', () => {
  const { harness } = mountRoster(rowsFixture())
  const { doc } = harness
  rowNodes(harness.tree)[1].focus()
  assert.equal(doc.activeElement.props['data-wp-roster-id'], 'reviewer')

  harness.updateProps({ rootId: 'root-2', rows: [row('next', 'Next', false, 'think')] })
  assert.equal(rowIds(harness.tree)[0], 'next')
  assert.equal(doc.activeElement, rowNodes(harness.tree)[0])
  assert.equal(rowNodes(harness.tree)[0].props.tabIndex, 0)

  rowNodes(harness.tree)[0].focus()
  harness.updateProps({ rootId: 'root-3', rows: [] })
  assert.equal(doc.activeElement, byClass(harness.tree, 'wp-roster-title')[0])
  assert.equal(textOf(byClass(harness.tree, 'wp-roster-empty')[0]), '全部工位空闲')
})

test('empty, loading and error states replace the list with one truthful message', () => {
  const { harness } = mountRoster([])
  assert.equal(byClass(harness.tree, 'wp-roster-list').length, 0)
  const section = () => byClass(harness.tree, 'wp-roster')[0]
  assert.equal(textOf(byClass(harness.tree, 'wp-roster-empty')[0]), '全部工位空闲')
  assert.equal(byClass(harness.tree, 'wp-roster-reset').length, 0)
  assert.equal(textOf(byClass(harness.tree, 'wp-roster-live')[0]), '显示 0 / 0 位')
  assert.equal(section().props['aria-busy'], undefined)
  assert.equal(textOf(byClass(harness.tree, 'wp-roster-count')[0]), '0 位在岗')

  harness.updateProps({ loading: true })
  assert.equal(textOf(byClass(harness.tree, 'wp-roster-empty')[0]), '正在同步任务状态')
  assert.equal(section().props['aria-busy'], 'true')

  harness.updateProps({ error: true })
  assert.equal(textOf(byClass(harness.tree, 'wp-roster-empty')[0]), '部分智能体状态暂时不可用。')
  assert.equal(section().props['aria-busy'], 'true')
  assert.equal(byClass(harness.tree, 'wp-roster-reset').length, 0)

  harness.updateProps({ loading: false, error: false, rows: rowsFixture() })
  assert.deepEqual(rowIds(harness.tree), ['lead', 'reviewer', 'builder'])
  assert.equal(section().props['aria-busy'], undefined)
  assert.equal(byClass(harness.tree, 'wp-roster-empty').length, 0)

  // With rows present, loading only marks the section busy and never hides data.
  harness.updateProps({ loading: true })
  assert.deepEqual(rowIds(harness.tree), ['lead', 'reviewer', 'builder'])
  assert.equal(section().props['aria-busy'], 'true')
})

test('omitted nameOf falls back to agent name then label, and non-array rows are safe', () => {
  const { harness } = mountRoster(rowsFixture(), { nameOf: undefined })
  assert.deepEqual(rowNodes(harness.tree).map(node => byClass(node, 'wp-roster-name')[0].children[0]), ['Lead', 'Reviewer', 'Builder'])
  harness.updateProps({ rows: null })
  assert.equal(textOf(byClass(harness.tree, 'wp-roster-empty')[0]), '全部工位空闲')
  harness.updateProps({ rows: [
    { id: 'label-only', agent: { id: 'label-only', label: 'Label only', depth: 1 }, activity: { waiting: false, action: 'think' } },
    { id: 'abcdef123456', agent: { id: 'abcdef123456', depth: 2 }, activity: { waiting: true, action: 'wait' } },
  ] })
  assert.deepEqual(rowNodes(harness.tree).map(node => byClass(node, 'wp-roster-name')[0].children[0]), ['Label only', 'abcdef12'])
})

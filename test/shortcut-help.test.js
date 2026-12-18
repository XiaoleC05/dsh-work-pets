import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createShortcutHelp, SHORTCUT_HELP_CSS, SHORTCUT_HELP_PANEL_ID,
} from '../src/client/shortcut-help.js'

/* ---------- static fake React for the button (no hooks) ---------- */

function staticElement(type, props, ...children) {
  return {
    type, props: props ?? {},
    children: children.flat(Infinity).filter(child => child !== null && child !== undefined && child !== false),
  }
}
const staticReact = { createElement: staticElement }
const { ShortcutHelpButton } = createShortcutHelp(staticReact)
const t = (key, vars) => vars ? key + ':' + JSON.stringify(vars) : key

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

/* ---------- hook-capable fake React for the panel ---------- */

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
  function treeContains(tree, target) {
    let found = false
    walk(tree, node => { if (node === target) found = true })
    return found
  }
  function findEquivalent(tree, oldNode) {
    const oldClass = String(oldNode.props?.className ?? '').split(/\s+/).find(name => name.startsWith('wp-shortcut-'))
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

function mountHelp(extra = {}) {
  const closeCalls = []
  const harness = createHookHarness(React => createShortcutHelp(React).ShortcutHelpPanel, {
    t, onClose: () => closeCalls.push('close'), ...extra,
  })
  return { harness, closeCalls }
}
const helpRows = tree => byClass(tree, 'wp-shortcut-row')
const rowByData = (tree, id) => helpRows(tree).find(node => node.props['data-wp-shortcut-row'] === id)
const kbdTexts = row => byClass(row, 'wp-shortcut-kbd').map(textOf)
const sepTexts = row => byClass(row, 'wp-shortcut-sep').map(textOf)

test('SHORTCUT_HELP_CSS is token-only, in-flow, focus-visible and coarse-pointer aware', () => {
  assert.equal(SHORTCUT_HELP_PANEL_ID, 'wp-shortcut-help')
  for (const token of [
    '--dsw-alias-border-l2', '--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2',
    '--dsw-alias-label-primary', '--dsw-alias-label-secondary',
    '--dsw-alias-state-business-primary', '--dsw-alias-interactive-bg-hover',
  ]) assert.ok(SHORTCUT_HELP_CSS.includes(token), token)
  assert.match(SHORTCUT_HELP_CSS, /\.wp-shortcut-note\{[^}]*color:var\(--dsw-alias-label-secondary\)/)
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(SHORTCUT_HELP_CSS), false)
  assert.equal(/image-rendering|imageRendering|pixelated/i.test(SHORTCUT_HELP_CSS), false)
  assert.match(SHORTCUT_HELP_CSS, /\.wp-shortcut-trigger\{[^}]*width:32px;height:32px/)
  assert.match(SHORTCUT_HELP_CSS, /\.wp-shortcut-help\{[^}]*max-width:620px;margin:8px auto 0/)
  assert.match(SHORTCUT_HELP_CSS, /:focus-visible\{outline:2px solid var\(--dsw-alias-state-business-primary\)/)
  assert.match(SHORTCUT_HELP_CSS, /@media\(pointer:coarse\)/)
  assert.equal(/position\s*:\s*fixed/.test(SHORTCUT_HELP_CSS), false, 'the help panel stays in the scroll flow')
  assert.equal(/transition|animation/.test(SHORTCUT_HELP_CSS), false)
  assert.equal(/outline\s*:\s*none/i.test(SHORTCUT_HELP_CSS), false)
})

test('the trigger is a labelled toggle button with aria-expanded and aria-controls', () => {
  let toggles = 0
  const tree = ShortcutHelpButton({ open: false, onToggle: event => { toggles++; assert.equal(event.tag, 'evt') }, t })
  assert.equal(tree.type, 'button')
  assert.equal(tree.props.type, 'button')
  assert.equal(tree.props.className, 'wp-shortcut-trigger')
  assert.equal(tree.props['aria-label'], 'shortcutsOpen')
  assert.equal(tree.props['aria-expanded'], false)
  assert.equal(tree.props['aria-controls'], undefined, 'closed trigger never references an unmounted panel')
  assert.equal(tree.props.title, 'shortcutsOpen')
  const glyph = tree.children[0]
  assert.equal(glyph.type, 'span')
  assert.equal(textOf(glyph), '?')
  assert.equal(glyph.props['aria-hidden'], 'true')
  tree.props.onClick({ tag: 'evt' })
  assert.equal(toggles, 1)

  const open = ShortcutHelpButton({ open: true, onToggle() {}, t, panelId: 'custom-help' })
  assert.equal(open.props['aria-expanded'], true)
  assert.equal(open.props['aria-controls'], 'custom-help')
  assert.equal(ShortcutHelpButton({ open: true, onToggle() {}, t }).props['aria-controls'], 'wp-shortcut-help')

  let clicked = 0
  const withClick = ShortcutHelpButton({ open: false, onClick: () => { clicked++ }, t })
  withClick.props.onClick({})
  assert.equal(clicked, 1)
  // No handler, custom t, or no t must not throw.
  ShortcutHelpButton({ open: false, t }).props.onClick({})
  assert.equal(ShortcutHelpButton({ open: false }).props['aria-label'], 'shortcutsOpen')
})

test('the optional tooltip wrapper receives native-style placement props and the raw button', () => {
  function TooltipStub(props) { return props }
  const wrapped = ShortcutHelpButton({ open: true, onToggle() {}, t, tooltip: TooltipStub })
  assert.equal(wrapped.type, TooltipStub)
  assert.equal(wrapped.props.label, 'shortcutsOpen')
  assert.equal(wrapped.props.side, 'bottom')
  assert.equal(wrapped.props.align, 'end')
  assert.equal(wrapped.props.delayMs, 250)
  assert.equal(wrapped.props.maxWidth, 220)
  const button = wrapped.children[0]
  assert.equal(button.type, 'button')
  assert.equal(button.props.className, 'wp-shortcut-trigger')
  assert.equal(button.props['aria-expanded'], true)
  assert.equal(button.props.title, undefined, 'the custom tooltip replaces native title')
  assert.equal(button.props['aria-label'], 'shortcutsOpen')
})

test('buttonRef, triggerRef and a forwarded ref all receive the trigger element', () => {
  const buttonRef = { current: null }
  const buttonTree = ShortcutHelpButton({ open: false, onToggle() {}, t, buttonRef })
  const stub = { kind: 'button-node' }
  buttonTree.props.ref(stub)
  assert.equal(buttonRef.current, stub)

  const triggerRef = { current: null }
  const triggerTree = ShortcutHelpButton({ open: false, onToggle() {}, t, triggerRef })
  triggerTree.props.ref(stub)
  assert.equal(triggerRef.current, stub)

  const forwarded = { current: null }
  const forwardTree = ShortcutHelpButton({ open: false, onToggle() {}, t, ref: forwarded })
  forwardTree.props.ref(stub)
  assert.equal(forwarded.current, stub)

  const seen = []
  const cbTree = ShortcutHelpButton({ open: false, onToggle() {}, t, ref: node => seen.push(node) })
  cbTree.props.ref(stub)
  assert.deepEqual(seen, [stub])

  const all = { current: null }
  const also = { current: null }
  const combined = ShortcutHelpButton({ open: false, onToggle() {}, t, buttonRef: all, triggerRef: also, ref: node => seen.push(node) })
  combined.props.ref(stub)
  assert.equal(all.current, stub)
  assert.equal(also.current, stub)
  assert.equal(seen.length, 2)
})

test('the panel renders the title, close button and contextual key rows', () => {
  const { harness } = mountHelp()
  const tree = harness.tree
  assert.equal(tree.type, 'section')
  assert.equal(tree.props.id, 'wp-shortcut-help')
  assert.equal(tree.props.className, 'wp-shortcut-help')
  assert.equal(tree.props.tabIndex, -1)
  assert.equal(tree.props['aria-labelledby'], 'wp-shortcut-help-title')
  assert.equal(tree.props.role, undefined, 'an in-flow disclosure, not a modal dialog')
  assert.equal(tree.props['aria-modal'], undefined)

  const title = byClass(tree, 'wp-shortcut-help-title')[0]
  assert.equal(title.type, 'h2')
  assert.equal(title.props.id, 'wp-shortcut-help-title')
  assert.equal(textOf(title), 'shortcutsTitle')

  const close = byClass(tree, 'wp-shortcut-close')[0]
  assert.equal(close.type, 'button')
  assert.equal(close.props.type, 'button')
  assert.equal(close.props['aria-label'], 'shortcutsClose')
  assert.equal(textOf(close), '×')
  assert.equal(close.children[0].props['aria-hidden'], 'true')

  const list = byClass(tree, 'wp-shortcut-list')[0]
  assert.equal(list.type, 'dl')
  assert.equal(helpRows(tree).length, 6)
  assert.deepEqual(helpRows(tree).map(node => node.props['data-wp-shortcut-row']), [
    'move', 'jump', 'open', 'escape', 'search', 'help',
  ])
  for (const row of helpRows(tree)) {
    assert.equal(row.type, 'div')
    const dt = row.children[0]
    const dd = row.children[1]
    assert.equal(dt.type, 'dt')
    assert.equal(dd.type, 'dd')
    assert.equal(String(dt.props.className).includes('wp-shortcut-keys'), true)
    assert.equal(String(dd.props.className).includes('wp-shortcut-desc'), true)
  }
  assert.deepEqual(kbdTexts(rowByData(tree, 'move')), ['←', '↑', '→', '↓'])
  assert.deepEqual(sepTexts(rowByData(tree, 'move')), [])
  assert.equal(textOf(rowByData(tree, 'move').children[1]), 'shortcutsMove')
  assert.deepEqual(kbdTexts(rowByData(tree, 'jump')), ['Home', 'End'])
  assert.deepEqual(sepTexts(rowByData(tree, 'jump')), ['/'])
  assert.equal(textOf(rowByData(tree, 'jump').children[1]), 'shortcutsJump')
  assert.deepEqual(kbdTexts(rowByData(tree, 'open')), ['Enter', 'Space'])
  assert.deepEqual(sepTexts(rowByData(tree, 'open')), ['/'])
  assert.equal(textOf(rowByData(tree, 'open').children[1]), 'shortcutsOpenDetail')
  assert.deepEqual(kbdTexts(rowByData(tree, 'escape')), ['Esc'])
  assert.equal(textOf(rowByData(tree, 'escape').children[1]), 'shortcutsEscape')
  assert.deepEqual(kbdTexts(rowByData(tree, 'search')), ['/'], 'a literal slash is a key, not a separator')
  assert.deepEqual(sepTexts(rowByData(tree, 'search')), [])
  assert.equal(textOf(rowByData(tree, 'search').children[1]), 'shortcutsFocusSearch')
  assert.deepEqual(kbdTexts(rowByData(tree, 'help')), ['?'])
  assert.equal(textOf(rowByData(tree, 'help').children[1]), 'shortcutsHelp')
  assert.equal(byClass(tree, 'wp-shortcut-note').length, 0)
  assert.equal(rowByData(tree, 'global'), undefined)
})

test('the panel focuses its container on mount and closes on Escape from inside only', () => {
  const { harness, closeCalls } = mountHelp()
  const { doc } = harness
  const tree = harness.tree
  assert.equal(doc.activeElement, tree, 'the focusable container receives initial focus')
  assert.equal(doc.focusLog[0], tree)

  let prevented = 0
  let stopped = 0
  const event = {
    key: 'Escape',
    preventDefault() { prevented++ },
    stopPropagation() { stopped++ },
  }
  tree.props.onKeyDown(event)
  assert.equal(prevented, 1)
  assert.equal(stopped, 1)
  assert.deepEqual(closeCalls, ['close'])

  for (const key of ['Enter', 'a', 'Tab', undefined]) {
    tree.props.onKeyDown({
      key, preventDefault() { prevented++ }, stopPropagation() { stopped++ },
    })
  }
  assert.equal(prevented, 1)
  assert.equal(stopped, 1)
  assert.equal(closeCalls.length, 1)

  tree.props.onKeyDown({
    key: 'Escape', defaultPrevented: true, preventDefault() { prevented++ }, stopPropagation() { stopped++ },
  })
  assert.equal(closeCalls.length, 1, 'an already handled Escape is not closed twice')

  byClass(tree, 'wp-shortcut-close')[0].props.onClick({})
  assert.equal(closeCalls.length, 2)
  // A panel without onClose still consumes its own Escape safely.
  const lone = mountHelp({ onClose: undefined }).harness.tree
  lone.props.onKeyDown({ key: 'Escape' })
})

test('autoFocus can be disabled and panelRef or ref receive the focusable container', () => {
  const off = mountHelp({ autoFocus: false })
  assert.equal(off.harness.doc.activeElement, null)
  assert.equal(off.harness.doc.focusLog.length, 0)

  const panelRef = { current: null }
  const withRef = mountHelp({ panelRef })
  assert.equal(panelRef.current, withRef.harness.tree)
  assert.equal(withRef.harness.doc.activeElement, withRef.harness.tree)

  const forwarded = { current: null }
  const withForwarded = mountHelp({ ref: forwarded })
  assert.equal(forwarded.current, withForwarded.harness.tree)

  const both = { current: null }
  const bothForwarded = { current: null }
  const withBoth = mountHelp({ panelRef: both, ref: bothForwarded })
  assert.equal(both.current, withBoth.harness.tree)
  assert.equal(bothForwarded.current, withBoth.harness.tree)
})

test('shortcutKeys adds the global command row and its note, preserving registry keycap tokens', () => {
  const withGlobal = mountHelp({ shortcutKeys: ['Ctrl', '+', 'Shift', '+', 'F'] })
  const tree = withGlobal.harness.tree
  assert.equal(helpRows(tree).length, 7)
  const globalRow = rowByData(tree, 'global')
  assert.equal(globalRow.props.className.includes('wp-shortcut-row-global'), true)
  assert.deepEqual(kbdTexts(globalRow), ['Ctrl', 'Shift', 'F'])
  assert.deepEqual(sepTexts(globalRow), ['+', '+'])
  assert.equal(textOf(globalRow.children[1]), 'shortcutsGlobal')
  const note = byClass(tree, 'wp-shortcut-note')[0]
  assert.equal(note.type, 'p')
  assert.equal(textOf(note), 'shortcutsGlobalNote')

  const mac = mountHelp({ shortcutKeys: ['⌘', '⇧', 'F'] }).harness.tree
  assert.deepEqual(kbdTexts(rowByData(mac, 'global')), ['⌘', '⇧', 'F'])
  assert.deepEqual(sepTexts(rowByData(mac, 'global')), [])
  const stringKeys = mountHelp({ shortcutKeys: '⌘⇧F' }).harness.tree
  assert.deepEqual(kbdTexts(rowByData(stringKeys, 'global')), ['⌘⇧F'])

  for (const empty of [undefined, [], '', null]) {
    const view = mountHelp({ shortcutKeys: empty }).harness.tree
    assert.equal(rowByData(view, 'global'), undefined)
    assert.equal(byClass(view, 'wp-shortcut-note').length, 0)
    assert.equal(helpRows(view).length, 6)
  }
})

test('createShortcutHelp returns both components and tolerates a missing translator', () => {
  const made = createShortcutHelp(staticReact)
  assert.equal(typeof made.ShortcutHelpButton, 'function')
  assert.equal(typeof made.ShortcutHelpPanel, 'function')
  const plain = ShortcutHelpButton({ open: false })
  assert.equal(plain.props['aria-label'], 'shortcutsOpen')
  // The panel's effect-free static tree can be inspected without a hook runtime.
  const { harness } = mountHelp({ t: undefined })
  assert.equal(textOf(byClass(harness.tree, 'wp-shortcut-help-title')[0]), 'shortcutsTitle')
  assert.equal(byClass(harness.tree, 'wp-shortcut-close')[0].props['aria-label'], 'shortcutsClose')
})

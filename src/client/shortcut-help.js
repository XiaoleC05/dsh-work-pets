/**
 * Contextual office keyboard help and its trigger. This is a non-modal,
 * in-flow panel (not a portal, not fixed) so the narrow scroll column never
 * clips it. The client runtime owns opening/closing, opener focus restoration
 * and the `?` key; the panel closes itself on Escape and calls `onClose`.
 */

export const SHORTCUT_HELP_PANEL_ID = 'wp-shortcut-help'

export const SHORTCUT_HELP_CSS = `
.wp-shortcut-trigger{display:inline-flex;align-items:center;justify-content:center;flex:none;box-sizing:border-box;width:32px;height:32px;margin:0;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer;-webkit-appearance:none;appearance:none}
.wp-shortcut-trigger:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.wp-shortcut-trigger-glyph{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border:1px solid currentColor;border-radius:4px;font-size:11px;font-weight:600;line-height:1}
.wp-shortcut-help{display:flex;flex-direction:column;gap:8px;min-width:0;box-sizing:border-box;max-width:620px;margin:8px auto 0;padding:10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px}
.wp-shortcut-help-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
.wp-shortcut-help-title{margin:0;color:var(--dsw-alias-label-primary);font-size:12px;font-weight:600;line-height:18px}
.wp-shortcut-close{display:inline-flex;align-items:center;justify-content:center;flex:none;box-sizing:border-box;width:28px;height:28px;margin:0;padding:0;border:1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 48%, transparent);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:15px;line-height:1;cursor:pointer}
.wp-shortcut-close:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.wp-shortcut-list{display:flex;flex-direction:column;gap:6px;min-width:0;margin:0;padding:0}
.wp-shortcut-row{display:grid;grid-template-columns:minmax(84px,auto) minmax(0,1fr);align-items:start;gap:4px 10px;min-width:0;margin:0}
.wp-shortcut-keys{display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px;min-width:0;margin:0}
.wp-shortcut-kbd{display:inline-block;box-sizing:border-box;margin:0;padding:1px 5px;border:1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 48%, transparent);border-radius:4px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;line-height:16px;white-space:nowrap}
.wp-shortcut-sep{color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px}
.wp-shortcut-desc{min-width:0;margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.wp-shortcut-note{margin:0;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;overflow-wrap:anywhere}
.wp-shortcut-trigger:focus-visible,.wp-shortcut-help:focus-visible,.wp-shortcut-close:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
@media(pointer:coarse){.wp-shortcut-trigger{width:44px;height:44px}.wp-shortcut-close{width:44px;height:44px}}
`

const SHORTCUT_HELP_ROWS = [
  { id: 'move', keys: ['←', '↑', '→', '↓'], labelKey: 'shortcutsMove' },
  { id: 'jump', keys: ['Home', 'End'], separator: '/', labelKey: 'shortcutsJump' },
  { id: 'open', keys: ['Enter', 'Space'], separator: '/', labelKey: 'shortcutsOpenDetail' },
  { id: 'escape', keys: ['Esc'], labelKey: 'shortcutsEscape' },
  { id: 'search', keys: ['/'], labelKey: 'shortcutsFocusSearch' },
  { id: 'help', keys: ['?'], labelKey: 'shortcutsHelp' },
]

function shortcutHelpKeyTokens(keys) {
  if (typeof keys === 'string') return keys === '' ? [] : [keys]
  if (!Array.isArray(keys)) return []
  return keys.filter(token => typeof token === 'string' && token !== '')
}

function shortcutHelpKeys(keys, h, keyPrefix, separator) {
  const tokens = shortcutHelpKeyTokens(keys)
  const out = []
  tokens.forEach((token, index) => {
    if (token === '+') {
      out.push(h('span', {
        key: keyPrefix + '-sep-' + index, className: 'wp-shortcut-sep', 'aria-hidden': 'true',
      }, token))
    } else {
      out.push(h('kbd', { key: keyPrefix + '-key-' + index, className: 'wp-shortcut-kbd' }, token))
    }
    if (separator && index < tokens.length - 1 && token !== '+' && tokens[index + 1] !== '+') {
      out.push(h('span', {
        key: keyPrefix + '-alt-' + index, className: 'wp-shortcut-sep', 'aria-hidden': 'true',
      }, separator))
    }
  })
  return out
}

function shortcutHelpMergeRef(external, node) {
  if (typeof external === 'function') external(node)
  else if (external && typeof external === 'object') external.current = node
}

export function createShortcutHelp(React) {
  const h = React.createElement

  function ShortcutHelpButton(props) {
    const {
      open, onToggle, onClick, t, tooltip, panelId, buttonRef, triggerRef, ref: forwardedRef,
    } = props ?? {}
    const tr = typeof t === 'function' ? t : key => key
    const label = tr('shortcutsOpen')
    const externalRefs = [buttonRef, triggerRef, forwardedRef]
    const assignRef = node => {
      for (const external of externalRefs) shortcutHelpMergeRef(external, node)
    }
    const handleClick = event => {
      if (typeof onToggle === 'function') onToggle(event)
      else if (typeof onClick === 'function') onClick(event)
    }
    const button = h('button', {
      type: 'button',
      className: 'wp-shortcut-trigger',
      'aria-label': label,
      'aria-expanded': open === true,
      'aria-controls': open === true ? (panelId ?? SHORTCUT_HELP_PANEL_ID) : undefined,
      title: tooltip ? undefined : label,
      ref: assignRef,
      onClick: handleClick,
    }, h('span', { className: 'wp-shortcut-trigger-glyph', 'aria-hidden': 'true' }, '?'))
    if (tooltip && (typeof tooltip === 'function' || typeof tooltip === 'object')) {
      return h(tooltip, {
        label, side: 'bottom', align: 'end', delayMs: 250, maxWidth: 220,
      }, button)
    }
    return button
  }

  function ShortcutHelpPanel(props) {
    const {
      t, onClose, id, panelRef, ref: forwardedRef, shortcutKeys, autoFocus = true,
    } = props ?? {}
    const tr = typeof t === 'function' ? t : key => key
    const panelId = id ?? SHORTCUT_HELP_PANEL_ID
    const titleId = panelId + '-title'
    const containerRef = React.useRef(null)
    const assignRef = node => {
      containerRef.current = node
      shortcutHelpMergeRef(panelRef, node)
      shortcutHelpMergeRef(forwardedRef, node)
    }

    React.useEffect(() => {
      if (autoFocus === false) return
      const node = containerRef.current
      if (node && typeof node.focus === 'function') node.focus()
    }, [])

    const handleKeyDown = event => {
      if (event?.key !== 'Escape' || event?.defaultPrevented) return
      event.preventDefault?.()
      event.stopPropagation?.()
      if (typeof onClose === 'function') onClose()
    }

    const globalKeys = shortcutHelpKeyTokens(shortcutKeys)
    const rows = SHORTCUT_HELP_ROWS.map(row => h('div', {
      key: row.id, className: 'wp-shortcut-row', 'data-wp-shortcut-row': row.id,
    },
    h('dt', { className: 'wp-shortcut-keys' }, ...shortcutHelpKeys(row.keys, h, row.id, row.separator)),
    h('dd', { className: 'wp-shortcut-desc' }, tr(row.labelKey))))
    if (globalKeys.length > 0) {
      rows.push(h('div', {
        key: 'global', className: 'wp-shortcut-row wp-shortcut-row-global', 'data-wp-shortcut-row': 'global',
      },
      h('dt', { className: 'wp-shortcut-keys' }, ...shortcutHelpKeys(globalKeys, h, 'global')),
      h('dd', { className: 'wp-shortcut-desc' }, tr('shortcutsGlobal'))))
    }

    return h('section', {
      id: panelId,
      className: 'wp-shortcut-help',
      'aria-labelledby': titleId,
      tabIndex: -1,
      ref: assignRef,
      onKeyDown: handleKeyDown,
    },
    h('div', { className: 'wp-shortcut-help-head' },
      h('h2', { id: titleId, className: 'wp-shortcut-help-title' }, tr('shortcutsTitle')),
      h('button', {
        type: 'button',
        className: 'wp-shortcut-close',
        'aria-label': tr('shortcutsClose'),
        onClick: () => { if (typeof onClose === 'function') onClose() },
      }, h('span', { 'aria-hidden': 'true' }, '×'))),
    h('dl', { className: 'wp-shortcut-list' }, ...rows),
    globalKeys.length > 0
      ? h('p', { className: 'wp-shortcut-note' }, tr('shortcutsGlobalNote'))
      : null)
  }

  return { ShortcutHelpButton, ShortcutHelpPanel }
}

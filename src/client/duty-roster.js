/**
 * Searchable, filterable roster of every on-duty agent. Replaces the old
 * overflow-only list; the detail card stays owned by the client runtime.
 */
import { countRoster, filterRoster, normalizeRosterQuery, rosterStatus } from './roster-model.js'
import { nextRovingIndex, rovingTabIndex } from './duty-keyboard.js'

export const DUTY_ROSTER_CSS = `
.wp-roster{display:flex;flex-direction:column;gap:8px;min-width:0;box-sizing:border-box;max-width:620px;margin:8px auto 0;padding:10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px}
.wp-roster-head{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;min-width:0}
.wp-roster-title{margin:0;color:var(--dsw-alias-label-primary);font-size:12px;font-weight:600;line-height:18px}
.wp-roster-count{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;font-variant-numeric:tabular-nums}
.wp-roster-tools{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;min-width:0}
.wp-roster-filters{display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px;min-width:0}
.wp-roster-filter{display:inline-flex;align-items:center;gap:4px;box-sizing:border-box;min-height:28px;margin:0;padding:4px 8px;border:1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 48%, transparent);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:16px;cursor:pointer;-webkit-appearance:none;appearance:none}
.wp-roster-filter:hover{background:var(--dsw-alias-interactive-bg-hover)}
.wp-roster-filter[aria-pressed="true"]{border-color:var(--dsw-alias-state-business-primary);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.wp-roster-filter-count{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.wp-roster-search{display:flex;align-items:center;gap:4px;flex:1 1 140px;min-width:0}
.wp-roster-input{flex:1 1 auto;min-width:0;box-sizing:border-box;min-height:28px;margin:0;padding:4px 8px;border:1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 48%, transparent);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:16px;-webkit-appearance:none;appearance:none}
.wp-roster-input::placeholder{color:var(--dsw-alias-label-secondary);opacity:1}
.wp-roster-input::-webkit-search-cancel-button,.wp-roster-input::-webkit-search-decoration{-webkit-appearance:none;appearance:none}
.wp-roster-clear{display:inline-flex;align-items:center;justify-content:center;flex:none;box-sizing:border-box;width:28px;height:28px;margin:0;padding:0;border:1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 48%, transparent);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:15px;line-height:1;cursor:pointer}
.wp-roster-clear:hover{background:var(--dsw-alias-interactive-bg-hover)}
.wp-roster-list{display:flex;flex-direction:column;gap:2px;min-width:0;margin:0;padding:0;list-style:none}
.wp-roster-item{min-width:0;margin:0;padding:0}
.wp-roster-row{display:flex;align-items:center;gap:6px;box-sizing:border-box;width:100%;min-width:0;min-height:36px;margin:0;padding:6px 8px;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;text-align:left;cursor:pointer;-webkit-appearance:none;appearance:none}
.wp-roster-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
.wp-roster-row[data-selected="true"]{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-interactive-bg-hover)}
.wp-roster-dot{display:inline-block;flex:none;width:6px;height:6px;border-radius:3px;background:var(--dsw-alias-label-tertiary)}
.wp-roster-row[data-tone="wait"] .wp-roster-dot{background:var(--dsw-alias-state-warn-primary)}
.wp-roster-row[data-tone="run"] .wp-roster-dot{background:var(--dsw-alias-state-business-primary)}
.wp-roster-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wp-roster-status{flex:none;color:var(--dsw-alias-label-secondary);font-size:12px;white-space:nowrap}
.wp-roster-empty-wrap{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;min-width:0}
.wp-roster-empty{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.wp-roster-reset{box-sizing:border-box;min-height:28px;margin:0;padding:4px 8px;border:1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 48%, transparent);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:16px;cursor:pointer}
.wp-roster-reset:hover{background:var(--dsw-alias-interactive-bg-hover)}
.wp-roster-title:focus-visible,.wp-roster-row:focus-visible,.wp-roster-filter:focus-visible,.wp-roster-input:focus-visible,.wp-roster-clear:focus-visible,.wp-roster-reset:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
@media(pointer:coarse){.wp-roster-row{min-height:44px}.wp-roster-input{min-height:44px;font-size:16px}.wp-roster-clear{width:44px;height:44px}.wp-roster-filter,.wp-roster-reset{min-height:44px}}
`

const DUTY_ROSTER_SR_ONLY = {
  position: 'absolute', width: 1, height: 1, padding: 0, margin: -1,
  overflow: 'hidden', clip: 'rect(0, 0, 0, 0)', whiteSpace: 'nowrap', border: 0,
}

const DUTY_ROSTER_FILTERS = [
  { value: 'all', labelKey: 'rosterAll', countKey: 'all' },
  { value: 'waiting', labelKey: 'rosterWaiting', countKey: 'waiting' },
  { value: 'working', labelKey: 'rosterWorking', countKey: 'working' },
]

let dutyRosterSequence = 0

function dutyRosterIsEditable(target) {
  if (!target || typeof target !== 'object') return false
  const tag = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : ''
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (target.isContentEditable === true) return true
  if (typeof target.getAttribute === 'function') {
    const editable = target.getAttribute('contenteditable')
    if (editable === '' || editable === 'true' || editable === 'plaintext-only') return true
  }
  if (typeof target.closest === 'function') {
    try {
      if (target.closest('.xterm')) return true
    } catch {
      // ignore selector failures from synthetic targets
    }
  }
  return false
}

function dutyRosterEventValue(event) {
  return String(event?.currentTarget?.value ?? event?.target?.value ?? '')
}

function dutyRosterRowIndex(target) {
  let node = target
  if (node && typeof node.closest === 'function') {
    try {
      node = node.closest('[data-wp-roster-row]') ?? node
    } catch {
      // ignore selector failures from synthetic targets
    }
  }
  const raw = node?.dataset?.wpRosterRow ?? node?.getAttribute?.('data-wp-roster-row')
  if (raw === undefined || raw === null || raw === '') return null
  const index = Number(raw)
  return Number.isInteger(index) && index >= 0 ? index : null
}

export function createDutyRoster(React) {
  const h = React.createElement

  function DutyRoster(props) {
    const {
      rootId, rows, selectedId, loading, error, nameOf, t, onSelect, searchInputRef, detailId,
    } = props ?? {}
    const tr = typeof t === 'function' ? t : key => key
    const list = Array.isArray(rows) ? rows : []
    const [filter, setFilter] = React.useState('all')
    const [query, setQuery] = React.useState('')
    const [focusedId, setFocusedId] = React.useState(null)
    const rootRef = React.useRef(rootId)
    const staleRoot = rootRef.current !== rootId
    const activeFilter = staleRoot ? 'all' : filter
    const activeQuery = staleRoot ? '' : query
    const idRef = React.useRef(null)
    if (idRef.current === null) idRef.current = 'wp-roster-' + (++dutyRosterSequence)
    const titleId = idRef.current + '-title'
    const listId = idRef.current + '-list'
    const inputRef = React.useRef(null)
    const listRef = React.useRef(null)
    const titleRef = React.useRef(null)
    const focusedRowIdRef = React.useRef(null)
    const wasEmptyRef = React.useRef(list.length === 0)
    const prevVisibleIdsRef = React.useRef([])

    const visible = filterRoster(list, { query: activeQuery, status: activeFilter }, nameOf)
    const counts = countRoster(list)
    const liveAnnounce = activeFilter !== 'all' || normalizeRosterQuery(activeQuery) !== ''
    const visibleKey = visible.map(row => row.id).join('\u0000')
    const selectedVisibleIndex = visible.findIndex(row => row.id === selectedId)
    const focusedVisibleIndex = staleRoot ? -1 : visible.findIndex(row => row.id === focusedId)
    const activeRowIndex = focusedVisibleIndex >= 0
      ? focusedVisibleIndex
      : (selectedVisibleIndex >= 0 ? selectedVisibleIndex : 0)

    const getName = entry => {
      if (typeof nameOf === 'function') return String(nameOf(entry) ?? '')
      const agent = entry?.agent
      if (typeof agent?.name === 'string' && agent.name !== '') return agent.name
      if (typeof agent?.label === 'string' && agent.label !== '') return agent.label
      if (agent?.depth === 0) return tr('mainAgent')
      return typeof agent?.id === 'string' ? agent.id.slice(0, 8) : '?'
    }

    const focusSearch = () => {
      if (inputRef.current && typeof inputRef.current.focus === 'function') inputRef.current.focus()
    }

    const focusRowAt = index => {
      if (!Number.isInteger(index) || index < 0 || index >= visible.length) return
      const root = listRef.current
      if (!root || typeof root.querySelector !== 'function') return
      let target = null
      try {
        target = root.querySelector('[data-wp-roster-row="' + index + '"]')
      } catch {
        target = null
      }
      if (target && typeof target.focus === 'function') target.focus()
    }

    // Root switch: ignore stale filter/query for the first render, then reset.
    React.useEffect(() => {
      if (rootRef.current === rootId) return
      rootRef.current = rootId
      const hadRowFocus = focusedRowIdRef.current !== null
      focusedRowIdRef.current = null
      setFocusedId(null)
      setFilter('all')
      setQuery('')
      // 根会话切换会替换所有行；原本聚焦行时把焦点落到新名册首行或标题，不掉到 body。
      if (hadRowFocus) {
        if (visible.length > 0) focusRowAt(0)
        else if (titleRef.current && typeof titleRef.current.focus === 'function') titleRef.current.focus()
      }
    }, [rootId])

    // The next shift starts clean after everyone has left.
    React.useEffect(() => {
      const wasEmpty = wasEmptyRef.current
      wasEmptyRef.current = list.length === 0
      if (!wasEmpty && list.length === 0) {
        setFocusedId(null)
        setFilter('all')
        setQuery('')
      }
    }, [list.length])

    // If the focused row left while focused, move focus to the row now at the
    // same position, or to the heading when the list is empty. Never body.
    React.useEffect(() => {
      const prevIds = prevVisibleIdsRef.current
      const nextIds = visible.map(row => row.id)
      prevVisibleIdsRef.current = nextIds
      const focusedId = focusedRowIdRef.current
      if (focusedId === null) return
      if (nextIds.includes(focusedId)) return
      focusedRowIdRef.current = null
      const previousIndex = prevIds.indexOf(focusedId)
      const nextIndex = Math.min(previousIndex >= 0 ? previousIndex : 0, nextIds.length - 1)
      if (nextIndex >= 0) focusRowAt(nextIndex)
      else if (titleRef.current && typeof titleRef.current.focus === 'function') titleRef.current.focus()
    }, [visibleKey])

    const assignSearchRef = node => {
      inputRef.current = node
      const external = searchInputRef
      if (typeof external === 'function') external(node)
      else if (external && typeof external === 'object') external.current = node
    }

    const onSearchChange = event => {
      setQuery(dutyRosterEventValue(event))
    }

    const onSearchKeyDown = event => {
      if (event?.key !== 'Escape' || activeQuery === '') return
      event.preventDefault?.()
      event.stopPropagation?.()
      setQuery('')
    }

    const clearSearch = () => {
      setQuery('')
      focusSearch()
    }

    const resetFilters = () => {
      setFilter('all')
      setQuery('')
      focusSearch()
    }

    const onSectionKeyDown = event => {
      if (event?.key !== '/' || event?.ctrlKey || event?.metaKey || event?.altKey
        || event?.isComposing || event?.defaultPrevented) return
      if (dutyRosterIsEditable(event.target)) return
      event.preventDefault?.()
      focusSearch()
    }

    const onListKeyDown = event => {
      if (event?.ctrlKey || event?.metaKey || event?.altKey || event?.isComposing || event?.defaultPrevented) return
      const key = event?.key
      if (key !== 'ArrowUp' && key !== 'ArrowDown' && key !== 'Home' && key !== 'End') return
      const index = dutyRosterRowIndex(event.target)
      if (index === null || index >= visible.length) return
      const next = nextRovingIndex(index, visible.length, key)
      if (next === null) return
      event.preventDefault?.()
      focusRowAt(next)
    }

    const onListBlur = event => {
      const next = event?.relatedTarget
      const root = listRef.current
      if (next && root && typeof root.contains === 'function' && root.contains(next)) return
      focusedRowIdRef.current = null
    }

    let emptyText = null
    let showReset = false
    if (visible.length === 0) {
      if (list.length === 0) {
        emptyText = error === true ? tr('projectionError') : loading === true ? tr('preparing') : tr('empty')
      } else if (normalizeRosterQuery(activeQuery) !== '') {
        emptyText = tr('rosterNoMatch')
        showReset = true
      } else if (activeFilter === 'waiting') {
        emptyText = tr('rosterNoWaiting')
        showReset = true
      } else if (activeFilter === 'working') {
        emptyText = tr('rosterNoWorking')
        showReset = true
      } else {
        emptyText = tr('empty')
        showReset = true
      }
    }

    const filterButtons = DUTY_ROSTER_FILTERS.map(item => h('button', {
      key: item.value,
      type: 'button',
      className: 'wp-roster-filter',
      'data-wp-roster-filter': item.value,
      'aria-pressed': activeFilter === item.value,
      'aria-controls': listId,
      onClick: () => setFilter(item.value),
    }, tr(item.labelKey), h('span', { className: 'wp-roster-filter-count' }, String(counts[item.countKey]))))

    const rowElements = visible.map((entry, index) => {
      const status = rosterStatus(entry.activity)
      const name = getName(entry)
      const selected = selectedId !== undefined && selectedId !== null && entry.id === selectedId
      return h('li', { key: entry.id, className: 'wp-roster-item' },
        h('button', {
          type: 'button',
          className: 'wp-roster-row',
          'data-wp-roster-row': String(index),
          'data-wp-roster-id': entry.id,
          'data-tone': status.tone,
          'data-status': status.key,
          'data-selected': selected ? 'true' : undefined,
          tabIndex: rovingTabIndex(activeRowIndex, visible.length, index),
          'aria-expanded': selected,
          'aria-controls': selected && typeof detailId === 'string' && detailId !== '' ? detailId : undefined,
          'aria-label': tr('rosterOpen', { name, status: tr(status.key) }),
          onClick: event => {
            if (typeof onSelect === 'function') onSelect(entry.id, event?.currentTarget ?? event?.target)
          },
          onFocus: () => {
            focusedRowIdRef.current = entry.id
            if (focusedId !== entry.id) setFocusedId(entry.id)
          },
        },
        h('span', { className: 'wp-roster-dot', 'aria-hidden': 'true' }),
        h('span', { className: 'wp-roster-name' }, name),
        h('span', { className: 'wp-roster-status' }, tr(status.key))))
    })

    return h('section', {
      className: 'wp-roster',
      'aria-labelledby': titleId,
      'aria-busy': loading === true ? 'true' : undefined,
      onKeyDown: onSectionKeyDown,
    },
    h('div', { className: 'wp-roster-head' },
      h('h2', { id: titleId, className: 'wp-roster-title', tabIndex: -1, ref: titleRef }, tr('rosterTitle')),
      h('span', { className: 'wp-roster-count' }, tr('rosterCount', { count: counts.all }))),
    h('div', { className: 'wp-roster-tools' },
      h('div', { className: 'wp-roster-filters', role: 'group', 'aria-label': tr('rosterFilters') }, ...filterButtons),
      h('div', { className: 'wp-roster-search' },
        h('input', {
          ref: assignSearchRef,
          type: 'search',
          className: 'wp-roster-input',
          value: activeQuery,
          placeholder: tr('rosterSearchPlaceholder'),
          'aria-label': tr('rosterSearchLabel'),
          'aria-controls': listId,
          autoComplete: 'off',
          spellCheck: false,
          onChange: onSearchChange,
          onKeyDown: onSearchKeyDown,
        }),
        activeQuery !== ''
          ? h('button', {
            type: 'button', className: 'wp-roster-clear', 'aria-label': tr('rosterClearSearch'), onClick: clearSearch,
          }, h('span', { 'aria-hidden': 'true' }, '×'))
          : null)),
    h('span', {
      // 未筛选/未搜索时不播报人数变化；结果提醒与 DutyBar 负责其余播报。
      className: 'wp-roster-live', role: liveAnnounce ? 'status' : undefined,
      'aria-live': liveAnnounce ? 'polite' : 'off', 'aria-atomic': liveAnnounce ? 'true' : undefined,
      style: DUTY_ROSTER_SR_ONLY,
    }, tr('rosterShown', { shown: visible.length, total: list.length })),
    visible.length > 0
      ? h('ul', {
        id: listId, className: 'wp-roster-list', ref: listRef, onKeyDown: onListKeyDown, onBlur: onListBlur,
      }, ...rowElements)
      : h('div', { id: listId, className: 'wp-roster-empty-wrap' },
        h('p', { className: 'wp-roster-empty' }, emptyText),
        showReset
          ? h('button', { type: 'button', className: 'wp-roster-reset', onClick: resetFilters }, tr('rosterReset'))
          : null))
  }

  return DutyRoster
}

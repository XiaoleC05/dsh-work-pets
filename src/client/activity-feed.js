/** In-page, non-live history of duty events observed since the office opened. */
import { ACTIVITY_PREVIEW_COUNT, formatClock } from './activity-log.js'

export const ACTIVITY_FEED_CSS = `
.wp-activity{display:flex;flex-direction:column;gap:6px;min-width:0;box-sizing:border-box;max-width:620px;margin:8px auto 0;padding:10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px}
.wp-activity-head{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;min-width:0}
.wp-activity-title{margin:0;color:var(--dsw-alias-label-primary);font-size:12px;font-weight:600;line-height:18px}
.wp-activity-count{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;font-variant-numeric:tabular-nums}
.wp-activity-clear,.wp-activity-more{box-sizing:border-box;min-height:28px;margin:0;padding:4px 8px;border:1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 48%, transparent);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:16px;cursor:pointer}
.wp-activity-clear{margin-left:auto}
.wp-activity-clear:hover,.wp-activity-more:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.wp-activity-more{align-self:flex-start}
.wp-activity-hint{margin:0;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;overflow-wrap:anywhere}
.wp-activity-list{display:flex;flex-direction:column;gap:2px;min-width:0;margin:0;padding:0;list-style:none}
.wp-activity-item{display:flex;align-items:baseline;gap:8px;min-width:0;margin:0;padding:2px 0}
.wp-activity-time{flex:none;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;font-variant-numeric:tabular-nums}
.wp-activity-text{flex:1 1 auto;min-width:0;color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;overflow-wrap:anywhere}
.wp-activity-empty{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.wp-activity-title:focus-visible,.wp-activity-clear:focus-visible,.wp-activity-more:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
@media(pointer:coarse){.wp-activity-clear,.wp-activity-more{min-height:44px}}
`

let activityFeedSequence = 0

function activityFeedAgentName(agent, t) {
  if (typeof agent?.name === 'string' && agent.name !== '') return agent.name
  if (typeof agent?.label === 'string' && agent.label !== '') return agent.label
  if (agent?.depth === 0) return t('mainAgent')
  return typeof agent?.id === 'string' ? agent.id.slice(0, 8) : '?'
}

function activityFeedOutcomeKey(ended) {
  switch (ended) {
    case 'done': return 'endedDone'
    case 'failed': return 'endedFailed'
    case 'cancelled': return 'endedCancelled'
    case 'blocked': return 'endedBlocked'
    default: return null
  }
}

function activityFeedText(entry, t) {
  const name = activityFeedAgentName(entry?.agent, t)
  switch (entry?.type) {
    case 'arrived': return t('activityArrived', { name })
    case 'waiting': return t('activityWaiting', { name })
    case 'resumed': return t('activityResumed', { name })
    case 'newTurn': return t('activityNewTurn', { name })
    case 'outcome': {
      const key = activityFeedOutcomeKey(entry.ended)
      return key ? t('completionNotice', { name, status: t(key) }) : name
    }
    default: return name
  }
}

function activityFeedIso(at) {
  return new Date(Number.isFinite(at) ? at : 0).toISOString()
}

export function createActivityFeed(React) {
  const h = React.createElement

  function ActivityFeed(props) {
    const { entries, t, onClear } = props ?? {}
    const tr = typeof t === 'function' ? t : key => key
    const list = Array.isArray(entries) ? entries : []
    const [showAll, setShowAll] = React.useState(false)
    const headingRef = React.useRef(null)
    const idRef = React.useRef(null)
    if (idRef.current === null) idRef.current = 'wp-activity-' + (++activityFeedSequence)
    const titleId = idRef.current + '-title'
    const listId = idRef.current + '-list'
    const canExpand = list.length > ACTIVITY_PREVIEW_COUNT
    const expanded = showAll && canExpand
    const visible = expanded ? list : list.slice(0, ACTIVITY_PREVIEW_COUNT)

    React.useEffect(() => {
      if (!canExpand && showAll) setShowAll(false)
    }, [canExpand, showAll])

    const clear = () => {
      if (typeof onClear === 'function') onClear()
      if (headingRef.current && typeof headingRef.current.focus === 'function') headingRef.current.focus()
    }

    return h('section', {
      className: 'wp-activity', 'aria-labelledby': titleId,
    },
    h('div', { className: 'wp-activity-head' },
      h('h2', {
        id: titleId, className: 'wp-activity-title', tabIndex: -1, ref: headingRef,
      }, tr('activityTitle')),
      h('span', { className: 'wp-activity-count' }, String(list.length)),
      list.length > 0
        ? h('button', { type: 'button', className: 'wp-activity-clear', onClick: clear }, tr('activityClear'))
        : null),
    h('p', { className: 'wp-activity-hint' }, tr('activityHint')),
    list.length === 0
      ? h('p', { className: 'wp-activity-empty' }, tr('activityEmpty'))
      : h('ol', { id: listId, className: 'wp-activity-list' },
        ...visible.map((entry, index) => h('li', {
          key: entry?.key ?? ('entry-' + index),
          className: 'wp-activity-item',
          'data-type': entry?.type,
        },
        h('time', {
          className: 'wp-activity-time',
          dateTime: activityFeedIso(entry?.at),
        }, formatClock(entry?.at)),
        h('span', { className: 'wp-activity-text' }, activityFeedText(entry, tr))))),
    canExpand
      ? h('button', {
        type: 'button',
        className: 'wp-activity-more',
        'aria-expanded': expanded,
        'aria-controls': listId,
        onClick: () => setShowAll(value => !value),
      }, expanded ? tr('activityShowLess') : tr('activityShowAll', { count: list.length }))
      : null)
  }

  return ActivityFeed
}

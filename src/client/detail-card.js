export function createDetailComponents(React, MANIFEST, ASSET_IMAGES, formatDuration) {
  const h = React.createElement
  const img = path => ASSET_IMAGES[path] || ''
  const FALLBACK_TONE = {
    fur: '#b88b67', furLight: '#e0bea0', furDark: '#7e5b40',
    belly: '#f5e6d6', accent: '#e07055', ink: '#3b2b24',
  }
  const DC_TONE = {
    wait: 'var(--dsw-alias-state-warn-primary)',
    run: 'var(--dsw-alias-state-business-primary)',
    done: 'var(--dsw-alias-state-success-primary)',
    failed: 'var(--dsw-alias-state-error-primary)',
    idle: 'var(--dsw-alias-label-tertiary)',
  }
  let dcIdSeq = 0

  function restoreDetailFocus(trigger, fallback) {
    if (trigger?.isConnected && typeof trigger.focus === 'function') {
      trigger.focus()
      return
    }
    if (fallback?.isConnected && typeof fallback.focus === 'function') fallback.focus()
  }

  function statusOf(activity) {
    if (activity?.waiting) return { key: 'wait', tone: DC_TONE.wait }
    if (activity?.active) return { key: activity.action ?? 'think', tone: DC_TONE.run }
    switch (activity?.ended) {
      case 'done': return { key: 'endedDone', tone: DC_TONE.done }
      case 'failed': return { key: 'endedFailed', tone: DC_TONE.failed }
      case 'cancelled': return { key: 'endedCancelled', tone: DC_TONE.idle }
      case 'blocked': return { key: 'endedBlocked', tone: DC_TONE.wait }
      default: return { key: 'idle', tone: DC_TONE.idle }
    }
  }

  function agentName(agent, t) {
    if (typeof agent?.name === 'string' && agent.name !== '') return agent.name
    if (typeof agent?.label === 'string' && agent.label !== '') return agent.label
    if (agent?.depth === 0) return t('mainAgent')
    return typeof agent?.id === 'string' ? agent.id.slice(0, 8) : '?'
  }

  function useNow(enabled) {
    const [now, setNow] = React.useState(() => Date.now())
    React.useEffect(() => {
      if (!enabled) return undefined
      let timer = null
      const start = () => {
        if (timer === null && document.visibilityState !== 'hidden') {
          timer = setInterval(() => setNow(Date.now()), 1000)
        }
      }
      const stop = () => {
        if (timer !== null) {
          clearInterval(timer)
          timer = null
        }
      }
      const onVis = () => {
        if (document.visibilityState === 'hidden') stop()
        else {
          setNow(Date.now())
          start()
        }
      }
      start()
      document.addEventListener('visibilitychange', onVis)
      return () => {
        stop()
        document.removeEventListener('visibilitychange', onVis)
      }
    }, [enabled])
    return now
  }

  function Portrait({ species, action }) {
    const actor = MANIFEST.actors?.[species]
    const tone = actor?.tone ?? FALLBACK_TONE
    const clips = actor?.art?.clips
    const path = clips?.[action] || clips?.think
    const clip = path ? img(path) : ''
    if (clip) {
      return h('div', {
        'aria-hidden': 'true',
        style: {
          flex: 'none', width: 60, height: 72, display: 'flex', alignItems: 'center',
          justifyContent: 'center', borderRadius: 14, overflow: 'hidden',
          background: 'var(--dsw-alias-bg-layer-1)',
        },
      }, h('img', {
        src: clip, alt: '', draggable: false,
        style: { width: '100%', height: '100%', objectFit: 'contain', display: 'block' },
      }))
    }
    // 无人工作品时的非像素 2.5D 占位头像；按物种色板生成，不读取雪碧图。
    return h('div', {
      className: 'wp-portrait-fallback', 'aria-hidden': 'true',
      style: {
        flex: 'none', position: 'relative', width: 56, height: 64, borderRadius: 20,
        overflow: 'hidden', background: `radial-gradient(circle at 35% 24%, ${tone.furLight}, ${tone.fur} 62%, ${tone.furDark})`,
        boxShadow: 'inset -4px -6px 10px rgba(55, 32, 18, 0.15), inset 3px 3px 6px rgba(255, 255, 255, 0.25)',
      },
    },
    h('span', { style: { position: 'absolute', left: 7, top: 5, width: 14, height: 14, borderRadius: '50%', background: tone.furDark } }),
    h('span', { style: { position: 'absolute', right: 7, top: 5, width: 14, height: 14, borderRadius: '50%', background: tone.furDark } }),
    h('span', { style: { position: 'absolute', left: 16, top: 27, width: 5, height: 7, borderRadius: '50%', background: tone.ink } }),
    h('span', { style: { position: 'absolute', right: 16, top: 27, width: 5, height: 7, borderRadius: '50%', background: tone.ink } }),
    h('span', { style: { position: 'absolute', left: 20, top: 38, width: 16, height: 11, borderRadius: '50%', background: tone.belly, opacity: 0.9 } }),
    h('span', { style: { position: 'absolute', left: '50%', bottom: 5, transform: 'translateX(-50%)', width: 38, height: 10, borderRadius: 7, background: tone.accent, boxShadow: 'inset 0 -3px 4px rgba(60, 25, 20, 0.18)' } }))
  }

  const dcButton = primary => ({
    font: 'inherit', fontSize: 12, padding: '4px 10px', minHeight: 44, borderRadius: 6, cursor: 'pointer',
    border: '1px solid var(--dsw-alias-border-l2)',
    background: primary ? 'var(--dsw-alias-button-primary-fill)' : 'transparent',
    color: primary ? 'var(--dsw-alias-label-primary-inverted)' : 'var(--dsw-alias-label-primary)',
  })

  function DetailCard(props) {
    const { agent, activity, seat, species, t, onClose, onGoto, todos, visible,
      returnFocusRef, fallbackFocusRef, id } = props
    const ref = React.useRef(null)
    const closeRef = React.useRef(onClose)
    closeRef.current = onClose
    const focusedAgentRef = React.useRef(null)
    const idRef = React.useRef(null)
    if (idRef.current === null) idRef.current = `wp-detail-${++dcIdSeq}`
    const titleId = idRef.current
    React.useEffect(() => {
      if (visible && focusedAgentRef.current !== agent?.id) {
        ref.current?.focus()
        focusedAgentRef.current = agent?.id
      }
    }, [agent?.id, visible])
    React.useEffect(() => {
      if (visible !== true || typeof document === 'undefined') return undefined
      const onDocumentKeyDown = event => {
        if (event.key !== 'Escape' || event.defaultPrevented) return
        event.stopPropagation()
        event.preventDefault()
        closeRef.current?.()
      }
      document.addEventListener('keydown', onDocumentKeyDown)
      return () => document.removeEventListener('keydown', onDocumentKeyDown)
    }, [visible])
    React.useEffect(() => () => {
      restoreDetailFocus(returnFocusRef?.current, fallbackFocusRef?.current)
    }, [])

    const running = activity?.active === true
    const now = useNow(running && visible === true && Number.isFinite(activity?.since))
    const status = statusOf(activity)
    const name = agentName(agent, t)
    const portraitSpecies = species ?? seat?.species
    const portraitAction = running ? activity.action : (activity?.waiting ? 'wait' : 'think')
    const rows = [h('div', { key: 'status', style: { display: 'flex', alignItems: 'center', gap: 6 } },
      h('span', {
        'aria-hidden': 'true',
        style: { width: 8, height: 8, borderRadius: 4, background: status.tone, flex: 'none' },
      }),
      h('span', null, t(status.key)))]

    const durationRow = running && Number.isFinite(activity.since)
      ? h('div', { key: 'dur', 'aria-live': 'off' }, t('detailDuration', {
        duration: formatDuration(Math.max(0, now - activity.since)),
      })) : null
    const waitKind = running && activity?.waiting && typeof activity.waitKind === 'string'
      ? activity.waitKind : null
    if (waitKind && ['approval', 'question', 'plan-review', 'other'].includes(waitKind)) {
      rows.push(h('div', { key: 'waitKind' }, t('waitKind_' + waitKind)))
    }
    const callCount = running && Number.isSafeInteger(activity.callCount) && activity.callCount > 0
      ? activity.callCount : 0
    const failedCount = running && Number.isSafeInteger(activity.failedCount) && activity.failedCount > 0
      ? activity.failedCount : 0
    const statsRow = callCount > 0 || failedCount > 0
      ? h('div', { key: 'toolStats', 'aria-live': 'off' }, t('detailToolStats', {
        calls: callCount, failed: failedCount,
      })) : null
    if (running && todos && Number.isInteger(todos.done) && Number.isInteger(todos.total)) {
      rows.push(h('div', { key: 'todos' }, t('detailTodos', todos)))
    }
    if (running && activity.parallel > 1) {
      rows.push(h('div', { key: 'par' }, t('detailCalls', { count: activity.parallel })))
    }
    if (agent?.depth > 1) rows.push(h('div', { key: 'depth' }, t('detailDepth', { depth: agent.depth })))

    const onKeyDown = event => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      event.preventDefault()
      onClose()
    }

    return h('div', {
      ref, id, className: 'wp-detail-card', role: 'dialog', 'aria-modal': 'false',
      'aria-labelledby': titleId, tabIndex: -1, onKeyDown,
      style: {
        display: 'flex', flexDirection: 'column', gap: 8, padding: 10, marginTop: 8,
        borderRadius: 8, border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)', fontSize: 12,
      },
    },
    h('div', { style: { display: 'flex', gap: 10, alignItems: 'center' } },
      portraitSpecies ? h(Portrait, { species: portraitSpecies, action: portraitAction }) : null,
      h('div', { style: { minWidth: 0, flex: 1 } },
        h('div', {
          id: titleId,
          style: { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
        }, name),
        portraitSpecies ? h('div', { style: { color: 'var(--dsw-alias-label-secondary)' } }, t(`animal_${portraitSpecies}`)) : null)),
    h('div', {
      'aria-live': 'polite',
      style: { display: 'flex', flexDirection: 'column', gap: 4, color: 'var(--dsw-alias-label-secondary)' },
    }, rows),
    durationRow,
    statsRow,
    h('div', { style: { display: 'flex', gap: 6, justifyContent: 'flex-end' } },
      agent?.depth > 0 && typeof onGoto === 'function'
        ? h('button', { type: 'button', onClick: onGoto, style: dcButton(true) }, t('gotoChild'))
        : null,
      h('button', { type: 'button', onClick: onClose, style: dcButton(false) }, t('detailClose'))))
  }

  function OverflowList(props) {
    const { items, t, onSelect } = props
    if (!Array.isArray(items) || items.length === 0) return null
    return h('section', {
      'aria-label': t('overflow', { count: items.length }),
      style: { marginTop: 8, fontSize: 12, color: 'var(--dsw-alias-label-secondary)' },
    },
    h('div', { 'aria-hidden': 'true', style: { marginBottom: 4 } }, t('overflow', { count: items.length })),
    h('ul', { style: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 2 } },
      items.map(item => {
        const status = statusOf(item.activity)
        return h('li', { key: item.id },
          h('button', {
            className: 'wp-overflow-button',
            type: 'button', onClick: event => onSelect(item.id, event.currentTarget),
            style: {
              display: 'flex', alignItems: 'center', gap: 6, width: '100%', textAlign: 'left',
              font: 'inherit', padding: '3px 6px', minHeight: 44, borderRadius: 6, cursor: 'pointer',
              border: 'none', background: 'transparent', color: 'var(--dsw-alias-label-primary)',
            },
          },
          h('span', {
            'aria-hidden': 'true',
            style: { width: 6, height: 6, borderRadius: 3, background: status.tone, flex: 'none' },
          }),
          h('span', {
            style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
          }, item.name),
          h('span', { style: { color: 'var(--dsw-alias-label-tertiary)' } }, t(status.key))))
      })))
  }

  return { statusOf, agentName, restoreDetailFocus, DetailCard, OverflowList }
}

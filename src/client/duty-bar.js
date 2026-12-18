/** Top-of-office duty counters. Purely presentational: no focusable controls. */

export const DUTY_BAR_CSS = `
.wp-duty-bar{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;min-width:0;box-sizing:border-box;padding:8px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px}
.wp-duty-stats{display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px;min-width:0;margin:0;padding:0}
.wp-duty-stat{display:inline-flex;align-items:baseline;gap:5px;min-width:0;margin:0}
.wp-duty-stat-label{display:inline-flex;align-items:center;gap:5px;min-width:0;margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;white-space:nowrap}
.wp-duty-stat-value{margin:0;color:var(--dsw-alias-label-primary);font-size:12px;font-weight:600;line-height:18px;font-variant-numeric:tabular-nums}
.wp-duty-dot{display:inline-block;flex:none;width:6px;height:6px;border-radius:3px;background:var(--dsw-alias-label-tertiary)}
.wp-duty-stat[data-kind="waiting"] .wp-duty-dot{background:var(--dsw-alias-state-warn-primary)}
.wp-duty-stat[data-kind="working"] .wp-duty-dot{background:var(--dsw-alias-state-business-primary)}
.wp-duty-stat[data-kind="recent"] .wp-duty-dot{background:var(--dsw-alias-state-success-primary)}
.wp-duty-qualifier{flex:1 1 100%;min-width:0;margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.wp-duty-qualifier[data-kind="error"]{color:var(--dsw-alias-state-error-primary)}
`

const DUTY_BAR_SR_ONLY = {
  position: 'absolute', width: 1, height: 1, padding: 0, margin: -1,
  overflow: 'hidden', clip: 'rect(0, 0, 0, 0)', whiteSpace: 'nowrap', border: 0,
}

const DUTY_BAR_STATS = [
  { kind: 'waiting', labelKey: 'dutyWaiting' },
  { kind: 'working', labelKey: 'dutyWorking' },
  { kind: 'recent', labelKey: 'dutyRecent' },
]

function dutyBarCount(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0
}

export function createDutyBar(React) {
  const h = React.createElement

  function DutyBar(props) {
    const { summary, loading, error, t } = props ?? {}
    const tr = typeof t === 'function' ? t : key => key
    const counts = {
      waiting: dutyBarCount(summary?.waiting),
      working: dutyBarCount(summary?.working),
      recent: dutyBarCount(summary?.recent),
    }
    const isError = error === true
    const isLoading = !isError && loading === true
    const qualifierKey = isError ? 'projectionError' : isLoading ? 'preparing' : null
    return h('section', {
      className: 'wp-duty-bar',
      'aria-label': tr('dutyTitle'),
      'data-state': isError ? 'error' : isLoading ? 'loading' : 'normal',
    },
    h('dl', { className: 'wp-duty-stats' },
      ...DUTY_BAR_STATS.map(stat => h('div', {
        key: stat.kind, className: 'wp-duty-stat', 'data-kind': stat.kind,
      },
      h('dt', { className: 'wp-duty-stat-label' },
        h('span', { className: 'wp-duty-dot', 'aria-hidden': 'true' }),
        tr(stat.labelKey)),
      h('dd', { className: 'wp-duty-stat-value' }, String(counts[stat.kind]))))),
    qualifierKey
      ? h('p', isError
        ? { className: 'wp-duty-qualifier', 'data-kind': 'error', role: 'alert' }
        : {
          className: 'wp-duty-qualifier', 'data-kind': 'loading', role: 'status',
          'aria-live': 'polite', 'aria-atomic': 'true',
        }, tr(qualifierKey))
      : null,
    h('span', {
      // 有完成提醒时由提醒单独播报，概览静音，避免同一次结果触发两段 polite 播报。
      className: 'wp-duty-live', role: 'status', 'aria-live': counts.recent > 0 ? 'off' : 'polite',
      'aria-atomic': 'true',
      style: DUTY_BAR_SR_ONLY,
    }, tr('dutyLive', { working: counts.working, waiting: counts.waiting })))
  }

  return DutyBar
}

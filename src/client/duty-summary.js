/**
 * Duty overview counters derived from the existing office snapshot only.
 * Waiting and working are mutually exclusive; an active agent that has not
 * produced a view yet (`preparing`) still counts as working.
 */
export function summarizeDuty(office, noticeCount) {
  let waiting = 0
  let working = 0
  const busy = office?.busy
  if (busy && typeof busy.values === 'function') {
    for (const item of busy.values()) {
      if (item?.activity?.waiting === true) waiting++
      else working++
    }
  }
  const recent = typeof noticeCount === 'number' && Number.isFinite(noticeCount) && noticeCount > 0
    ? Math.trunc(noticeCount)
    : 0
  const active = waiting + working
  return { waiting, working, active, recent, allIdle: active === 0 && recent === 0 }
}

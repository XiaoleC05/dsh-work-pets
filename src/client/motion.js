/**
 * 2.5D 角色过渡：连续缓动、无 steps() 跳帧。
 * 状态身份优先用后端 turnId，旧投影无 turnId 时回退到 since。
 */

export function sameTurn(activity, outcome) {
  if (!activity || !outcome) return false
  if (activity.turnId != null && outcome.turnId != null) return activity.turnId === outcome.turnId
  return outcome.since === activity.since || activity.since === null
}

export function sameOutcome(a, b) {
  if (!a || !b || a.ended !== b.ended) return false
  if (a.turnId != null && b.turnId != null) return a.turnId === b.turnId
  return a.since === b.since
}

export function departure(previous, outcome) {
  if (!previous) return null
  if (outcome && sameTurn(previous.activity, outcome)) {
    if (outcome.ended === 'done') return 'cheer'
    if (outcome.ended === 'failed') return 'fail'
  }
  return 'leave'
}

export function actorAction(activityAction, transition) {
  if (transition === 'leave') return 'work'
  if (transition === 'cheer' || transition === 'fail') return transition
  if (activityAction === 'preparing') return 'think'
  return activityAction
}

export function nextTransition(action) {
  return action === 'cheer' || action === 'fail' ? 'leave' : null
}

export const TRANSITION_SPECS = Object.freeze({
  enter: { name: 'wp-enter', duration: 760, easing: 'cubic-bezier(0.2, 0.72, 0.18, 1)' },
  leave: { name: 'wp-leave', duration: 680, easing: 'cubic-bezier(0.4, 0, 0.8, 0.4)' },
  cheer: { name: 'wp-cheer', duration: 560, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)' },
  fail: { name: 'wp-fail', duration: 560, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)' },
})

/** 返回可直接写入 style.animation 的计划；减少动态效果时停用动画。 */
export function transitionPlan(kind, reduced = false, delay = 0) {
  const spec = TRANSITION_SPECS[kind]
  if (!spec) return { name: null, duration: 0, delay: 0, animation: 'none', fallbackMs: 0 }
  return {
    name: spec.name,
    duration: spec.duration,
    delay,
    animation: reduced ? 'none' : `${spec.name} ${spec.duration}ms ${spec.easing} ${delay}ms both`,
    fallbackMs: reduced ? 480 : Math.max(2400, spec.duration + delay + 900),
  }
}

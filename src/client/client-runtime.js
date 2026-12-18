import { actorAction, departure, nextTransition, sameOutcome, transitionPlan } from './motion.js'
import { currentWorkspace, recentWorkspaceSessions } from './session-panel.js'
import { childAddress } from './agent-tree.js'
import { createOfficeStore, mergeCompletionNotices, pruneCompletionNotices, shouldOfferSessionJump, shouldShowCompletionNotice } from './office-store.js'
import { planSeats } from './seat-plan.js'
import { createTooltip } from './tooltip.js'
import { polygonPoints, projectPoint, projectRect } from '../shared/iso.js'
import { actorAnchor, actorArtPath, buildStageObjects, fitStageScale, travelPlan } from './stage-model.js'
import { createDetailComponents } from './detail-card.js'
import { formatDuration } from './constants.js'
import { createController } from './office-controller.js'

export function createOfficeClient(React, MANIFEST, ASSET_IMAGES, zh, en) {
  const h = React.createElement
  const officeTooltip = createTooltip(React)
  const OfficeTooltip = officeTooltip.Tooltip
  const NS = 'workPets'
  const PLUGIN_ID = 'dsh-work-pets'
  const TAB_KIND = 'work-pets-office'
  const STAGE = MANIFEST.stage
  const PROJECTION = STAGE.projection
  const SCENE_W = STAGE.width
  const SCENE_H = STAGE.height
  const SEATS = MANIFEST.seats
  const ZONES = MANIFEST.zones
  const ACTORS = MANIFEST.actors
  const ENTRANCE = MANIFEST.entrance
  const TRANSITION_FALLBACK_MS = 2400
  const REDUCED_TRANSITION_MS = 480
  const SEAT_ORDER = new Map(SEATS.map((seat, index) => [seat.id, index]))
  const FALLBACK_TONE = {
    fur: '#b88b67', furLight: '#e0bea0', furDark: '#7e5b40',
    belly: '#f5e6d6', accent: '#e07055', ink: '#3b2b24',
  }
  const ZONE_TONES = {
    office: { fill: '#fae4cc', stroke: '#d6b38c', ink: '#8c6748' },
    tea: { fill: '#d2e9dd', stroke: '#91bfa8', ink: '#4d7765' },
    fitness: { fill: '#dbe4f2', stroke: '#a5b8d8', ink: '#566b8e' },
    rest: { fill: '#f5dcd5', stroke: '#d9a79b', ink: '#916159' },
    entrance: { fill: '#f8e4d2', stroke: '#d7a680', ink: '#8a6047' },
  }
  const { agentName, DetailCard, OverflowList } = createDetailComponents(
    React, MANIFEST, ASSET_IMAGES, formatDuration,
  )
  const srOnly = {
    position: 'absolute', width: 1, height: 1, padding: 0, margin: -1,
    overflow: 'hidden', clip: 'rect(0, 0, 0, 0)', whiteSpace: 'nowrap', border: 0,
  }
  let officeController

  function img(path) { return path ? (ASSET_IMAGES[path] || '') : '' }
  function stagePoint(x, y, z = 0) { return projectPoint({ x, y, z }, PROJECTION) }
  function stageQuad(rect, z = 0) { return projectRect(rect, PROJECTION, z) }
  function points(quad, digits = 1) { return polygonPoints(quad, digits) }

  const OFFICE_CSS = `
.wp-office-scene{color-scheme:light}
.wp-office-scene:focus,.wp-detail-card:focus{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
.wp-stage-host{position:relative;width:100%;margin:0 auto}
.wp-stage-frame{position:absolute;inset:0;border-radius:20px;overflow:hidden;border:1px solid rgba(130,101,74,.18);background:linear-gradient(155deg,#fbf6ef 0%,#f2e7da 55%,#e9dccb 100%);box-shadow:0 16px 38px rgba(86,59,37,.14),0 2px 6px rgba(86,59,37,.08)}
.wp-stage-art{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;display:block;pointer-events:none;user-select:none}
.wp-backdrop-svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.wp-stage-layer{position:absolute;inset:0;pointer-events:none}
.wp-world-item{position:absolute;inset:0;pointer-events:none}
.wp-desk-svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;display:block}
.wp-zone-chip{position:absolute;display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;background:rgba(255,251,246,.86);border:1px solid rgba(120,90,62,.13);box-shadow:0 2px 8px rgba(72,49,31,.08);color:#6d5846;font-size:11px;font-weight:600;line-height:16px;letter-spacing:.02em;white-space:nowrap;pointer-events:none;transform:translateY(-50%)}
.wp-zone-dot{width:6px;height:6px;border-radius:50%;display:inline-block}
.wp-actor-button{position:absolute;background:transparent;border:0;padding:0;margin:0;border-radius:22px;cursor:pointer;font:inherit;color:inherit;pointer-events:auto;-webkit-tap-highlight-color:transparent}
.wp-actor-button:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
.wp-actor-button:hover .wp-actor-visual,.wp-actor-button[data-selected=true] .wp-actor-visual{filter:drop-shadow(0 6px 8px rgba(86,55,34,.28)) brightness(1.03)}
.wp-actor-button[data-selected=true]{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px;background:rgba(255,255,255,.16)}
.wp-actor-visual{position:absolute;left:50%;width:0;height:0;transform-origin:0 0;pointer-events:none;transition:filter 160ms ease}
.wp-actor-travel{position:absolute;left:0;bottom:0;width:0;height:0;transform-origin:0 0;animation-play-state:var(--wp-play,running)}
.wp-actor-art{position:absolute;left:-43px;bottom:0;width:86px;height:110px;object-fit:contain;object-position:center bottom;display:block;pointer-events:none;user-select:none}
.wp-actor-label{position:absolute;left:50%;transform:translateX(-50%);display:inline-flex;align-items:center;gap:5px;max-width:148px;padding:2px 8px;border-radius:999px;background:rgba(255,252,247,.94);border:1px solid rgba(108,80,56,.14);box-shadow:0 2px 7px rgba(66,44,28,.13);color:#4f3c2e;font-size:11px;font-weight:600;line-height:16px;white-space:nowrap;pointer-events:none}
.wp-actor-label-text{overflow:hidden;text-overflow:ellipsis}
.wp-actor-state{width:6px;height:6px;border-radius:50%;flex:none}
.wp-clay{position:absolute;left:-44px;bottom:0;display:block;width:88px;height:112px;pointer-events:none;filter:drop-shadow(0 4px 5px rgba(80,52,32,.16))}
.wp-clay-shadow{position:absolute;left:13px;bottom:-2px;width:62px;height:16px;border-radius:50%;background:radial-gradient(ellipse at center,rgba(74,50,32,.32),rgba(74,50,32,0) 70%);z-index:0}
.wp-clay-body{position:absolute;left:18px;bottom:8px;width:52px;height:58px;border-radius:48% 48% 42% 42% / 42% 42% 58% 58%;background:radial-gradient(circle at 36% 24%,var(--wp-fur-light),var(--wp-fur) 58%,var(--wp-fur-dark));box-shadow:inset -5px -7px 10px rgba(50,30,18,.15),inset 4px 4px 8px rgba(255,255,255,.22);z-index:1}
.wp-clay-belly{position:absolute;left:15px;bottom:7px;width:22px;height:31px;border-radius:50%;background:var(--wp-belly);opacity:.88}
.wp-clay-head{position:absolute;left:7px;bottom:48px;width:74px;height:58px;border-radius:50% 50% 46% 46% / 52% 52% 48% 48%;background:radial-gradient(circle at 36% 24%,var(--wp-fur-light),var(--wp-fur) 65%,var(--wp-fur-dark));box-shadow:inset -6px -8px 10px rgba(50,30,18,.12),inset 4px 4px 8px rgba(255,255,255,.26);z-index:2}
.wp-clay-ear{position:absolute;top:-5px;width:20px;height:22px;border-radius:50%;background:var(--wp-fur-dark);box-shadow:inset 0 2px 4px rgba(255,255,255,.2)}
.wp-clay-ear-a{left:6px}.wp-clay-ear-b{right:6px}
.wp-clay-eye{position:absolute;top:26px;width:6px;height:8px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff 0 14%,var(--wp-ink) 20%);z-index:2;animation:wp-blink 5.6s ease-in-out infinite}
.wp-clay-eye-a{left:18px}.wp-clay-eye-b{right:18px}
.wp-clay-muzzle{position:absolute;left:22px;bottom:8px;width:30px;height:19px;border-radius:50%;background:var(--wp-belly);opacity:.96;z-index:1}
.wp-clay-nose{position:absolute;left:10px;top:4px;width:10px;height:6px;border-radius:50%;background:var(--wp-ink);opacity:.82}
.wp-clay-cheek{position:absolute;bottom:17px;width:10px;height:6px;border-radius:50%;background:rgba(226,112,92,.36);z-index:2}
.wp-clay-cheek-a{left:6px}.wp-clay-cheek-b{right:6px}
.wp-clay-scarf{position:absolute;left:15px;bottom:44px;width:58px;height:13px;border-radius:8px;background:linear-gradient(180deg,rgba(255,255,255,.22),rgba(255,255,255,0) 40%),var(--wp-accent);box-shadow:inset 0 -3px 4px rgba(65,28,20,.2),0 2px 3px rgba(65,38,22,.18);z-index:3}
.wp-clay-scarf::after{content:'';position:absolute;right:5px;bottom:-10px;width:10px;height:16px;border-radius:4px;background:var(--wp-accent);transform:rotate(-8deg);box-shadow:inset -2px -2px 3px rgba(65,28,20,.18)}
.wp-clay-paw{position:absolute;bottom:24px;width:15px;height:11px;border-radius:50%;background:var(--wp-fur-dark);z-index:3}
.wp-clay-paw-a{left:12px}.wp-clay-paw-b{right:12px}
.wp-clay-prop{display:none;position:absolute;left:19px;bottom:31px;width:50px;height:26px;border-radius:6px;border:2px solid #d9c2a8;background:linear-gradient(90deg,#fff9ee 0 48%,#d9c8b4 49% 51%,#fff9ee 52% 100%);box-shadow:0 3px 5px rgba(70,45,25,.16);z-index:4;transform:rotate(-2deg)}
.wp-clay-bubble{display:none;position:absolute;right:-2px;top:-6px;min-width:22px;height:22px;padding:0 5px;box-sizing:border-box;border-radius:12px;border:2px solid #fff8ef;background:#ee8a3c;color:#fff;font-size:14px;font-weight:800;line-height:18px;text-align:center;box-shadow:0 3px 6px rgba(84,45,20,.22);z-index:5}
.wp-clay[data-species="fox"] .wp-clay-ear{border-radius:5px 70% 5px 70%;transform:rotate(42deg);top:-2px;width:22px;height:24px}
.wp-clay[data-species="owl"] .wp-clay-ear{width:24px;height:24px;top:-7px}
.wp-clay[data-species="frog"] .wp-clay-ear{width:16px;height:16px;top:-5px;background:var(--wp-fur)}
.wp-clay[data-species="duck"] .wp-clay-ear{width:14px;height:14px;top:0}
.wp-clay[data-action="think"] .wp-clay-head{animation:wp-think 2.4s ease-in-out infinite}
.wp-clay[data-action="think"] .wp-clay-bubble{display:block;background:#fffaf0;color:#8a6a52;border-color:#ead8c4;animation:wp-bubble 2.2s ease-in-out infinite}
.wp-clay[data-action="wait"] .wp-clay-bubble{display:block;animation:wp-bubble 1.25s ease-in-out infinite}
.wp-clay[data-action="wait"] .wp-clay-head{animation:wp-wait-head 1.6s ease-in-out infinite}
.wp-clay[data-action="read"] .wp-clay-prop{display:block}
.wp-clay[data-action="read"] .wp-clay-head{animation:wp-read 2.8s ease-in-out infinite}
.wp-clay[data-action="write"] .wp-clay-paw-a,.wp-clay[data-action="terminal"] .wp-clay-paw-a{animation:wp-type 360ms ease-in-out infinite alternate}
.wp-clay[data-action="write"] .wp-clay-paw-b,.wp-clay[data-action="terminal"] .wp-clay-paw-b{animation:wp-type 360ms ease-in-out 180ms infinite alternate}
.wp-clay[data-action="write"] .wp-clay-head,.wp-clay[data-action="terminal"] .wp-clay-head{animation:wp-nod 1.2s ease-in-out infinite}
.wp-clay[data-action="net"] .wp-clay-head{animation:wp-net 1.8s ease-in-out infinite}
.wp-clay[data-action="work"] .wp-clay-body{animation:wp-bob 1.8s ease-in-out infinite}
.wp-clay[data-action="cheer"] .wp-clay-head{animation:wp-cheer-head .56s ease-out 1 both}
.wp-clay[data-action="fail"] .wp-clay-head{animation:wp-fail-head .56s ease-out 1 both}
.wp-clay[data-action="fail"] .wp-clay-body{filter:saturate(.86)}
.wp-clay,.wp-clay *,.wp-actor-travel{animation-play-state:var(--wp-play,running)}
.wp-door:hover,.wp-overflow-button:hover,.wp-session-button:hover,.wp-session-button:focus-visible,.wp-start-button:hover{background:var(--dsw-alias-bg-hover)!important}
.wp-door:focus-visible,.wp-overflow-button:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
.wp-door[aria-pressed=true]{background:var(--dsw-alias-bg-hover)!important;color:var(--dsw-alias-state-business-primary)!important}
.wp-session-button:hover{filter:brightness(.98)}
@keyframes wp-enter{0%{opacity:0;transform:translate3d(var(--wp-travel-x),var(--wp-travel-y),0) scale(.74)}12%{opacity:1}100%{opacity:1;transform:translate3d(0,0,0) scale(1)}}
@keyframes wp-leave{0%{opacity:1;transform:translate3d(0,0,0) scale(1)}82%{opacity:.55}100%{opacity:0;transform:translate3d(var(--wp-travel-x),var(--wp-travel-y),0) scale(.76)}}
@keyframes wp-cheer{0%,100%{transform:translateY(0)}32%{transform:translateY(-13px)}58%{transform:translateY(2px) scaleY(.96)}78%{transform:translateY(-4px)}}
@keyframes wp-fail{0%,100%{transform:translateY(0) rotate(0)}42%{transform:translateY(5px) rotate(-2deg)}72%{transform:translateY(2px) rotate(1deg)}}
@keyframes wp-think{0%,100%{transform:rotate(0) translateY(0)}50%{transform:rotate(-3deg) translateY(-1px)}}
@keyframes wp-wait-head{0%,100%{transform:rotate(0)}50%{transform:rotate(3deg)}}
@keyframes wp-read{0%,100%{transform:translateY(0)}50%{transform:translateY(1.5px)}}
@keyframes wp-nod{0%,100%{transform:translateY(0)}50%{transform:translateY(1.6px)}}
@keyframes wp-type{from{transform:translateY(0)}to{transform:translateY(-3px)}}
@keyframes wp-net{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(2deg)}}
@keyframes wp-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-2px)}}
@keyframes wp-bubble{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(-2px) scale(1.06)}}
@keyframes wp-blink{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.12)}}
@keyframes wp-cheer-head{0%,100%{transform:translateY(0) rotate(0)}45%{transform:translateY(-4px) rotate(3deg)}}
@keyframes wp-fail-head{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(4px) rotate(-4deg)}}
@media(pointer:coarse){.wp-door{min-width:44px!important;min-height:44px!important}}
@media(prefers-reduced-motion:reduce){.wp-clay,.wp-clay *,.wp-actor-travel{animation:none!important}.wp-actor-visual{transition:none!important}.wp-door{transition:none!important}}
`

  function useSnapshot(store) {
    const subscribe = React.useCallback(listener => store.subscribe(listener), [store])
    const getSnapshot = React.useCallback(() => store.getSnapshot(), [store])
    return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  }

  function OfficeStyles() {
    return h('style', null, OFFICE_CSS + officeTooltip.CSS)
  }

  function useMotion() {
    const [reduced, setReduced] = React.useState(() =>
      typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false)
    const [pageVisible, setPageVisible] = React.useState(() =>
      typeof document === 'undefined' || document.visibilityState !== 'hidden')
    React.useEffect(() => {
      const query = typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
      const onMotion = event => setReduced(event.matches)
      const onVisibility = () => setPageVisible(document.visibilityState !== 'hidden')
      query?.addEventListener('change', onMotion)
      document.addEventListener('visibilitychange', onVisibility)
      return () => {
        query?.removeEventListener('change', onMotion)
        document.removeEventListener('visibilitychange', onVisibility)
      }
    }, [])
    return { reduced, pageVisible }
  }

  function DoorButton(props) {
    const { sessionId, t } = props
    const controller = officeController
    const subscribe = React.useCallback(listener => controller.subscribe(listener), [controller])
    const getSnapshot = React.useCallback(() => controller.shown(sessionId), [controller, sessionId])
    const isVisible = React.useSyncExternalStore(subscribe, getSnapshot, () => false)

    React.useEffect(() => {
      if (!window.matchMedia) {
        controller.autoOpen(sessionId, window.innerWidth >= 768)
        return undefined
      }
      const width = window.matchMedia('(min-width: 768px)')
      const attempt = () => controller.autoOpen(sessionId, width.matches)
      attempt()
      width.addEventListener('change', attempt)
      return () => width.removeEventListener('change', attempt)
    }, [controller, sessionId])

    const label = isVisible ? t('doorClose') : t('doorOpen')
    const panel = isVisible ? 'M5 3 11 4v9l-6 1z' : 'M5 3h6v10H5z'
    return h(React.Fragment, null,
      h(OfficeStyles),
      h(OfficeTooltip, { label, side: 'bottom', align: 'center', delayMs: 250, maxWidth: 220 },
        h('button', {
          className: 'wp-door', type: 'button',
          onClick: () => controller.toggle(sessionId),
          'aria-label': t('tabTitle'), 'aria-pressed': isVisible,
          style: {
            background: 'transparent', border: 0, cursor: 'pointer', width: 32, height: 32,
            borderRadius: 6, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            color: 'var(--dsw-alias-label-primary)',
          },
        }, h('svg', {
          viewBox: '0 0 16 16', width: 16, height: 16, fill: 'none', 'aria-hidden': 'true',
        }, h('path', {
          d: 'M4 14V2h8v12M2 14h12', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }), h('path', {
          d: panel, fill: isVisible ? 'var(--dsw-alias-state-business-primary)' : 'none',
          stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }), h('circle', {
          cx: isVisible ? 9 : 10, cy: 8, r: 0.5, fill: 'currentColor',
        })))))
  }

  function FallbackFigure(props) {
    const { species, tone, action } = props
    const bubble = action === 'wait' ? '!' : action === 'think' ? '…' : ''
    const style = {
      '--wp-fur': tone.fur, '--wp-fur-light': tone.furLight, '--wp-fur-dark': tone.furDark,
      '--wp-belly': tone.belly, '--wp-accent': tone.accent, '--wp-ink': tone.ink,
    }
    return h('span', {
      className: 'wp-clay', 'data-species': species, 'data-action': action,
      style, 'aria-hidden': 'true',
    },
    h('span', { className: 'wp-clay-shadow' }),
    h('span', { className: 'wp-clay-body' }, h('span', { className: 'wp-clay-belly' })),
    h('span', { className: 'wp-clay-head' },
      h('span', { className: 'wp-clay-ear wp-clay-ear-a' }),
      h('span', { className: 'wp-clay-ear wp-clay-ear-b' }),
      h('span', { className: 'wp-clay-eye wp-clay-eye-a' }),
      h('span', { className: 'wp-clay-eye wp-clay-eye-b' }),
      h('span', { className: 'wp-clay-cheek wp-clay-cheek-a' }),
      h('span', { className: 'wp-clay-cheek wp-clay-cheek-b' }),
      h('span', { className: 'wp-clay-muzzle' }, h('span', { className: 'wp-clay-nose' }))),
    h('span', { className: 'wp-clay-scarf' }),
    h('span', { className: 'wp-clay-paw wp-clay-paw-a' }),
    h('span', { className: 'wp-clay-paw wp-clay-paw-b' }),
    h('span', { className: 'wp-clay-prop' }),
    bubble ? h('span', { className: 'wp-clay-bubble' }, bubble) : null)
  }

  function ActorNode(props) {
    const { object, scale, t, select, selected, onTransitionEnd, visible, motion, arrivalDelay } = props
    const { seat, item } = object
    const transition = item.transition
    const action = actorAction(item.activity.action, transition)
    const actionKey = item.activity.action === 'leave' ? 'leaving' : item.activity.action
    const name = agentName(item.agent, t)
    const label = name + ' — ' + t(actionKey)
    const tone = ACTORS[seat.species]?.tone ?? FALLBACK_TONE
    const anchor = actorAnchor(seat, PROJECTION)
    const travel = travelPlan(seat, MANIFEST)
    const delay = transition === 'enter' ? arrivalDelay : 0
    const plan = transitionPlan(transition, motion.reduced, delay)
    const playState = motion.pageVisible && visible ? 'running' : 'paused'
    const clipRef = actorArtPath(MANIFEST, seat.species, action)
    const clip = img(clipRef)
    const buttonWidth = Math.max(56, 96 * scale)
    const actorHeight = 112 * scale
    const groundInset = Math.max(2, 4 * scale)
    const buttonHeight = Math.max(78, actorHeight + 34)
    // 窄栏缩放很小时，名字胶囊会互相压住；只保留等待/选中者的标签，完整名称仍在 aria-label 与 Tooltip 里。
    const showLabel = scale >= 0.48 || item.activity.waiting || selected
    const statusColor = item.activity.waiting ? '#e98a36'
      : transition === 'cheer' ? '#3d9d6d'
        : transition === 'fail' ? '#d6534a'
          : tone.accent
    const children = []
    children.push(h(OfficeTooltip, {
      key: 'button', label, side: 'top', align: 'center', delayMs: 250, maxWidth: 260,
    }, h('button', {
      className: 'wp-actor-button', type: 'button',
      onClick: event => select(item.agent.id, event.currentTarget),
      'aria-label': label, 'data-selected': selected ? 'true' : undefined,
      'data-action': action,
      style: {
        left: anchor.x * scale - buttonWidth / 2,
        top: anchor.y * scale - (buttonHeight - groundInset),
        width: buttonWidth, height: buttonHeight,
        '--wp-play': playState,
      },
    },
    h('span', { style: srOnly }, label),
    showLabel ? h('span', {
      className: 'wp-actor-label',
      style: { bottom: groundInset + actorHeight + 5 },
    },
    h('span', { className: 'wp-actor-state', style: { background: statusColor } }),
    h('span', { className: 'wp-actor-label-text' }, name)) : null,
    h('span', {
      className: 'wp-actor-visual',
      style: { bottom: groundInset, transform: 'scale(' + scale + ')' },
    }, h('span', {
      className: 'wp-actor-travel',
      style: {
        '--wp-travel-x': travel.dx.toFixed(2) + 'px',
        '--wp-travel-y': travel.dy.toFixed(2) + 'px',
        animation: plan.animation,
      },
      onAnimationEnd: plan.name ? event => {
        if (event.target === event.currentTarget && event.animationName === plan.name) {
          onTransitionEnd(item.agent.id, transition)
        }
      } : undefined,
    }, clip
      ? h('img', { className: 'wp-actor-art', src: clip, alt: '', draggable: false })
      : h(FallbackFigure, { species: seat.species, tone, action }))))))
    return h('div', { className: 'wp-world-item', 'data-object': object.key }, children)
  }

  function IsoBox(props) {
    const { rect, z = 0, height, top: topColor, front, side, stroke = 'rgba(92,65,42,.2)' } = props
    const base = stageQuad(rect, z)
    const top = stageQuad(rect, z + height)
    return h(React.Fragment, null,
      h('polygon', { points: points([base[1], top[1], top[2], base[2]]), fill: side }),
      h('polygon', { points: points([base[3], top[3], top[2], base[2]]), fill: front }),
      h('polygon', { points: points(top), fill: topColor, stroke, strokeWidth: 1, strokeLinejoin: 'round' }))
  }

  function DeskNode(props) {
    const { seat, occupied } = props
    const d = seat.desk
    const tone = ACTORS[seat.species]?.tone ?? FALLBACK_TONE
    const z = d.height
    const base = stageQuad(d, 0)
    const top = stageQuad(d, z)
    const center = stagePoint(d.x + d.width / 2, d.y + d.depth / 2, 0)
    const yFace = d.y + d.depth + 0.004
    const mat = stageQuad({
      x: d.x + d.width * 0.23, y: d.y + d.depth * 0.22,
      width: d.width * 0.5, depth: d.depth * 0.44,
    }, z + 0.004)
    const mon = {
      x: d.x + d.width * 0.65, y: d.y + d.depth * 0.24,
      width: d.width * 0.24, depth: d.depth * 0.23,
    }
    const monHeight = 0.4
    const monBase = stageQuad(mon, z)
    const monTop = stageQuad(mon, z + monHeight)
    const monFaceY = mon.y + mon.depth + 0.008
    const screen = [
      stagePoint(mon.x + 0.055, monFaceY, z + 0.1),
      stagePoint(mon.x + mon.width - 0.055, monFaceY, z + 0.1),
      stagePoint(mon.x + mon.width - 0.055, monFaceY, z + monHeight - 0.075),
      stagePoint(mon.x + 0.055, monFaceY, z + monHeight - 0.075),
    ]
    const frontFace = [base[3], top[3], top[2], base[2]]
    const sideFace = [base[1], top[1], top[2], base[2]]
    const cx = d.x + d.width / 2
    const badge = [
      stagePoint(cx, yFace + 0.004, z * 0.74),
      stagePoint(cx + 0.18, yFace + 0.004, z * 0.55),
      stagePoint(cx, yFace + 0.004, z * 0.36),
      stagePoint(cx - 0.18, yFace + 0.004, z * 0.55),
    ]
    const badgeCore = [
      stagePoint(cx, yFace + 0.008, z * 0.66),
      stagePoint(cx + 0.085, yFace + 0.008, z * 0.55),
      stagePoint(cx, yFace + 0.008, z * 0.44),
      stagePoint(cx - 0.085, yFace + 0.008, z * 0.55),
    ]
    return h('div', { className: 'wp-world-item', 'aria-hidden': 'true' },
      h('svg', {
        className: 'wp-desk-svg', viewBox: '0 0 ' + SCENE_W + ' ' + SCENE_H,
        preserveAspectRatio: 'none', focusable: 'false',
      },
      h('ellipse', {
        cx: center.x, cy: center.y + 2, rx: 61, ry: 9,
        fill: 'rgba(70,46,29,.16)',
      }),
      h('polygon', { points: points(frontFace), fill: '#d6b38c' }),
      h('polygon', { points: points(sideFace), fill: '#c49f78' }),
      h('polygon', {
        points: points(top), fill: '#f2d8b8',
        stroke: 'rgba(112,76,46,.24)', strokeWidth: 1, strokeLinejoin: 'round',
      }),
      h('polyline', {
        points: points([top[0], top[1], top[2]]), fill: 'none',
        stroke: 'rgba(255,248,235,.68)', strokeWidth: 1.2, strokeLinecap: 'round',
      }),
      h('line', {
        x1: stagePoint(d.x + 0.18, yFace, z * 0.58).x, y1: stagePoint(d.x + 0.18, yFace, z * 0.58).y,
        x2: stagePoint(d.x + d.width * 0.46, yFace, z * 0.58).x, y2: stagePoint(d.x + d.width * 0.46, yFace, z * 0.58).y,
        stroke: 'rgba(105,72,44,.28)', strokeWidth: 1.2, strokeLinecap: 'round',
      }),
      h('polygon', { points: points(mat), fill: 'rgba(255,251,245,.52)', stroke: 'rgba(132,96,63,.14)', strokeWidth: 1 }),
      h('polygon', { points: points([monBase[3], monTop[3], monTop[2], monBase[2]]), fill: '#2f3944' }),
      h('polygon', { points: points([monBase[1], monTop[1], monTop[2], monBase[2]]), fill: '#3b4855' }),
      h('polygon', { points: points(monTop), fill: '#566675', stroke: 'rgba(27,35,43,.28)', strokeWidth: 1 }),
      h('polygon', {
        points: points(screen), fill: occupied ? tone.accent : '#8a9299',
        opacity: occupied ? 0.94 : 0.7,
      }),
      occupied ? h('ellipse', {
        cx: center.x + 12, cy: center.y - 3, rx: 24, ry: 7,
        fill: tone.accent, opacity: 0.14,
      }) : null,
      occupied ? h('line', {
        x1: screen[0].x + 2, y1: screen[0].y - 2.4, x2: screen[1].x - 4, y2: screen[1].y - 2.4,
        stroke: 'rgba(255,255,255,.55)', strokeWidth: 1.3, strokeLinecap: 'round',
      }) : null,
      seat.role === 'main'
        ? h(React.Fragment, null,
          h('polygon', { points: points(badge), fill: '#e6b35a', stroke: '#b27a2d', strokeWidth: 0.9 }),
          h('polygon', { points: points(badgeCore), fill: '#fff0c8' }))
        : null))
  }

  function PlantShape(props) {
    const { x, y, size = 1 } = props
    const at = stagePoint(x, y, 0)
    const s = size
    return h('g', { transform: 'translate(' + at.x.toFixed(1) + ' ' + at.y.toFixed(1) + ')' },
      h('ellipse', { cx: 0, cy: 1, rx: 25 * s, ry: 8 * s, fill: 'rgba(70,48,30,.16)' }),
      h('path', {
        d: 'M ' + (-17 * s) + ' ' + (-2 * s) + ' L ' + (17 * s) + ' ' + (-2 * s) +
          ' L ' + (13 * s) + ' ' + (-35 * s) + ' L ' + (-13 * s) + ' ' + (-35 * s) + ' Z',
        fill: '#c68262', stroke: '#aa694d', strokeWidth: 1,
      }),
      h('ellipse', {
        cx: -16 * s, cy: -50 * s, rx: 21 * s, ry: 13 * s, fill: '#7fa889',
        transform: 'rotate(-32 ' + (-16 * s) + ' ' + (-50 * s) + ')',
      }),
      h('ellipse', {
        cx: 16 * s, cy: -48 * s, rx: 21 * s, ry: 13 * s, fill: '#6d987d',
        transform: 'rotate(30 ' + (16 * s) + ' ' + (-48 * s) + ')',
      }),
      h('ellipse', {
        cx: 0, cy: -64 * s, rx: 17 * s, ry: 22 * s, fill: '#8db698',
        transform: 'rotate(-6 0 ' + (-64 * s) + ')',
      }),
      h('ellipse', {
        cx: -5 * s, cy: -66 * s, rx: 7 * s, ry: 13 * s, fill: 'rgba(255,255,255,.16)',
        transform: 'rotate(-12 ' + (-5 * s) + ' ' + (-66 * s) + ')',
      }))
  }

  function WallWindow(props) {
    const { x0, x1, z0 = 0.82, z1 = 1.5 } = props
    const frame = [stagePoint(x0, 0, z0), stagePoint(x1, 0, z0), stagePoint(x1, 0, z1), stagePoint(x0, 0, z1)]
    const gx0 = x0 + 0.11
    const gx1 = x1 - 0.11
    const gz0 = z0 + 0.09
    const gz1 = z1 - 0.09
    const glass = [stagePoint(gx0, 0, gz0), stagePoint(gx1, 0, gz0), stagePoint(gx1, 0, gz1), stagePoint(gx0, 0, gz1)]
    const mx = (gx0 + gx1) / 2
    const mz = (gz0 + gz1) / 2
    const sill = [
      stagePoint(x0 - 0.06, 0, z0 - 0.055), stagePoint(x1 + 0.06, 0, z0 - 0.055),
      stagePoint(x1 + 0.06, 0, z0 + 0.01), stagePoint(x0 - 0.06, 0, z0 + 0.01),
    ]
    return h('g', null,
      h('polygon', { points: points(frame), fill: '#fffaf2', stroke: '#dfccb7', strokeWidth: 1.4, strokeLinejoin: 'round' }),
      h('polygon', { points: points(glass), fill: 'url(#wp-window-sky)' }),
      h('polygon', {
        points: points([stagePoint(gx0 + 0.2, 0, gz0 + 0.2), stagePoint(gx0 + 0.75, 0, gz0 + 0.2), stagePoint(gx0 + 0.75, 0, gz0 + 0.29), stagePoint(gx0 + 0.2, 0, gz0 + 0.29)]),
        fill: '#fff', opacity: 0.36,
      }),
      h('line', {
        x1: stagePoint(mx, 0, gz0).x, y1: stagePoint(mx, 0, gz0).y,
        x2: stagePoint(mx, 0, gz1).x, y2: stagePoint(mx, 0, gz1).y,
        stroke: '#fffaf2', strokeWidth: 2.5,
      }),
      h('line', {
        x1: stagePoint(gx0, 0, mz).x, y1: stagePoint(gx0, 0, mz).y,
        x2: stagePoint(gx1, 0, mz).x, y2: stagePoint(gx1, 0, mz).y,
        stroke: '#fffaf2', strokeWidth: 2.2,
      }),
      h('polygon', { points: points(sill), fill: '#e6d2bc', stroke: 'rgba(130,98,67,.18)', strokeWidth: 1 }))
  }

  function WallFrame(props) {
    const { y0, y1, z0 = 0.96, z1 = 1.54, toneA = '#c9dccd', toneB = '#f1cdb7' } = props
    const frame = [stagePoint(0, y0, z0), stagePoint(0, y1, z0), stagePoint(0, y1, z1), stagePoint(0, y0, z1)]
    const inset = [
      stagePoint(0, y0 + 0.1, z0 + 0.08), stagePoint(0, y1 - 0.1, z0 + 0.08),
      stagePoint(0, y1 - 0.1, z1 - 0.08), stagePoint(0, y0 + 0.1, z1 - 0.08),
    ]
    const middle = (y0 + y1) / 2
    const patch = [
      stagePoint(0, middle, z0 + 0.16), stagePoint(0, y1 - 0.28, z0 + 0.16),
      stagePoint(0, y1 - 0.28, z0 + 0.34), stagePoint(0, middle, z0 + 0.34),
    ]
    return h('g', null,
      h('polygon', { points: points(frame), fill: '#fffaf3', stroke: '#d7c1ab', strokeWidth: 1.4 }),
      h('polygon', { points: points(inset), fill: toneA }),
      h('polygon', { points: points(patch), fill: toneB, opacity: 0.9 }))
  }

  function StageBackdrop() {
    const cols = STAGE.world.columns
    const rows = STAGE.world.rows
    const wallH = STAGE.wallHeight
    const slab = STAGE.slabHeight
    const floor = stageQuad({ x: 0, y: 0, width: cols, depth: rows }, 0)
    const under = stageQuad({ x: 0, y: 0, width: cols, depth: rows }, -slab)
    const wallRight = [stagePoint(0, 0, 0), stagePoint(cols, 0, 0), stagePoint(cols, 0, wallH), stagePoint(0, 0, wallH)]
    const wallLeft = [stagePoint(0, 0, 0), stagePoint(0, rows, 0), stagePoint(0, rows, wallH), stagePoint(0, 0, wallH)]
    const grid = []
    for (let i = 1; i < cols; i++) {
      const a = stagePoint(i, 0, 0)
      const b = stagePoint(i, rows, 0)
      grid.push(h('line', { key: 'gx' + i, x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: 'rgba(118,86,56,.075)', strokeWidth: 1 }))
    }
    for (let j = 1; j < rows; j++) {
      const a = stagePoint(0, j, 0)
      const b = stagePoint(cols, j, 0)
      grid.push(h('line', { key: 'gy' + j, x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: 'rgba(118,86,56,.075)', strokeWidth: 1 }))
    }
    const rugElements = ZONES.map(zone => {
      const tone = ZONE_TONES[zone.kind] ?? ZONE_TONES.office
      return h('polygon', {
        key: 'rug:' + zone.id, points: points(stageQuad(zone.rect, 0.008)),
        fill: tone.fill, fillOpacity: zone.kind === 'office' ? 0.4 : 0.82,
        stroke: tone.stroke, strokeOpacity: 0.58, strokeWidth: 1.2, strokeLinejoin: 'round',
      })
    })
    const teaCounter = { x: 9.35, y: 1.05, width: 1.85, depth: 0.64 }
    const teaTray = stageQuad({ x: 10.0, y: 1.16, width: 0.9, depth: 0.35 }, 0.808)
    const teapot = stagePoint(10.2, 1.34, 0.86)
    const cupA = stagePoint(10.54, 1.26, 0.84)
    const cupB = stagePoint(10.67, 1.44, 0.84)
    const treadDeck = { x: 9.3, y: 5.45, width: 1.86, depth: 0.62 }
    const treadPost = { x: 10.9, y: 5.56, width: 0.24, depth: 0.42 }
    const treadmillBelt = stageQuad({ x: 9.42, y: 5.58, width: 1.22, depth: 0.35 }, 0.148)
    const treadConsole = { x: 10.9, y: 5.58, width: 0.24, depth: 0.33 }
    const weightA = stagePoint(9.86, 7.42, 0.12)
    const weightB = stagePoint(10.38, 7.42, 0.12)
    const matQuad = stageQuad({ x: 9.2, y: 6.85, width: 1.12, depth: 0.86 }, 0.012)
    const sofa = { x: 1.08, y: 8.42, width: 2.08, depth: 0.72 }
    const sofaBack = { x: 1.08, y: 8.23, width: 2.08, depth: 0.26 }
    const armA = { x: 0.85, y: 8.42, width: 0.24, depth: 0.72 }
    const armB = { x: 3.15, y: 8.42, width: 0.24, depth: 0.72 }
    const entranceMat = stageQuad({
      x: ENTRANCE.x - 0.56, y: ENTRANCE.y - 0.42, width: 1.12, depth: 0.8,
    }, 0.012)
    return h('svg', {
      className: 'wp-backdrop-svg', viewBox: '0 0 ' + SCENE_W + ' ' + SCENE_H,
      preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false',
    },
    h('defs', null,
      h('linearGradient', { id: 'wp-floor-fill', x1: '0', y1: '0', x2: '0.8', y2: '1' },
        h('stop', { offset: '0', stopColor: '#f8e9d6' }),
        h('stop', { offset: '1', stopColor: '#e9cfb1' })),
      h('linearGradient', { id: 'wp-wall-right-fill', x1: '0', y1: '0', x2: '0.3', y2: '1' },
        h('stop', { offset: '0', stopColor: '#faf3ea' }),
        h('stop', { offset: '1', stopColor: '#edddcc' })),
      h('linearGradient', { id: 'wp-wall-left-fill', x1: '0', y1: '0', x2: '0', y2: '1' },
        h('stop', { offset: '0', stopColor: '#f2e7d9' }),
        h('stop', { offset: '1', stopColor: '#e4d2bf' })),
      h('linearGradient', { id: 'wp-window-sky', x1: '0', y1: '0', x2: '0.3', y2: '1' },
        h('stop', { offset: '0', stopColor: '#cde9f6' }),
        h('stop', { offset: '1', stopColor: '#9fcbe3' })),
      h('filter', { id: 'wp-blur', x: '-30%', y: '-30%', width: '160%', height: '160%' },
        h('feGaussianBlur', { stdDeviation: '24' }))),
    h('circle', { cx: 835, cy: 78, r: 112, fill: '#f5c7a5', opacity: 0.2, filter: 'url(#wp-blur)' }),
    h('circle', { cx: 128, cy: 462, r: 128, fill: '#b7d2c3', opacity: 0.2, filter: 'url(#wp-blur)' }),
    h('ellipse', { cx: 516, cy: 534, rx: 392, ry: 25, fill: '#7e5d42', opacity: 0.22, filter: 'url(#wp-blur)' }),
    h('polygon', { points: points(wallLeft), fill: 'url(#wp-wall-left-fill)' }),
    h('polygon', { points: points(wallRight), fill: 'url(#wp-wall-right-fill)' }),
    h('line', {
      x1: stagePoint(0, 0, wallH).x, y1: stagePoint(0, 0, wallH).y,
      x2: stagePoint(cols, 0, wallH).x, y2: stagePoint(cols, 0, wallH).y,
      stroke: 'rgba(255,251,243,.7)', strokeWidth: 2,
    }),
    h('line', {
      x1: stagePoint(0, 0, wallH).x, y1: stagePoint(0, 0, wallH).y,
      x2: stagePoint(0, rows, wallH).x, y2: stagePoint(0, rows, wallH).y,
      stroke: 'rgba(255,251,243,.55)', strokeWidth: 2,
    }),
    h(WallWindow, { key: 'win-a', x0: 1.2, x1: 3.05 }),
    h(WallWindow, { key: 'win-b', x0: 3.65, x1: 5.5 }),
    h(WallWindow, { key: 'win-c', x0: 6.1, x1: 7.95 }),
    h(WallFrame, { key: 'art-a', y0: 1.7, y1: 3.25, toneA: '#cedfd0', toneB: '#f0ccb4' }),
    h(WallFrame, { key: 'art-b', y0: 4.35, y1: 5.75, toneA: '#f0d7c2', toneB: '#bcd6d4' }),
    h(WallFrame, { key: 'art-c', y0: 6.75, y1: 8.15, toneA: '#dedbea', toneB: '#f0c9b9' }),
    h('polygon', { points: points([floor[1], floor[2], under[2], under[1]]), fill: '#c4a686' }),
    h('polygon', { points: points([floor[2], floor[3], under[3], under[2]]), fill: '#d3b697' }),
    h('polygon', {
      points: points(floor), fill: 'url(#wp-floor-fill)',
      stroke: '#d8bfa4', strokeWidth: 1.2, strokeLinejoin: 'round',
    }),
    h('polygon', {
      points: points([stagePoint(0, 0, 0), stagePoint(cols, 0, 0), stagePoint(cols, 0, 0.16), stagePoint(0, 0, 0.16)]),
      fill: '#e6d2bd', opacity: 0.9,
    }),
    h('polygon', {
      points: points([stagePoint(0, 0, 0), stagePoint(0, rows, 0), stagePoint(0, rows, 0.16), stagePoint(0, 0, 0.16)]),
      fill: '#decaB4', opacity: 0.9,
    }),
    ...grid,
    ...rugElements,
    h('g', { key: 'entrance-mat' },
      h('polygon', { points: points(entranceMat), fill: '#e8b58c', opacity: 0.8, stroke: '#d39c72', strokeWidth: 1 }),
      h('polygon', {
        points: points(stageQuad({ x: ENTRANCE.x - 0.43, y: ENTRANCE.y - 0.31, width: 0.86, depth: 0.58 }, 0.016)),
        fill: 'rgba(255,246,234,.42)',
      })),
    h('g', { key: 'plants' },
      h(PlantShape, { key: 'p1', x: 8.25, y: 1.2, size: 0.78 }),
      h(PlantShape, { key: 'p2', x: 4.12, y: 9.15, size: 0.72 })),
    h('g', { key: 'tea-room' },
      h(IsoBox, {
        rect: teaCounter, height: 0.8, top: '#fff8ec', front: '#e6d3be', side: '#d0b69c',
      }),
      h('polygon', { points: points(teaTray), fill: '#cfe3d8', stroke: '#a7c7b7', strokeWidth: 1 }),
      h('ellipse', { cx: teapot.x, cy: teapot.y, rx: 14, ry: 10, fill: '#dc866a', stroke: '#bd6b52', strokeWidth: 1 }),
      h('path', {
        d: 'M ' + (teapot.x - 13) + ' ' + (teapot.y - 1) + ' C ' + (teapot.x - 23) + ' ' + (teapot.y - 4) +
          ' ' + (teapot.x - 23) + ' ' + (teapot.y + 4) + ' ' + (teapot.x - 13) + ' ' + (teapot.y + 3),
        fill: 'none', stroke: '#bd6b52', strokeWidth: 2.4, strokeLinecap: 'round',
      }),
      h('path', {
        d: 'M ' + (teapot.x + 12) + ' ' + (teapot.y - 1) + ' Q ' + (teapot.x + 21) + ' ' + (teapot.y - 9) +
          ' ' + (teapot.x + 24) + ' ' + (teapot.y - 12),
        fill: 'none', stroke: '#dc866a', strokeWidth: 3.2, strokeLinecap: 'round',
      }),
      h('ellipse', { cx: teapot.x, cy: teapot.y - 7, rx: 7, ry: 4, fill: '#c97056' }),
      h('circle', { cx: teapot.x, cy: teapot.y - 12, r: 2.6, fill: '#b85f47' }),
      h('ellipse', { cx: cupA.x, cy: cupA.y, rx: 5.4, ry: 4, fill: '#fffaf2', stroke: '#d8bfa5', strokeWidth: 1 }),
      h('ellipse', { cx: cupB.x, cy: cupB.y, rx: 5.4, ry: 4, fill: '#fffaf2', stroke: '#d8bfa5', strokeWidth: 1 })),
    h('g', { key: 'fitness-room' },
      h('polygon', { points: points(matQuad), fill: '#ebcfdc', stroke: '#d6aebf', strokeWidth: 1 }),
      h(IsoBox, {
        rect: treadDeck, height: 0.14, top: '#435366', front: '#344353', side: '#293645',
      }),
      h('polygon', { points: points(treadmillBelt), fill: '#263340', opacity: 0.88 }),
      h(IsoBox, {
        rect: treadPost, z: 0.14, height: 0.72, top: '#60758b', front: '#3c4d60', side: '#314050',
      }),
      h(IsoBox, {
        rect: treadConsole, z: 0.86, height: 0.16, top: '#8eb1d1', front: '#5f7f9e', side: '#4e6c89',
      }),
      h('line', { x1: weightA.x, y1: weightA.y, x2: weightB.x, y2: weightB.y, stroke: '#3c4654', strokeWidth: 4, strokeLinecap: 'round' }),
      h('circle', { cx: weightA.x, cy: weightA.y, r: 7.5, fill: '#3b4757', stroke: '#2a3441', strokeWidth: 1 }),
      h('circle', { cx: weightB.x, cy: weightB.y, r: 7.5, fill: '#3b4757', stroke: '#2a3441', strokeWidth: 1 }),
      h('circle', { cx: weightA.x - 2, cy: weightA.y - 2, r: 2, fill: 'rgba(255,255,255,.24)' }),
      h('circle', { cx: weightB.x - 2, cy: weightB.y - 2, r: 2, fill: 'rgba(255,255,255,.24)' })),
    h('g', { key: 'rest-room' },
      h(IsoBox, {
        rect: sofaBack, height: 0.78, top: '#f8e1da', front: '#e8bab1', side: '#d3a097',
      }),
      h(IsoBox, {
        rect: sofa, height: 0.32, top: '#f3d3cc', front: '#dca9a0', side: '#cb978f',
      }),
      h(IsoBox, {
        rect: armA, height: 0.52, top: '#f6dad3', front: '#dfa9a0', side: '#cc958c',
      }),
      h(IsoBox, {
        rect: armB, height: 0.52, top: '#f6dad3', front: '#dfa9a0', side: '#cc958c',
      })))
  }

  function OfficeSessionControls(props) {
    const { currentSessionId, sessions, sessionStatus, workspaces, uiWorkspace, t } = props
    const workspaceSnapshot = useSnapshot(workspaces.list)
    const sessionSnapshot = useSnapshot(sessions.list)
    const statusSnapshot = useSnapshot(sessionStatus)
    const [workspaceChoice, setWorkspaceChoice] = React.useState(null)
    const [starting, setStarting] = React.useState(false)
    const [error, setError] = React.useState(false)
    const workspacesList = workspaceSnapshot.items
    const currentProject = currentWorkspace(workspaceSnapshot, currentSessionId)
    const defaultProject = currentProject ?? (workspacesList.length === 1 ? workspacesList[0] : null)
    const selectedProject = workspacesList.find(item => item.workspaceId === workspaceChoice)
      ?? defaultProject
    const recent = selectedProject
      ? recentWorkspaceSessions(
        selectedProject, sessionSnapshot, statusSnapshot, workspaceSnapshot.archivedSessionIds,
      )
      : []
    const buttonStyle = {
      display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left',
      font: 'inherit', fontSize: 12, padding: '7px 9px', minHeight: 44, borderRadius: 6,
      border: '1px solid var(--dsw-alias-border-l2)',
      background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
      cursor: 'pointer',
    }
    const openWorkspace = () => {
      if (!selectedProject || starting) return
      setError(false)
      setStarting(true)
      Promise.resolve()
        .then(() => uiWorkspace.openWorkspace(selectedProject.workspaceId))
        .catch(() => setError(true))
        .finally(() => setStarting(false))
    }
    const projectControl = workspacesList.length
      ? h('label', {
        style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, fontSize: 12 },
      },
      h('span', null, t('projectLabel')),
      workspacesList.length > 1
        ? h('select', {
          value: selectedProject?.workspaceId ?? '',
          onChange: event => {
            setWorkspaceChoice(event.currentTarget.value)
            setError(false)
          },
          'aria-label': t('projectLabel'),
          style: {
            flex: 1, minWidth: 0, minHeight: 40, padding: '6px 8px', borderRadius: 6,
            border: '1px solid var(--dsw-alias-border-l2)',
            background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
            font: 'inherit',
          },
        },
        h('option', { value: '', disabled: true }, t('chooseProject')),
        ...workspacesList.map(workspace => h('option', {
          key: workspace.workspaceId, value: workspace.workspaceId,
        }, workspace.title)))
        : h('span', {
          style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' },
        }, selectedProject?.title ?? ''))
      : h('div', {
        role: 'status', style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12 },
      }, workspaceSnapshot.phase === 'ready' ? t('noWorkspaces') : t('loadingWorkspaces'))
    const recentRows = recent.map(item => h('li', { key: item.id },
      h('button', {
        type: 'button', className: 'wp-session-button',
        onClick: () => uiWorkspace.openSession(item.id),
        'aria-label': t('resumeSession', { name: item.displayTitle, status: t(item.statusKey) }),
        'aria-current': item.id === currentSessionId ? 'page' : undefined,
        style: buttonStyle,
      },
      h('span', {
        'aria-hidden': 'true',
        style: {
          width: 8, height: 8, borderRadius: 4, flex: 'none',
          background: item.statusKey === 'sessionWaiting'
            ? 'var(--dsw-alias-state-warn-primary)'
            : item.statusKey === 'sessionFailed'
              ? 'var(--dsw-alias-state-error-primary)'
              : item.statusKey === 'sessionRunning'
                ? 'var(--dsw-alias-state-business-primary)'
                : 'var(--dsw-alias-label-tertiary)',
        },
      }),
      h('span', {
        style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      }, item.displayTitle),
      h('span', {
        style: { color: 'var(--dsw-alias-label-secondary)', flex: 'none' },
      }, t(item.statusKey)))))

    return h('section', {
      'aria-label': t('officeSessions'),
      style: {
        display: 'flex', flexDirection: 'column', gap: 8, margin: '12px auto 0',
        maxWidth: 620, padding: 12, borderRadius: 10,
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)',
      },
    },
    h('div', { style: { fontWeight: 600 } }, t('projectSessions')),
    projectControl,
    h('button', {
      type: 'button', className: 'wp-start-button', onClick: openWorkspace,
      disabled: !selectedProject || starting,
      style: {
        ...buttonStyle, justifyContent: 'center',
        background: 'var(--dsw-alias-button-primary-fill)',
        color: 'var(--dsw-alias-label-primary-inverted)',
        opacity: !selectedProject || starting ? 0.6 : 1,
      },
    }, starting ? t('openingSession') : t('newSession')),
    h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12 } },
      t('newSessionHint')),
    error ? h('div', {
      role: 'alert', style: { color: 'var(--dsw-alias-state-error-primary)', fontSize: 12 },
    }, t('sessionStartFailed')) : null,
    h('div', { style: { marginTop: 4, fontWeight: 600, fontSize: 12 } }, t('recentSessions')),
    recentRows.length
      ? h('ul', {
        style: { display: 'flex', flexDirection: 'column', gap: 4, listStyle: 'none', margin: 0, padding: 0 },
      }, ...recentRows)
      : h('div', {
        style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12 },
      }, selectedProject ? t('noProjectSessions') : workspacesList.length ? t('chooseProject') : ''))
  }

  function OfficeScene(props) {
    const { sessionId, sessions, sessionStatus, workspaces, uiWorkspace, t, tab } = props
    const [scale, setScale] = React.useState(1)
    const [selectedId, setSelectedId] = React.useState(null)
    const [transitions, setTransitions] = React.useState(() => new Map())
    const [completionNotices, setCompletionNotices] = React.useState([])
    const returnFocusRef = React.useRef(null)
    const departed = React.useRef(new Map())
    const noticeSequence = React.useRef(0)
    const motion = useMotion()
    const officeStore = React.useMemo(
      () => createOfficeStore(sessionId, sessions, sessionStatus), [sessionId, sessions, sessionStatus])
    const office = React.useSyncExternalStore(officeStore.subscribe, officeStore.getSnapshot, officeStore.getSnapshot)
    const rootId = office.rootId
    const seatRef = React.useRef({ rootId: null, seats: {} })
    const agentIds = Array.from(office.busy.keys()).filter(id => id !== rootId)
    const planned = planSeats(seatRef.current.rootId === rootId ? seatRef.current.seats : {}, agentIds)
    const seatMap = { main: office.busy.has(rootId) ? rootId : null, ...planned.seats }
    seatRef.current = { rootId, seats: planned.seats }
    const previous = React.useRef(null)
    const selectAgent = React.useCallback((id, trigger) => {
      returnFocusRef.current = trigger
      setSelectedId(id)
    }, [])

    React.useEffect(() => {
      officeController.report(sessionId, tab.id, tab.visible)
      return () => officeController.report(sessionId, tab.id, false)
    }, [sessionId, tab.id, tab.visible])

    const sceneRef = React.useRef(null)
    const stageHostRef = React.useRef(null)
    React.useLayoutEffect(() => {
      const element = stageHostRef.current
      if (!element) return undefined
      const measure = width => {
        if (Number.isFinite(width) && width > 0) setScale(fitStageScale(width, SCENE_W))
      }
      measure(element.getBoundingClientRect().width)
      if (typeof ResizeObserver === 'undefined') return undefined
      const observer = new ResizeObserver(entries => measure(entries[0]?.contentRect.width))
      observer.observe(element)
      return () => observer.disconnect()
    }, [])
    const stageHeight = Math.max(1, Math.round(SCENE_H * scale))

    React.useEffect(() => {
      const before = previous.current
      previous.current = office
      if (!before) return
      if (before.rootId !== office.rootId) {
        departed.current.clear()
        setTransitions(new Map())
        setCompletionNotices([])
        setSelectedId(null)
        return
      }
      for (const [id] of office.busy) {
        if (!before.busy.has(id)) departed.current.delete(id)
      }
      for (const [id, item] of before.busy) {
        if (!office.busy.has(id)) departed.current.set(id, item.agent)
      }
      setTransitions(current => {
        const next = new Map(current)
        for (const [id, item] of office.busy) {
          if (!before.busy.has(id)) next.set(id, {
            agent: item.agent, activity: item.activity, action: 'enter',
            seat: Object.keys(seatMap).find(seat => seatMap[seat] === id),
            startedAt: Date.now(),
          })
        }
        for (const [id, item] of before.busy) {
          if (office.busy.has(id)) continue
          const outcome = office.outcomes.get(id)
          const action = departure(item, outcome)
          if (action) next.set(id, {
            agent: item.agent,
            activity: { ...item.activity, active: false, action, ended: outcome?.ended },
            action,
            seat: Object.keys(before.seats).find(seat => before.seats[seat] === id),
            startedAt: Date.now(),
          })
        }
        for (const [id] of office.busy) {
          if (next.get(id)?.action !== 'enter') next.delete(id)
        }
        return next
      })

      const newNotices = []
      for (const [id, outcome] of office.outcomes) {
        const previousOutcome = before.outcomes.get(id)
        if (previousOutcome && sameOutcome(previousOutcome, outcome)) continue
        const agent = departed.current.get(id)
        if (!agent) continue
        if (!shouldShowCompletionNotice(agent, outcome.ended)) {
          departed.current.delete(id)
          continue
        }
        newNotices.push({
          key: id + '/' + (++noticeSequence.current),
          rootId: office.rootId,
          agent,
          ended: outcome.ended,
          since: outcome.since,
          turnId: outcome.turnId ?? null,
        })
        departed.current.delete(id)
      }
      setCompletionNotices(current => {
        const pruned = pruneCompletionNotices(current, office)
        const next = newNotices.length ? mergeCompletionNotices(pruned, newNotices) : pruned
        return next === current ? current : next
      })
    }, [office])

    const finish = React.useCallback((id, action) => {
      const followup = nextTransition(action)
      if (followup) {
        setTransitions(current => {
          const transition = current.get(id)
          if (!transition || transition.action !== action) return current
          const next = new Map(current)
          next.set(id, { ...transition, action: followup, startedAt: Date.now() })
          return next
        })
        return
      }
      setTransitions(current => {
        if (!current.has(id)) return current
        const next = new Map(current)
        next.delete(id)
        return next
      })
      if (action === 'leave') {
        setSelectedId(current => current === id ? null : current)
      }
    }, [])

    React.useEffect(() => {
      if (!motion.pageVisible || !tab.visible || transitions.size === 0) return undefined
      const delay = motion.reduced ? REDUCED_TRANSITION_MS : TRANSITION_FALLBACK_MS
      const timer = setTimeout(() => {
        setTransitions(current => {
          if (motion.reduced) return new Map()
          const next = new Map()
          for (const [id, transition] of current) {
            const followup = nextTransition(transition.action)
            if (followup) next.set(id, { ...transition, action: followup, startedAt: Date.now() })
          }
          return next
        })
      }, delay)
      return () => clearTimeout(timer)
    }, [motion.reduced, motion.pageVisible, tab.visible, transitions])

    const items = new Map(Array.from(office.busy, ([id, item]) => [
      id, { ...item, transition: transitions.get(id)?.action === 'enter' ? 'enter' : undefined },
    ]))
    for (const [id, transition] of transitions) {
      if (!items.has(id)) items.set(id, {
        agent: transition.agent, activity: transition.activity,
        transition: transition.action, todos: null,
      })
    }
    const occupied = new Map(Object.entries(seatMap).filter(([, id]) => id).map(([seat, id]) => [id, seat]))
    for (const [id, transition] of transitions) {
      if (items.has(id) && !occupied.has(id) && transition.seat && !seatMap[transition.seat]) {
        seatMap[transition.seat] = id
        occupied.set(id, transition.seat)
      }
    }
    React.useEffect(() => {
      if (selectedId !== null && !office.busy.has(selectedId) && !transitions.has(selectedId)) {
        setSelectedId(null)
      }
    }, [selectedId, office.busy, transitions])

    const artBackdrop = STAGE.art?.backdrop ?? null
    const artForeground = STAGE.art?.foreground ?? null
    const hasBackdrop = Boolean(artBackdrop)
    const showZoneChips = !hasBackdrop && scale >= 0.5
    const backdropSrc = img(artBackdrop)
    const foregroundSrc = img(artForeground)
    const stageObjects = buildStageObjects(MANIFEST, seatMap, items)
    const worldElements = stageObjects.map(object => {
      if (object.kind === 'desk') {
        const activeId = seatMap[object.seat.id]
        return h(DeskNode, {
          key: object.key, seat: object.seat,
          occupied: Boolean(activeId && items.get(activeId)),
        })
      }
      const item = object.item
      return h(ActorNode, {
        key: object.key, object, scale, t, select: selectAgent,
        selected: selectedId === item.agent.id, onTransitionEnd: finish,
        visible: tab.visible, motion,
        arrivalDelay: (SEAT_ORDER.get(object.seat.id) ?? 0) * 60,
      })
    })
    const zoneChips = showZoneChips
      ? [
        ...ZONES.map(zone => {
          const at = zone.labelAt ?? { x: zone.rect.x + 0.25, y: zone.rect.y + 0.25 }
          const point = stagePoint(at.x, at.y, 0)
          const tone = ZONE_TONES[zone.kind] ?? ZONE_TONES.office
          return h('span', {
            key: 'zone:' + zone.id, className: 'wp-zone-chip',
            style: { left: point.x * scale, top: point.y * scale },
          },
          h('span', { className: 'wp-zone-dot', style: { background: tone.stroke } }),
          t(zone.labelKey))
        }),
      ]
      : []
    const entrancePoint = stagePoint(ENTRANCE.x, ENTRANCE.y, 0)
    const entranceChip = showZoneChips ? h('span', {
      key: 'zone:entrance', className: 'wp-zone-chip',
      style: { left: entrancePoint.x * scale, top: entrancePoint.y * scale + 14 },
    }, h('span', { className: 'wp-zone-dot', style: { background: ZONE_TONES.entrance.stroke } }),
    t('zone_entrance')) : null
    const overflow = planned.overflow.map(id => {
      const item = office.busy.get(id)
      return item ? { id, name: agentName(item.agent, t), activity: item.activity } : null
    }).filter(Boolean)
    const waiting = Array.from(office.busy.values()).filter(item => item.activity.waiting)
    const visibleWaiting = waiting.slice(0, 3)
    const visibleCompletionNotices = completionNotices.filter(notice => notice.rootId === rootId)
    const notificationButtonStyle = {
      font: 'inherit', fontSize: 12, padding: '5px 8px', minHeight: 36, borderRadius: 6,
      border: '1px solid var(--dsw-alias-border-l2)',
      background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
      cursor: 'pointer',
    }
    const openAgentSession = agent => {
      uiWorkspace.openSession(childAddress(agent) ?? agent.id)
    }
    const waitingNotice = waiting.length
      ? h('section', {
        key: 'waiting', 'aria-label': t('waitingAgents'),
        style: {
          display: 'flex', flexDirection: 'column', gap: 6, margin: '0 auto 8px',
          maxWidth: 620, padding: 10, borderRadius: 8,
          border: '1px solid var(--dsw-alias-state-warn-primary)',
          background: 'var(--dsw-alias-bg-layer-2)',
        },
      },
      h('div', { style: { fontWeight: 600, color: 'var(--dsw-alias-state-warn-primary)' } },
        t('waitingAgents')),
      ...visibleWaiting.map(item => h('div', {
        key: item.agent.id, style: { display: 'flex', alignItems: 'center', gap: 8 },
      },
      h('span', {
        style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' },
      }, t('attentionAgent', { name: agentName(item.agent, t) })),
      shouldOfferSessionJump(item.agent) ? h('button', {
        type: 'button', className: 'wp-session-button',
        onClick: () => openAgentSession(item.agent), style: notificationButtonStyle,
      }, t('openSession')) : null)),
      waiting.length > visibleWaiting.length
        ? h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12 } },
          t('moreWaiting', { count: waiting.length - visibleWaiting.length }))
        : null)
      : null
    const completionNoticeElements = visibleCompletionNotices.map(notice => {
      const statusKey = notice.ended === 'done' ? 'endedDone'
        : notice.ended === 'failed' ? 'endedFailed'
          : notice.ended === 'blocked' ? 'endedBlocked' : 'endedCancelled'
      return h('div', {
        key: notice.key, role: 'status', 'aria-live': 'polite',
        style: {
          display: 'flex', alignItems: 'center', gap: 8, margin: '0 auto 6px',
          maxWidth: 620, padding: '8px 10px', borderRadius: 8,
          border: '1px solid var(--dsw-alias-border-l2)',
          background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)',
        },
      },
      h('span', { style: { flex: 1, minWidth: 0 } },
        t('completionNotice', {
          name: agentName(notice.agent, t), status: t(statusKey),
        })),
      shouldOfferSessionJump(notice.agent) ? h('button', {
        type: 'button', className: 'wp-session-button',
        onClick: () => openAgentSession(notice.agent), style: notificationButtonStyle,
      }, t('openSession')) : null,
      h('button', {
        type: 'button', className: 'wp-session-button',
        onClick: () => setCompletionNotices(current =>
          current.filter(item => item.key !== notice.key)),
        style: notificationButtonStyle,
      }, t('dismiss')))
    })
    const detailItem = selectedId === null ? null : items.get(selectedId) || office.busy.get(selectedId)
    const detailSeat = detailItem && occupied.has(selectedId)
      ? SEATS.find(seat => seat.id === occupied.get(selectedId)) : null
    const gotoAddress = detailItem ? childAddress(detailItem.agent) : undefined
    const detail = detailItem ? h(DetailCard, {
      key: detailItem.agent.id,
      agent: detailItem.agent, activity: detailItem.activity, seat: detailSeat, t,
      todos: detailItem.todos, visible: tab.visible,
      returnFocusRef, fallbackFocusRef: sceneRef,
      onClose: () => setSelectedId(null),
      onGoto: gotoAddress ? () => uiWorkspace.openSession(gotoAddress) : undefined,
    }) : null
    const statusText = office.error ? t('projectionError') : office.loading ? t('preparing') :
      office.busy.size === 0 && transitions.size === 0 ? t('empty') : null
    const statusElement = statusText ? h('div', {
      key: 'status', role: office.error ? 'alert' : 'status', 'aria-live': 'polite',
      style: { margin: '0 auto 8px', maxWidth: 620, color: 'var(--dsw-alias-label-secondary)', fontSize: 13 },
    }, statusText) : null

    return h('div', {
      ref: sceneRef, className: 'wp-office-scene', role: 'group', 'aria-label': t('tabTitle'), tabIndex: -1,
      style: { width: '100%', height: '100%', overflow: 'auto', padding: '8px 12px', boxSizing: 'border-box' },
    },
    h(OfficeStyles),
    // 注意：通知区必须是一个稳定的单个子节点，否则通知增减会改变后续兄弟节点索引，重建舞台并丢掉 ResizeObserver。
    h(React.Fragment, { key: 'notices' }, waitingNotice, ...completionNoticeElements, statusElement),
    h('div', { key: 'stage', style: { width: '100%', maxWidth: SCENE_W, margin: '0 auto' } },
      h('div', { ref: stageHostRef, className: 'wp-stage-host', style: { height: stageHeight } },
        h('div', { className: 'wp-stage-frame', 'aria-hidden': 'true' },
          hasBackdrop
            ? (backdropSrc ? h('img', { className: 'wp-stage-art', src: backdropSrc, alt: '', draggable: false }) : h(StageBackdrop))
            : h(StageBackdrop)),
        h('div', { className: 'wp-stage-layer' },
          ...zoneChips,
          entranceChip,
          ...worldElements,
          foregroundSrc ? h('img', { className: 'wp-stage-art', src: foregroundSrc, alt: '', draggable: false }) : null))),
    h(OverflowList, { key: 'overflow', items: overflow, t, onSelect: selectAgent }),
    detail,
    h(OfficeSessionControls, {
      key: 'sessions', currentSessionId: rootId, sessions, sessionStatus, workspaces, uiWorkspace, t,
    }))
  }

  function OfficeTab(props) {
    const { tab } = props.useTabInfo()
    return h(OfficeScene, { ...props, tab })
  }

  function DoorButtonSlot(props) {
    return h(DoorButton, props)
  }

  return {
    inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs',
      'sessions', 'workspaces', 'uiSession', 'uiSession.sessionStatus', 'uiWorkspace'],
    apply(ctx) {
      officeController = createController(ctx.sidebarRight)
      ctx.effect(() => officeController.install(), 'work-pets:sidebar')
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'work-pets:locale')
      const t = ctx.locale.bind(NS)
      const tabs = ctx.sidebarRightTabs
      ctx.effect(() => tabs.register({
        id: PLUGIN_ID, kind: TAB_KIND, priority: 'extension',
        multiple: false, keepMounted: true,
        title: () => t('tabTitle'),
        guide: [{
          id: 'work-pets', order: 50,
          title: () => t('tabGuideTitle'),
          description: () => t('tabGuideDesc'),
        }],
      }), 'work-pets:tab-type')
      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab', key: PLUGIN_ID, locale: NS,
        inject: sessionId => ({
          sessionId: String(sessionId), sessions: ctx.sessions, workspaces: ctx.workspaces,
          sessionStatus: ctx.uiSession.sessionStatus, uiWorkspace: ctx.uiWorkspace,
        }),
      }, OfficeTab)), 'work-pets:tab-body')
      ctx.effect(() => ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
        name: 'conversation.session.header.utilities', id: PLUGIN_ID,
        order: 90, locale: NS,
        inject: sessionId => ({ sessionId: String(sessionId) }),
      }, DoorButtonSlot)), 'work-pets:door')
    },
  }
}

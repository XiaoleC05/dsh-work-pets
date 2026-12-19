import { actorAction, departure, sameOutcome } from './motion.js'
import { currentWorkspace, recentWorkspaceSessions } from './session-panel.js'
import { childAddress } from './agent-tree.js'
import { createOfficeStore, mergeCompletionNotices, pruneCompletionNotices, shouldOfferSessionJump, shouldShowCompletionNotice } from './office-store.js'
import { createTooltip } from './tooltip.js'
import { groundDepthFromY, polygonPoints, projectPoint, projectRect } from '../shared/iso.js'
import { STAGE_SPRITE, TWO_LINE_MIN_WIDTH, actorArtPath, actorStageBounds, buildStageObjects, compactTouchPads, depthZIndex, deskDepth, deskScreenRect, fitStageScale, placeStageLabels } from './stage-model.js'
import { compileNavigation, planTravel, routeKeyframes, routePointAt } from './navigation.js'
import { createDetailComponents } from './detail-card.js'
import { formatDuration } from './constants.js'
import { createController } from './office-controller.js'
import { OFFICE_CSS } from './office-styles.js'
import { summarizeDuty } from './duty-summary.js'
import { createDutyBar, DUTY_BAR_CSS } from './duty-bar.js'
import { buildRoster } from './roster-model.js'
import { createDutyRoster, DUTY_ROSTER_CSS } from './duty-roster.js'
import { clearActivityEntries, createActivityLog, reduceActivityLog } from './activity-log.js'
import { createActivityFeed, ACTIVITY_FEED_CSS } from './activity-feed.js'
import { nextRovingIndex } from './duty-keyboard.js'
import { OFFICE_FOCUS_ROSTER_ID, createFocusRosterCommand } from './office-shortcuts.js'
import { createShortcutHelp, SHORTCUT_HELP_CSS, SHORTCUT_HELP_PANEL_ID } from './shortcut-help.js'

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
  const SEAT_BY_ID = new Map(SEATS.map(seat => [seat.id, seat]))
  const SEAT_IDS = SEATS.map(seat => seat.id)
  const ZONES = MANIFEST.zones
  const ACTORS = MANIFEST.actors
  const ENTRANCE = MANIFEST.entrance
  const NAV_GRAPH = compileNavigation(MANIFEST)
  const STANDBY_IDS = Array.from(NAV_GRAPH.nodes.values())
    .filter(node => node.kind === 'standby')
    .map(node => node.id)
  // 头朝左的背身像按座位和候场位交替镜像，六个座位左右都有。
  const FLIP_BY_SEAT = new Map(SEATS.map((seat, index) => [seat.id, index % 2 === 1]))
  const FLIP_BY_SLOT = new Map(STANDBY_IDS.map((id, index) => [id, index % 2 === 1]))
  const MOVE_EASING = 'cubic-bezier(0.2, 0.72, 0.18, 1)'
  const POSE_MS = 560
  const DETAIL_ID = 'wp-office-detail'
  const GLOBAL_SHORTCUT_KEYS = ['Ctrl/⌘', '+', 'Shift', '+', 'F']
  const EMPTY_SHORTCUT_LIST = Object.freeze([])
  const EMPTY_SHORTCUT_CATALOG = { getSnapshot: () => EMPTY_SHORTCUT_LIST, subscribe: () => () => {} }
  const CONSOLE_CSS = DUTY_BAR_CSS + DUTY_ROSTER_CSS + ACTIVITY_FEED_CSS + SHORTCUT_HELP_CSS
  const FALLBACK_TONE = {
    fur: '#b88b67', furLight: '#e0bea0', furDark: '#7e5b40',
    belly: '#f5e6d6', accent: '#e07055', ink: '#3b2b24',
  }
  const ZONE_TONES = {
    office: { fill: '#fae4cc', stroke: '#d6b38c', ink: '#8c6748' },
    tea: { fill: '#d2e9dd', stroke: '#91bfa8', ink: '#4d7765' },
    fitness: { fill: '#dbe4f2', stroke: '#a5b8d8', ink: '#566b8e' },
    rest: { fill: '#f5dcd5', stroke: '#d9a79b', ink: '#916159' },
    standby: { fill: '#e9e1f4', stroke: '#b4a5d0', ink: '#695b86' },
    entrance: { fill: '#f8e4d2', stroke: '#d7a680', ink: '#8a6047' },
  }
  const { agentName, DetailCard } = createDetailComponents(
    React, MANIFEST, ASSET_IMAGES, formatDuration,
  )
  const DutyBar = createDutyBar(React)
  const DutyRoster = createDutyRoster(React)
  const ActivityFeed = createActivityFeed(React)
  const { ShortcutHelpButton, ShortcutHelpPanel } = createShortcutHelp(React)
  const srOnly = {
    position: 'absolute', width: 1, height: 1, padding: 0, margin: -1,
    overflow: 'hidden', clip: 'rect(0, 0, 0, 0)', whiteSpace: 'nowrap', border: 0,
  }
  let officeController
  let shortcutRegistered = false
  const focusRosterHandlers = new Set()

  function img(path) { return path ? (ASSET_IMAGES[path] || '') : '' }
  function stagePoint(x, y, z = 0) { return projectPoint({ x, y, z }, PROJECTION) }
  function stageQuad(rect, z = 0) { return projectRect(rect, PROJECTION, z) }
  function points(quad, digits = 1) { return polygonPoints(quad, digits) }

  function isEditableTarget(target) {
    if (!target || typeof target !== 'object') return false
    const tag = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : ''
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
    if (target.isContentEditable === true) return true
    if (typeof target.getAttribute === 'function') {
      const editable = target.getAttribute('contenteditable')
      if (editable === '' || editable === 'true' || editable === 'plaintext-only') return true
    }
    if (typeof target.closest === 'function') {
      try { if (target.closest('.xterm')) return true } catch { /* synthetic target */ }
    }
    return false
  }

  function samePlacement(left, right) {
    if (!left || !right || left.kind !== right.kind) return false
    if (left.kind === 'seat') return left.seatId === right.seatId
    if (left.kind === 'standby') return left.spotId === right.spotId
    return left.kind === 'entrance'
  }

  function placementAnchor(placement) {
    if (!placement) return null
    let world = null
    if (placement.kind === 'seat') {
      const seat = SEAT_BY_ID.get(placement.seatId)
      world = seat ? seat.cell : null
    } else if (placement.kind === 'standby') {
      const node = NAV_GRAPH.nodes.get(placement.spotId)
      world = node ?? null
    } else if (placement.kind === 'entrance') {
      world = ENTRANCE
    }
    if (!world) return null
    return stagePoint(world.x, world.y, 0)
  }

  function placementForOffice(office, id) {
    const placements = office?.placements
    if (placements?.seats) {
      for (const seatId of SEAT_IDS) {
        if (placements.seats[seatId] === id) return { kind: 'seat', seatId }
      }
    }
    if (placements?.standby) {
      for (const spotId of STANDBY_IDS) {
        if (placements.standby[spotId] === id) return { kind: 'standby', spotId }
      }
    }
    if (!placements && office?.seats) {
      for (const seatId of SEAT_IDS) {
        if (office.seats[seatId] === id) return { kind: 'seat', seatId }
      }
    }
    return null
  }

  function waitKindText(activity, t) {
    const kind = activity?.waitKind
    return typeof kind === 'string' && ['approval', 'question', 'plan-review', 'other'].includes(kind)
      ? t('waitKind_' + kind) : null
  }

  function routeBetween(from, to) {
    if (!from || !to) return null
    if (samePlacement(from, to)) return null
    return planTravel(NAV_GRAPH, from, to)
  }

  function useSnapshot(store) {
    const subscribe = React.useCallback(listener => store.subscribe(listener), [store])
    const getSnapshot = React.useCallback(() => store.getSnapshot(), [store])
    return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  }

  function useShortcutCatalog(source) {
    const catalog = source && typeof source.getSnapshot === 'function' && typeof source.subscribe === 'function'
      ? source : EMPTY_SHORTCUT_CATALOG
    const subscribe = React.useCallback(listener => catalog.subscribe(listener), [catalog])
    const getSnapshot = React.useCallback(() => catalog.getSnapshot(), [catalog])
    return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  }

  function OfficeStyles() {
    return h('style', null, OFFICE_CSS + CONSOLE_CSS + officeTooltip.CSS)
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
          d: panel, fill: isVisible ? 'var(--dsw-alias-brand-primary, var(--dsw-alias-state-business-primary))' : 'none',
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

  const SCREEN_BG = {
    idle: '#0e1519', think: '#16222b', read: '#e9edf0', write: '#e9edf0', terminal: '#0f1a17',
    net: '#15304a', work: '#1b2a33', wait: '#e98a36', cheer: '#3d9d6d', fail: '#d6534a',
  }

  function screenActionOf(item) {
    if (!item) return 'idle'
    if (item.phase === 'cheer' || item.phase === 'fail') return item.phase
    const activity = item.activity || {}
    if (activity.waiting) return 'wait'
    return activity.action && activity.action !== 'idle' ? activity.action : 'idle'
  }

  /** 屏幕内容：左侧图标、右侧动作文字；空位时熄屏。 */
  function screenShapes(action, label) {
    const dark = action === 'read' || action === 'write'
    const parts = [['rect', { x: 0, y: 0, width: 76, height: 41, fill: SCREEN_BG[action] ?? SCREEN_BG.idle }]]
    const bar = (x, y, width, height, fill) => parts.push(['rect', { x, y, width, height, fill }])
    if (action === 'think') {
      ;[7, 13.5, 20].forEach((x, index) => parts.push(['circle', { cx: x, cy: 14, r: 2.6, fill: '#cfe3ee', opacity: 0.45 + index * 0.25 }]))
    } else if (action === 'read' || action === 'write') {
      bar(4, 5, 21, 22, '#ffffff')
      ;[9, 14, 19].forEach(y => bar(7, y, 15, 2, '#8fa3ad'))
      if (action === 'read') bar(7, 24, 9, 2, '#8fa3ad')
      else bar(7, 23.5, 2.2, 3, '#e60012')
    } else if (action === 'terminal') {
      bar(4, 7, 13, 2.2, '#7fd6a0')
      bar(4, 13, 19, 2.2, '#4f9c74')
      bar(4, 19, 10, 2.2, '#4f9c74')
      bar(4, 25, 5, 2.2, '#cfe9d8')
    } else if (action === 'net') {
      parts.push(['circle', { cx: 13, cy: 14, r: 8.5, fill: 'none', stroke: '#9fd2f2', strokeWidth: 1.6 }])
      parts.push(['ellipse', { cx: 13, cy: 14, rx: 3.6, ry: 8.5, fill: 'none', stroke: '#9fd2f2', strokeWidth: 1.3 }])
      bar(4.5, 13.2, 17, 1.5, '#9fd2f2')
    } else if (action === 'work') {
      bar(4, 8, 21, 4, '#31434d')
      bar(4, 8, 13, 4, '#6fd0a0')
      bar(4, 16, 21, 2.2, '#31434d')
      bar(4, 22, 13, 2.2, '#31434d')
    } else if (action === 'wait') {
      bar(10.5, 6, 5, 14, '#ffffff')
      bar(10.5, 23, 5, 4.5, '#ffffff')
    } else if (action === 'cheer') {
      parts.push(['path', { d: 'M5 15l6 6 13-13', fill: 'none', stroke: '#ffffff', strokeWidth: 4, strokeLinecap: 'round', strokeLinejoin: 'round' }])
    } else if (action === 'fail') {
      parts.push(['path', { d: 'M6 7l16 16M22 7L6 23', fill: 'none', stroke: '#ffffff', strokeWidth: 4, strokeLinecap: 'round' }])
    }
    if (action !== 'idle' && label) {
      parts.push(['text', { x: 31, y: 24.5, fontSize: 9.5, fontWeight: 600, fill: dark ? '#1c2a33' : '#e8f1f5' }, label])
    }
    return parts.map(([tag, props, children], index) => h(tag, { key: index, ...props }, children))
  }

  function DeskScreen({ seat, item, scale, t }) {
    const rect = deskScreenRect(seat, PROJECTION)
    const action = screenActionOf(item)
    const label = action === 'idle' ? '' : t(action)
    return h('div', {
      className: 'wp-screen', 'data-action': action, 'aria-hidden': 'true',
      style: {
        left: rect.left * scale, top: rect.top * scale,
        width: rect.width * scale, height: rect.height * scale,
        zIndex: depthZIndex(deskDepth(seat, PROJECTION) + 0.05),
      },
    }, h('svg', { viewBox: '0 0 76 41', preserveAspectRatio: 'none', focusable: 'false' }, screenShapes(action, label)))
  }

  function ActorNode(props) {
    const { object, scale, t, select, selected, labelPosition, onMotionDone, visible, motion, rovingId, actorIndex, onActorFocus, flip } = props
    const { item, species } = object
    const phase = item.phase || 'present'
    const activity = item.activity || {}
    const moving = phase === 'enter' || phase === 'promote' || phase === 'leave'
    const leaving = phase === 'leave'
    const pose = phase === 'cheer' || phase === 'fail' ? phase : null
    const action = pose ?? actorAction(activity.action === 'idle' ? 'think' : activity.action, leaving ? 'leave' : undefined)
    const actionKey = leaving ? 'leaving' : (pose ?? activity.action)
    const name = agentName(item.agent, t)
    const waitKind = waitKindText(activity, t)
    const label = name + ' — ' + t(actionKey) + (waitKind ? ' · ' + waitKind : '')
    const tone = ACTORS[species]?.tone ?? FALLBACK_TONE
    const playState = motion.pageVisible && visible ? 'running' : 'paused'
    const clipRef = actorArtPath(MANIFEST, species, action)
    const clip = img(clipRef)
    const { left, top, width, height } = actorStageBounds(object.anchor, scale)
    const statusColor = pose === 'cheer' ? '#3d9d6d'
      : pose === 'fail' ? '#d6534a'
        : activity.waiting ? '#e98a36'
          : Number.isSafeInteger(activity.failedCount) && activity.failedCount > 0 ? '#d6534a' : tone.accent
    const agentId = item.agent?.id ?? object.agentId
    const token = item.token
    const route = item.route
    const buttonRef = React.useRef(null)
    const animRef = React.useRef(null)
    const depthKickRef = React.useRef(null)
    const poseClockRef = React.useRef({ token: null, elapsed: 0, startedAt: null })
    const doneRef = React.useRef(onMotionDone)
    doneRef.current = onMotionDone
    const motionMetaRef = React.useRef(null)
    motionMetaRef.current = {
      route, moving, leaving, scale, durationMs: route?.durationMs ?? 0,
    }
    const poseAnimationName = pose === 'cheer' ? 'wp-cheer' : pose === 'fail' ? 'wp-fail' : 'none'
    const nameplate = labelPosition?.kind
    const nameplateContent = () => [
      h('span', { key: 'row', className: 'wp-actor-nameplate-row' },
        h('span', { key: 'dot', className: 'wp-actor-state', style: nameplate ? undefined : { background: statusColor } }),
        h('span', { key: 'name', className: 'wp-actor-label-text' }, name)),
      labelPosition?.twoLine ? h('span', { key: 'action', className: 'wp-actor-nameplate-action' }, t(actionKey)) : null,
    ]

    React.useEffect(() => {
      if (!moving || motion.reduced) return undefined
      const el = buttonRef.current
      const currentRoute = motionMetaRef.current.route
      const currentBaseId = motionMetaRef.current.leaving ? currentRoute?.from : currentRoute?.to
      if (!el || !currentRoute || typeof el.animate !== 'function') {
        const timer = setTimeout(() => doneRef.current(agentId, token), 0)
        return () => clearTimeout(timer)
      }
      let animation = null
      try {
        const frames = routeKeyframes(currentRoute, currentBaseId, motionMetaRef.current.scale)
        if (!frames) throw new Error('route keyframes unavailable')
        animation = el.animate(frames, {
          duration: Math.max(1, currentRoute.durationMs), easing: MOVE_EASING, fill: 'both',
        })
      } catch {
        const timer = setTimeout(() => doneRef.current(agentId, token), 0)
        return () => clearTimeout(timer)
      }
      animRef.current = animation
      let stopped = false
      let finished = false
      let rafId = 0
      const updateDepth = () => {
        try {
          const progress = animation.effect?.getComputedTiming?.().progress
          const point = routePointAt(currentRoute, progress == null ? 0 : progress)
          if (!point) return
          const depth = groundDepthFromY(point.y, PROJECTION) + 0.02
          el.style.zIndex = String(depthZIndex(depth))
        } catch { /* synthetic animation */ }
      }
      const tick = () => {
        rafId = 0
        if (stopped || finished) return
        if (animation.playState !== 'running') return
        updateDepth()
        rafId = requestAnimationFrame(tick)
      }
      const kickDepth = () => {
        if (stopped || finished || rafId !== 0) return
        if (typeof requestAnimationFrame !== 'function') return
        if (animation.playState === 'running') rafId = requestAnimationFrame(tick)
      }
      depthKickRef.current = kickDepth
      kickDepth()
      const finish = () => {
        if (stopped || finished) return
        finished = true
        doneRef.current(agentId, token)
      }
      animation.finished.then(finish).catch(() => {})
      return () => {
        stopped = true
        if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
        try { animation.cancel() } catch { /* ignore */ }
        if (animRef.current === animation) animRef.current = null
        if (depthKickRef.current === kickDepth) depthKickRef.current = null
      }
    }, [agentId, token, phase, moving, motion.reduced])

    React.useEffect(() => {
      if (!moving || motion.reduced) return undefined
      const animation = animRef.current
      if (!animation) return undefined
      let timer = null
      if (motion.pageVisible && visible) {
        try { animation.play() } catch { /* ignore */ }
        if (typeof depthKickRef.current === 'function') depthKickRef.current()
        const elapsed = Number(animation.currentTime) || 0
        const duration = motionMetaRef.current.durationMs || 0
        timer = setTimeout(() => doneRef.current(agentId, token), Math.max(0, duration + 250 - elapsed))
      } else {
        try { animation.pause() } catch { /* ignore */ }
      }
      return () => { if (timer !== null) clearTimeout(timer) }
    }, [agentId, token, phase, moving, motion.reduced, motion.pageVisible, visible])

    React.useEffect(() => {
      if (!moving) return
      const animation = animRef.current
      const currentRoute = motionMetaRef.current.route
      if (!animation || !currentRoute) return
      const currentBaseId = motionMetaRef.current.leaving ? currentRoute.from : currentRoute.to
      try {
        const frames = routeKeyframes(currentRoute, currentBaseId, scale)
        if (frames) animation.effect.setKeyframes(frames)
      } catch { /* ignore */ }
    }, [scale, agentId, token, phase, moving])

    React.useEffect(() => {
      const clock = poseClockRef.current
      if (!pose || motion.reduced) {
        clock.token = null
        clock.elapsed = 0
        clock.startedAt = null
        return undefined
      }
      const now = Date.now()
      if (clock.token !== token) {
        clock.token = token
        clock.elapsed = 0
        clock.startedAt = null
      }
      if (!(motion.pageVisible && visible)) {
        if (clock.startedAt !== null) {
          clock.elapsed = Math.min(POSE_MS, clock.elapsed + Math.max(0, now - clock.startedAt))
          clock.startedAt = null
        }
        return undefined
      }
      if (clock.startedAt === null) clock.startedAt = now
      const remaining = Math.max(0, POSE_MS - clock.elapsed - Math.max(0, now - clock.startedAt))
      const timer = setTimeout(() => {
        clock.elapsed = POSE_MS
        clock.startedAt = null
        doneRef.current(agentId, token)
      }, remaining)
      return () => clearTimeout(timer)
    }, [pose, agentId, token, motion.reduced, motion.pageVisible, visible])

    const children = []
    children.push(h(OfficeTooltip, {
      key: 'button', label, side: 'top', align: 'center', delayMs: 250, maxWidth: 260,
      disabled: moving || !visible,
    }, h('button', {
      ref: buttonRef,
      className: 'wp-actor-button', type: 'button',
      onClick: event => select(agentId, event.currentTarget),
      onFocus: () => { if (typeof onActorFocus === 'function') onActorFocus(agentId) },
      'aria-label': label, 'data-selected': selected ? 'true' : undefined,
      'data-action': action, 'data-phase': phase,
      'data-wp-actor-index': String(actorIndex ?? 0),
      'data-wp-placement': object.placement?.kind ?? '',
      tabIndex: agentId === rovingId ? 0 : -1,
      style: {
        left, top, width, height,
        zIndex: object.zIndex,
        '--wp-play': playState,
      },
    },
    h('span', { style: srOnly }, label),
    labelPosition ? h('span', {
      className: 'wp-actor-label', 'aria-hidden': 'true',
      'data-nameplate-hit': nameplate || undefined,
      style: {
        top: labelPosition.top - top, left: labelPosition.left - left,
        width: labelPosition.width, height: labelPosition.height,
      },
    }, ...(nameplate ? [] : nameplateContent())) : null,
    h('span', {
      className: 'wp-actor-visual',
      'data-flip': flip ? 'true' : undefined,
      style: { bottom: 0, transform: 'scale(' + (flip ? -scale : scale) + ', ' + scale + ')' },
    }, h('span', {
      className: 'wp-actor-travel',
      'data-pose': pose || undefined,
      'data-wait-badge': action === 'wait' && clip && clipRef.endsWith('.svg') ? 'true' : undefined,
      style: {
        animationName: poseAnimationName,
        animationDuration: POSE_MS + 'ms',
        animationTimingFunction: 'cubic-bezier(0.3, 0.7, 0.2, 1)',
        animationFillMode: 'both',
        animationPlayState: playState,
      },
    }, clip
      ? h('img', {
        className: 'wp-actor-art', src: clip, alt: '', draggable: false,
        width: STAGE_SPRITE.width, height: STAGE_SPRITE.height,
        style: { left: -STAGE_SPRITE.width / 2, ...STAGE_SPRITE },
        'data-motion': clipRef.endsWith('.svg') ? action : undefined,
      })
      : h(FallbackFigure, { species, tone, action }))))))
    // The pad sits behind every real button, badge and nameplate.
    if (props.touchPad && visible) children.push(h('span', {
      key: 'touch', className: 'wp-touch-pad', 'aria-hidden': 'true', style: props.touchPad,
      onClick: () => buttonRef.current?.click(),
    }))
    // Paint above the desk while the actor button owns both hit areas.
    if (nameplate) children.push(h('span', {
      key: 'nameplate', className: 'wp-actor-nameplate', 'aria-hidden': 'true',
      'data-waiting': activity.waiting ? 'true' : undefined,
      'data-two-line': labelPosition.twoLine ? 'true' : undefined,
      style: { left: labelPosition.left, top: labelPosition.top, width: labelPosition.width, height: labelPosition.height },
    }, ...nameplateContent()))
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
    const { seat, occupied, zIndex } = props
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
        style: { zIndex },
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
                ? 'var(--dsw-alias-brand-primary, var(--dsw-alias-state-business-primary))'
                : 'var(--dsw-alias-state-idle-primary, var(--dsw-alias-label-tertiary))',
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
    const {
      sessionId, sessions, sessionStatus, workspaces, uiWorkspace, t, tab, shortcutsCatalog,
      enterFullscreen,
    } = props
    const [scale, setScale] = React.useState(1)
    const [selectedId, setSelectedId] = React.useState(null)
    const [focusedActorId, setFocusedActorId] = React.useState(null)
    const [completionNotices, setCompletionNotices] = React.useState([])
    const [motionVersion, setMotionVersion] = React.useState(0)
    const [activityLog, setActivityLog] = React.useState(() => createActivityLog())
    const [helpOpen, setHelpOpen] = React.useState(false)
    const returnFocusRef = React.useRef(null)
    const helpButtonRef = React.useRef(null)
    const helpOpenerRef = React.useRef(null)
    const helpPanelRef = React.useRef(null)
    const searchInputRef = React.useRef(null)
    const departed = React.useRef(new Map())
    const noticeSequence = React.useRef(0)
    const tokenSequence = React.useRef(0)
    const recordsRef = React.useRef(new Map())
    const previous = React.useRef(null)
    const lastActorIndexRef = React.useRef(0)
    const reducedRef = React.useRef(false)
    const motion = useMotion()
    reducedRef.current = motion.reduced
    const shortcutCatalog = useShortcutCatalog(shortcutsCatalog)
    const catalogAvailable = Array.isArray(shortcutCatalog) && shortcutCatalog.length > 0
    const shortcutEntry = catalogAvailable
      ? shortcutCatalog.find(entry => entry?.id === OFFICE_FOCUS_ROSTER_ID) : null
    const shortcutKeys = shortcutEntry
      ? (Array.isArray(shortcutEntry.keys) && shortcutEntry.keys.length > 0 ? shortcutEntry.keys : null)
      : (catalogAvailable ? null : (shortcutRegistered ? GLOBAL_SHORTCUT_KEYS : null))
    const bumpMotion = React.useCallback(() => setMotionVersion(value => value + 1), [])
    const handleActorFocus = React.useCallback(id => {
      setFocusedActorId(current => current === id ? current : id)
    }, [])
    const officeStore = React.useMemo(
      () => createOfficeStore(sessionId, sessions, sessionStatus, { manifest: MANIFEST }),
      [sessionId, sessions, sessionStatus],
    )
    const office = React.useSyncExternalStore(officeStore.subscribe, officeStore.getSnapshot, officeStore.getSnapshot)
    const rootId = office.rootId
    const selectAgent = React.useCallback((id, trigger) => {
      returnFocusRef.current = trigger
      setSelectedId(id)
    }, [])

    React.useEffect(() => {
      officeController.report(sessionId, tab.id, tab.visible)
      return () => officeController.report(sessionId, tab.id, false)
    }, [sessionId, tab.id, tab.visible])

    React.useEffect(() => {
      if (!tab.visible) return undefined
      const handler = {
        available: () => Boolean(searchInputRef.current && typeof searchInputRef.current.focus === 'function'),
        focus: () => {
          const input = searchInputRef.current
          if (!input || typeof input.focus !== 'function') return false
          input.focus()
          return true
        },
      }
      focusRosterHandlers.add(handler)
      return () => { focusRosterHandlers.delete(handler) }
    }, [tab.visible])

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

    const completeMotion = React.useCallback((id, token) => {
      const records = recordsRef.current
      const record = records.get(id)
      if (!record || record.token !== token) return
      if (record.phase === 'enter' || record.phase === 'promote') {
        record.phase = 'present'
        record.route = null
        record.fromPlacement = null
        record.token = ++tokenSequence.current
        bumpMotion()
        return
      }
      if (record.phase === 'cheer' || record.phase === 'fail') {
        record.phase = 'leave'
        record.fromPlacement = record.placement
        record.route = planTravel(NAV_GRAPH, record.placement, { kind: 'entrance' })
        record.activity = {
          ...record.activity, active: false, action: 'leave', waiting: false, waitKind: null, parallel: 0,
        }
        record.token = ++tokenSequence.current
        bumpMotion()
        return
      }
      if (record.phase === 'leave') {
        records.delete(id)
        setSelectedId(current => current === id ? null : current)
        bumpMotion()
      }
    }, [bumpMotion])

    React.useEffect(() => {
      const before = previous.current
      const records = recordsRef.current
      const reduced = reducedRef.current
      const nowBusy = office.busy
      const rootChanged = !before || before.rootId !== office.rootId
      previous.current = office

      const createRecord = (id, item, placement, phase, route, fromPlacement) => {
        const existing = records.get(id)
        const persona = office.personas instanceof Map ? office.personas.get(id) : null
        const fallbackSpecies = placement?.kind === 'seat'
          ? SEAT_BY_ID.get(placement.seatId)?.species : existing?.species
        records.set(id, {
          agent: item.agent, activity: item.activity, todos: item.todos ?? null,
          species: persona ?? fallbackSpecies ?? Object.keys(ACTORS)[0] ?? 'marvis',
          placement, fromPlacement: fromPlacement ?? null, phase,
          route: route ?? null, token: ++tokenSequence.current,
        })
      }

      if (rootChanged) {
        records.clear()
        departed.current.clear()
        setCompletionNotices([])
        setSelectedId(null)
        for (const [id, item] of nowBusy) {
          const placement = placementForOffice(office, id)
          if (placement) createRecord(id, item, placement, 'present', null, null)
        }
        bumpMotion()
        return
      }

      let changed = false
      for (const [id, item] of nowBusy) {
        const placement = placementForOffice(office, id)
        const existing = records.get(id)
        if (!placement) {
          if (existing) {
            records.delete(id)
            changed = true
          }
          continue
        }
        if (!existing) {
          const route = reduced ? null : planTravel(NAV_GRAPH, { kind: 'entrance' }, placement)
          createRecord(id, item, placement, reduced ? 'present' : 'enter', route, null)
          changed = true
          continue
        }
        if (existing.phase === 'leave' || existing.phase === 'cheer' || existing.phase === 'fail') {
          existing.agent = item.agent
          existing.activity = item.activity
          existing.todos = item.todos ?? null
          existing.placement = placement
          existing.phase = 'present'
          existing.route = null
          existing.fromPlacement = null
          existing.token = ++tokenSequence.current
          existing.species = (office.personas instanceof Map && office.personas.get(id)) || existing.species
          changed = true
          continue
        }
        existing.agent = item.agent
        existing.activity = item.activity
        existing.todos = item.todos ?? null
        existing.species = (office.personas instanceof Map && office.personas.get(id)) || existing.species
        // 纯活动/工具/统计/todo 变化也必须触发一次渲染，否则舞台与详情卡会停在旧 record。
        changed = true
        if (!samePlacement(existing.placement, placement)) {
          const fromPlacement = existing.placement
          existing.placement = placement
          if (reduced) {
            existing.phase = 'present'
            existing.route = null
            existing.fromPlacement = null
          } else {
            existing.phase = 'promote'
            existing.fromPlacement = fromPlacement
            existing.route = planTravel(NAV_GRAPH, fromPlacement, placement)
          }
          existing.token = ++tokenSequence.current
          changed = true
        }
      }

      for (const [id] of before.busy) {
        if (nowBusy.has(id)) continue
        const record = records.get(id)
        if (!record) continue
        if (record.phase === 'leave' || record.phase === 'cheer' || record.phase === 'fail') continue
        const outcome = office.outcomes.get(id)
        const action = departure(record, outcome)
        if (reduced) {
          records.delete(id)
        } else if (action === 'cheer' || action === 'fail') {
          record.phase = action
          record.route = null
          record.fromPlacement = null
          record.token = ++tokenSequence.current
          record.activity = {
            ...record.activity, active: false, action, waiting: false, waitKind: null, parallel: 0,
            ended: outcome?.ended,
          }
        } else {
          record.phase = 'leave'
          record.fromPlacement = record.placement
          record.route = planTravel(NAV_GRAPH, record.placement, { kind: 'entrance' })
          record.token = ++tokenSequence.current
          record.activity = {
            ...record.activity, active: false, action: 'leave', waiting: false, waitKind: null, parallel: 0,
            ended: outcome?.ended,
          }
        }
        changed = true
      }
      if (changed) bumpMotion()

      for (const [id] of nowBusy) {
        if (!before.busy.has(id)) departed.current.delete(id)
      }
      for (const [id, item] of before.busy) {
        if (!nowBusy.has(id)) departed.current.set(id, item.agent)
      }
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
          rootId: office.rootId, agent, ended: outcome.ended,
          since: outcome.since, turnId: outcome.turnId ?? null,
        })
        departed.current.delete(id)
      }
      setCompletionNotices(current => {
        const pruned = pruneCompletionNotices(current, office)
        const next = newNotices.length ? mergeCompletionNotices(pruned, newNotices) : pruned
        return next === current ? current : next
      })
    }, [office, bumpMotion])

    React.useEffect(() => {
      if (!motion.reduced) return
      const records = recordsRef.current
      let changed = false
      for (const [id, record] of [...records]) {
        if (record.phase === 'present') continue
        if (office.busy.has(id)) {
          const item = office.busy.get(id)
          record.phase = 'present'
          record.route = null
          record.fromPlacement = null
          record.agent = item.agent
          record.activity = item.activity
          record.todos = item.todos ?? null
          record.placement = placementForOffice(office, id) ?? record.placement
          record.token = ++tokenSequence.current
        } else {
          records.delete(id)
          setSelectedId(current => current === id ? null : current)
        }
        changed = true
      }
      if (changed) bumpMotion()
    }, [motion.reduced, office, bumpMotion])

    React.useEffect(() => {
      const observedAt = Date.now()
      setActivityLog(prev => reduceActivityLog(prev, office, observedAt))
    }, [office])

    React.useEffect(() => {
      if (selectedId !== null && !office.busy.has(selectedId) && !recordsRef.current.has(selectedId)) {
        setSelectedId(null)
      }
    }, [selectedId, office, motionVersion])

    const openHelp = React.useCallback(opener => {
      const active = typeof document !== 'undefined' ? document.activeElement : null
      helpOpenerRef.current = opener
        || (active && active.tagName !== 'BODY' ? active : helpButtonRef.current)
      setHelpOpen(true)
    }, [])
    const closeHelp = React.useCallback(() => {
      setHelpOpen(false)
      const opener = helpOpenerRef.current
      if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus()
      else if (helpButtonRef.current && typeof helpButtonRef.current.focus === 'function') helpButtonRef.current.focus()
    }, [])
    const toggleHelp = React.useCallback(event => {
      const trigger = event?.currentTarget
      if (helpOpen) {
        if (trigger && trigger.isConnected && typeof trigger.focus === 'function') helpOpenerRef.current = trigger
        closeHelp()
      } else openHelp(trigger ?? helpButtonRef.current)
    }, [helpOpen, closeHelp, openHelp])
    const onHelpEscapeCapture = event => {
      if (!helpOpen || !event || event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      event.preventDefault()
      event.stopPropagation()
      closeHelp()
    }
    const onRootKeyDown = event => {
      if (!event || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
      if (event.key === 'Escape' && helpOpen) {
        event.preventDefault()
        event.stopPropagation()
        closeHelp()
        return
      }
      if (isEditableTarget(event.target)) return
      if (event.key === '?') {
        if (event.repeat) return
        event.preventDefault()
        event.stopPropagation()
        if (helpOpen) closeHelp()
        else openHelp(null)
        return
      }
      if (event.key === '/' && !helpOpen) {
        if (event.repeat) return
        const input = searchInputRef.current
        if (input && typeof input.focus === 'function') {
          event.preventDefault()
          event.stopPropagation()
          input.focus()
        }
      }
    }
    const onStageKeyDown = event => {
      if (!event || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
      const target = event.target
      if (!target || typeof target.closest !== 'function') return
      const button = target.closest('.wp-actor-button')
      if (!button || !stageHostRef.current || !stageHostRef.current.contains(button)) return
      const index = Number(button.getAttribute('data-wp-actor-index'))
      if (!Number.isInteger(index) || index < 0) return
      const count = stageHostRef.current.querySelectorAll('.wp-actor-button').length
      const next = nextRovingIndex(index, count, event.key)
      if (next === null) return
      event.preventDefault()
      const nextButton = stageHostRef.current.querySelector('[data-wp-actor-index="' + next + '"]')
      if (nextButton && typeof nextButton.focus === 'function') nextButton.focus()
    }

    const actorRecords = recordsRef.current
    const items = new Map(actorRecords)
    const placements = office.placements ?? {
      seats: office.seats ?? { main: null }, standby: {}, standbyOrder: [], overflow: office.overflow ?? [],
    }
    const plan = { seats: placements.seats ?? {}, standby: placements.standby ?? {} }
    const stageObjects = buildStageObjects(MANIFEST, plan, items, office.personas)
    const actorObjects = stageObjects.filter(object => object.kind === 'actor')
    const labelPositions = placeStageLabels(actorObjects, selectedId, scale, SCENE_W * scale, stageHeight, PROJECTION)
    const touchPads = PROJECTION.mode === 'front' ? compactTouchPads(actorObjects, scale) : null
    const actorIndexById = new Map()
    const pushActorIndex = id => {
      if (typeof id !== 'string' || actorIndexById.has(id)) return
      if (actorObjects.some(object => object.agentId === id)) actorIndexById.set(id, actorIndexById.size)
    }
    for (const seatId of SEAT_IDS) pushActorIndex(placements.seats?.[seatId])
    for (const spotId of STANDBY_IDS) pushActorIndex(placements.standby?.[spotId])
    for (const object of actorObjects) pushActorIndex(object.agentId)
    const rovingActorId = focusedActorId !== null && actorIndexById.has(focusedActorId)
      ? focusedActorId
      : (selectedId !== null && actorIndexById.has(selectedId)
        ? selectedId : (actorObjects[0]?.agentId ?? null))
    const actorOrderKey = actorObjects.map(object => object.agentId).join('\u0001')
    React.useEffect(() => {
      if (focusedActorId === null) return
      if (actorIndexById.has(focusedActorId)) {
        lastActorIndexRef.current = actorIndexById.get(focusedActorId)
        return
      }
      const active = typeof document !== 'undefined' ? document.activeElement : null
      const lost = !active || active.tagName === 'BODY' || active === document.documentElement
      setFocusedActorId(null)
      if (!lost) return
      if (actorObjects.length > 0) {
        const nextIndex = Math.min(Math.max(lastActorIndexRef.current, 0), actorObjects.length - 1)
        const nextActor = actorObjects.find(object => actorIndexById.get(object.agentId) === nextIndex)
        const target = stageHostRef.current?.querySelector('[data-wp-actor-index="' + nextIndex + '"]')
        if (target && typeof target.focus === 'function') {
          target.focus()
          if (nextActor) setFocusedActorId(nextActor.agentId)
        }
      } else if (sceneRef.current && typeof sceneRef.current.focus === 'function') {
        sceneRef.current.focus()
      }
    }, [focusedActorId, actorOrderKey])
    const worldElements = stageObjects.map(object => {
      if (object.kind === 'chair') {
        const art = img(object.art)
        if (!art) return null
        // 椅子图层画在画布左上角，外层盒子按座位定位并只露出画布左上角的椅子区域。
        return h('div', {
          key: object.key, className: 'wp-chair', 'data-wp-chair': object.seat.id, 'aria-hidden': 'true',
          style: {
            left: object.left * scale, top: object.top * scale,
            width: object.width * scale, height: object.height * scale,
            zIndex: object.zIndex,
          },
        }, h('img', {
          className: 'wp-chair-art', src: art, alt: '', draggable: false, width: SCENE_W, height: SCENE_H,
          style: { left: 0, top: 0, width: SCENE_W * scale, height: SCENE_H * scale },
        }))
      }
      if (object.kind === 'desk') {
        const owner = placements.seats?.[object.seat.id] ?? null
        const art = img(object.art)
        const desk = art
          ? h('img', {
            className: 'wp-stage-art wp-desk-art', 'data-wp-desk': object.seat.id,
            src: art, alt: '', draggable: false, width: SCENE_W, height: SCENE_H,
            style: { zIndex: object.zIndex },
          })
          : h(DeskNode, { seat: object.seat, occupied: Boolean(owner), zIndex: object.zIndex })
        return h(React.Fragment, { key: object.key }, desk,
          h(DeskScreen, { seat: object.seat, item: owner ? items.get(owner) : null, scale, t }))
      }
      return h(ActorNode, {
        key: object.key, object, scale, t, select: selectAgent,
        flip: object.seat ? FLIP_BY_SEAT.get(object.seat.id) === true : FLIP_BY_SLOT.get(object.slotId) === true,
        selected: selectedId === object.item.agent?.id, onMotionDone: completeMotion,
        labelPosition: labelPositions.get(object.agentId),
        touchPad: touchPads?.get(object.agentId),
        visible: tab.visible, motion,
        rovingId: rovingActorId, actorIndex: actorIndexById.get(object.agentId) ?? 0,
        onActorFocus: handleActorFocus,
      })
    })

    // 窄栏里舞台屏幕太小，在舞台下方按工位列出可读的屏幕卡片。
    const seatedActors = stageObjects.filter(object => object.kind === 'actor' && object.placement?.kind === 'seat')
    const narrowScreens = SCENE_W * scale < TWO_LINE_MIN_WIDTH && seatedActors.length > 0
      ? h('section', { key: 'screens', className: 'wp-screen-cards', 'aria-label': t('screensTitle') },
        ...seatedActors.map(object => {
          const item = object.item
          const action = screenActionOf(item)
          const name = agentName(item.agent, t)
          const actionText = t(action)
          const waitKind = waitKindText(item.activity || {}, t)
          const summary = actionText + (waitKind ? ' · ' + waitKind : '')
          return h('button', {
            key: object.key, type: 'button', className: 'wp-screen-card',
            onClick: event => selectAgent(object.agentId, event.currentTarget),
            'aria-label': name + ' — ' + summary,
          },
          h('span', { className: 'wp-screen-card-screen' },
            h('svg', { viewBox: '0 0 76 41', preserveAspectRatio: 'none', focusable: 'false', 'aria-hidden': 'true' },
              screenShapes(action, actionText))),
          h('span', { className: 'wp-screen-card-text' },
            h('strong', null, name),
            h('span', null, summary)))
        }))
      : null

    const artBackdrop = STAGE.art?.backdrop ?? null
    const artForeground = STAGE.art?.foreground ?? null
    const hasBackdrop = Boolean(artBackdrop)
    const showZoneChips = !hasBackdrop && scale >= 0.5
    const isFrontOffice = MANIFEST.style === 'front-2.5d'
    const backdropSrc = img(artBackdrop)
    const foregroundSrc = img(artForeground)
    const zoneChips = showZoneChips
      ? ZONES.map(zone => {
        const at = zone.labelAt ?? { x: zone.rect.x + 0.25, y: zone.rect.y + 0.25 }
        const point = stagePoint(at.x, at.y, 0)
        const tone = ZONE_TONES[zone.kind] ?? ZONE_TONES.office
        return h('span', {
          key: 'zone:' + zone.id, className: 'wp-zone-chip',
          style: { left: point.x * scale, top: point.y * scale },
        },
        h('span', { className: 'wp-zone-dot', style: { background: tone.stroke } }),
        t(zone.labelKey))
      })
      : []
    const entrancePoint = stagePoint(ENTRANCE.x, ENTRANCE.y, 0)
    const entranceChip = showZoneChips ? h('span', {
      key: 'zone:entrance', className: 'wp-zone-chip',
      style: { left: entrancePoint.x * scale, top: entrancePoint.y * scale + 14 },
    }, h('span', { className: 'wp-zone-dot', style: { background: ZONE_TONES.entrance.stroke } }),
    t('zone_entrance')) : null
    const signedZones = isFrontOffice && hasBackdrop
      ? ZONES.filter(zone => zone.kind !== 'office' && zone.labelAt) : []
    const roomSigns = scale >= 0.46
      ? signedZones.map(zone => {
        const point = stagePoint(zone.labelAt.x, zone.labelAt.y, 0)
        return h('span', {
          key: 'sign:' + zone.id, className: 'wp-room-sign', 'data-zone': zone.id,
          style: { left: point.x * scale, top: point.y * scale, fontSize: Math.max(9, Math.min(13, 13 * scale)) },
        }, t(zone.labelKey))
      })
      : []

    const waiting = Array.from(office.busy.values()).filter(item => item.activity.waiting)
    const visibleWaiting = waiting.slice(0, 3)
    const visibleCompletionNotices = completionNotices.filter(notice => notice.rootId === rootId)
    const summary = summarizeDuty(office, visibleCompletionNotices.length)
    const rosterRows = buildRoster(office)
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
        key: 'waiting', className: 'wp-office-waiting', 'aria-label': t('waitingAgents'),
      },
      h('div', { style: { fontWeight: 600, color: 'var(--dsw-alias-state-warn-primary)' } },
        t('waitingAgents')),
      ...visibleWaiting.map(item => {
        const name = agentName(item.agent, t)
        const waitKind = waitKindText(item.activity, t)
        return h('div', {
          key: item.agent.id, className: 'wp-office-waiting-row',
        },
        h('span', { className: 'wp-office-waiting-agent' },
          h('strong', null, name),
          waitKind ? h('span', null, waitKind) : null),
        shouldOfferSessionJump(item.agent) ? h('button', {
          type: 'button', className: 'wp-session-button',
          'aria-label': t('openSession') + ' · ' + name,
          onClick: () => openAgentSession(item.agent), style: notificationButtonStyle,
        }, t('openSession')) : null)
      }),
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
          display: 'flex', alignItems: 'center', gap: 8,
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

    const detailRecord = selectedId === null ? null : actorRecords.get(selectedId)
    const detailBusy = selectedId === null ? null : office.busy.get(selectedId)
    const detailPlacement = detailRecord?.placement ?? (detailBusy ? placementForOffice(office, selectedId) : null)
    const detailSpecies = detailRecord?.species
      ?? (detailBusy && office.personas instanceof Map ? office.personas.get(selectedId) : null)
      ?? (detailPlacement?.kind === 'seat' ? SEAT_BY_ID.get(detailPlacement.seatId)?.species : null)
      ?? Object.keys(ACTORS)[0] ?? null
    const detailItem = detailRecord ?? (detailBusy ? {
      agent: detailBusy.agent, activity: detailBusy.activity, todos: detailBusy.todos ?? null,
    } : null)
    const detailSeat = detailPlacement?.kind === 'seat'
      ? SEAT_BY_ID.get(detailPlacement.seatId) ?? null : null
    const gotoAddress = detailItem ? childAddress(detailItem.agent) : undefined
    const detail = detailItem ? h(DetailCard, {
      key: detailItem.agent.id, id: DETAIL_ID,
      agent: detailItem.agent, activity: detailItem.activity, seat: detailSeat, species: detailSpecies, t,
      todos: detailItem.todos, visible: tab.visible,
      returnFocusRef, fallbackFocusRef: sceneRef,
      onClose: () => setSelectedId(null),
      onGoto: gotoAddress ? () => uiWorkspace.openSession(gotoAddress) : undefined,
    }) : null

    const seatCount = Object.values(placements.seats ?? {}).filter(Boolean).length
    const standbyCount = Array.isArray(placements.standbyOrder) ? placements.standbyOrder.length : 0
    const queueCount = placements.overflow?.length ?? 0
    const showFullscreen = typeof enterFullscreen === 'function'
    return h('div', {
      ref: sceneRef, className: 'wp-office-scene', role: 'group', 'aria-label': t('tabTitle'), tabIndex: -1,
      onKeyDownCapture: onHelpEscapeCapture, onKeyDown: onRootKeyDown,
    },
    h(OfficeStyles, { key: 'styles' }),
    h('header', { className: 'wp-office-titlebar' },
      h('div', { className: 'wp-office-heading' },
        h('h1', null, t('tabGuideTitle')),
        h('p', null, t('roomOccupancy', { seated: seatCount, standby: standbyCount }),
          queueCount > 0 ? h('span', { className: 'wp-room-queue' }, ' · ', t('roomQueue', { count: queueCount })) : null)),
      h('div', { className: 'wp-office-actions' },
        showFullscreen ? h('button', {
          type: 'button', className: 'wp-office-expand wp-session-button', onClick: enterFullscreen,
        }, h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', 'aria-hidden': 'true' },
          h('path', {
            d: 'M6 2H2v4m8-4h4v4M2 10v4h4m8-4v4h-4', fill: 'none',
            stroke: 'currentColor', strokeWidth: 1.45, strokeLinecap: 'round', strokeLinejoin: 'round',
          })), t('officeExpand')) : null,
        h(ShortcutHelpButton, {
          open: helpOpen, onToggle: toggleHelp, t, tooltip: OfficeTooltip,
          panelId: SHORTCUT_HELP_PANEL_ID, buttonRef: helpButtonRef,
        }))),
    helpOpen ? h(ShortcutHelpPanel, {
      key: 'shortcut-help', t, onClose: closeHelp, panelRef: helpPanelRef, id: SHORTCUT_HELP_PANEL_ID,
      shortcutKeys,
    }) : null,
    h('div', { className: 'wp-office-layout' },
    h('div', {
      key: 'stage', className: 'wp-office-room',
      style: { '--wp-room-width': SCENE_W + 'px', '--wp-room-ratio': SCENE_W + ' / ' + SCENE_H },
    },
      h('div', {
        ref: stageHostRef, className: 'wp-stage-host', 'data-room': isFrontOffice ? 'front' : 'isometric',
        'data-scale': scale,
        onKeyDown: onStageKeyDown,
      },
        h('div', { className: 'wp-stage-frame', 'aria-hidden': 'true' },
          hasBackdrop
            ? (backdropSrc ? h('img', { className: 'wp-stage-art', src: backdropSrc, alt: '', draggable: false }) : h(StageBackdrop))
            : h(StageBackdrop)),
        h('div', { className: 'wp-stage-layer' },
          ...zoneChips,
          entranceChip,
          ...worldElements,
          ...roomSigns,
          foregroundSrc ? h('img', { className: 'wp-stage-foreground', src: foregroundSrc, alt: '', draggable: false }) : null)),
      scale < 0.46 && signedZones.length > 0
        ? h('div', { className: 'wp-room-key' }, ...signedZones.map(zone =>
          h('span', { key: zone.id }, t(zone.labelKey)))) : null,
      narrowScreens),
    h('aside', { className: 'wp-duty-column', 'aria-label': t('dutyTitle') },
    h('div', { key: 'console-head', className: 'wp-office-console-head' },
      h('h2', null, t('dutyTitle')),
      h(DutyBar, { summary, loading: office.loading, error: office.error, t })),
    waitingNotice || completionNoticeElements.length
      ? h('div', { className: 'wp-office-notices' }, waitingNotice, ...completionNoticeElements)
      : null,
    detail,
    h(ActivityFeed, {
      key: 'activity:' + rootId, entries: activityLog.entries, t,
      onClear: () => setActivityLog(prev => clearActivityEntries(prev)),
    }),
    h(DutyRoster, {
      key: 'roster', rootId, rows: rosterRows, selectedId,
      loading: office.loading, error: office.error,
      nameOf: row => agentName(row.agent, t), t, onSelect: selectAgent,
      searchInputRef, detailId: DETAIL_ID,
    }),
    h(OfficeSessionControls, {
      key: 'sessions', currentSessionId: rootId, sessions, sessionStatus, workspaces, uiWorkspace, t,
    }))))
  }

  function OfficeTab(props) {
    const { tab, panel, sidebar } = props.useTabInfo()
    const enterFullscreen = !panel?.isFloating && !sidebar?.isFullscreen && !sidebar?.fullscreen
      && typeof props.sidebarRight?.enterFullscreen === 'function' && !props.sidebarRight.isFullscreen?.()
      ? () => props.sidebarRight.enterFullscreen() : null
    return h(OfficeScene, { ...props, tab, enterFullscreen })
  }

  function DoorButtonSlot(props) {
    return h(DoorButton, props)
  }

  return {
    inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs',
      'sessions', 'workspaces', 'uiSession', 'uiSession.sessionStatus', 'uiWorkspace', 'shortcuts'],
    apply(ctx) {
      officeController = createController(ctx.sidebarRight)
      ctx.effect(() => officeController.install(), 'work-pets:sidebar')
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'work-pets:locale')
      const t = ctx.locale.bind(NS)
      const shortcuts = ctx.shortcuts
      if (shortcuts && typeof shortcuts.register === 'function') {
        ctx.effect(() => {
          const resolveFocus = () => {
            for (const handler of [...focusRosterHandlers]) {
              try {
                if (handler.available()) return () => { handler.focus() }
              } catch { /* ignore handler failure */ }
            }
            return null
          }
          const command = createFocusRosterCommand(t, resolveFocus)
          let disposer
          try {
            disposer = shortcuts.register(command)
            shortcutRegistered = true
          } catch {
            shortcutRegistered = false
            return undefined
          }
          return () => {
            shortcutRegistered = false
            if (typeof disposer === 'function') disposer()
            else if (disposer && typeof disposer.then === 'function') {
              disposer.then(off => { if (typeof off === 'function') off() }).catch(() => {})
            }
          }
        }, 'work-pets:shortcuts')
      }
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
          sidebarRight: ctx.sidebarRight,
          shortcutsCatalog: ctx.shortcuts && ctx.shortcuts.catalog ? ctx.shortcuts.catalog : null,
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

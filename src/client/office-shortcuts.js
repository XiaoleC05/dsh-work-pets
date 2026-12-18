/**
 * Native DSH shortcut command descriptor for the office. Registration stays
 * with the client runtime; this module only builds a registry-shaped command
 * and resolves whether a visible office can consume the key right now.
 */

export const OFFICE_FOCUS_ROSTER_ID = 'workPets.focusRoster'

export const OFFICE_FOCUS_ROSTER_DEFAULTS = Object.freeze({
  'desktop:macos': Object.freeze({ code: 'KeyF', modifiers: Object.freeze(['primary', 'shift']) }),
  'desktop:windows': Object.freeze({ code: 'KeyF', modifiers: Object.freeze(['primary', 'shift']) }),
  'desktop:linux': Object.freeze({ code: 'KeyF', modifiers: Object.freeze(['primary', 'shift']) }),
  // Web 的 primary+shift+KeyF 已被宿主 session.fork 占用；Web 改用 primary+alt+KeyF。
  'web:macos': Object.freeze({ code: 'KeyF', modifiers: Object.freeze(['primary', 'alt']) }),
  'web:windows': Object.freeze({ code: 'KeyF', modifiers: Object.freeze(['primary', 'alt']) }),
})

function officeShortcutRun(candidate) {
  if (typeof candidate === 'function') return candidate
  if (candidate && typeof candidate.run === 'function') return candidate.run.bind(candidate)
  return null
}

/**
 * Build the `workPets.focusRoster` command accepted by `ctx.shortcuts.register`.
 * `resolveFocus(context)` is the injected availability probe: it returns a
 * runnable callback (or `{ run }`) only while an office tab is actually
 * visible; anything falsy yields `{ status: 'pass' }`. Open modals and
 * non-page regions also pass, including on desktop where DSH priority input
 * bypasses region filtering before resolve().
 */
export function createFocusRosterCommand(t, resolveFocus) {
  const translate = typeof t === 'function' ? t : key => key
  return {
    id: OFFICE_FOCUS_ROSTER_ID,
    label: () => translate('shortcutsGlobal'),
    aliases: ['work pets', 'office roster', 'focus agent roster'],
    defaults: {
      'desktop:macos': { code: 'KeyF', modifiers: ['primary', 'shift'] },
      'desktop:windows': { code: 'KeyF', modifiers: ['primary', 'shift'] },
      'desktop:linux': { code: 'KeyF', modifiers: ['primary', 'shift'] },
      'web:macos': { code: 'KeyF', modifiers: ['primary', 'alt'] },
      'web:windows': { code: 'KeyF', modifiers: ['primary', 'alt'] },
    },
    regions: ['page'],
    modals: [],
    resolve(context) {
      if (context && context.modal !== null && context.modal !== undefined) return { status: 'pass' }
      if (context && context.region !== undefined && context.region !== 'page') return { status: 'pass' }
      let candidate
      try {
        candidate = typeof resolveFocus === 'function' ? resolveFocus(context) : resolveFocus
      } catch {
        candidate = null
      }
      const run = officeShortcutRun(candidate)
      if (!run) return { status: 'pass' }
      return { status: 'handled', run: () => { run() } }
    },
  }
}

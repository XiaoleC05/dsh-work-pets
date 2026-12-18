import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  OFFICE_FOCUS_ROSTER_DEFAULTS, OFFICE_FOCUS_ROSTER_ID, createFocusRosterCommand,
} from '../src/client/office-shortcuts.js'

const t = key => 't:' + key

test('the command id and defaults match the native registry shape', () => {
  assert.equal(OFFICE_FOCUS_ROSTER_ID, 'workPets.focusRoster')
  assert.deepEqual(Object.keys(OFFICE_FOCUS_ROSTER_DEFAULTS), [
    'desktop:macos', 'desktop:windows', 'desktop:linux', 'web:macos', 'web:windows',
  ])
  assert.equal('web:linux' in OFFICE_FOCUS_ROSTER_DEFAULTS, false)
  for (const [profile, binding] of Object.entries(OFFICE_FOCUS_ROSTER_DEFAULTS)) {
    assert.deepEqual(binding, {
      code: 'KeyF',
      modifiers: profile.startsWith('web:') ? ['primary', 'alt'] : ['primary', 'shift'],
    })
  }
  assert.equal(Object.isFrozen(OFFICE_FOCUS_ROSTER_DEFAULTS), true)
})

test('createFocusRosterCommand describes a localized page-region command', () => {
  const command = createFocusRosterCommand(t, () => null)
  assert.equal(command.id, 'workPets.focusRoster')
  assert.equal(command.label(), 't:shortcutsGlobal')
  assert.ok(Array.isArray(command.aliases))
  assert.ok(command.aliases.includes('work pets'))
  assert.deepEqual(command.defaults, {
    'desktop:macos': { code: 'KeyF', modifiers: ['primary', 'shift'] },
    'desktop:windows': { code: 'KeyF', modifiers: ['primary', 'shift'] },
    'desktop:linux': { code: 'KeyF', modifiers: ['primary', 'shift'] },
    'web:macos': { code: 'KeyF', modifiers: ['primary', 'alt'] },
    'web:windows': { code: 'KeyF', modifiers: ['primary', 'alt'] },
  })
  assert.equal('web:linux' in command.defaults, false)
  assert.deepEqual(command.regions, ['page'])
  assert.deepEqual(command.modals, [])
  assert.equal(typeof command.resolve, 'function')
  for (const key of Object.keys(command.defaults)) assert.notEqual(command.defaults[key], OFFICE_FOCUS_ROSTER_DEFAULTS[key])
  // DSH 的 session.fork 在 Web 上占用 primary+shift+KeyF；Web 默认不能撞上它。
  for (const profile of ['web:macos', 'web:windows']) {
    assert.notDeepEqual(command.defaults[profile], { code: 'KeyF', modifiers: ['primary', 'shift'] })
    assert.deepEqual(command.defaults[profile], { code: 'KeyF', modifiers: ['primary', 'alt'] })
  }
  // The label falls back to the raw key without a translator.
  assert.equal(createFocusRosterCommand(undefined, () => null).label(), 'shortcutsGlobal')
})

test('the resolver passes while a modal is open without probing for a target', () => {
  let probes = 0
  const command = createFocusRosterCommand(t, () => {
    probes++
    return () => {}
  })
  for (const modal of ['settings', 'shortcuts', 'other']) {
    assert.deepEqual(command.resolve({ modal, region: 'page', target: null }), { status: 'pass' })
  }
  assert.equal(probes, 0)
})

test('the resolver passes outside the page region (desktop priority path included)', () => {
  let probes = 0
  const command = createFocusRosterCommand(t, () => {
    probes++
    return () => {}
  })
  for (const region of ['composer', 'terminal', 'sidebar']) {
    assert.deepEqual(command.resolve({ modal: null, region, target: null }), { status: 'pass' })
  }
  assert.equal(probes, 0)
  assert.equal(command.resolve({ modal: null, region: 'page', target: null }).status, 'handled')
  assert.equal(probes, 1)
})

test('the resolver passes when no visible office can take the shortcut', () => {
  for (const probe of [() => null, () => undefined, () => false, () => 0, () => '', () => ({}), () => [], () => 'nope']) {
    const command = createFocusRosterCommand(t, probe)
    assert.deepEqual(command.resolve({ modal: null, region: 'page', target: null }), { status: 'pass' })
  }
  const command = createFocusRosterCommand(t, null)
  assert.deepEqual(command.resolve({ modal: null, region: 'page', target: null }), { status: 'pass' })
})

test('a visible office gets a handled action whose run focuses the roster', () => {
  let focused = 0
  let received = null
  const context = { modal: null, region: 'page', target: { id: 'stub' } }
  const command = createFocusRosterCommand(t, value => {
    received = value
    return () => { focused++ }
  })
  const resolution = command.resolve(context)
  assert.equal(resolution.status, 'handled')
  assert.equal(focused, 0, 'focusing is deferred until the registry runs the action')
  assert.equal(typeof resolution.run, 'function')
  resolution.run()
  assert.equal(focused, 1)
  assert.equal(received, context)
})

test('a probe may return a runnable object and a throwing probe passes safely', () => {
  let ran = 0
  const objectProbe = createFocusRosterCommand(t, () => ({ run() { ran++ } }))
  const resolution = objectProbe.resolve({ modal: null })
  assert.equal(resolution.status, 'handled')
  resolution.run()
  assert.equal(ran, 1)
  const broken = createFocusRosterCommand(t, () => { throw new Error('boom') })
  assert.deepEqual(broken.resolve({ modal: null }), { status: 'pass' })
  const omittedContext = createFocusRosterCommand(t, () => () => { ran++ }).resolve(undefined)
  assert.equal(omittedContext.status, 'handled')
  omittedContext.run()
  assert.equal(ran, 2)
})

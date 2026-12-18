import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const zh = JSON.parse(readFileSync(new URL('../locale/zh.json', import.meta.url), 'utf8'))
const en = JSON.parse(readFileSync(new URL('../locale/en.json', import.meta.url), 'utf8'))

function placeholders(text) {
  return [...String(text).matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map(match => match[1]).sort()
}

function flatten(value, prefix = '') {
  const out = {}
  for (const [key, item] of Object.entries(value)) {
    const path = prefix ? prefix + '.' + key : key
    if (item && typeof item === 'object' && !Array.isArray(item)) Object.assign(out, flatten(item, path))
    else out[path] = item
  }
  return out
}

test('Chinese and English locales expose the same keys and placeholders', () => {
  const left = flatten(zh)
  const right = flatten(en)
  assert.deepEqual(Object.keys(left).sort(), Object.keys(right).sort())
  for (const key of Object.keys(left)) {
    assert.equal(typeof left[key], 'string', 'zh ' + key)
    assert.equal(typeof right[key], 'string', 'en ' + key)
    assert.ok(left[key].trim().length > 0, 'zh ' + key)
    assert.ok(right[key].trim().length > 0, 'en ' + key)
    assert.deepEqual(placeholders(left[key]), placeholders(right[key]), key)
  }
})

test('console, shortcut and waiting-kind copy is present in both locales', () => {
  for (const key of [
    'dutyTitle', 'dutyWaiting', 'dutyWorking', 'dutyRecent', 'dutyLive',
    'rosterTitle', 'rosterCount', 'rosterFilters', 'rosterAll', 'rosterWaiting', 'rosterWorking',
    'rosterSearchLabel', 'rosterSearchPlaceholder', 'rosterClearSearch', 'rosterShown', 'rosterOpen',
    'rosterNoWaiting', 'rosterNoWorking', 'rosterNoMatch', 'rosterReset',
    'activityTitle', 'activityHint', 'activityEmpty', 'activityClear', 'activityShowAll', 'activityShowLess',
    'activityArrived', 'activityWaiting', 'activityResumed', 'activityNewTurn',
    'shortcutsOpen', 'shortcutsTitle', 'shortcutsClose', 'shortcutsMove', 'shortcutsJump',
    'shortcutsOpenDetail', 'shortcutsEscape', 'shortcutsFocusSearch', 'shortcutsHelp',
    'shortcutsGlobal', 'shortcutsGlobalNote',
    'waitKind_approval', 'waitKind_question', 'waitKind_plan-review', 'waitKind_other',
    'detailToolStats', 'zone_standby',
  ]) {
    assert.equal(typeof zh[key], 'string', 'zh ' + key)
    assert.equal(typeof en[key], 'string', 'en ' + key)
  }
})

test('shipped copy contains no pixel-era wording', () => {
  assert.equal(JSON.stringify(zh).includes('像素'), false)
  assert.equal(/pixel/i.test(JSON.stringify(en)), false)
  assert.equal(JSON.stringify(zh).includes('pixel'), false)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextRovingIndex, rovingTabIndex } from '../src/client/duty-keyboard.js'

test('four-way roving cycles in both directions', () => {
  assert.equal(nextRovingIndex(0, 3, 'ArrowRight'), 1)
  assert.equal(nextRovingIndex(2, 3, 'ArrowRight'), 0)
  assert.equal(nextRovingIndex(0, 3, 'ArrowLeft'), 2)
  assert.equal(nextRovingIndex(1, 3, 'ArrowLeft'), 0)
  assert.equal(nextRovingIndex(0, 3, 'ArrowDown'), 1)
  assert.equal(nextRovingIndex(2, 3, 'ArrowDown'), 0)
  assert.equal(nextRovingIndex(0, 3, 'ArrowUp'), 2)
  assert.equal(nextRovingIndex(1, 3, 'ArrowUp'), 0)
})

test('Home and End jump to the ends and single-item groups stay put', () => {
  assert.equal(nextRovingIndex(1, 4, 'Home'), 0)
  assert.equal(nextRovingIndex(1, 4, 'End'), 3)
  assert.equal(nextRovingIndex(0, 1, 'ArrowRight'), 0)
  assert.equal(nextRovingIndex(0, 1, 'ArrowLeft'), 0)
  assert.equal(nextRovingIndex(0, 1, 'Home'), 0)
  assert.equal(nextRovingIndex(0, 1, 'End'), 0)
})

test('unknown keys and empty or invalid counts return null', () => {
  for (const key of ['Enter', 'Escape', 'Tab', 'a', '', undefined, null]) {
    assert.equal(nextRovingIndex(0, 3, key), null, String(key))
  }
  for (const count of [0, -1, 1.5, NaN, Infinity, undefined, '3']) {
    assert.equal(nextRovingIndex(0, count, 'ArrowRight'), null, String(count))
  }
})

test('an out-of-range current index is clamped before moving', () => {
  assert.equal(nextRovingIndex(99, 3, 'ArrowRight'), 0)
  assert.equal(nextRovingIndex(99, 3, 'ArrowLeft'), 1)
  assert.equal(nextRovingIndex(-5, 3, 'ArrowLeft'), 2)
  assert.equal(nextRovingIndex(undefined, 3, 'ArrowRight'), 1)
  assert.equal(nextRovingIndex(1.2, 3, 'ArrowRight'), 1)
})

test('rovingTabIndex makes only the active item tabbable and falls back to the first', () => {
  assert.equal(rovingTabIndex(1, 3, 0), -1)
  assert.equal(rovingTabIndex(1, 3, 1), 0)
  assert.equal(rovingTabIndex(1, 3, 2), -1)
  assert.equal(rovingTabIndex(null, 3, 0), 0)
  assert.equal(rovingTabIndex(undefined, 3, 1), -1)
  assert.equal(rovingTabIndex(9, 3, 0), 0)
  assert.equal(rovingTabIndex(-1, 3, 0), 0)
  assert.equal(rovingTabIndex(0, 0, 0), -1)
  assert.equal(rovingTabIndex(0, 3, -1), -1)
  assert.equal(rovingTabIndex(0, 3, 3), -1)
  assert.equal(rovingTabIndex(0, 3, 1.5), -1)
})

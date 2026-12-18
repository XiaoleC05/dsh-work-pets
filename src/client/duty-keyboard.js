/** Pure roving-tabindex arithmetic shared by the stage and the roster. */

/**
 * Return the next focused index for a roving group, or null when the key is
 * not one this helper handles. `current` is clamped into range.
 */
export function nextRovingIndex(current, count, key) {
  if (!Number.isInteger(count) || count <= 0) return null
  let index = Number.isInteger(current) ? current : 0
  if (index < 0) index = 0
  if (index >= count) index = count - 1
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (index + 1) % count
    case 'ArrowLeft':
    case 'ArrowUp':
      return (index - 1 + count) % count
    case 'Home':
      return 0
    case 'End':
      return count - 1
    default:
      return null
  }
}

/**
 * tabIndex for one item of a roving group: only the active item is tabbable.
 * A missing or out-of-range selection falls back to the first item.
 */
export function rovingTabIndex(selectedIndex, count, index) {
  if (!Number.isInteger(count) || count <= 0) return -1
  if (!Number.isInteger(index) || index < 0 || index >= count) return -1
  const active = Number.isInteger(selectedIndex) && selectedIndex >= 0 && selectedIndex < count
    ? selectedIndex
    : 0
  return index === active ? 0 : -1
}

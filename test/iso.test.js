import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groundDepthFromY, polygonPoints, projectPoint, projectRect } from '../src/shared/iso.js'

const projection = { tileWidth: 72, tileHeight: 36, originX: 480, originY: 132, elevation: 45 }

test('isometric projection maps the ground plane to a true diamond', () => {
  assert.deepEqual(projectPoint({ x: 0, y: 0 }, projection), { x: 480, y: 132, depth: 0 })
  assert.deepEqual(projectPoint({ x: 1, y: 0 }, projection), { x: 516, y: 150, depth: 1 })
  assert.deepEqual(projectPoint({ x: 0, y: 1 }, projection), { x: 444, y: 150, depth: 1 })
  assert.deepEqual(projectPoint({ x: 1, y: 1 }, projection), { x: 480, y: 168, depth: 2 })
  assert.equal(projectPoint({ x: 1, y: 1 }, projection).depth, projectPoint({ x: 0.25, y: 0.25 }, projection).depth * 4)
})

test('elevation moves up without changing depth; fractional cells keep subpixel positions', () => {
  assert.deepEqual(projectPoint({ x: 1, y: 1, z: 2 }, projection), { x: 480, y: 78, depth: 2 })
  const fractional = projectPoint({ x: 1.9, y: 2.3, z: 0 }, projection)
  assert.ok(Math.abs(fractional.x - 465.6) < 1e-9)
  assert.ok(Math.abs(fractional.y - 207.6) < 1e-9)
  assert.ok(Math.abs(fractional.depth - 4.2) < 1e-9)
  assert.deepEqual(projectPoint({ x: 0.25, y: 0.5, z: -0.5 }, projection), {
    x: 471, y: 168, depth: 0.75,
  })
})

test('projectRect returns back, right, front, left corners at the requested height', () => {
  const corners = projectRect({ x: 1, y: 2, width: 2, depth: 1 }, projection, 0.5)
  const expected = [
    [444, 163.5, 3],
    [516, 199.5, 5],
    [480, 217.5, 6],
    [408, 181.5, 4],
  ]
  corners.forEach((point, index) => {
    for (let axis = 0; axis < 3; axis++) {
      const value = [point.x, point.y, point.depth][axis]
      assert.ok(Math.abs(value - expected[index][axis]) < 1e-9, `${index}/${axis}`)
    }
  })
})

test('polygonPoints keeps subpixel precision for smooth 2.5D geometry', () => {
  assert.equal(
    polygonPoints([{ x: 465.64, y: 207.56 }, { x: 480.04, y: 132.05 }], 1),
    '465.6,207.6 480.0,132.1',
  )
})

test('front projection keeps desk rows aligned and shares its depth with travel', () => {
  const front = { mode: 'front', tileWidth: 60, tileHeight: 52, originX: 30, originY: 42, elevation: 45 }
  const left = projectPoint({ x: 6.55, y: 2.8 }, front)
  const right = projectPoint({ x: 11.05, y: 2.8 }, front)
  assert.deepEqual(left, { x: 423, y: 187.6, depth: 2.8 })
  assert.deepEqual(right, { x: 693, y: left.y, depth: left.depth })
  assert.equal(groundDepthFromY(right.y, front), right.depth)
  assert.equal(groundDepthFromY(168, projection), 2)
})

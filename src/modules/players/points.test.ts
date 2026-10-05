import assert from 'node:assert/strict'
import test from 'node:test'
import { pointsForGame } from './points.js'

test('a normal win earns less as the points difference grows', () => {
  assert.equal(pointsForGame(1500, 1500, true), 6)
  assert.equal(pointsForGame(1524, 1500, true), 6)
  assert.equal(pointsForGame(1525, 1500, true), 5.5)
  assert.equal(pointsForGame(1600, 1500, true), 4)
  assert.equal(pointsForGame(1850, 1500, true), 1)
  assert.equal(pointsForGame(1950, 1500, true), 0.5)
  assert.equal(pointsForGame(2000, 1500, true), 0)
})

test('a win against a better ranked player is a perf', () => {
  assert.equal(pointsForGame(1500, 1549, true), 7)
  assert.equal(pointsForGame(1500, 1650, true), 13)
  assert.equal(pointsForGame(1500, 1799, true), 17)
  assert.equal(pointsForGame(1500, 2100, true), 40)
})

test('a normal loss against a better ranked player costs little', () => {
  assert.equal(pointsForGame(1500, 1510, false), -5)
  assert.equal(pointsForGame(1500, 1560, false), -4)
  assert.equal(pointsForGame(1500, 1850, false), -0.5)
  assert.equal(pointsForGame(1500, 1900, false), 0)
  assert.ok(!Object.is(pointsForGame(1500, 2100, false), -0))
})

test('a loss against a lower ranked player is a contre', () => {
  assert.equal(pointsForGame(1500, 1500, false), -5)
  assert.equal(pointsForGame(1530, 1500, false), -6)
  assert.equal(pointsForGame(1750, 1500, false), -12.5)
  assert.equal(pointsForGame(2000, 1500, false), -29)
})

test('the coefficient multiplies the points', () => {
  assert.equal(pointsForGame(1500, 1650, true, 1.5), 19.5)
  assert.equal(pointsForGame(1650, 1500, false, 0.5), -5)
})

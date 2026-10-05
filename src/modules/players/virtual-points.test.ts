import assert from 'node:assert/strict'
import test from 'node:test'
import {
  computeVirtualPoints,
  type VirtualPointsGame,
} from './virtual-points.js'

const game = (overrides: Partial<VirtualPointsGame>): VirtualPointsGame => ({
  playedOn: '2026-09-27',
  opponentPoints: 1000,
  won: true,
  forfeit: false,
  coefficient: 1,
  validated: false,
  pointsResult: null,
  ...overrides,
})

test('the games not validated yet are valued from the monthly points', () => {
  const result = computeVirtualPoints(806, [
    game({ opponentPoints: 1177, won: false }),
    game({ opponentPoints: 1101, won: false }),
    game({ opponentPoints: 1156, won: true }),
  ])

  assert.deepEqual(result, {
    virtualPoints: 826.5,
    pendingPoints: 20.5,
    seasonPoints: 20.5,
    pendingGames: 3,
    playedGames: 3,
  })
})

test('validated games count for the season only, as published', () => {
  const result = computeVirtualPoints(1200, [
    game({ validated: true, pointsResult: 7.5 }),
    game({ validated: true, pointsResult: -3 }),
  ])

  assert.equal(result.virtualPoints, 1200)
  assert.equal(result.pendingPoints, 0)
  assert.equal(result.seasonPoints, 4.5)
  assert.equal(result.pendingGames, 0)
})

test('forfeits are worth nothing and are not counted as played', () => {
  const result = computeVirtualPoints(1200, [
    game({ forfeit: true, opponentPoints: 2000 }),
  ])

  assert.equal(result.virtualPoints, 1200)
  assert.equal(result.playedGames, 0)
  assert.equal(result.pendingGames, 0)
})

test('the coefficient of the competition weighs the value of a game', () => {
  const result = computeVirtualPoints(1000, [
    game({ opponentPoints: 1000, coefficient: 0.5 }),
  ])

  assert.equal(result.pendingPoints, 3)
})

test('a new virtual month starts from the points won the month before', () => {
  // The games of the 3rd and the 4th still belong to September: valued from
  // 1000, a perf against 1300 is worth 22 and a loss against 1110 costs 3.
  // The one of the 5th is valued from 1019, only 91 points away: it costs 4.
  const result = computeVirtualPoints(1000, [
    game({ playedOn: '2026-10-03', opponentPoints: 1300, won: true }),
    game({ playedOn: '2026-10-04', opponentPoints: 1110, won: false }),
    game({ playedOn: '2026-10-05', opponentPoints: 1110, won: false }),
  ])

  assert.equal(result.pendingPoints, 22 - 3 - 4)
})

test('a game without opponent points is pending but cannot be valued', () => {
  const result = computeVirtualPoints(1000, [game({ opponentPoints: null })])

  assert.equal(result.pendingPoints, 0)
  assert.equal(result.pendingGames, 1)
})

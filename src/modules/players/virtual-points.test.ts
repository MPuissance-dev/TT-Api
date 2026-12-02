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
  const result = computeVirtualPoints(
    806,
    [
      game({ opponentPoints: 1177, won: false }),
      game({ opponentPoints: 1101, won: false }),
      game({ opponentPoints: 1156, won: true }),
    ],
    '2026-09-27'
  )

  assert.deepEqual(result, {
    virtualPoints: 826.5,
    pendingPoints: 20.5,
    seasonPoints: 20.5,
    pendingGames: 3,
    playedGames: 3,
  })
})

test('validated games count for the season only, as published', () => {
  const result = computeVirtualPoints(
    1200,
    [
      game({ validated: true, pointsResult: 7.5 }),
      game({ validated: true, pointsResult: -3 }),
    ],
    '2026-09-27'
  )

  assert.equal(result.virtualPoints, 1200)
  assert.equal(result.pendingPoints, 0)
  assert.equal(result.seasonPoints, 4.5)
  assert.equal(result.pendingGames, 0)
})

test('forfeits are worth nothing and are not counted as played', () => {
  const result = computeVirtualPoints(
    1200,
    [game({ forfeit: true, opponentPoints: 2000 })],
    '2026-09-27'
  )

  assert.equal(result.virtualPoints, 1200)
  assert.equal(result.playedGames, 0)
  assert.equal(result.pendingGames, 0)
})

test('the coefficient of the competition weighs the value of a game', () => {
  const result = computeVirtualPoints(
    1000,
    [game({ opponentPoints: 1000, coefficient: 0.5 })],
    '2026-09-27'
  )

  assert.equal(result.pendingPoints, 3)
})

test('only the games of the current virtual month are added', () => {
  // The game of the 4th still belongs to September, left to the monthly
  // ranking; the one of the 5th opens October and is valued from 1000.
  const result = computeVirtualPoints(
    1000,
    [
      game({ playedOn: '2026-10-04', opponentPoints: 1300, won: true }),
      game({ playedOn: '2026-10-05', opponentPoints: 1110, won: false }),
    ],
    '2026-11-02'
  )

  assert.equal(result.pendingPoints, -3)
  assert.equal(result.pendingGames, 1)
  assert.equal(result.playedGames, 2)
})

test('the virtual points of the FFTT app', () => {
  // David Brossay on the 2nd of December 2026: the veterans games of
  // September and October are not validated yet and are left aside.
  const veterans = (playedOn: string, opponentPoints: number, won: boolean) =>
    game({ playedOn, opponentPoints, won, coefficient: 0.75 })
  const result = computeVirtualPoints(
    1383.5,
    [
      veterans('2026-09-25', 1391, true),
      veterans('2026-10-23', 1440.5, true),
      veterans('2026-11-06', 1461.5, false),
      veterans('2026-11-06', 1500, false),
      veterans('2026-11-13', 1454.5, true),
      veterans('2026-11-13', 1426.5, false),
      game({ playedOn: '2026-11-22', opponentPoints: 1143.5 }),
      game({ playedOn: '2026-11-22', opponentPoints: 1396.5 }),
      game({ playedOn: '2026-11-22', opponentPoints: 1327 }),
    ],
    '2026-12-02'
  )

  assert.equal(result.virtualPoints, 1393.875)
})

test('a game without opponent points is pending but cannot be valued', () => {
  const result = computeVirtualPoints(
    1000,
    [game({ opponentPoints: null })],
    '2026-09-27'
  )

  assert.equal(result.pendingPoints, 0)
  assert.equal(result.pendingGames, 1)
})

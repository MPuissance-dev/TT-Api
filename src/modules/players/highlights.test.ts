import assert from 'node:assert/strict'
import test from 'node:test'
import { buildClubHighlights } from './highlights.js'
import type { ClubRankingRows } from './db.js'

type PlayerRow = ClubRankingRows['players'][number]
type GameRow = ClubRankingRows['games'][number]

const playerRow = (
  id: string,
  lastName: string,
  overrides: Partial<PlayerRow> = {}
): PlayerRow => ({
  id,
  firstName: 'Joueur',
  lastName,
  licenseNumber: null,
  initialPoints: 1000,
  monthlyPoints: 1000,
  gamesSyncedAt: new Date('2026-11-01T00:00:00Z'),
  ...overrides,
})

let opponentIndex = 0
const game = (
  playerId: string,
  playedOn: string,
  won: boolean,
  opponentPoints: number | null,
  overrides: Partial<GameRow> = {}
): GameRow => ({
  playerId,
  playedOn,
  opponentName: `ADVERSAIRE ${String(opponentIndex++).padStart(3, '0')}`,
  opponentPoints,
  won,
  forfeit: false,
  coefficient: 1,
  validated: false,
  pointsResult: null,
  eventLabel: 'FED_Championnat de France par Equipes Masculin',
  ...overrides,
})

const rowsOf = (players: PlayerRow[], games: GameRow[]): ClubRankingRows => ({
  clubName: 'TT Paris',
  players,
  games,
})

test('perfs and contres are ranked on the points gap at the time of the game', () => {
  const alice = playerRow('a', 'Alice')
  const bob = playerRow('b', 'Bob', {
    initialPoints: 1500,
    monthlyPoints: 1500,
  })
  const highlights = buildClubHighlights(
    rowsOf(
      [alice, bob],
      [
        // A validated perf 300 points above.
        game('a', '2026-09-20', true, 1300, {
          validated: true,
          pointsResult: 22,
        }),
        // October: Alice is now at 1022, so 278 points below this opponent.
        game('a', '2026-10-10', true, 1300),
        // A normal win and a normal loss are neither.
        game('a', '2026-10-11', true, 900),
        game('a', '2026-10-12', false, 1100),
        // A contre 400 points below, and one 100 below.
        game('b', '2026-10-15', false, 1100),
        game('b', '2026-10-16', false, 1400),
        // Forfeits and unknown opponents never count.
        game('b', '2026-10-17', false, 500, { forfeit: true }),
        game('b', '2026-10-18', false, null),
      ]
    )
  )

  assert.deepEqual(
    highlights.perfs.map((perf) => [
      perf.player.id,
      perf.playerPoints,
      perf.pointsDifference,
      perf.pointsDelta,
      perf.validated,
    ]),
    [
      ['a', 1000, 300, 22, true],
      // Estimated from the scale: 200 to 299 points above is worth 17.
      ['a', 1022, 278, 17, false],
    ]
  )
  assert.deepEqual(
    highlights.contres.map((contre) => [
      contre.player.id,
      contre.pointsDifference,
      contre.pointsDelta,
    ]),
    [
      ['b', 400, -20],
      ['b', 100, -8],
    ]
  )
  assert.deepEqual(highlights.mostPerfs, [
    {
      player: { id: 'a', fullName: 'Joueur Alice', points: 1000 },
      count: 2,
      games: 4,
    },
  ])
  assert.deepEqual(
    highlights.mostContres.map((entry) => [entry.player.id, entry.count]),
    [['b', 2]]
  )
})

test('without official season start points, they come from the monthly points', () => {
  const highlights = buildClubHighlights(
    rowsOf(
      [playerRow('a', 'Alice', { initialPoints: null, monthlyPoints: 1030 })],
      [
        game('a', '2026-09-20', true, 1500, {
          validated: true,
          pointsResult: 30,
        }),
      ]
    )
  )

  assert.equal(highlights.perfs[0]?.playerPoints, 1000)
  assert.equal(highlights.perfs[0]?.pointsDifference, 500)
})

test('streaks keep the longest run of each player, the ongoing first on a tie', () => {
  const highlights = buildClubHighlights(
    rowsOf(
      [playerRow('a', 'Alice'), playerRow('b', 'Bob'), playerRow('c', 'Clara')],
      [
        game('a', '2026-09-01', true, 900),
        game('a', '2026-09-02', true, 900),
        game('a', '2026-09-03', true, 900),
        game('a', '2026-09-04', false, 900),
        game('a', '2026-09-05', true, 900),
        game('b', '2026-09-01', false, 900),
        game('b', '2026-09-02', true, 900),
        game('b', '2026-09-03', true, 900),
        game('b', '2026-09-04', true, 900),
        // Forfeits neither break nor extend a streak.
        game('b', '2026-09-05', false, 900, { forfeit: true }),
        game('c', '2026-09-01', false, 900),
        game('c', '2026-09-02', false, 900),
        game('c', '2026-09-03', true, 900),
      ]
    )
  )

  assert.deepEqual(
    highlights.winStreaks.map((streak) => [
      streak.player.id,
      streak.length,
      streak.from,
      streak.to,
      streak.ongoing,
    ]),
    [
      ['b', 3, '2026-09-02', '2026-09-04', true],
      ['a', 3, '2026-09-01', '2026-09-03', false],
    ]
  )
  // A single loss is no streak.
  assert.deepEqual(
    highlights.lossStreaks.map((streak) => [
      streak.player.id,
      streak.length,
      streak.ongoing,
    ]),
    [['c', 2, false]]
  )
})

test('progressions and regressions come from the season points', () => {
  const highlights = buildClubHighlights(
    rowsOf(
      [playerRow('a', 'Alice'), playerRow('b', 'Bob'), playerRow('c', 'Clara')],
      [
        game('a', '2026-09-20', true, 1300, {
          validated: true,
          pointsResult: 22,
        }),
        game('b', '2026-09-20', false, 700, {
          validated: true,
          pointsResult: -16,
        }),
        game('b', '2026-09-21', false, 1000, {
          validated: true,
          pointsResult: -5,
        }),
      ]
    )
  )

  assert.deepEqual(
    highlights.progressions.map((entry) => [
      entry.player.id,
      entry.seasonPoints,
    ]),
    [['a', 22]]
  )
  assert.deepEqual(
    highlights.regressions.map((entry) => [
      entry.player.id,
      entry.seasonPoints,
    ]),
    [['b', -21]]
  )
})

test('each top is limited', () => {
  const games = Array.from({ length: 8 }, (_, index) =>
    game('a', `2026-09-${String(index + 10)}`, true, 1100 + index * 10)
  )
  const highlights = buildClubHighlights(
    rowsOf([playerRow('a', 'Alice')], games),
    3
  )

  assert.deepEqual(
    highlights.perfs.map((perf) => perf.pointsDifference),
    [170, 160, 150]
  )
})

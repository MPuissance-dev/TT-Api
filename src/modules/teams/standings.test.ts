import assert from 'node:assert/strict'
import test from 'node:test'
import { buildClubTeamStandings, type PoolStandingRow } from './standings.js'

const row = (
  poolId: string,
  rank: number | null,
  overrides: Partial<PoolStandingRow> = {}
): PoolStandingRow => ({
  poolId,
  poolName: 'Poule A',
  divisionName: 'Départementale 1',
  divisionLevel: 'Départementale',
  teamId: `${poolId}-${String(rank)}`,
  teamName: `Adversaire ${String(rank)}`,
  teamNumber: 1,
  clubNumber: 'OTHER',
  rank,
  points: rank === null ? null : 20 - rank,
  played: 5,
  wins: 3,
  draws: 1,
  losses: 1,
  ...overrides,
})

const pool = (poolId: string, size: number, clubRank: number) =>
  Array.from({ length: size }, (_, index) =>
    index + 1 === clubRank
      ? row(poolId, index + 1, {
          teamName: `Club ${poolId}`,
          clubNumber: 'CLUB',
        })
      : row(poolId, index + 1)
  )

test('shows the teams right above and below a team of the club', () => {
  const [standing] = buildClubTeamStandings(pool('p', 8, 4), 'CLUB')

  assert.equal(standing?.rank, 4)
  assert.equal(standing?.teamCount, 8)
  assert.deepEqual(
    standing?.neighbours.map((entry) => [entry.rank, entry.isCurrent]),
    [
      [3, false],
      [4, true],
      [5, false],
    ]
  )
})

test('keeps three lines for the first and the last of a pool', () => {
  const [leader] = buildClubTeamStandings(pool('p', 8, 1), 'CLUB')
  const [last] = buildClubTeamStandings(pool('p', 8, 8), 'CLUB')

  assert.deepEqual(
    leader?.neighbours.map((entry) => entry.rank),
    [1, 2, 3]
  )
  assert.deepEqual(
    last?.neighbours.map((entry) => entry.rank),
    [6, 7, 8]
  )
})

test('orders the teams of the club by their number inside the club', () => {
  const rows = [
    ...pool('b', 4, 2).map((entry) =>
      entry.clubNumber === 'CLUB' ? { ...entry, teamNumber: 2 } : entry
    ),
    ...pool('a', 4, 3).map((entry) =>
      entry.clubNumber === 'CLUB' ? { ...entry, teamNumber: 1 } : entry
    ),
  ]

  assert.deepEqual(
    buildClubTeamStandings(rows, 'CLUB').map((entry) => entry.teamName),
    ['Club a', 'Club b']
  )
})

test('flags every team of the club sharing a pool', () => {
  const rows = pool('p', 4, 2).map((entry) =>
    entry.rank === 3
      ? { ...entry, clubNumber: 'CLUB', teamName: 'Club p bis', teamNumber: 2 }
      : entry
  )
  const standings = buildClubTeamStandings(rows, 'CLUB')

  assert.equal(standings.length, 2)
  assert.deepEqual(
    standings[0]?.neighbours.map((entry) => entry.isClubTeam),
    [false, true, true]
  )
})

test('puts teams without a rank yet at the bottom of their pool', () => {
  const rows = [
    row('p', null, { teamName: 'Club', clubNumber: 'CLUB' }),
    row('p', 2),
    row('p', 1),
  ]
  const [standing] = buildClubTeamStandings(rows, 'CLUB')

  assert.deepEqual(
    standing?.neighbours.map((entry) => entry.rank),
    [1, 2, null]
  )
})

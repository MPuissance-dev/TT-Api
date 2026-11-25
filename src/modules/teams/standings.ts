import { compareDivisions } from '../divisions/division.js'

/** One line of a pool ranking, as read from the database. */
export interface PoolStandingRow {
  readonly poolId: string
  readonly poolName: string
  readonly divisionName: string
  readonly divisionLevel: string
  readonly teamId: string
  readonly teamName: string
  readonly teamNumber: number | null
  readonly clubNumber: string
  readonly rank: number | null
  readonly points: number | null
  readonly played: number | null
  readonly wins: number | null
  readonly draws: number | null
  readonly losses: number | null
}

export interface StandingNeighbour {
  readonly rank: number | null
  readonly teamName: string
  readonly points: number | null
  readonly isClubTeam: boolean
  /** The team the standing is about, as opposed to its neighbours. */
  readonly isCurrent: boolean
}

export interface ClubTeamStanding {
  readonly teamName: string
  readonly divisionName: string
  readonly poolName: string
  readonly rank: number | null
  readonly teamCount: number
  readonly points: number | null
  readonly played: number | null
  readonly wins: number | null
  readonly draws: number | null
  readonly losses: number | null
  /** The team and the ones right above and below it, three lines at most. */
  readonly neighbours: StandingNeighbour[]
}

const neighbourWindow = 3

const byRank = (a: PoolStandingRow, b: PoolStandingRow): number =>
  (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER) ||
  a.teamName.localeCompare(b.teamName, 'fr', { numeric: true })

/**
 * Keeps three lines around the team. The first and the last of a pool have no
 * neighbour on one side, so they get two on the other instead.
 */
const neighboursOf = (
  pool: PoolStandingRow[],
  index: number,
  clubNumber: string
): StandingNeighbour[] => {
  const start = Math.max(0, Math.min(index - 1, pool.length - neighbourWindow))

  return pool.slice(start, start + neighbourWindow).map((row, offset) => ({
    rank: row.rank,
    teamName: row.teamName,
    points: row.points,
    isClubTeam: row.clubNumber === clubNumber,
    isCurrent: start + offset === index,
  }))
}

/** Standing of every team of the club, from its highest division down. */
export const buildClubTeamStandings = (
  rows: readonly PoolStandingRow[],
  clubNumber: string
): ClubTeamStanding[] => {
  const pools = new Map<string, PoolStandingRow[]>()
  for (const row of rows) {
    pools.set(row.poolId, [...(pools.get(row.poolId) ?? []), row])
  }

  const standings: { row: PoolStandingRow; standing: ClubTeamStanding }[] = []
  for (const poolRows of pools.values()) {
    const pool = [...poolRows].sort(byRank)
    pool.forEach((row, index) => {
      if (row.clubNumber !== clubNumber) {
        return
      }
      standings.push({
        row,
        standing: {
          teamName: row.teamName,
          divisionName: row.divisionName,
          poolName: row.poolName,
          rank: row.rank,
          teamCount: pool.length,
          points: row.points,
          played: row.played,
          wins: row.wins,
          draws: row.draws,
          losses: row.losses,
          neighbours: neighboursOf(pool, index, clubNumber),
        },
      })
    })
  }

  return standings
    .sort(
      ({ row: a }, { row: b }) =>
        (a.teamNumber ?? Number.MAX_SAFE_INTEGER) -
          (b.teamNumber ?? Number.MAX_SAFE_INTEGER) ||
        compareDivisions(
          { level: a.divisionLevel, name: a.divisionName },
          { level: b.divisionLevel, name: b.divisionName }
        ) ||
        a.teamName.localeCompare(b.teamName, 'fr', { numeric: true })
    )
    .map(({ standing }) => standing)
}

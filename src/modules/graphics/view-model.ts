import type { components } from '../../types/api.js'
import type { SearchEncounterRow } from '../encounters/db.js'

/**
 * Strict view model consumed by the poster templates. The generated OpenAPI
 * types mark every property optional, which is fine over the wire but makes a
 * layout impossible to write without defensive checks everywhere.
 */
export interface PosterPlayer {
  readonly fullName: string
  readonly points: number | null
}

export interface PosterTeam {
  readonly name: string
  readonly clubName: string
  /** FFTT club number, the only reliable way to recognise the club's teams. */
  readonly clubNumber: string
  readonly lineup: PosterPlayer[]
}

export type PosterEncounterStatus = 'PLAYED' | 'SCHEDULED' | 'REPORTED'

export interface PosterEncounter {
  readonly division: string
  readonly pool: string
  readonly season: string
  readonly phase: number
  readonly championshipDayNumber: number | null
  readonly playedAt: string
  readonly status: PosterEncounterStatus
  readonly homeScore: number | null
  readonly awayScore: number | null
  readonly homeTeam: PosterTeam
  readonly awayTeam: PosterTeam
}

const statusMap: Record<SearchEncounterRow['status'], PosterEncounterStatus> = {
  played: 'PLAYED',
  scheduled: 'SCHEDULED',
  reported: 'REPORTED',
}

const toPosterTeam = (
  team: SearchEncounterRow['homeTeam'],
  lineup: SearchEncounterRow['lineup']
): PosterTeam => ({
  name: team.name,
  clubName: team.club.name,
  clubNumber: team.club.numero,
  lineup: lineup
    .filter((entry) => entry.team_id === team.id)
    .map((entry) => ({
      fullName: `${entry.player.firstName} ${entry.player.lastName}`,
      points: entry.player.points,
    })),
})

export const toPosterEncounter = (
  row: SearchEncounterRow
): PosterEncounter => ({
  division: row.pool.division.name,
  pool: row.pool.name,
  season: row.pool.division.season.name,
  phase: row.pool.division.phase,
  championshipDayNumber: row.championship_day_number,
  playedAt: row.played_at.toISOString(),
  status: statusMap[row.status],
  homeScore: row.home_score,
  awayScore: row.away_score,
  homeTeam: toPosterTeam(row.homeTeam, row.lineup),
  awayTeam: toPosterTeam(row.awayTeam, row.lineup),
})

type ApiTopPerformances = components['schemas']['TopPerformances']
type ApiTopPerformance = ApiTopPerformances['performances'][number]

export interface PosterPerformance {
  readonly rank: number
  readonly playerName: string
  readonly playerPoints: number
  readonly opponentName: string
  readonly opponentPoints: number
  readonly teamName: string
  readonly opponentTeamName: string
  readonly division: string
  readonly pool: string
  readonly pointsDifference: number
  readonly pointsWon: number
  readonly setsFor: number | null
  readonly setsAgainst: number | null
}

export interface PosterTopPerformances {
  readonly season: string
  readonly phase: number
  readonly dayNumber: number
  readonly performances: PosterPerformance[]
}

const toPosterPerformance = (
  performance: ApiTopPerformance
): PosterPerformance => ({
  rank: performance.rank,
  playerName: performance.player.fullName ?? '',
  playerPoints: performance.player.points ?? 0,
  opponentName: performance.opponent.fullName ?? '',
  opponentPoints: performance.opponent.points ?? 0,
  teamName: performance.team.name,
  opponentTeamName: performance.opponentTeam.name,
  division: performance.division,
  pool: performance.pool,
  pointsDifference: performance.pointsDifference,
  pointsWon: performance.pointsWon,
  setsFor: performance.setsFor,
  setsAgainst: performance.setsAgainst,
})

export const toPosterTopPerformances = (
  topPerformances: ApiTopPerformances
): PosterTopPerformances => ({
  season: topPerformances.season,
  phase: topPerformances.phase,
  dayNumber: topPerformances.dayNumber,
  performances: topPerformances.performances.map(toPosterPerformance),
})

type ApiClubRanking = components['schemas']['ClubRanking']

export interface PosterProgression {
  readonly rank: number
  readonly playerName: string
  readonly referencePoints: number
  readonly currentPoints: number
  readonly progression: number
}

export interface PosterProgressionRanking {
  readonly season: string
  readonly progressions: PosterProgression[]
}

/**
 * Keeps the players who won points since the latest monthly ranking, the
 * ranking being sorted on that progression already.
 */
export const toPosterMonthlyProgression = (
  ranking: ApiClubRanking,
  limit: number
): PosterProgressionRanking => ({
  season: ranking.season,
  progressions: ranking.players
    .filter((entry) => entry.pendingPoints > 0)
    .slice(0, limit)
    .map((entry, index) => ({
      rank: index + 1,
      playerName: entry.player.fullName ?? '',
      referencePoints: entry.monthlyPoints,
      currentPoints: entry.virtualPoints,
      progression: entry.pendingPoints,
    })),
})

/**
 * Keeps the players who gained points since the start of the season, using
 * the season ranking and its current virtual points.
 */
export const toPosterSeasonProgression = (
  ranking: ApiClubRanking,
  limit: number
): PosterProgressionRanking => ({
  season: ranking.season,
  progressions: ranking.players
    .filter((entry) => entry.seasonPoints > 0)
    .slice(0, limit)
    .map((entry, index) => ({
      rank: index + 1,
      playerName: entry.player.fullName ?? '',
      referencePoints: entry.virtualPoints - entry.seasonPoints,
      currentPoints: entry.virtualPoints,
      progression: entry.seasonPoints,
    })),
})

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

type ApiClubHighlights = components['schemas']['ClubHighlights']

/** Each highlights poster pairs a top with its flop, so that none is crowded. */
export const highlightsPosterThemes = [
  'games',
  'streaks',
  'progressions',
  'counts',
] as const

export type HighlightsPosterTheme = (typeof highlightsPosterThemes)[number]

export interface PosterHighlight {
  readonly rank: number
  readonly playerName: string
  /** Single line of context under the name. */
  readonly detail: string
  /** Headline figure, already formatted. */
  readonly value: string
  readonly unit: string
}

export interface PosterHighlightSection {
  readonly heading: string
  readonly emptyMessage: string
  readonly entries: PosterHighlight[]
}

export interface PosterHighlights {
  readonly theme: HighlightsPosterTheme
  readonly season: string
  readonly title: string
  readonly top: PosterHighlightSection
  readonly flop: PosterHighlightSection
}

const formatHighlightPoints = (points: number): string =>
  points.toLocaleString('fr-FR', {
    maximumFractionDigits: 1,
    useGrouping: false,
  })

const signedHighlightPoints = (points: number): string =>
  `${points > 0 ? '+' : points < 0 ? '−' : ''}${formatHighlightPoints(Math.abs(points))}`

/** `2026-10-12` becomes `12/10`: the season already tells the year. */
const shortDay = (day: string): string => {
  const [, month = '', date = ''] = day.split('-')
  return `${date}/${month}`
}

const plural = (count: number, word: string): string =>
  `${word}${count > 1 ? 's' : ''}`

type ApiHighlightGame = ApiClubHighlights['perfs'][number]
type ApiHighlightStreak = ApiClubHighlights['winStreaks'][number]
type ApiHighlightCount = ApiClubHighlights['mostPerfs'][number]
type ApiProgression = ApiClubHighlights['progressions'][number]

const gameEntry =
  (verb: string) =>
  (game: ApiHighlightGame, index: number): PosterHighlight => ({
    rank: index + 1,
    playerName: game.player.fullName ?? '',
    detail: `${verb} ${game.opponentName} (${formatHighlightPoints(game.opponentPoints)} pts) · ${shortDay(game.playedOn)}`,
    value: formatHighlightPoints(game.pointsDifference),
    unit: 'pts d’écart',
  })

const streakEntry =
  (word: string) =>
  (streak: ApiHighlightStreak, index: number): PosterHighlight => ({
    rank: index + 1,
    playerName: streak.player.fullName ?? '',
    detail: `${
      streak.from === streak.to
        ? `Le ${shortDay(streak.from)}`
        : `Du ${shortDay(streak.from)} au ${shortDay(streak.to)}`
    }${streak.ongoing ? ' · en cours' : ''}`,
    value: String(streak.length),
    unit: plural(streak.length, word),
  })

const progressionEntry = (
  entry: ApiProgression,
  index: number
): PosterHighlight => ({
  rank: index + 1,
  playerName: entry.player.fullName ?? '',
  detail: `${formatHighlightPoints(entry.initialPoints)} → ${formatHighlightPoints(entry.virtualPoints)} pts`,
  value: signedHighlightPoints(entry.seasonPoints),
  unit: 'pts',
})

const countEntry =
  (word: string) =>
  (entry: ApiHighlightCount, index: number): PosterHighlight => ({
    rank: index + 1,
    playerName: entry.player.fullName ?? '',
    detail: `Sur ${String(entry.games)} ${plural(entry.games, 'partie')}`,
    value: String(entry.count),
    unit: plural(entry.count, word),
  })

const section = <T>(
  heading: string,
  emptyMessage: string,
  entries: readonly T[],
  toEntry: (entry: T, index: number) => PosterHighlight,
  limit: number
): PosterHighlightSection => ({
  heading,
  emptyMessage,
  entries: entries.slice(0, limit).map(toEntry),
})

/** Top and flop of one theme of the club highlights. */
export const toPosterHighlights = (
  highlights: ApiClubHighlights,
  theme: HighlightsPosterTheme,
  limit: number
): PosterHighlights => {
  const base = { theme, season: highlights.season }

  switch (theme) {
    case 'games':
      return {
        ...base,
        title: 'Perfs & contres',
        top: section(
          '🚀 Plus grosses perfs',
          'Aucune perf pour l’instant',
          highlights.perfs,
          gameEntry('Bat'),
          limit
        ),
        flop: section(
          '💥 Plus grosses contres',
          'Aucune contre pour l’instant',
          highlights.contres,
          gameEntry('Battu par'),
          limit
        ),
      }
    case 'streaks':
      return {
        ...base,
        title: 'Séries de la saison',
        top: section(
          '🔥 Séries de victoires',
          'Aucune série de victoires',
          highlights.winStreaks,
          streakEntry('victoire'),
          limit
        ),
        flop: section(
          '🧊 Séries de défaites',
          'Aucune série de défaites',
          highlights.lossStreaks,
          streakEntry('défaite'),
          limit
        ),
      }
    case 'progressions':
      return {
        ...base,
        title: 'Progressions de la saison',
        top: section(
          '📈 Meilleures progressions',
          'Aucune progression pour l’instant',
          highlights.progressions,
          progressionEntry,
          limit
        ),
        flop: section(
          '📉 Plus fortes baisses',
          'Aucune baisse pour l’instant',
          highlights.regressions,
          progressionEntry,
          limit
        ),
      }
    case 'counts':
      return {
        ...base,
        title: 'Le plus de perfs et de contres',
        top: section(
          '⭐ Le plus de perfs',
          'Aucune perf pour l’instant',
          highlights.mostPerfs,
          countEntry('perf'),
          limit
        ),
        flop: section(
          '😬 Le plus de contres',
          'Aucune contre pour l’instant',
          highlights.mostContres,
          countEntry('contre'),
          limit
        ),
      }
  }
}

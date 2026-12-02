import type { DivisionCategory } from '../divisions/division.js'
import { championshipCoefficientOf, pointsForGame } from '../players/points.js'

interface InsightPlayer {
  readonly id: string
  readonly firstName: string
  readonly lastName: string
}

interface InsightTeam {
  readonly name: string
  readonly club: { readonly numero: string }
}

export interface DayInsightEncounter {
  readonly id: string
  readonly status: 'played' | 'scheduled' | 'reported'
  readonly championship_day_number: number | null
  readonly played_at: Date
  readonly pool: {
    readonly name: string
    readonly division: {
      readonly name: string
      readonly phase: number
      readonly category?: DivisionCategory
    }
  }
  readonly homeTeam: InsightTeam
  readonly awayTeam: InsightTeam
  /** Points printed on the result sheet, the ones the FFTT computes the game points from. */
  readonly lineup?: readonly {
    readonly player_id: string
    readonly points: number | null
  }[]
  readonly matches: readonly {
    readonly number: number
    readonly type: 'single' | 'double'
    readonly winner: 'home' | 'away' | null
    readonly homePlayer: InsightPlayer | null
    readonly awayPlayer: InsightPlayer | null
  }[]
}

export interface DayWinRate {
  readonly playerName: string
  readonly matchesPlayed: number
  readonly matchesWon: number
  readonly percentage: number
}

export interface DayPointsGain {
  readonly playerName: string
  /** Ranking points won over the day, according to the FFTT scale. */
  readonly pointsWon: number
  readonly matchesPlayed: number
  readonly matchesWon: number
}

export interface ChampionshipDayInsights {
  /** Singles win rates since the start of the season. */
  readonly winRates: DayWinRate[]
  /** Club players having won the most ranking points over the selected day. */
  readonly pointsGains: DayPointsGain[]
}

export interface DayInsightsOptions {
  readonly dayNumber: number
  readonly phase: number
  readonly winRateLimit?: number
  readonly minimumMatches?: number
  readonly pointsGainLimit?: number
}

const playerName = (player: InsightPlayer): string =>
  `${player.firstName} ${player.lastName}`

const clubSideOf = (
  encounter: DayInsightEncounter,
  clubNumber: string
): 'home' | 'away' | undefined => {
  if (encounter.homeTeam.club.numero === clubNumber) {
    return 'home'
  }
  if (encounter.awayTeam.club.numero === clubNumber) {
    return 'away'
  }
  return undefined
}

const sheetPointsOf = (
  encounter: DayInsightEncounter
): ReadonlyMap<string, number> =>
  new Map(
    (encounter.lineup ?? []).flatMap((member) =>
      member.points === null ? [] : [[member.player_id, member.points]]
    )
  )

/**
 * Builds club-only insights for one championship day. Win rates cover the
 * singles of the season up to the selected day; points gains cover the
 * singles of the selected day whose result-sheet points are known on both sides.
 */
export const buildChampionshipDayInsights = (
  encounters: readonly DayInsightEncounter[],
  clubNumber: string,
  options: DayInsightsOptions
): ChampionshipDayInsights => {
  const { dayNumber, phase } = options
  const minimumMatches = options.minimumMatches ?? 3
  const winRateLimit = options.winRateLimit ?? 10
  const pointsGainLimit = options.pointsGainLimit ?? 10
  const playerRecords = new Map<
    string,
    { playerName: string; matchesPlayed: number; matchesWon: number }
  >()
  const pointsRecords = new Map<
    string,
    {
      playerName: string
      pointsWon: number
      matchesPlayed: number
      matchesWon: number
    }
  >()

  for (const encounter of encounters) {
    const clubSide = clubSideOf(encounter, clubNumber)
    const day = encounter.championship_day_number
    const encounterPhase = encounter.pool.division.phase
    if (
      clubSide === undefined ||
      day === null ||
      encounter.status !== 'played' ||
      encounterPhase > phase ||
      (encounterPhase === phase && day > dayNumber)
    ) {
      continue
    }
    const isSelectedDay = encounterPhase === phase && day === dayNumber
    const sheetPoints = sheetPointsOf(encounter)

    for (const game of encounter.matches) {
      if (game.winner === null || game.type !== 'single') {
        continue
      }
      const won = game.winner === clubSide
      const player = clubSide === 'home' ? game.homePlayer : game.awayPlayer
      const opponent = clubSide === 'home' ? game.awayPlayer : game.homePlayer
      if (player === null) {
        continue
      }

      const record = playerRecords.get(player.id) ?? {
        playerName: playerName(player),
        matchesPlayed: 0,
        matchesWon: 0,
      }
      record.matchesPlayed += 1
      record.matchesWon += won ? 1 : 0
      playerRecords.set(player.id, record)

      const playerPoints = sheetPoints.get(player.id)
      const opponentPoints =
        opponent === null ? undefined : sheetPoints.get(opponent.id)
      if (
        !isSelectedDay ||
        playerPoints === undefined ||
        opponentPoints === undefined
      ) {
        continue
      }

      const gain = pointsRecords.get(player.id) ?? {
        playerName: playerName(player),
        pointsWon: 0,
        matchesPlayed: 0,
        matchesWon: 0,
      }
      gain.pointsWon += pointsForGame(
        playerPoints,
        opponentPoints,
        won,
        championshipCoefficientOf(encounter.pool.division.category)
      )
      gain.matchesPlayed += 1
      gain.matchesWon += won ? 1 : 0
      pointsRecords.set(player.id, gain)
    }
  }

  const winRates = [...playerRecords.values()]
    .filter((record) => record.matchesPlayed >= minimumMatches)
    .map((record) => ({
      ...record,
      percentage:
        Math.round((record.matchesWon / record.matchesPlayed) * 1000) / 10,
    }))
    .sort(
      (left, right) =>
        right.percentage - left.percentage ||
        right.matchesPlayed - left.matchesPlayed ||
        left.playerName.localeCompare(right.playerName, 'fr')
    )
    .slice(0, winRateLimit)

  const pointsGains = [...pointsRecords.values()]
    .filter((record) => record.pointsWon > 0)
    .sort(
      (left, right) =>
        right.pointsWon - left.pointsWon ||
        right.matchesWon - left.matchesWon ||
        left.playerName.localeCompare(right.playerName, 'fr')
    )
    .slice(0, pointsGainLimit)

  return { winRates, pointsGains }
}

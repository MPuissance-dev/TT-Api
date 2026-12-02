import type { DivisionCategory } from '../divisions/division.js'
import { championshipCoefficientOf, pointsForGame } from '../players/points.js'

/**
 * A "perf" is a single won against an opponent with more points. The bigger
 * the gap between the two players, the bigger the perf.
 */

interface PerformancePlayer {
  readonly id: string
  readonly firstName: string
  readonly lastName: string
}

interface PerformanceTeam {
  readonly id: string
  readonly name: string
  readonly club: { readonly name: string; readonly numero: string }
}

interface PerformanceGame {
  readonly number: number
  readonly type: 'single' | 'double'
  readonly winner: 'home' | 'away' | null
  readonly set_details: string | null
  readonly homePlayer: PerformancePlayer | null
  readonly awayPlayer: PerformancePlayer | null
}

/** Structural view of an encounter row, so the ranking stays free of the database. */
export interface PerformanceEncounter {
  readonly id: string
  readonly played_at: Date
  readonly homeTeam: PerformanceTeam
  readonly awayTeam: PerformanceTeam
  readonly pool?: {
    readonly division: { readonly category?: DivisionCategory }
  }
  /** Points printed on the result sheet, the ones the FFTT computes the game points from. */
  readonly lineup: readonly {
    readonly player_id: string
    readonly points: number | null
  }[]
  readonly matches: readonly PerformanceGame[]
}

export interface TopPerformance<E extends PerformanceEncounter> {
  readonly encounter: E
  readonly gameNumber: number
  readonly side: 'home' | 'away'
  readonly team: PerformanceTeam
  readonly opponentTeam: PerformanceTeam
  readonly player: PerformancePlayer
  readonly opponent: PerformancePlayer
  readonly playerPoints: number
  readonly opponentPoints: number
  /** Points the opponent had above the player: always strictly positive. */
  readonly pointsDifference: number
  /** Points the player won on the game, according to the FFTT scale. */
  readonly pointsWon: number
  /** Raw set details, published from the home side. */
  readonly setDetails: string | null
}

export const defaultTopPerformancesLimit = 3

const performancesOf = <E extends PerformanceEncounter>(
  encounter: E,
  clubNumber: string
): TopPerformance<E>[] => {
  const sheetPoints = new Map(
    encounter.lineup.flatMap((member) =>
      member.points === null ? [] : [[member.player_id, member.points]]
    )
  )

  return encounter.matches.flatMap((game) => {
    if (game.type !== 'single' || game.winner === null) {
      return []
    }
    const side = game.winner
    const team = side === 'home' ? encounter.homeTeam : encounter.awayTeam
    const player = side === 'home' ? game.homePlayer : game.awayPlayer
    const opponent = side === 'home' ? game.awayPlayer : game.homePlayer
    if (team.club.numero !== clubNumber || !player || !opponent) {
      return []
    }

    const playerPoints = sheetPoints.get(player.id)
    const opponentPoints = sheetPoints.get(opponent.id)
    if (
      playerPoints === undefined ||
      opponentPoints === undefined ||
      opponentPoints <= playerPoints
    ) {
      return []
    }

    return [
      {
        encounter,
        gameNumber: game.number,
        side,
        team,
        opponentTeam: side === 'home' ? encounter.awayTeam : encounter.homeTeam,
        player,
        opponent,
        playerPoints,
        opponentPoints,
        pointsDifference: opponentPoints - playerPoints,
        pointsWon: pointsForGame(
          playerPoints,
          opponentPoints,
          true,
          championshipCoefficientOf(encounter.pool?.division.category)
        ),
        setDetails: game.set_details,
      },
    ]
  })
}

/** Biggest gap first; earlier games first on a tie, so the order is stable. */
const comparePerformances = (
  a: TopPerformance<PerformanceEncounter>,
  b: TopPerformance<PerformanceEncounter>
): number =>
  b.pointsDifference - a.pointsDifference ||
  a.encounter.played_at.getTime() - b.encounter.played_at.getTime() ||
  a.encounter.id.localeCompare(b.encounter.id) ||
  a.gameNumber - b.gameNumber

/**
 * Biggest perfs of the players of a club over a set of encounters, typically
 * a championship day. Only singles whose points are known on both sides count.
 */
export const findTopPerformances = <E extends PerformanceEncounter>(
  encounters: readonly E[],
  clubNumber: string,
  limit = defaultTopPerformancesLimit
): TopPerformance<E>[] =>
  encounters
    .flatMap((encounter) => performancesOf(encounter, clubNumber))
    .sort(comparePerformances)
    .slice(0, limit)

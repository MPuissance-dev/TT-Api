import { pointsForGame } from './points.js'

export interface VirtualPointsGame {
  /** `YYYY-MM-DD`. */
  playedOn: string
  opponentPoints: number | null
  won: boolean
  forfeit: boolean
  coefficient: number
  validated: boolean
  /** Points published by the federation once the game is validated. */
  pointsResult: number | null
}

export interface VirtualPoints {
  /** Monthly points plus the value of the games not validated yet. */
  virtualPoints: number
  /** Points won or lost on the games not validated yet. */
  pendingPoints: number
  /** Points won or lost since the season started, every game included. */
  seasonPoints: number
  pendingGames: number
  playedGames: number
}

/**
 * A monthly ranking takes the games validated up to the first days of the
 * month: a game played before the 5th still counts for the previous month.
 */
const firstDayOfVirtualMonth = 5

const virtualMonthOf = (playedOn: string): string => {
  const [year, month, day] = playedOn.split('-').map(Number) as [
    number,
    number,
    number,
  ]
  if (day >= firstDayOfVirtualMonth) {
    return `${year}-${month}`
  }

  return month === 1 ? `${year - 1}-12` : `${year}-${month - 1}`
}

/**
 * The value of a game is computed from the official monthly points of the
 * player when it is played. The monthly ranking lags behind, so a game not
 * validated yet is valued from the monthly points, raised by the games of the
 * previous virtual months that the next ranking will take into account.
 */
export const computeVirtualPoints = (
  monthlyPoints: number,
  games: readonly VirtualPointsGame[]
): VirtualPoints => {
  const played = games.filter((game) => !game.forfeit)
  const pending = played
    .filter((game) => !game.validated)
    .sort((left, right) => left.playedOn.localeCompare(right.playedOn))

  let pendingPoints = 0
  let referencePoints = monthlyPoints
  let currentMonth: string | undefined

  for (const game of pending) {
    const month = virtualMonthOf(game.playedOn)
    if (currentMonth !== undefined && month !== currentMonth) {
      referencePoints = monthlyPoints + pendingPoints
    }
    currentMonth = month

    if (game.opponentPoints === null) {
      continue
    }

    pendingPoints += pointsForGame(
      referencePoints,
      game.opponentPoints,
      game.won,
      game.coefficient
    )
  }

  const validatedPoints = played
    .filter((game) => game.validated)
    .reduce((total, game) => total + (game.pointsResult ?? 0), 0)

  return {
    virtualPoints: monthlyPoints + pendingPoints,
    pendingPoints,
    seasonPoints: validatedPoints + pendingPoints,
    pendingGames: pending.length,
    playedGames: played.length,
  }
}

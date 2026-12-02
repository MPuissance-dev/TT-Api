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

/** `YYYY-MM` of the monthly ranking a game played on that day belongs to. */
export const virtualMonthOf = (playedOn: string): string => {
  const [year, month, day] = playedOn.split('-').map(Number) as [
    number,
    number,
    number,
  ]
  const [virtualYear, virtualMonth] =
    day >= firstDayOfVirtualMonth
      ? [year, month]
      : month === 1
        ? [year - 1, 12]
        : [year, month - 1]

  return `${virtualYear}-${String(virtualMonth).padStart(2, '0')}`
}

/** Today in France, as `YYYY-MM-DD`. */
export const todayInFrance = (): string =>
  new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })

/**
 * Like the FFTT app, only the games of the current virtual month are added to
 * the monthly points, each valued from them. A game of an earlier month still
 * not validated is left to the monthly ranking that will take it into account.
 */
export const computeVirtualPoints = (
  monthlyPoints: number,
  games: readonly VirtualPointsGame[],
  on: string = todayInFrance()
): VirtualPoints => {
  const currentMonth = virtualMonthOf(on)
  const played = games.filter((game) => !game.forfeit)
  const pending = played.filter(
    (game) => !game.validated && virtualMonthOf(game.playedOn) >= currentMonth
  )

  const pendingPoints = pending.reduce(
    (total, game) =>
      game.opponentPoints === null
        ? total
        : total +
          pointsForGame(
            monthlyPoints,
            game.opponentPoints,
            game.won,
            game.coefficient
          ),
    0
  )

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

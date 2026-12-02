import type { DivisionCategory } from '../divisions/division.js'

/**
 * FFTT points scale for a single game. A win is "normal" against a player with
 * fewer points and "abnormal" (a perf) against one with more; a loss is normal
 * against a player with more points and abnormal (a contre) otherwise.
 */
interface PointsScaleRow {
  /** Lowest points difference the row applies to. */
  readonly from: number
  readonly normalWin: number
  readonly normalLoss: number
  readonly abnormalWin: number
  readonly abnormalLoss: number
}

const pointsScale: readonly PointsScaleRow[] = [
  {
    from: 500,
    normalWin: 0,
    normalLoss: 0,
    abnormalWin: 40,
    abnormalLoss: -29,
  },
  {
    from: 400,
    normalWin: 0.5,
    normalLoss: 0,
    abnormalWin: 28,
    abnormalLoss: -20,
  },
  {
    from: 300,
    normalWin: 1,
    normalLoss: -0.5,
    abnormalWin: 22,
    abnormalLoss: -16,
  },
  {
    from: 200,
    normalWin: 2,
    normalLoss: -1,
    abnormalWin: 17,
    abnormalLoss: -12.5,
  },
  {
    from: 150,
    normalWin: 3,
    normalLoss: -2,
    abnormalWin: 13,
    abnormalLoss: -10,
  },
  {
    from: 100,
    normalWin: 4,
    normalLoss: -3,
    abnormalWin: 10,
    abnormalLoss: -8,
  },
  { from: 50, normalWin: 5, normalLoss: -4, abnormalWin: 8, abnormalLoss: -7 },
  {
    from: 25,
    normalWin: 5.5,
    normalLoss: -4.5,
    abnormalWin: 7,
    abnormalLoss: -6,
  },
  { from: 0, normalWin: 6, normalLoss: -5, abnormalWin: 6, abnormalLoss: -5 },
]

/** Coefficient of the adult team championship, the only competition handled so far. */
export const defaultPointsCoefficient = 1

/** Coefficient of the team championships, by category (FFTT rules). */
const championshipCoefficients: Partial<Record<DivisionCategory, number>> = {
  youth: 0.5,
  veteran: 0.75,
}

export const championshipCoefficientOf = (
  category: DivisionCategory | undefined
): number =>
  (category === undefined ? undefined : championshipCoefficients[category]) ??
  defaultPointsCoefficient

/**
 * Points a player wins (positive) or loses (negative) on a single game, from
 * the points of both players printed on the result sheet.
 */
export const pointsForGame = (
  playerPoints: number,
  opponentPoints: number,
  won: boolean,
  coefficient = defaultPointsCoefficient
): number => {
  const difference = Math.abs(playerPoints - opponentPoints)
  const row =
    pointsScale.find((candidate) => difference >= candidate.from) ??
    pointsScale[pointsScale.length - 1]!
  const favourite = playerPoints >= opponentPoints

  const points = won
    ? favourite
      ? row.normalWin
      : row.abnormalWin
    : favourite
      ? row.abnormalLoss
      : row.normalLoss

  // Avoids a negative zero when a normal loss is worth nothing.
  return points * coefficient + 0
}

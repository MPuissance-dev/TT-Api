import type { components } from '../../types/api.js'
import { pointsForGame } from './points.js'

type ClubCriteriumTour = components['schemas']['CriteriumTour']
type ClubCriteriumPlayer = components['schemas']['CriteriumPlayer']

/** Points coefficient of the Critérium fédéral. */
export const criteriumCoefficient = 1.5

/** A season of Critérium fédéral is played over four rounds. */
export const criteriumTourCount = 4

/**
 * Rounds of a same tour can spread over a weekend, sometimes over two
 * neighbouring ones depending on the level: a longer gap starts a new tour.
 */
const maxDaysWithinTour = 7

const normalize = (label: string): string =>
  label
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** SPID names the event `FED_Critérium Fédéral`, sometimes with a prefix. */
export const isCriteriumFederal = (eventLabel: string | null | undefined) =>
  eventLabel !== null &&
  eventLabel !== undefined &&
  normalize(eventLabel).includes('criterium federal')

/** Points coefficient of the veterans championships. */
export const veteransCoefficient = 0.75

/** `D44-CHAMPIONNAT VETERANS`, `FED_Championnat de France Vétérans`… */
export const isVeteransChampionship = (
  eventLabel: string | null | undefined
) => {
  const label = normalize(eventLabel ?? '')
  return label.includes('championnat') && label.includes('veteran')
}

/**
 * Team championships, already shown from their match sheets:
 * `FED_Championnat de France par Equipes Masculin`, `D44-CHAMPIONNAT VETERANS`…
 * A `Championnat de France` without teams, like `FED_Championnat de France
 * Vétérans`, is played alone.
 */
export const isTeamChampionship = (eventLabel: string | null | undefined) => {
  const label = normalize(eventLabel ?? '')
  return (
    label.includes('championnat') &&
    !label.includes('individuel') &&
    (label.includes('equipe') || !label.includes('de france'))
  )
}

/** Coefficient to fall back on when SPID does not give the event one. */
export const fallbackCoefficientOf = (
  eventLabel: string | null | undefined
): number => (isCriteriumFederal(eventLabel) ? criteriumCoefficient : 1)

/**
 * SPID sometimes values a veterans championship at 1: the rule of the
 * federation wins over it.
 */
export const coefficientOf = (
  eventLabel: string | null | undefined,
  ...given: (number | undefined)[]
): number =>
  isVeteransChampionship(eventLabel)
    ? veteransCoefficient
    : (given.find((value) => value !== undefined) ??
      fallbackCoefficientOf(eventLabel))

const daysBetween = (from: string, to: string): number =>
  (Date.parse(to) - Date.parse(from)) / 86_400_000

/** Groups `YYYY-MM-DD` dates into tours, from the first one on. */
export const groupTours = (
  dates: readonly string[]
): { start: string; end: string }[] => {
  const tours: { start: string; end: string }[] = []
  for (const date of [...new Set(dates)].sort()) {
    const current = tours.at(-1)
    if (
      current !== undefined &&
      daysBetween(current.end, date) <= maxDaysWithinTour
    ) {
      current.end = date
    } else {
      tours.push({ start: date, end: date })
    }
  }
  return tours
}

export interface CriteriumGameRow {
  playerId: string
  firstName: string
  lastName: string
  points: number
  monthlyPoints: number | null
  playedOn: string
  opponentName: string
  opponentPoints: number | null
  won: boolean
  forfeit: boolean
  coefficient: number
  validated: boolean
  pointsResult: number | null
}

/** Échelon and place of a club player at a tour, as published by the federation. */
export interface CriteriumResultRow {
  playerId: string
  tour: number
  playedOn: string | null
  divisionLabel: string
  rank: number
}

const capitalize = (word: string): string =>
  word.length === 0
    ? word
    : word[0]!.toUpperCase() + word.slice(1).toLowerCase()

const levelPattern = /^(N|R|PR|D)(\d*)([A-Z]?)$/

/**
 * Turns a federation label such as `D44_D1 CADETS (M)`, `L12_R1 SENIORS
 * Messieurs (M)` or `FED_N1_Seniors Messieurs B (M)` into `D1 Cadets`,
 * `R1 Seniors Messieurs` or `N1 Seniors Messieurs B`.
 */
export const criteriumDivisionName = (label: string): string => {
  const [level = '', ...words] = label
    .replace(/^[A-Z0-9]+_/, '')
    .replace(/\s*\([MF]\)\s*$/, '')
    .replaceAll('_', ' ')
    .split(/\s+/)
    .filter((word) => word.length > 0)
  return [
    level.toUpperCase(),
    ...words.map((word) =>
      word.length === 1 ? word : word.split('-').map(capitalize).join('-')
    ),
  ].join(' ')
}

const levelRanks: Record<string, number> = { N: 0, R: 1, PR: 2, D: 3 }

/**
 * Sort key of an échelon, from the national divisions to the departmental
 * ones: the Pré-Régionale tops the departmental divisions.
 */
const divisionOrder = (name: string): [number, number, string] => {
  const [level = '', ...rest] = name.split(' ')
  const match = level.match(levelPattern)
  if (match === null) {
    return [Number.MAX_SAFE_INTEGER, 0, name]
  }
  return [
    levelRanks[match[1]!] ?? Number.MAX_SAFE_INTEGER,
    match[2] === '' ? 0 : Number(match[2]),
    `${match[3]} ${rest.join(' ')}`,
  ]
}

export const compareCriteriumDivisions = (
  left: string | null,
  right: string | null
): number => {
  if (left === null || right === null) {
    return Number(left === null) - Number(right === null)
  }
  const [leftLevel, leftNumber, leftRest] = divisionOrder(left)
  const [rightLevel, rightNumber, rightRest] = divisionOrder(right)
  return (
    leftLevel - rightLevel ||
    leftNumber - rightNumber ||
    leftRest.localeCompare(rightRest, 'fr')
  )
}

const roundPoints = (points: number): number =>
  Math.round(points * 100) / 100 + 0

/**
 * Official points once validated, otherwise an estimate from the latest
 * monthly points of the player. A forfeit is worth nothing.
 */
const gamePoints = (game: CriteriumGameRow): number | null => {
  if (game.forfeit) {
    return null
  }
  if (game.validated) {
    return game.pointsResult
  }
  if (game.opponentPoints === null) {
    return null
  }
  return pointsForGame(
    game.monthlyPoints ?? game.points,
    game.opponentPoints,
    game.won,
    game.coefficient
  )
}

const buildTourPlayers = (
  games: readonly CriteriumGameRow[],
  results: ReadonlyMap<string, CriteriumResultRow>
): ClubCriteriumPlayer[] =>
  [...Map.groupBy(games, (game) => game.playerId).values()]
    .map((playerGames) => {
      const [first] = playerGames as [CriteriumGameRow]
      const mapped = playerGames
        .toSorted(
          (left, right) =>
            left.playedOn.localeCompare(right.playedOn) ||
            left.opponentName.localeCompare(right.opponentName, 'fr')
        )
        .map((game) => ({
          playedOn: game.playedOn,
          opponentName: game.opponentName,
          opponentPoints: game.opponentPoints,
          result: game.won ? ('WON' as const) : ('LOST' as const),
          forfeit: game.forfeit,
          validated: game.validated,
          pointsDelta: (() => {
            const points = gamePoints(game)
            return points === null ? null : roundPoints(points)
          })(),
        }))
      const played = mapped.filter((game) => !game.forfeit)
      const result = results.get(first.playerId)

      return {
        player: {
          id: first.playerId,
          fullName: `${first.firstName} ${first.lastName}`,
          points: roundPoints(first.monthlyPoints ?? first.points),
        },
        won: played.filter((game) => game.result === 'WON').length,
        lost: played.filter((game) => game.result === 'LOST').length,
        pointsDelta: roundPoints(
          mapped.reduce((total, game) => total + (game.pointsDelta ?? 0), 0)
        ),
        pendingGames: played.filter((game) => !game.validated).length,
        division:
          result === undefined
            ? null
            : criteriumDivisionName(result.divisionLabel),
        // The federation places absent or withdrawn players 999th.
        rank: result === undefined || result.rank >= 999 ? null : result.rank,
        games: mapped,
      }
    })
    .sort(
      (left, right) =>
        compareCriteriumDivisions(left.division, right.division) ||
        (left.rank ?? Number.MAX_SAFE_INTEGER) -
          (right.rank ?? Number.MAX_SAFE_INTEGER) ||
        left.player.fullName.localeCompare(right.player.fullName, 'fr')
    )

/**
 * The federation dates a tour on one of its days: a result belongs to the
 * tour around its date, or to the tour of the same number when undated.
 */
const resultsOfTour = (
  results: readonly CriteriumResultRow[],
  tour: { number: number; start: string; end: string }
): Map<string, CriteriumResultRow> =>
  new Map(
    results
      .filter((result) =>
        result.playedOn === null
          ? result.tour === tour.number
          : daysBetween(tour.start, result.playedOn) >= -maxDaysWithinTour &&
            daysBetween(result.playedOn, tour.end) >= -maxDaysWithinTour
      )
      .map((result) => [result.playerId, result])
  )

/**
 * The tours of the season, always at least the four of the competition: the
 * ones not played yet have no date and no player.
 */
export const buildCriteriumTours = (
  games: readonly CriteriumGameRow[],
  results: readonly CriteriumResultRow[] = []
): ClubCriteriumTour[] => {
  const tours = groupTours(games.map((game) => game.playedOn))
  const played = tours.map((tour, index) => ({
    number: index + 1,
    start: tour.start,
    end: tour.end,
    players: buildTourPlayers(
      games.filter(
        (game) => game.playedOn >= tour.start && game.playedOn <= tour.end
      ),
      resultsOfTour(results, { number: index + 1, ...tour })
    ),
  }))
  const upcoming = Array.from(
    { length: Math.max(0, criteriumTourCount - played.length) },
    (_, index) => ({
      number: played.length + index + 1,
      start: null,
      end: null,
      players: [],
    })
  )
  return [...played, ...upcoming]
}

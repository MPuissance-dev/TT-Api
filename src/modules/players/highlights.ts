import type { components } from '../../types/api.js'
import type { ClubRankingRows } from './db.js'
import { pointsForGame } from './points.js'
import { buildClubRanking, roundPoints } from './ranking.js'
import { virtualMonthOf } from './virtual-points.js'

/**
 * Tops and flops of the club players over the season, every competition
 * included: a perf is a win against a better ranked opponent and a contre a
 * loss against a lower ranked one, the bigger the points gap the bigger.
 */

type Schemas = components['schemas']
type RankedPlayer = ClubRankingRows['players'][number]
type Game = ClubRankingRows['games'][number]

/** Entries kept in each top and flop. */
export const highlightsLimit = 5

/** A streak needs at least this many games in a row. */
const minStreakLength = 2

const playerOf = (player: RankedPlayer): Schemas['Player'] => ({
  id: player.id,
  fullName: `${player.firstName} ${player.lastName}`,
  points: roundPoints(player.monthlyPoints ?? 0),
})

/**
 * SPID gives no time for a game: the games of a same day keep a stable but
 * arbitrary order.
 */
const chronologically = (left: Game, right: Game): number =>
  left.playedOn.localeCompare(right.playedOn) ||
  left.opponentName.localeCompare(right.opponentName, 'fr')

const isValidated = (game: Game) => game.validated && game.pointsResult !== null

/**
 * Official points of the player when each game was played: the points of the
 * start of the season plus the games validated by the earlier monthly rankings.
 */
const pointsAtGames = (
  player: RankedPlayer,
  games: readonly Game[]
): Map<Game, number> => {
  const validatedTotal = games
    .filter(isValidated)
    .reduce((total, game) => total + (game.pointsResult ?? 0), 0)
  // Without the official value, the season starts before every validated game.
  const initialPoints =
    player.initialPoints ?? (player.monthlyPoints ?? 0) - validatedTotal

  const byMonth = Map.groupBy(games, (game) => virtualMonthOf(game.playedOn))
  const points = new Map<Game, number>()
  let current = initialPoints
  for (const month of [...byMonth.keys()].sort()) {
    const monthGames = byMonth.get(month) ?? []
    for (const game of monthGames) {
      points.set(game, current)
    }
    current += monthGames
      .filter(isValidated)
      .reduce((total, game) => total + (game.pointsResult ?? 0), 0)
  }
  return points
}

interface PlayerSeason {
  player: RankedPlayer
  /** Games actually played, forfeits excluded, oldest first. */
  games: Game[]
  pointsAt: Map<Game, number>
}

const highlightGame = (
  season: PlayerSeason,
  game: Game
): Schemas['HighlightGame'] | undefined => {
  const playerPoints = season.pointsAt.get(game)
  if (playerPoints === undefined || game.opponentPoints === null) {
    return undefined
  }

  const pointsDifference = game.won
    ? game.opponentPoints - playerPoints
    : playerPoints - game.opponentPoints
  if (pointsDifference <= 0) {
    return undefined
  }

  return {
    player: playerOf(season.player),
    playedOn: game.playedOn,
    event: game.eventLabel,
    opponentName: game.opponentName,
    opponentPoints: roundPoints(game.opponentPoints),
    playerPoints: roundPoints(playerPoints),
    pointsDifference: roundPoints(pointsDifference),
    pointsDelta: roundPoints(
      isValidated(game)
        ? (game.pointsResult ?? 0)
        : pointsForGame(
            playerPoints,
            game.opponentPoints,
            game.won,
            game.coefficient
          )
    ),
    validated: isValidated(game),
  }
}

const byName = (
  left: { player: Schemas['Player'] },
  right: { player: Schemas['Player'] }
): number =>
  (left.player.fullName ?? '').localeCompare(right.player.fullName ?? '', 'fr')

/** Biggest gap first; the earliest game first on a tie. */
const compareHighlightGames = (
  left: Schemas['HighlightGame'],
  right: Schemas['HighlightGame']
): number =>
  right.pointsDifference - left.pointsDifference ||
  left.playedOn.localeCompare(right.playedOn) ||
  byName(left, right)

/** Longest run of wins (or losses) of a player, the most recent on a tie. */
const longestStreak = (
  season: PlayerSeason,
  won: boolean
): Schemas['HighlightStreak'] | undefined => {
  let best: { start: number; end: number } | undefined
  let start: number | undefined
  season.games.forEach((game, index) => {
    if (game.won !== won) {
      start = undefined
      return
    }
    start ??= index
    if (best === undefined || index - start >= best.end - best.start) {
      best = { start, end: index }
    }
  })

  const length = best === undefined ? 0 : best.end - best.start + 1
  if (best === undefined || length < minStreakLength) {
    return undefined
  }

  return {
    player: playerOf(season.player),
    length,
    from: season.games[best.start]!.playedOn,
    to: season.games[best.end]!.playedOn,
    ongoing: best.end === season.games.length - 1,
  }
}

const compareStreaks = (
  left: Schemas['HighlightStreak'],
  right: Schemas['HighlightStreak']
): number =>
  right.length - left.length ||
  Number(right.ongoing) - Number(left.ongoing) ||
  right.to.localeCompare(left.to) ||
  byName(left, right)

const compareCounts = (
  left: Schemas['HighlightCount'],
  right: Schemas['HighlightCount']
): number =>
  right.count - left.count || left.games - right.games || byName(left, right)

const top = <T>(
  entries: readonly (T | undefined)[],
  compare: (left: T, right: T) => number,
  limit: number
): T[] =>
  entries
    .filter((entry) => entry !== undefined)
    .sort(compare)
    .slice(0, limit)

export type ClubHighlightsContent = Omit<
  Schemas['ClubHighlights'],
  'clubNumber' | 'clubName' | 'season' | 'syncedAt'
>

export const buildClubHighlights = (
  rows: ClubRankingRows,
  limit = highlightsLimit
): ClubHighlightsContent => {
  const gamesByPlayer = Map.groupBy(rows.games, (game) => game.playerId)
  const seasons: PlayerSeason[] = rows.players.map((player) => {
    const games = (gamesByPlayer.get(player.id) ?? [])
      .filter((game) => !game.forfeit)
      .sort(chronologically)
    return { player, games, pointsAt: pointsAtGames(player, games) }
  })

  const highlightGames = seasons.map((season) => ({
    season,
    games: season.games
      .map((game) => ({ game, highlight: highlightGame(season, game) }))
      .flatMap(({ game, highlight }) =>
        highlight === undefined ? [] : [{ won: game.won, highlight }]
      ),
  }))
  const perfsOf = (won: boolean) =>
    highlightGames.map(({ season, games }) => ({
      season,
      games: games
        .filter((game) => game.won === won)
        .map((game) => game.highlight),
    }))
  const perfs = perfsOf(true)
  const contres = perfsOf(false)

  const countsOf = (list: typeof perfs) =>
    top(
      list.map(({ season, games }) =>
        games.length === 0
          ? undefined
          : {
              player: playerOf(season.player),
              count: games.length,
              games: season.games.length,
            }
      ),
      compareCounts,
      limit
    )

  const ranking = buildClubRanking(rows, 'seasonPoints')

  return {
    perfs: top(
      perfs.flatMap(({ games }) => games),
      compareHighlightGames,
      limit
    ),
    contres: top(
      contres.flatMap(({ games }) => games),
      compareHighlightGames,
      limit
    ),
    winStreaks: top(
      seasons.map((season) => longestStreak(season, true)),
      compareStreaks,
      limit
    ),
    lossStreaks: top(
      seasons.map((season) => longestStreak(season, false)),
      compareStreaks,
      limit
    ),
    progressions: ranking
      .filter((entry) => entry.seasonPoints > 0)
      .slice(0, limit),
    regressions: ranking
      .filter((entry) => entry.seasonPoints < 0)
      .reverse()
      .slice(0, limit),
    mostPerfs: countsOf(perfs),
    mostContres: countsOf(contres),
  }
}

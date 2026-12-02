import type { components } from '../../types/api.js'
import type { ClubRankingRows } from './db.js'
import { computeVirtualPoints } from './virtual-points.js'

export type ClubRankingSort =
  'virtualPoints' | 'seasonPoints' | 'pendingPoints' | 'initialPoints'

type ClubRankingEntry = components['schemas']['ClubRankingEntry']

/** FFTT points go down to a quarter of a point once weighted by a coefficient. */
export const roundPoints = (points: number): number =>
  Math.round(points * 100) / 100 + 0

export const buildClubRanking = (
  rows: ClubRankingRows,
  sort: ClubRankingSort = 'virtualPoints'
): ClubRankingEntry[] => {
  const gamesByPlayer = Map.groupBy(rows.games, (game) => game.playerId)

  const computed = rows.players.map((player) => {
    const points = computeVirtualPoints(
      player.monthlyPoints ?? 0,
      gamesByPlayer.get(player.id) ?? []
    )
    // Without the official value, the season starts before every game of it.
    const initialPoints =
      player.initialPoints ?? points.virtualPoints - points.seasonPoints

    return { player, points: { ...points, initialPoints } }
  })

  computed.sort(
    (left, right) =>
      right.points[sort] - left.points[sort] ||
      right.points.virtualPoints - left.points.virtualPoints ||
      left.player.lastName.localeCompare(right.player.lastName, 'fr')
  )

  return computed.map(({ player, points }, index) => ({
    rank: index + 1,
    player: {
      id: player.id,
      fullName: `${player.firstName} ${player.lastName}`,
      points: roundPoints(points.virtualPoints),
    },
    licenseNumber: player.licenseNumber,
    initialPoints: roundPoints(points.initialPoints),
    monthlyPoints: roundPoints(player.monthlyPoints ?? 0),
    virtualPoints: roundPoints(points.virtualPoints),
    pendingPoints: roundPoints(points.pendingPoints),
    seasonPoints: roundPoints(points.seasonPoints),
    playedGames: points.playedGames,
    pendingGames: points.pendingGames,
  }))
}

/** Latest download of the individual games of the club. */
export const latestSync = (rows: ClubRankingRows): string | null => {
  const latest = rows.players.reduce<Date | null>(
    (current, player) =>
      player.gamesSyncedAt !== null &&
      (current === null || player.gamesSyncedAt > current)
        ? player.gamesSyncedAt
        : current,
    null
  )

  return latest?.toISOString() ?? null
}

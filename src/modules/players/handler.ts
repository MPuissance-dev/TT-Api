import type { FastifyReply, FastifyRequest } from 'fastify'
import type { components, operations } from '../../types/api.js'
import { mapPlayerDetails } from './mapper.js'
import {
  buildClubRanking,
  latestSync,
  type ClubRankingSort,
} from './ranking.js'
import {
  phaseFromDate,
  seasonNameFromDate,
  seasonStartYear,
} from '../seasons/season.js'
import { type AppServices, services } from '../../services.js'

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type GetPlayerRequest = FastifyRequest<{
  Params: operations['getPlayer']['parameters']['path']
  Querystring: NonNullable<operations['getPlayer']['parameters']['query']>
}>

export const createGetPlayerHandler = (appServices: AppServices = services) => {
  return async (request: GetPlayerRequest, reply: FastifyReply) => {
    const { playerId } = request.params
    const criteria = {
      season: request.query.season ?? seasonNameFromDate(),
      phase: request.query.phase ?? phaseFromDate(),
    }

    // Anything but a UUID names no player, and would make PostgreSQL fail.
    const details = uuidPattern.test(playerId)
      ? await appServices.players.findPlayerDetails(playerId, criteria)
      : undefined
    if (details === undefined) {
      return reply.code(404).send({ message: 'Player not found' })
    }

    return reply.send(mapPlayerDetails(details, criteria))
  }
}

type GetClubRankingRequest = FastifyRequest<{
  Querystring: NonNullable<operations['getClubRanking']['parameters']['query']>
}>

type ClubRanking = components['schemas']['ClubRanking']

/**
 * Ranking of the followed club for the current season, `undefined` when no
 * club is followed.
 */
export const loadClubRanking = async (
  appServices: AppServices,
  sort: ClubRankingSort = 'virtualPoints'
): Promise<ClubRanking | undefined> => {
  const clubNumber = appServices.followedClubNumber
  if (clubNumber === undefined) {
    return undefined
  }

  const season = seasonNameFromDate()
  const seasonStart = `${seasonStartYear(season)}-07-01`
  const rows = await appServices.players.findClubRanking(
    clubNumber,
    seasonStart
  )

  return {
    clubNumber,
    clubName: rows.clubName,
    season,
    syncedAt: latestSync(rows),
    players: buildClubRanking(rows, sort),
  }
}

export const createGetClubRankingHandler = (
  appServices: AppServices = services
) => {
  return async (request: GetClubRankingRequest, reply: FastifyReply) => {
    const ranking = await loadClubRanking(appServices, request.query.sort)
    if (ranking === undefined) {
      return reply.code(400).send({
        message: 'A followed club is required, through FFTT_CLUB_NUMBER',
      })
    }

    return reply.send(ranking)
  }
}

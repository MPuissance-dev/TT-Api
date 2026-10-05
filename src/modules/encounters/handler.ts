import type { FastifyReply, FastifyRequest } from 'fastify'
import type { components, operations } from '../../types/api.js'
import {
  mapEncounter,
  mapEncounterDetails,
  mapTopPerformance,
} from './mapper.js'
import { findTopPerformances } from './top-performances.js'
import type { ChampionshipPhase } from '../seasons/season.js'
import type { DivisionCategory } from '../divisions/division.js'
import { buildCalendar } from './calendar.js'
import { phaseFromDate, seasonNameFromDate } from '../seasons/season.js'
import { type AppServices, services } from '../../services.js'

type SearchEncountersRequest = FastifyRequest<{
  Body: components['schemas']['EncounterSearchRequest']
}>

export const createSearchEncountersHandler = (
  appServices: AppServices = services
) => {
  return async (request: SearchEncountersRequest, reply: FastifyReply) => {
    const { dayNumber, season, phase, category } = request.body
    const rows = await appServices.encounters.searchEncounters({
      dayNumber,
      season,
      phase,
      category,
    })

    return reply.send(rows.map((row) => mapEncounter(row)))
  }
}

type ChampionshipCalendarRequest = FastifyRequest<{
  Querystring: NonNullable<
    operations['getChampionshipCalendar']['parameters']['query']
  >
}>

export const createChampionshipCalendarHandler = (
  appServices: AppServices = services
) => {
  return async (request: ChampionshipCalendarRequest, reply: FastifyReply) => {
    const criteria = {
      season: request.query.season ?? seasonNameFromDate(),
      phase: request.query.phase ?? phaseFromDate(),
      category: request.query.category ?? 'senior',
    }
    const days = buildCalendar(
      await appServices.encounters.countChampionshipDayDates(criteria)
    )

    const calendar: components['schemas']['ChampionshipCalendar'] = {
      ...criteria,
      days,
    }

    return reply.send(calendar)
  }
}

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type GetEncounterRequest = FastifyRequest<{
  Params: operations['getEncounter']['parameters']['path']
}>

export const createGetEncounterHandler = (
  appServices: AppServices = services
) => {
  return async (request: GetEncounterRequest, reply: FastifyReply) => {
    const { encounterId } = request.params
    // Anything but a UUID names no encounter, and would make PostgreSQL fail.
    const row = uuidPattern.test(encounterId)
      ? await appServices.encounters.findEncounter(encounterId)
      : undefined
    if (row === undefined) {
      return reply.code(404).send({ message: 'Encounter not found' })
    }

    return reply.send(mapEncounterDetails(row))
  }
}

export interface TopPerformancesCriteria {
  dayNumber: number
  season?: string | undefined
  phase?: ChampionshipPhase | undefined
  category?: DivisionCategory | undefined
  limit?: number | undefined
}

/**
 * Top perfs of the followed club over a championship day, or `undefined` when
 * no club is followed. The phase defaults to the current one, so the same day
 * number of both phases never gets mixed up.
 */
export const loadTopPerformances = async (
  appServices: AppServices,
  criteria: TopPerformancesCriteria
): Promise<components['schemas']['TopPerformances'] | undefined> => {
  const clubNumber = appServices.followedClubNumber
  if (clubNumber === undefined) {
    return undefined
  }

  const resolved = {
    dayNumber: criteria.dayNumber,
    season: criteria.season ?? seasonNameFromDate(),
    phase: criteria.phase ?? phaseFromDate(),
    category: criteria.category ?? 'senior',
  }
  const rows = await appServices.encounters.searchEncounterGames(resolved)

  return {
    ...resolved,
    performances: findTopPerformances(rows, clubNumber, criteria.limit).map(
      mapTopPerformance
    ),
  }
}

export const missingClubError = {
  message: 'A followed club is required, through FFTT_CLUB_NUMBER',
}

type TopPerformancesRequest = FastifyRequest<{
  Querystring: operations['getTopPerformances']['parameters']['query']
}>

export const createTopPerformancesHandler = (
  appServices: AppServices = services
) => {
  return async (request: TopPerformancesRequest, reply: FastifyReply) => {
    const topPerformances = await loadTopPerformances(
      appServices,
      request.query
    )
    if (topPerformances === undefined) {
      return reply.code(400).send(missingClubError)
    }

    return reply.send(topPerformances)
  }
}

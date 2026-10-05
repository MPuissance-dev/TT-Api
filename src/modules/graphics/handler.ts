import type { FastifyReply, FastifyRequest } from 'fastify'
import { type AppServices, services } from '../../services.js'
import { resolveImageFormat } from './formats.js'
import { renderEncountersPoster } from './templates/encounters-poster.js'
import { renderMonthlyProgressionPoster } from './templates/monthly-progression-poster.js'
import { renderTopPerformancesPoster } from './templates/top-performances-poster.js'
import {
  toPosterEncounter,
  toPosterMonthlyProgression,
  toPosterTopPerformances,
} from './view-model.js'
import { loadTopPerformances, missingClubError } from '../encounters/handler.js'
import { loadClubRanking } from '../players/handler.js'
import type { components } from '../../types/api.js'

export type EncountersPosterQuery =
  components['schemas']['EncountersPosterRequest']

type PreviewRequest = FastifyRequest<{ Querystring: EncountersPosterQuery }>

/**
 * Serves the standalone poster document. The web interface displays it and
 * rasterises it to PNG in the browser, so the server never needs a browser.
 */
export const createEncountersPosterPreviewHandler = (
  appServices: AppServices = services
) => {
  return async (request: PreviewRequest, reply: FastifyReply) => {
    const format = resolveImageFormat(request.query.format)
    const rows = await appServices.encounters.searchEncounters({
      dayNumber: request.query.dayNumber,
      season: request.query.season,
      phase: request.query.phase,
      category: request.query.category,
    })

    const html = renderEncountersPoster({
      encounters: rows.map((row) => toPosterEncounter(row)),
      format,
      title: request.query.title,
      subtitle: request.query.subtitle,
      highlightedClubName: appServices.graphics.highlightedClubName,
      highlightedClubNumber: appServices.followedClubNumber,
    })

    return reply.header('content-type', 'text/html; charset=utf-8').send(html)
  }
}

export type TopPerformancesPosterQuery = EncountersPosterQuery & {
  dayNumber: number
}

type TopPerformancesPreviewRequest = FastifyRequest<{
  Querystring: TopPerformancesPosterQuery
}>

/** Same as the encounters poster, for the top perfs of the followed club. */
export const createTopPerformancesPosterPreviewHandler = (
  appServices: AppServices = services
) => {
  return async (
    request: TopPerformancesPreviewRequest,
    reply: FastifyReply
  ) => {
    const format = resolveImageFormat(request.query.format)
    const topPerformances = await loadTopPerformances(appServices, {
      dayNumber: request.query.dayNumber,
      season: request.query.season,
      phase: request.query.phase,
      category: request.query.category,
    })
    if (topPerformances === undefined) {
      return reply.code(400).send(missingClubError)
    }

    const html = renderTopPerformancesPoster({
      topPerformances: toPosterTopPerformances(topPerformances),
      format,
      title: request.query.title,
      subtitle: request.query.subtitle,
      highlightedClubName: appServices.graphics.highlightedClubName,
    })

    return reply.header('content-type', 'text/html; charset=utf-8').send(html)
  }
}

export interface MonthlyProgressionPosterQuery {
  format?: EncountersPosterQuery['format']
  title?: string
  subtitle?: string
  limit?: number
}

type MonthlyProgressionPreviewRequest = FastifyRequest<{
  Querystring: MonthlyProgressionPosterQuery
}>

const defaultProgressionLimit = 5

/** Best progressions of the club players since the latest monthly ranking. */
export const createMonthlyProgressionPosterPreviewHandler = (
  appServices: AppServices = services
) => {
  return async (
    request: MonthlyProgressionPreviewRequest,
    reply: FastifyReply
  ) => {
    const format = resolveImageFormat(request.query.format)
    const ranking = await loadClubRanking(appServices, 'pendingPoints')
    if (ranking === undefined) {
      return reply.code(400).send(missingClubError)
    }

    const html = renderMonthlyProgressionPoster({
      monthlyProgression: toPosterMonthlyProgression(
        ranking,
        request.query.limit ?? defaultProgressionLimit
      ),
      format,
      title: request.query.title,
      subtitle: request.query.subtitle,
      highlightedClubName: appServices.graphics.highlightedClubName,
    })

    return reply.header('content-type', 'text/html; charset=utf-8').send(html)
  }
}

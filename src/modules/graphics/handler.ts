import type { FastifyReply, FastifyRequest } from 'fastify'
import { type AppServices, services } from '../../services.js'
import { resolveImageFormat } from './formats.js'
import { renderEncountersPoster } from './templates/encounters-poster.js'
import { renderProgressionPoster } from './templates/monthly-progression-poster.js'
import { renderTopPerformancesPoster } from './templates/top-performances-poster.js'
import {
  toPosterEncounter,
  toPosterHighlights,
  toPosterMonthlyProgression,
  toPosterSeasonProgression,
  toPosterTopPerformances,
  type HighlightsPosterTheme,
} from './view-model.js'
import { renderHighlightsPoster } from './templates/highlights-poster.js'
import { generateEncountersCaption } from './encounters-caption.js'
import { loadTopPerformances, missingClubError } from '../encounters/handler.js'
import { buildChampionshipDayInsights } from '../encounters/day-insights.js'
import { loadClubHighlights, loadClubRanking } from '../players/handler.js'
import { phaseFromDate, seasonNameFromDate } from '../seasons/season.js'
import type { components, operations } from '../../types/api.js'
import { renderDayInsightsPoster } from './templates/day-insights-poster.js'
import { renderTeamStandingsPoster } from './templates/team-standings-poster.js'
import { buildClubTeamStandings } from '../teams/standings.js'

export type EncountersPosterQuery =
  components['schemas']['EncountersPosterRequest']

type PreviewRequest = FastifyRequest<{ Querystring: EncountersPosterQuery }>

/** Builds a social caption from the same verified encounter results as the poster. */
export const createEncountersCaptionHandler = (
  appServices: AppServices = services
) => {
  return async (request: PreviewRequest, reply: FastifyReply) => {
    if (appServices.followedClubNumber === undefined) {
      return reply.code(400).send(missingClubError)
    }

    const rows = await appServices.encounters.searchEncounters({
      dayNumber: request.query.dayNumber,
      season: request.query.season,
      phase: request.query.phase,
      category: request.query.category,
    })

    return reply.send({
      text: generateEncountersCaption(
        rows.map((row) => toPosterEncounter(row)),
        appServices.followedClubNumber
      ),
    })
  }
}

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

type DayInsightsPreviewRequest = FastifyRequest<{
  Querystring: operations['previewChampionshipDayInsightsPoster']['parameters']['query']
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

/** Championship-day facts and statistics for the followed club. */
export const createDayInsightsPosterPreviewHandler = (
  appServices: AppServices = services
) => {
  return async (request: DayInsightsPreviewRequest, reply: FastifyReply) => {
    const clubNumber = appServices.followedClubNumber
    if (clubNumber === undefined) {
      return reply.code(400).send(missingClubError)
    }

    const season = request.query.season ?? seasonNameFromDate()
    const phase = request.query.phase ?? phaseFromDate()
    const category = request.query.category ?? 'senior'
    // Whole season: win rates also count the previous phase.
    const rows = await appServices.encounters.searchEncounterGames({
      season,
      category,
    })
    const insights = buildChampionshipDayInsights(rows, clubNumber, {
      dayNumber: request.query.dayNumber,
      phase,
    })
    const html = renderDayInsightsPoster({
      dayNumber: request.query.dayNumber,
      season,
      phase,
      insights,
      format: resolveImageFormat(request.query.format),
      title: request.query.title,
      subtitle: request.query.subtitle,
      highlightedClubName: appServices.graphics.highlightedClubName,
    })

    return reply.header('content-type', 'text/html; charset=utf-8').send(html)
  }
}

export interface ProgressionPosterQuery {
  format?: EncountersPosterQuery['format']
  title?: string
  subtitle?: string
  limit?: number
}

type ProgressionPreviewRequest = FastifyRequest<{
  Querystring: ProgressionPosterQuery
}>

const defaultProgressionLimit = 5

/** Best progressions of the club players since the latest monthly ranking. */
export const createMonthlyProgressionPosterPreviewHandler = (
  appServices: AppServices = services
) => {
  return async (request: ProgressionPreviewRequest, reply: FastifyReply) => {
    const format = resolveImageFormat(request.query.format)
    const ranking = await loadClubRanking(appServices, 'pendingPoints')
    if (ranking === undefined) {
      return reply.code(400).send(missingClubError)
    }

    const html = renderProgressionPoster({
      progressionRanking: toPosterMonthlyProgression(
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

/** Best progressions of the club players since the start of the season. */
export const createSeasonProgressionPosterPreviewHandler = (
  appServices: AppServices = services
) => {
  return async (request: ProgressionPreviewRequest, reply: FastifyReply) => {
    const format = resolveImageFormat(request.query.format)
    const ranking = await loadClubRanking(appServices, 'seasonPoints')
    if (ranking === undefined) {
      return reply.code(400).send(missingClubError)
    }

    const html = renderProgressionPoster({
      progressionRanking: toPosterSeasonProgression(
        ranking,
        request.query.limit ?? defaultProgressionLimit
      ),
      format,
      title: request.query.title ?? 'Top progressions de la saison',
      subtitle:
        request.query.subtitle ??
        `Depuis le début de la saison · Saison ${ranking.season}`,
      emptyMessage: 'Aucune progression sur cette saison',
      highlightedClubName: appServices.graphics.highlightedClubName,
    })

    return reply.header('content-type', 'text/html; charset=utf-8').send(html)
  }
}

type TeamStandingsPreviewRequest = FastifyRequest<{
  Querystring: operations['previewTeamStandingsPoster']['parameters']['query']
}>

/** Rank of every team of the followed club, with the teams around it. */
export const createTeamStandingsPosterPreviewHandler = (
  appServices: AppServices = services
) => {
  return async (request: TeamStandingsPreviewRequest, reply: FastifyReply) => {
    const clubNumber = appServices.followedClubNumber
    if (clubNumber === undefined) {
      return reply.code(400).send(missingClubError)
    }

    const season = request.query?.season ?? seasonNameFromDate()
    const phase = request.query?.phase ?? phaseFromDate()
    const { rows, latestDayNumber } =
      await appServices.teams.findClubStandingRows({
        season,
        phase,
        category: request.query?.category ?? 'senior',
        clubNumber,
      })

    const html = renderTeamStandingsPoster({
      standings: buildClubTeamStandings(rows, clubNumber),
      season,
      phase,
      latestDayNumber,
      format: resolveImageFormat(request.query?.format),
      title: request.query?.title,
      subtitle: request.query?.subtitle,
      highlightedClubName: appServices.graphics.highlightedClubName,
    })

    return reply.header('content-type', 'text/html; charset=utf-8').send(html)
  }
}

export interface HighlightsPosterQuery {
  theme?: HighlightsPosterTheme
  format?: EncountersPosterQuery['format']
  title?: string
  subtitle?: string
}

type HighlightsPreviewRequest = FastifyRequest<{
  Querystring: HighlightsPosterQuery
}>

/** A top 3 against a flop 3 keeps each poster readable. */
const highlightsPosterLimit = 3

/** One theme of the club tops and flops of the season. */
export const createHighlightsPosterPreviewHandler = (
  appServices: AppServices = services
) => {
  return async (request: HighlightsPreviewRequest, reply: FastifyReply) => {
    const format = resolveImageFormat(request.query.format)
    const highlights = await loadClubHighlights(appServices)
    if (highlights === undefined) {
      return reply.code(400).send(missingClubError)
    }

    const html = renderHighlightsPoster({
      highlights: toPosterHighlights(
        highlights,
        request.query.theme ?? 'games',
        highlightsPosterLimit
      ),
      format,
      title: request.query.title,
      subtitle: request.query.subtitle,
      highlightedClubName: appServices.graphics.highlightedClubName,
    })

    return reply.header('content-type', 'text/html; charset=utf-8').send(html)
  }
}

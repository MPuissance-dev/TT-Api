import type { FastifyPluginAsync } from 'fastify'
import {
  createEncountersCaptionHandler,
  createEncountersPosterPreviewHandler,
  createDayInsightsPosterPreviewHandler,
  createHighlightsPosterPreviewHandler,
  createMonthlyProgressionPosterPreviewHandler,
  createSeasonProgressionPosterPreviewHandler,
  createTeamStandingsPosterPreviewHandler,
  createTopPerformancesPosterPreviewHandler,
} from './handler.js'
import { imageFormatNames } from './formats.js'
import { highlightsPosterThemes } from './view-model.js'
import { type AppServices, services } from '../../services.js'

const posterProperties = {
  dayNumber: { type: 'number' },
  season: { type: 'string', pattern: String.raw`^\d{4}/\d{4}$` },
  phase: { type: 'number', enum: [1, 2] },
  category: { type: 'string', enum: ['senior', 'youth', 'veteran', 'leisure'] },
  format: { type: 'string', enum: imageFormatNames },
  title: { type: 'string', maxLength: 80 },
  subtitle: { type: 'string', maxLength: 120 },
} as const

export const createGraphicsRouter = (
  appServices: AppServices = services
): FastifyPluginAsync => {
  return async (fastify) => {
    fastify.get(
      '/encounters-caption',
      {
        schema: {
          querystring: {
            type: 'object',
            additionalProperties: false,
            properties: {
              dayNumber: posterProperties.dayNumber,
              season: posterProperties.season,
              phase: posterProperties.phase,
              category: posterProperties.category,
            },
          },
        },
      },
      createEncountersCaptionHandler(appServices)
    )

    fastify.get(
      '/encounters-poster/preview',
      {
        schema: {
          querystring: {
            type: 'object',
            additionalProperties: false,
            properties: posterProperties,
          },
        },
      },
      createEncountersPosterPreviewHandler(appServices)
    )

    fastify.get(
      '/top-performances-poster/preview',
      {
        schema: {
          querystring: {
            type: 'object',
            additionalProperties: false,
            required: ['dayNumber'],
            properties: posterProperties,
          },
        },
      },
      createTopPerformancesPosterPreviewHandler(appServices)
    )

    fastify.get(
      '/day-insights-poster/preview',
      {
        schema: {
          querystring: {
            type: 'object',
            additionalProperties: false,
            required: ['dayNumber'],
            properties: {
              ...posterProperties,
              dayNumber: { ...posterProperties.dayNumber, minimum: 1 },
            },
          },
        },
      },
      createDayInsightsPosterPreviewHandler(appServices)
    )

    fastify.get(
      '/monthly-progression-poster/preview',
      {
        schema: {
          querystring: {
            type: 'object',
            additionalProperties: false,
            properties: {
              format: posterProperties.format,
              title: posterProperties.title,
              subtitle: posterProperties.subtitle,
              limit: { type: 'number', minimum: 1, maximum: 10 },
            },
          },
        },
      },
      createMonthlyProgressionPosterPreviewHandler(appServices)
    )

    fastify.get(
      '/season-progression-poster/preview',
      {
        schema: {
          querystring: {
            type: 'object',
            additionalProperties: false,
            properties: {
              format: posterProperties.format,
              title: posterProperties.title,
              subtitle: posterProperties.subtitle,
              limit: { type: 'number', minimum: 1, maximum: 10 },
            },
          },
        },
      },
      createSeasonProgressionPosterPreviewHandler(appServices)
    )

    fastify.get(
      '/team-standings-poster/preview',
      {
        schema: {
          querystring: {
            type: 'object',
            additionalProperties: false,
            properties: {
              season: posterProperties.season,
              phase: posterProperties.phase,
              category: posterProperties.category,
              format: posterProperties.format,
              title: posterProperties.title,
              subtitle: posterProperties.subtitle,
            },
          },
        },
      },
      createTeamStandingsPosterPreviewHandler(appServices)
    )

    fastify.get(
      '/highlights-poster/preview',
      {
        schema: {
          querystring: {
            type: 'object',
            additionalProperties: false,
            properties: {
              theme: { type: 'string', enum: highlightsPosterThemes },
              format: posterProperties.format,
              title: posterProperties.title,
              subtitle: posterProperties.subtitle,
            },
          },
        },
      },
      createHighlightsPosterPreviewHandler(appServices)
    )
  }
}

import type { FastifyPluginAsync } from 'fastify'
import {
  createChampionshipCalendarHandler,
  createGetEncounterHandler,
  createSearchEncountersHandler,
  createTopPerformancesHandler,
} from './handler.js'
import { type AppServices, services } from '../../services.js'

export const createEncountersRouter = (
  appServices: AppServices = services
): FastifyPluginAsync => {
  return async (fastify) => {
    fastify.post(
      '/encounters-search',
      {
        schema: {
          body: {
            type: 'object',
            additionalProperties: false,
            properties: {
              dayNumber: { type: 'number' },
              season: { type: 'string', pattern: String.raw`^\d{4}/\d{4}$` },
              phase: { type: 'number', enum: [1, 2] },
              category: {
                type: 'string',
                enum: ['senior', 'youth', 'veteran', 'leisure'],
              },
            },
          },
        },
      },
      createSearchEncountersHandler(appServices)
    )

    fastify.get(
      '/calendar',
      {
        schema: {
          querystring: {
            type: 'object',
            additionalProperties: false,
            properties: {
              season: { type: 'string', pattern: String.raw`^\d{4}/\d{4}$` },
              phase: { type: 'number', enum: [1, 2] },
              category: {
                type: 'string',
                enum: ['senior', 'youth', 'veteran', 'leisure'],
              },
            },
          },
        },
      },
      createChampionshipCalendarHandler(appServices)
    )

    fastify.get(
      '/top-performances',
      {
        schema: {
          querystring: {
            type: 'object',
            additionalProperties: false,
            required: ['dayNumber'],
            properties: {
              dayNumber: { type: 'number' },
              season: { type: 'string', pattern: String.raw`^\d{4}/\d{4}$` },
              phase: { type: 'number', enum: [1, 2] },
              category: {
                type: 'string',
                enum: ['senior', 'youth', 'veteran', 'leisure'],
              },
              limit: { type: 'number', minimum: 1, maximum: 10 },
            },
          },
        },
      },
      createTopPerformancesHandler(appServices)
    )

    fastify.get('/:encounterId', createGetEncounterHandler(appServices))
  }
}

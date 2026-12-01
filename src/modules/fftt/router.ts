import type { FastifyPluginAsync } from 'fastify'
import type { AppServices } from '../../services.js'
import { requireApiKey } from '../../shared/api-key.js'
import {
  createEncounterSynchronizationHandler,
  createSynchronizationHandler,
} from './handler.js'

// A synchronization hammers the FFTT API for minutes: a handful per window is plenty.
const synchronizationRateLimit = { max: 10, timeWindow: '15 minutes' }

export const createFfttRouter = (
  appServices: AppServices
): FastifyPluginAsync => {
  return async (fastify) => {
    // preValidation runs after the rate limiter (onRequest), so refused keys count too.
    fastify.addHook(
      'preValidation',
      requireApiKey(appServices.synchronizationApiKey, 'FFTT_SYNC_API_KEY')
    )

    fastify.post(
      '/synchronization',
      {
        config: { rateLimit: synchronizationRateLimit },
        schema: {
          body: {
            type: 'object',
            additionalProperties: false,
            properties: {
              clubNumber: { type: 'string', pattern: '^\\d+$' },
              verifyAccess: { type: 'boolean', default: false },
              season: { type: 'string', pattern: '^\\d{4}/\\d{4}$' },
              phase: { type: 'number', enum: [1, 2] },
              force: { type: 'boolean', default: false },
              playerGames: { type: 'boolean', default: true },
            },
          },
        },
      },
      createSynchronizationHandler(appServices)
    )

    fastify.post(
      '/encounters/:encounterId/synchronization',
      {
        config: { rateLimit: synchronizationRateLimit },
        schema: {
          params: {
            type: 'object',
            required: ['encounterId'],
            properties: { encounterId: { type: 'string' } },
          },
        },
      },
      createEncounterSynchronizationHandler(appServices)
    )
  }
}

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Fastify, { type FastifyError } from 'fastify'
import env from '@fastify/env'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import fastifyStatic from '@fastify/static'
import { createEncountersRouter } from './modules/encounters/router.js'
import { createTeamsRouter } from './modules/teams/router.js'
import { createPlayersRouter } from './modules/players/router.js'
import { createFfttRouter } from './modules/fftt/router.js'
import { createFfttClient } from './modules/fftt/client.js'
import { createFfttSynchronizer } from './modules/fftt/index.js'
import { createGraphicsRouter } from './modules/graphics/router.js'
import { services as defaultServices, type AppServices } from './services.js'

const schema = {
  type: 'object',
  required: ['PORT', 'DATABASE_URL'],
  properties: {
    PORT: {
      type: 'string',
      default: 3000,
    },
    HOST: {
      type: 'string',
      default: 'localhost',
    },
    DATABASE_URL: {
      type: 'string',
    },
    FFTT_APPLICATION_CODE: {
      type: 'string',
    },
    FFTT_PWD: {
      type: 'string',
    },
    FFTT_SERIE: {
      type: 'string',
    },
    FFTT_CLUB_NUMBER: {
      type: 'string',
    },
    FFTT_MAX_CONCURRENT_REQUESTS: {
      type: 'string',
    },
    FFTT_ATTEMPTS: {
      type: 'string',
    },
    FFTT_MIN_REQUEST_INTERVAL_MS: {
      type: 'string',
    },
    FFTT_RATE_LIMIT_COOLDOWN_MS: {
      type: 'string',
    },
    GRAPHICS_CLUB_NAME: {
      type: 'string',
    },
    FFTT_SYNC_API_KEY: {
      type: 'string',
    },
    CORS_ORIGINS: {
      type: 'string',
    },
  },
}

declare module 'fastify' {
  interface FastifyInstance {
    config: {
      PORT: string
      HOST: string
      DATABASE_URL: string
      FFTT_APPLICATION_CODE?: string
      FFTT_PWD?: string
      FFTT_SERIE?: string
      FFTT_CLUB_NUMBER?: string
      FFTT_MAX_CONCURRENT_REQUESTS?: string
      FFTT_ATTEMPTS?: string
      FFTT_MIN_REQUEST_INTERVAL_MS?: string
      FFTT_RATE_LIMIT_COOLDOWN_MS?: string
      GRAPHICS_CLUB_NAME?: string
      FFTT_SYNC_API_KEY?: string
      CORS_ORIGINS?: string
    }
  }
}

interface ServerConfig {
  [key: string]: string
  PORT: string
  DATABASE_URL: string
}

interface CreateServerOptions {
  logger?: boolean
  config?: ServerConfig
  services?: AppServices
}
export const createServer = async ({
  logger = true,
  config,
  services: appServices = defaultServices,
}: CreateServerOptions = {}) => {
  const fastify = Fastify({
    logger: logger
      ? {
          level: 'info',
        }
      : false,
  })

  if (config === undefined) {
    await fastify
      .register(env, {
        schema,
        dotenv: true,
      })
      .after()
  } else {
    await fastify
      .register(env, {
        schema,
        data: { ...config },
      })
      .after()
  }

  fastify.setErrorHandler<FastifyError>((error, request, reply) => {
    // A request rejected by its schema is the caller's mistake, not a crash.
    if (error.validation !== undefined) {
      return reply.status(400).send({ error: error.message })
    }

    // Plugins report client errors (bad JSON, rate limit, ...) with their own 4xx status.
    if (
      error.statusCode !== undefined &&
      error.statusCode >= 400 &&
      error.statusCode < 500
    ) {
      return reply.status(error.statusCode).send({ error: error.message })
    }

    request.log.error(
      {
        err: error,
        method: request.method,
        url: request.url,
      },
      'request failed'
    )

    reply.status(500).send({ error: 'Internal server error' })
  })

  await fastify.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        // Pages and posters carry inline styles; posters embed their fonts as data URLs.
        'style-src': ["'self'", "'unsafe-inline'"],
        'font-src': ["'self'", 'data:'],
        // Poster rasterisation reads the rendered page back through data: and blob: URLs.
        'img-src': ["'self'", 'data:', 'blob:'],
        'connect-src': ["'self'", 'data:', 'blob:'],
        'worker-src': ["'self'", 'blob:'],
        // The API may be served over plain HTTP on a local network.
        'upgrade-insecure-requests': null,
      },
    },
  })

  // The web interface is same-origin: other origins are only let in when listed.
  const corsOrigins = (fastify.config.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin !== '')
  await fastify.register(cors, {
    origin: corsOrigins.length > 0 ? corsOrigins : false,
  })

  await fastify.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
  })

  const positiveNumber = (value: string | undefined): number | undefined => {
    const parsed = Number(value)
    return value === undefined || Number.isNaN(parsed) || parsed < 1
      ? undefined
      : parsed
  }

  const configuredFftt = createFfttClient({
    applicationCode: fastify.config.FFTT_APPLICATION_CODE,
    password: fastify.config.FFTT_PWD,
    serie: fastify.config.FFTT_SERIE,
    maxConcurrentRequests: positiveNumber(
      fastify.config.FFTT_MAX_CONCURRENT_REQUESTS
    ),
    attempts: positiveNumber(fastify.config.FFTT_ATTEMPTS),
    minRequestIntervalMs: positiveNumber(
      fastify.config.FFTT_MIN_REQUEST_INTERVAL_MS
    ),
    rateLimitCooldownMs: positiveNumber(
      fastify.config.FFTT_RATE_LIMIT_COOLDOWN_MS
    ),
    onRetry: (message, context) => fastify.log.warn(context, message),
  })

  const configuredServices: AppServices = {
    ...appServices,
    fftt: configuredFftt,
    ffttSynchronization: createFfttSynchronizer(
      configuredFftt,
      undefined,
      (message, context) => fastify.log.info(context, message)
    ),
    graphics: {
      highlightedClubName: fastify.config.GRAPHICS_CLUB_NAME,
    },
    followedClubNumber: fastify.config.FFTT_CLUB_NUMBER,
    synchronizationApiKey: fastify.config.FFTT_SYNC_API_KEY,
  }

  fastify.get(
    '/health',
    { config: { rateLimit: false } },
    async (request, reply) => {
      try {
        await configuredServices.checkDatabase()
        return { status: 'ok' }
      } catch (error) {
        request.log.error(error, 'Health check failed')
        return reply.status(503).send({ status: 'unavailable' })
      }
    }
  )

  await fastify.register(createEncountersRouter(configuredServices), {
    prefix: '/api/encounters',
  })
  await fastify.register(createTeamsRouter(configuredServices), {
    prefix: '/api/teams',
  })
  await fastify.register(createPlayersRouter(configuredServices), {
    prefix: '/api/players',
  })
  // The web interface is a plain static page talking to the API above.
  const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
  await fastify.register(fastifyStatic, {
    root: join(projectRoot, 'web'),
  })
  // Posters are rasterised in the browser, which needs this standalone ES module.
  await fastify.register(fastifyStatic, {
    root: join(projectRoot, 'node_modules', 'modern-screenshot', 'dist'),
    prefix: '/vendor/modern-screenshot/',
    decorateReply: false,
  })
  await fastify.register(createFfttRouter(configuredServices), {
    prefix: '/api/fftt',
  })
  await fastify.register(createGraphicsRouter(configuredServices), {
    prefix: '/api/graphics',
  })

  return fastify
}

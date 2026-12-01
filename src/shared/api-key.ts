import { createHash, timingSafeEqual } from 'node:crypto'
import type { FastifyReply, FastifyRequest } from 'fastify'

const digest = (value: string) => createHash('sha256').update(value).digest()

/** Compares in constant time, hashing first so the length of the key does not leak either. */
export const isValidApiKey = (expected: string, provided: string): boolean =>
  timingSafeEqual(digest(expected), digest(provided))

const bearerToken = (authorization: string | undefined): string | undefined => {
  const match = /^Bearer\s+(.+)$/i.exec(authorization ?? '')
  return match?.[1]?.trim()
}

/**
 * Guards a route behind `Authorization: Bearer <key>`.
 * Without a configured key the route stays closed rather than open to anyone.
 */
export const requireApiKey =
  (expected: string | undefined, settingName: string) =>
  async (request: FastifyRequest, reply: FastifyReply) => {
    if (expected === undefined || expected === '') {
      return reply
        .status(503)
        .send({ error: `This route is disabled until ${settingName} is set` })
    }

    const provided = bearerToken(request.headers.authorization)
    if (provided === undefined || !isValidApiKey(expected, provided)) {
      return reply
        .status(401)
        .header('www-authenticate', 'Bearer')
        .send({ error: 'A valid API key is required' })
    }
  }

import { timingSafeEqual } from 'node:crypto'
import type { FastifyReply, FastifyRequest } from 'fastify'

/**
 * Compares in constant time. When the lengths differ, the expected key is still
 * compared against itself so the timing does not depend on the provided value.
 */
export const isValidApiKey = (expected: string, provided: string): boolean => {
  const expectedBytes = Buffer.from(expected)
  const providedBytes = Buffer.from(provided)
  const sameLength = expectedBytes.length === providedBytes.length
  const equal = timingSafeEqual(
    expectedBytes,
    sameLength ? providedBytes : expectedBytes
  )
  return sameLength && equal
}

const BEARER_PREFIX = 'bearer '

const bearerToken = (authorization: string | undefined): string | undefined => {
  if (authorization === undefined) return undefined
  if (
    authorization.slice(0, BEARER_PREFIX.length).toLowerCase() !== BEARER_PREFIX
  ) {
    return undefined
  }
  const token = authorization.slice(BEARER_PREFIX.length).trim()
  return token === '' ? undefined : token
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

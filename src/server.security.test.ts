import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from './server.js'

const baseConfig = {
  PORT: '0',
  // Never reached: these checks all answer before any query.
  DATABASE_URL: 'postgres://unused@localhost:1/unused',
}

const withKey = { ...baseConfig, FFTT_SYNC_API_KEY: 'sync-secret' }

test('the FFTT synchronization routes stay closed while no key is configured', async (t) => {
  // Explicitly empty so a key from the local .env cannot leak in.
  const app = await createServer({
    logger: false,
    config: { ...baseConfig, FFTT_SYNC_API_KEY: '' },
  })
  t.after(async () => app.close())

  for (const url of [
    '/api/fftt/synchronization',
    '/api/fftt/encounters/42/synchronization',
  ]) {
    const response = await app.inject({ method: 'POST', url, payload: {} })
    assert.equal(response.statusCode, 503, url)
  }
})

test('the FFTT synchronization routes require the configured key', async (t) => {
  const app = await createServer({ logger: false, config: withKey })
  t.after(async () => app.close())

  for (const url of [
    '/api/fftt/synchronization',
    '/api/fftt/encounters/42/synchronization',
  ]) {
    const missing = await app.inject({ method: 'POST', url, payload: {} })
    assert.equal(missing.statusCode, 401, url)

    const wrong = await app.inject({
      method: 'POST',
      url,
      payload: {},
      headers: { authorization: 'Bearer not-the-key' },
    })
    assert.equal(wrong.statusCode, 401, url)
  }

  // With the key the request goes through to validation, which rejects phase 3.
  const authorized = await app.inject({
    method: 'POST',
    url: '/api/fftt/synchronization',
    payload: { phase: 3 },
    headers: { authorization: 'Bearer sync-secret' },
  })
  assert.equal(authorized.statusCode, 400)
})

test('the FFTT synchronization routes are rate limited, failed attempts included', async (t) => {
  const app = await createServer({ logger: false, config: withKey })
  t.after(async () => app.close())

  const attempt = () =>
    app.inject({
      method: 'POST',
      url: '/api/fftt/synchronization',
      payload: {},
      headers: { authorization: 'Bearer guess' },
    })

  for (let index = 0; index < 10; index += 1) {
    assert.equal((await attempt()).statusCode, 401)
  }
  const limited = await attempt()
  assert.equal(limited.statusCode, 429)
  assert.ok(limited.headers['retry-after'])
})

test('client errors raised by Fastify keep their 4xx status', async (t) => {
  const app = await createServer({ logger: false, config: baseConfig })
  t.after(async () => app.close())

  const response = await app.inject({
    method: 'POST',
    url: '/api/encounters/encounters-search',
    headers: { 'content-type': 'application/json' },
    payload: '{not json',
  })

  assert.equal(response.statusCode, 400)
})

test('responses carry the security headers', async (t) => {
  const app = await createServer({ logger: false, config: baseConfig })
  t.after(async () => app.close())

  const response = await app.inject({ method: 'GET', url: '/' })

  assert.equal(response.statusCode, 200)
  assert.match(
    String(response.headers['content-security-policy']),
    /default-src 'self'/
  )
  assert.doesNotMatch(
    String(response.headers['content-security-policy']),
    /upgrade-insecure-requests/
  )
  assert.equal(response.headers['x-content-type-options'], 'nosniff')
  assert.equal(response.headers['x-frame-options'], 'SAMEORIGIN')
  assert.ok(response.headers['x-ratelimit-limit'])
})

test('cross-origin requests are only allowed from the configured origins', async (t) => {
  const closed = await createServer({ logger: false, config: baseConfig })
  const open = await createServer({
    logger: false,
    config: {
      ...baseConfig,
      CORS_ORIGINS: 'https://club.example, https://other.example',
    },
  })
  t.after(async () => {
    await closed.close()
    await open.close()
  })

  const preflight = (app: typeof closed, origin: string) =>
    app.inject({
      method: 'OPTIONS',
      url: '/api/players/ranking',
      headers: { origin, 'access-control-request-method': 'GET' },
    })

  const fromClosed = await preflight(closed, 'https://club.example')
  assert.equal(fromClosed.headers['access-control-allow-origin'], undefined)

  const allowed = await preflight(open, 'https://club.example')
  assert.equal(
    allowed.headers['access-control-allow-origin'],
    'https://club.example'
  )

  const refused = await preflight(open, 'https://evil.example')
  assert.equal(refused.headers['access-control-allow-origin'], undefined)
})

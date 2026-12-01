import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from './server.js'
import { services } from './services.js'

const config = {
  PORT: '0',
  DATABASE_URL: 'postgres://unused@localhost:1/unused',
}

test('GET /health answers ok while the database responds', async (t) => {
  const app = await createServer({
    logger: false,
    config,
    services: { ...services, checkDatabase: () => Promise.resolve() },
  })
  t.after(async () => app.close())

  const response = await app.inject({ method: 'GET', url: '/health' })

  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), { status: 'ok' })
})

test('GET /health answers 503 once the database is unreachable', async (t) => {
  const app = await createServer({
    logger: false,
    config,
    services: {
      ...services,
      checkDatabase: () => Promise.reject(new Error('connection refused')),
    },
  })
  t.after(async () => app.close())

  const response = await app.inject({ method: 'GET', url: '/health' })

  assert.equal(response.statusCode, 503)
  assert.deepEqual(response.json(), { status: 'unavailable' })
})

test('GET /health is not rate limited', async (t) => {
  const app = await createServer({
    logger: false,
    config,
    services: { ...services, checkDatabase: () => Promise.resolve() },
  })
  t.after(async () => app.close())

  const response = await app.inject({ method: 'GET', url: '/health' })

  assert.equal(response.headers['x-ratelimit-limit'], undefined)
})

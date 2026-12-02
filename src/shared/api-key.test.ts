import assert from 'node:assert/strict'
import test from 'node:test'
import Fastify from 'fastify'
import { isValidApiKey, requireApiKey } from './api-key.js'

const buildApp = (expected: string | undefined) => {
  const app = Fastify()
  app.get(
    '/guarded',
    { preValidation: requireApiKey(expected, 'TEST_API_KEY') },
    async () => ({ ok: true })
  )
  return app
}

test('only the exact key is valid', () => {
  assert.equal(isValidApiKey('secret', 'secret'), true)
  assert.equal(isValidApiKey('secret', 'secreT'), false)
  assert.equal(isValidApiKey('secret', 'secret-longer'), false)
  assert.equal(isValidApiKey('secret', ''), false)
})

test('a huge whitespace-only authorization header is rejected quickly', async (t) => {
  const app = buildApp('secret')
  t.after(async () => app.close())

  const started = performance.now()
  const response = await app.inject({
    method: 'GET',
    url: '/guarded',
    headers: { authorization: `Bearer${' '.repeat(50_000)}` },
  })

  assert.equal(response.statusCode, 401)
  assert.ok(performance.now() - started < 1000)
})

test('a guarded route answers with the right bearer key', async (t) => {
  const app = buildApp('secret')
  t.after(async () => app.close())

  const response = await app.inject({
    method: 'GET',
    url: '/guarded',
    headers: { authorization: 'Bearer secret' },
  })

  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), { ok: true })
})

test('a guarded route rejects a missing, malformed or wrong key', async (t) => {
  const app = buildApp('secret')
  t.after(async () => app.close())

  for (const authorization of [
    undefined,
    'secret',
    'Basic secret',
    'Bearer nope',
  ]) {
    const response = await app.inject({
      method: 'GET',
      url: '/guarded',
      headers: authorization === undefined ? {} : { authorization },
    })
    assert.equal(response.statusCode, 401, `authorization: ${authorization}`)
    assert.equal(response.headers['www-authenticate'], 'Bearer')
  }
})

test('a guarded route stays closed while no key is configured', async (t) => {
  for (const expected of [undefined, '']) {
    const app = buildApp(expected)
    t.after(async () => app.close())

    const response = await app.inject({
      method: 'GET',
      url: '/guarded',
      headers: { authorization: 'Bearer ' },
    })

    assert.equal(response.statusCode, 503)
    assert.match(response.json().error, /TEST_API_KEY/)
  }
})

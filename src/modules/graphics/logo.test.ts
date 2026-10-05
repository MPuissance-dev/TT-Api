import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { loadEmbeddedLogo } from './logo.js'

test('the logo is inlined as a data uri with its mime type', () => {
  const directory = mkdtempSync(join(tmpdir(), 'logo-'))
  writeFileSync(join(directory, 'logo_club.jpeg'), Buffer.from([1, 2, 3]))
  writeFileSync(join(directory, 'example.html'), '')

  assert.equal(loadEmbeddedLogo(directory), 'data:image/jpeg;base64,AQID')
})

test('no logo is returned when none is installed', () => {
  const directory = mkdtempSync(join(tmpdir(), 'logo-'))

  assert.equal(loadEmbeddedLogo(directory), undefined)
  assert.equal(loadEmbeddedLogo(join(directory, 'missing')), undefined)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { countSets } from './set-details.js'

test('sets are counted from the FFTT signed notation', () => {
  assert.deepEqual(countSets('-07 11 -06 10 06'), { won: 3, lost: 2 })
})

test('sets are counted from the score notation', () => {
  assert.deepEqual(countSets('11/9 8/11 11/5 11/7'), { won: 3, lost: 1 })
})

test('unreadable details give no sets', () => {
  assert.equal(countSets(''), null)
  assert.equal(countSets('WO'), null)
})

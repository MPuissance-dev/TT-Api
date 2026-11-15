import assert from 'node:assert/strict'
import test from 'node:test'
import {
  rankingPoints,
  getGameWinner,
  lineupPosition,
  mapFfttClub,
  mapFfttDivision,
  mapFfttPlayer,
  splitGameLabel,
} from './mappers.js'
import type { FfttGame, FfttLicense } from './models.js'

const game: FfttGame = {
  homePlayerLabel: 'MARTIN Alice',
  awayPlayerLabel: 'DURAND Bob',
}

test('mapFfttClub maps the external club identity fields', () => {
  assert.deepEqual(
    mapFfttClub({
      externalId: '123',
      number: '44123456',
      name: 'Mellinet TT',
    }),
    {
      ffttId: '123',
      name: 'Mellinet TT',
      numero: '44123456',
    }
  )
})

test('mapFfttPlayer maps a license to the local player model', () => {
  const player: FfttLicense = {
    externalId: '456',
    licenseNumber: '4412345678',
    firstName: 'Alice',
    lastName: 'Martin',
    clubNumber: '44123456',
    clubName: 'Mellinet TT',
    points: 1250,
    monthlyPoints: 1262.5,
    initialPoints: 1200,
  }

  assert.deepEqual(mapFfttPlayer(player, 'club-uuid'), {
    firstName: 'Alice',
    lastName: 'Martin',
    points: 1250,
    licenseNumber: '4412345678',
    clubId: 'club-uuid',
    ffttId: '456',
    monthlyPoints: 1262.5,
    initialPoints: 1200,
  })
})

test('mapFfttPlayer rejects a player without points', () => {
  assert.throws(
    () =>
      mapFfttPlayer(
        {
          externalId: '456',
          licenseNumber: '4412345678',
          firstName: 'Alice',
          lastName: 'Martin',
          clubNumber: '44123456',
          clubName: 'Mellinet TT',
        },
        'club-uuid'
      ),
    /No points found for FFTT player 4412345678/
  )
})

test('splitGameLabel keeps a single name untouched', () => {
  assert.deepEqual(splitGameLabel('MARTIN Alice'), ['MARTIN Alice'])
})

test('splitGameLabel splits the two players of a double', () => {
  assert.deepEqual(splitGameLabel('MARTIN Alice - BERNARD Chloé'), [
    'MARTIN Alice',
    'BERNARD Chloé',
  ])
  assert.deepEqual(splitGameLabel('MARTIN Alice/BERNARD Chloé'), [
    'MARTIN Alice',
    'BERNARD Chloé',
  ])
})

test('splitGameLabel splits a double joined by "et", as the FFTT publishes it', () => {
  assert.deepEqual(
    splitGameLabel('JEGOU-HILLAIREAU Charlie et MAROLLEAU Olivier'),
    ['JEGOU-HILLAIREAU Charlie', 'MAROLLEAU Olivier']
  )
  assert.deepEqual(splitGameLabel('FOCH Germain ET LE COZ Ronan'), [
    'FOCH Germain',
    'LE COZ Ronan',
  ])
})

test('splitGameLabel does not split on "et" inside a name', () => {
  assert.deepEqual(splitGameLabel('BETTANT Etienne'), ['BETTANT Etienne'])
})

test('splitGameLabel leaves a composed name alone', () => {
  assert.deepEqual(splitGameLabel('DUPONT Jean-Pierre'), ['DUPONT Jean-Pierre'])
})

test('getGameWinner reads the winner from the sets', () => {
  assert.equal(getGameWinner({ ...game, homeScore: 3, awayScore: 1 }), 'home')
  assert.equal(getGameWinner({ ...game, homeScore: 2, awayScore: 3 }), 'away')
})

test('getGameWinner stays unknown when the game was not played', () => {
  assert.equal(getGameWinner(game), undefined)
  assert.equal(
    getGameWinner({ ...game, homeScore: 0, awayScore: 0 }),
    undefined
  )
})

test('lineupPosition names the slots of each side', () => {
  assert.equal(lineupPosition('home', 0), 'A')
  assert.equal(lineupPosition('home', 3), 'D')
  assert.equal(lineupPosition('away', 0), 'W')
  assert.equal(lineupPosition('away', 3), 'Z')
  assert.equal(lineupPosition('home', 4), undefined)
})

test('mapFfttDivision carries the category of the championship', () => {
  const input = {
    ffttId: 'D1',
    seasonId: 'season-1',
    phase: 1 as const,
  }

  assert.equal(
    mapFfttDivision({ ...input, label: 'Départementale 1 Phase 1' }).category,
    'senior'
  )
  assert.equal(
    mapFfttDivision({
      ...input,
      label: 'Départementale 1 Phase 1',
      eventLabel: 'Championnat par Equipes Jeunes',
    }).category,
    'youth'
  )
  assert.equal(
    mapFfttDivision({ ...input, label: 'Vétérans D2' }).category,
    'veteran'
  )
  assert.equal(
    mapFfttDivision({
      ...input,
      label: 'Départementale 1 Phase 1',
      eventLabel: 'Championnat Loisir',
    }).category,
    'leisure'
  )
})

test('reads the points out of the ranking printed on a result sheet', () => {
  assert.equal(rankingPoints('M 1821pts'), 1821)
  assert.equal(rankingPoints('N°921- M 2071pts'), 2071)
  assert.equal(rankingPoints('F 512 pts'), 512)
  assert.equal(rankingPoints('M'), undefined)
  assert.equal(rankingPoints(undefined), undefined)
})

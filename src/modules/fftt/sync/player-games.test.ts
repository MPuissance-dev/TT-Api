import assert from 'node:assert/strict'
import test from 'node:test'
import { mergePlayerGames, parseOpponentPoints } from './player-games.js'
import { computeVirtualPoints } from '../../players/virtual-points.js'

test('parseOpponentPoints reads the points behind a national rank or a class', () => {
  assert.equal(parseOpponentPoints('1156'), 1156)
  assert.equal(parseOpponentPoints('N°12 - 2850'), 2850)
  assert.equal(parseOpponentPoints('9'), 900)
  assert.equal(parseOpponentPoints(undefined), undefined)
})

test('a SPID game missing from the validated ones is stored as pending', () => {
  const records = mergePlayerGames(
    [
      {
        licenseNumber: '4419882',
        result: 'D',
        date: '21/05/2026',
        opponentName: 'MARTINEAU Lilian',
        resultPoints: -0.375,
        eventCoefficient: 0.75,
        gameId: '1',
      },
      {
        licenseNumber: '4419882',
        result: 'V',
        date: '28/09/2026',
        opponentName: 'DURAND Bob',
        opponentLicenseNumber: '447000',
        resultPoints: 6,
        eventCoefficient: 1,
        gameId: '2',
      },
    ],
    [
      {
        date: '28/09/2026',
        opponentName: 'DURAND Bob',
        opponentRanking: '980',
        victory: 'V',
        isForfeit: false,
        eventLabel: 'Championnat',
        gameId: '2',
      },
      {
        date: '27/09/2026',
        opponentName: 'MOREAU Xavier',
        opponentLicenseNumber: '447476',
        opponentRanking: '1156',
        victory: 'V',
        isForfeit: false,
        eventCoefficient: 1,
        gameId: '3',
      },
      {
        date: '27/09/2026',
        opponentName: 'Absent Absent',
        victory: 'V',
        isForfeit: false,
      },
    ],
    '2026/2027'
  )

  assert.deepEqual(records, [
    {
      fftt_id: '3',
      played_on: '2026-09-27',
      opponent_name: 'MOREAU Xavier',
      opponent_license_number: '447476',
      opponent_points: 1156,
      won: true,
      forfeit: false,
      coefficient: 1,
      event_label: null,
      validated: false,
      points_result: null,
    },
    {
      fftt_id: null,
      played_on: '2026-09-27',
      opponent_name: 'Absent Absent',
      opponent_license_number: null,
      opponent_points: null,
      won: true,
      forfeit: true,
      coefficient: 1,
      event_label: null,
      validated: false,
      points_result: null,
    },
    {
      fftt_id: '2',
      played_on: '2026-09-28',
      opponent_name: 'DURAND Bob',
      opponent_license_number: '447000',
      opponent_points: 980,
      won: true,
      forfeit: false,
      coefficient: 1,
      event_label: 'Championnat',
      validated: true,
      points_result: 6,
    },
  ])
})

test('a federation-listed game without published points stays pending in virtual points', () => {
  const records = mergePlayerGames(
    [
      {
        licenseNumber: '4419882',
        result: 'V',
        date: '04/10/2026',
        opponentName: 'DURAND Bob',
      },
    ],
    [
      {
        date: '04/10/2026',
        opponentName: 'DURAND Bob',
        opponentRanking: '1700',
        victory: 'V',
        isForfeit: false,
      },
      {
        date: '18/10/2026',
        opponentName: 'MARTIN Alice',
        opponentRanking: '1300',
        victory: 'D',
        isForfeit: false,
      },
    ],
    '2026/2027'
  )

  assert.equal(records[0]?.validated, false)
  assert.equal(records[0]?.points_result, null)

  const result = computeVirtualPoints(
    1395,
    records.map((record) => ({
      playedOn: record.played_on,
      opponentPoints: record.opponent_points ?? null,
      won: record.won,
      forfeit: record.forfeit ?? false,
      coefficient: record.coefficient ?? 1,
      validated: record.validated,
      pointsResult: record.points_result ?? null,
    }))
  )

  assert.deepEqual(result, {
    virtualPoints: 1409,
    pendingPoints: 14,
    seasonPoints: 14,
    pendingGames: 2,
    playedGames: 2,
  })
})

test('a zero-point result in the current month is not yet officialized', () => {
  const records = mergePlayerGames(
    [
      {
        licenseNumber: '4419882',
        result: 'V',
        date: '04/10/2026',
        opponentName: 'DURAND Bob',
        resultPoints: 0,
      },
    ],
    [],
    '2026/2027',
    new Date('2026-10-19T12:00:00.000Z')
  )

  assert.equal(records[0]?.validated, false)
  assert.equal(records[0]?.points_result, null)
})

test('an explicitly published historical zero-point result stays validated', () => {
  const records = mergePlayerGames(
    [
      {
        licenseNumber: '4419882',
        result: 'V',
        date: '27/09/2026',
        opponentName: 'DURAND Bob',
        resultPoints: 0,
      },
    ],
    [],
    '2026/2027',
    new Date('2026-10-19T12:00:00.000Z')
  )

  assert.equal(records[0]?.validated, true)
  assert.equal(records[0]?.points_result, 0)
})

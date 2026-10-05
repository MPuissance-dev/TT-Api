import assert from 'node:assert/strict'
import test from 'node:test'
import { mergePlayerGames, parseOpponentPoints } from './player-games.js'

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

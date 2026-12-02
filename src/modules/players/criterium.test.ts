import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildCriteriumTours,
  compareCriteriumDivisions,
  criteriumDivisionName,
  coefficientOf,
  fallbackCoefficientOf,
  groupTours,
  isCriteriumFederal,
  isTeamChampionship,
  type CriteriumGameRow,
} from './criterium.js'

test('the Critérium fédéral is recognised whatever its prefix and accents', () => {
  assert.equal(isCriteriumFederal('FED_Critérium Fédéral'), true)
  assert.equal(isCriteriumFederal('CRITERIUM FEDERAL'), true)
  assert.equal(isCriteriumFederal('FED_Championnat par Equipes Jeunes'), false)
  assert.equal(isCriteriumFederal(null), false)
  assert.equal(fallbackCoefficientOf('FED_Critérium Fédéral'), 1.5)
  assert.equal(fallbackCoefficientOf('TOP DEPARTEMENTAL 44'), 1)
})

test('dates a week apart at most belong to the same tour', () => {
  assert.deepEqual(
    groupTours(['2026-11-15', '2026-10-10', '2026-10-11', '2026-10-18']),
    [
      { start: '2026-10-10', end: '2026-10-18' },
      { start: '2026-11-15', end: '2026-11-15' },
    ]
  )
})

const game = (overrides: Partial<CriteriumGameRow>): CriteriumGameRow => ({
  playerId: 'alice',
  firstName: 'Alice',
  lastName: 'Dupont',
  points: 500,
  monthlyPoints: 500,
  playedOn: '2026-10-10',
  opponentName: 'ADVERSAIRE',
  opponentPoints: 500,
  won: true,
  forfeit: false,
  coefficient: 1.5,
  validated: false,
  pointsResult: null,
  ...overrides,
})

test('the tours rank their players and pad the season to four tours', () => {
  const tours = buildCriteriumTours([
    game({ validated: true, pointsResult: 9 }),
    // A normal loss between equals, weighted by 1.5.
    game({ playedOn: '2026-10-11', won: false }),
    game({ playerId: 'bob', firstName: 'Bob', lastName: 'Martin' }),
    game({ playedOn: '2026-11-15', forfeit: true }),
  ])

  assert.deepEqual(
    tours.map(({ number, start, end }) => ({ number, start, end })),
    [
      { number: 1, start: '2026-10-10', end: '2026-10-11' },
      { number: 2, start: '2026-11-15', end: '2026-11-15' },
      { number: 3, start: null, end: null },
      { number: 4, start: null, end: null },
    ]
  )
  const [first, second] = tours as [
    (typeof tours)[number],
    (typeof tours)[number],
  ]
  assert.deepEqual(
    first.players.map(({ player, won, lost, pointsDelta, pendingGames }) => ({
      name: player.fullName,
      won,
      lost,
      pointsDelta,
      pendingGames,
    })),
    [
      {
        name: 'Alice Dupont',
        won: 1,
        lost: 1,
        pointsDelta: 1.5,
        pendingGames: 1,
      },
      { name: 'Bob Martin', won: 1, lost: 0, pointsDelta: 9, pendingGames: 1 },
    ]
  )
  assert.deepEqual(second.players[0]?.games[0]?.pointsDelta, null)
  assert.equal(second.players[0]?.won, 0)
})

test('the échelons read like the federation names them, from the highest', () => {
  assert.equal(criteriumDivisionName('D44_D2  CADETS (M)'), 'D2 Cadets')
  assert.equal(
    criteriumDivisionName('L12_R1 JUNIORS Garcons - 19 ANS (M)'),
    'R1 Juniors Garcons - 19 Ans'
  )
  assert.equal(
    criteriumDivisionName('FED_N1_Seniors Messieurs B (M)'),
    'N1 Seniors Messieurs B'
  )
  assert.deepEqual(
    [
      null,
      'D2 Cadets',
      'PR Cadets',
      'N2 Cadets',
      'D1 Cadets',
      'R1 Cadets',
    ].sort(compareCriteriumDivisions),
    ['N2 Cadets', 'R1 Cadets', 'PR Cadets', 'D1 Cadets', 'D2 Cadets', null]
  )
})

test('the players of a tour are sorted by échelon then by place', () => {
  const [first] = buildCriteriumTours(
    [
      game({}),
      game({ playerId: 'bob', firstName: 'Bob', lastName: 'Martin' }),
      game({ playerId: 'chloe', firstName: 'Chloé', lastName: 'Petit' }),
      game({ playerId: 'denis', firstName: 'Denis', lastName: 'Roux' }),
    ],
    [
      {
        playerId: 'alice',
        tour: 1,
        playedOn: '2026-10-11',
        divisionLabel: 'D44_D1 SENIORS MESSIEURS (M)',
        rank: 7,
      },
      {
        playerId: 'bob',
        tour: 1,
        playedOn: null,
        divisionLabel: 'D44_D1 SENIORS MESSIEURS (M)',
        rank: 3,
      },
      {
        playerId: 'chloe',
        tour: 1,
        playedOn: '2026-10-11',
        divisionLabel: 'L12_R1 SENIORS Dames (F)',
        rank: 12,
      },
      // The result of another tour.
      {
        playerId: 'denis',
        tour: 2,
        playedOn: '2026-11-15',
        divisionLabel: 'D44_D1 SENIORS MESSIEURS (M)',
        rank: 1,
      },
    ]
  )

  assert.deepEqual(
    first?.players.map(({ player, division, rank }) => ({
      name: player.fullName,
      division,
      rank,
    })),
    [
      { name: 'Chloé Petit', division: 'R1 Seniors Dames', rank: 12 },
      { name: 'Bob Martin', division: 'D1 Seniors Messieurs', rank: 3 },
      { name: 'Alice Dupont', division: 'D1 Seniors Messieurs', rank: 7 },
      { name: 'Denis Roux', division: null, rank: null },
    ]
  )
})

test('a veterans championship is worth 0.75 whatever SPID says', () => {
  assert.equal(coefficientOf('FED_Championnat de France Vétérans', 1), 0.75)
  assert.equal(coefficientOf('D44-CHAMPIONNAT VETERANS'), 0.75)
  assert.equal(
    coefficientOf('FED_Championnat de France par Equipes Masculin', 1),
    1
  )
  assert.equal(coefficientOf('FED_Championnat par Equipes Jeunes', 0.5), 0.5)
  assert.equal(coefficientOf('FED_Critérium Fédéral'), 1.5)
})

test('an individual championship is not a team championship', () => {
  for (const label of [
    'FED_Championnat de France par Equipes Masculin',
    'FED_Championnat par Equipes Jeunes',
    'FED_Championnat par Equipes Corporatif',
    'D44-CHAMPIONNAT VETERANS',
    'Championnat Loisir',
  ]) {
    assert.equal(isTeamChampionship(label), true, label)
  }
  for (const label of [
    'FED_Championnat de France Vétérans',
    'D44-Championnats individuels',
    'FED_Critérium Fédéral',
    'TOP DEPARTEMENTAL 44',
    null,
  ]) {
    assert.equal(isTeamChampionship(label), false, String(label))
  }
})

import assert from 'node:assert/strict'
import test from 'node:test'
import type { PosterEncounter } from './view-model.js'
import { generateEncountersCaption } from './encounters-caption.js'

const encounter = (
  overrides: Partial<PosterEncounter> = {}
): PosterEncounter => ({
  division: 'Départementale 1',
  pool: 'Poule A',
  season: '2025/2026',
  phase: 1,
  championshipDayNumber: 3,
  playedAt: '2025-10-18T18:00:00.000Z',
  status: 'PLAYED',
  homeScore: 12,
  awayScore: 10,
  homeTeam: {
    name: 'Mellinet 1',
    clubName: 'Mellinet TT',
    clubNumber: 'club-1',
    lineup: [],
  },
  awayTeam: {
    name: 'Rezé 2',
    clubName: 'TT Rezé',
    clubNumber: 'club-2',
    lineup: [],
  },
  ...overrides,
})

test('caption celebrates club wins and calls out a close finish', () => {
  const caption = generateEncountersCaption([encounter()], 'club-1')

  assert.match(caption, /journée 3/)
  assert.match(caption, /Bilan : 1 victoire\./)
  assert.match(caption, /Mellinet 1 s'impose 12–10 face à Rezé 2/)
  assert.match(caption, /victoire au finish/)
  assert.match(caption, /🔥|✅/)
})

test('caption presents away results from the club point of view', () => {
  const caption = generateEncountersCaption(
    [
      encounter({
        homeScore: 14,
        awayScore: 6,
      }),
    ],
    'club-2'
  )

  assert.match(caption, /Rezé 2 s'incline 6–14 contre Mellinet 1/)
  assert.match(caption, /la prochaine sera la bonne/)
})

test('caption handles mixed outcomes, draws, and unplayed club matches', () => {
  const caption = generateEncountersCaption(
    [
      encounter(),
      encounter({
        homeTeam: {
          name: 'Mellinet 2',
          clubName: 'Mellinet TT',
          clubNumber: 'club-1',
          lineup: [],
        },
        homeScore: 10,
        awayScore: 10,
      }),
      encounter({
        homeTeam: {
          name: 'Mellinet 3',
          clubName: 'Mellinet TT',
          clubNumber: 'club-1',
          lineup: [],
        },
        status: 'SCHEDULED',
        homeScore: null,
        awayScore: null,
      }),
    ],
    'club-1'
  )

  assert.match(caption, /1 victoire, 1 match nul/)
  assert.match(caption, /partage les points/)
  assert.match(caption, /1 résultat encore attendu/)
})

test('caption explains when no club game or no result is available', () => {
  assert.match(
    generateEncountersCaption([encounter()], 'not-this-club'),
    /Pas de rencontre du club/
  )
  assert.match(
    generateEncountersCaption(
      [
        encounter({
          status: 'REPORTED',
          homeScore: null,
          awayScore: null,
        }),
      ],
      'club-1'
    ),
    /n'ont pas encore livré leurs résultats/
  )
})

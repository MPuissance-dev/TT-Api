import assert from 'node:assert/strict'
import test from 'node:test'
import { imageFormats } from '../formats.js'
import { fallbackFontStack } from '../fonts.js'
import {
  toPosterMonthlyProgression,
  type PosterProgression,
} from '../view-model.js'
import { renderMonthlyProgressionPoster } from './monthly-progression-poster.js'

const noFonts = { css: '', fontFamily: fallbackFontStack }

const progression = (
  overrides: Partial<PosterProgression> = {}
): PosterProgression => ({
  rank: 1,
  playerName: 'Pacome ROUGÉ',
  monthlyPoints: 678,
  virtualPoints: 731.5,
  progression: 53.5,
  pendingGames: 6,
  ...overrides,
})

const render = (progressions: PosterProgression[]) =>
  renderMonthlyProgressionPoster({
    monthlyProgression: { season: '2026/2027', progressions },
    format: imageFormats['instagram-portrait'],
    fonts: noFonts,
    logo: null,
  })

test('a progression shows the monthly and virtual points and the gain', () => {
  const html = render([progression()])

  assert.ok(html.includes('Pacome ROUGÉ'))
  assert.ok(html.includes('678'))
  assert.ok(html.includes('731,5 pts'))
  assert.ok(html.includes('+53,5'))
  assert.ok(html.includes('6 parties'))
})

test('the title and subtitle default to the monthly progression', () => {
  const html = render([progression()])

  assert.ok(html.includes('Top progressions du mois'))
  assert.ok(
    html.includes('Depuis le dernier classement mensuel · Saison 2026/2027')
  )
  assert.ok(!html.includes('class="watermark"'))
})

test('only the best progression gets the highlighted card', () => {
  const html = render([progression(), progression({ rank: 2 })])

  assert.equal(html.match(/class="progress first"/g)?.length, 1)
})

test('an empty month says so', () => {
  assert.ok(render([]).includes('Aucune progression'))
})

test('the poster keeps the players who won points, best first', () => {
  const entry = (name: string, pendingPoints: number, rank: number) => ({
    rank,
    player: { fullName: name },
    licenseNumber: null,
    monthlyPoints: 1000,
    virtualPoints: 1000 + pendingPoints,
    pendingPoints,
    seasonPoints: pendingPoints,
    playedGames: 1,
    pendingGames: 1,
  })

  const poster = toPosterMonthlyProgression(
    {
      clubNumber: '1',
      clubName: 'Club',
      season: '2026/2027',
      syncedAt: null,
      players: [
        entry('A', 20, 1),
        entry('B', 10, 2),
        entry('C', 5, 3),
        entry('D', 0, 4),
        entry('E', -3, 5),
      ],
    },
    2
  )

  assert.deepEqual(
    poster.progressions.map(({ rank, playerName }) => [rank, playerName]),
    [
      [1, 'A'],
      [2, 'B'],
    ]
  )
  assert.equal(
    toPosterMonthlyProgression(
      {
        clubNumber: '1',
        clubName: 'Club',
        season: '2026/2027',
        syncedAt: null,
        players: [entry('D', 0, 1), entry('E', -3, 2)],
      },
      5
    ).progressions.length,
    0
  )
})

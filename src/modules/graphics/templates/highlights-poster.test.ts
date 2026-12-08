import assert from 'node:assert/strict'
import test from 'node:test'
import type { components } from '../../../types/api.js'
import { imageFormats } from '../formats.js'
import { fallbackFontStack } from '../fonts.js'
import {
  toPosterHighlights,
  type HighlightsPosterTheme,
} from '../view-model.js'
import { renderHighlightsPoster } from './highlights-poster.js'

type ClubHighlights = components['schemas']['ClubHighlights']
type HighlightGame = ClubHighlights['perfs'][number]
type RankingEntry = ClubHighlights['progressions'][number]

const noFonts = { css: '', fontFamily: fallbackFontStack }

const player = (fullName: string) => ({ id: fullName, fullName, points: 700 })

const game = (
  name: string,
  overrides: Partial<HighlightGame> = {}
): HighlightGame => ({
  player: player(name),
  playedOn: '2026-10-12',
  event: null,
  opponentName: 'Ada LOVELACE',
  opponentPoints: 912.5,
  playerPoints: 700,
  pointsDifference: 212.5,
  pointsDelta: 12,
  validated: true,
  ...overrides,
})

const rankingEntry = (name: string, seasonPoints: number): RankingEntry => ({
  rank: 1,
  player: player(name),
  licenseNumber: '4412345',
  initialPoints: 700,
  monthlyPoints: 700,
  virtualPoints: 700 + seasonPoints,
  pendingPoints: 0,
  seasonPoints,
  playedGames: 10,
  pendingGames: 0,
})

const highlights = (
  overrides: Partial<ClubHighlights> = {}
): ClubHighlights => ({
  clubNumber: '04440046',
  clubName: 'Mellinet',
  season: '2026/2027',
  syncedAt: null,
  perfs: [game('Pacome ROUGÉ'), game('Léa <B>'), game('C'), game('D')],
  contres: [game('Bob MARTIN', { opponentName: 'Zoé', opponentPoints: 500 })],
  winStreaks: [
    {
      player: player('Pacome ROUGÉ'),
      length: 7,
      from: '2026-09-20',
      to: '2026-11-08',
      ongoing: true,
    },
  ],
  lossStreaks: [
    {
      player: player('Bob MARTIN'),
      length: 1,
      from: '2026-10-04',
      to: '2026-10-04',
      ongoing: false,
    },
  ],
  progressions: [rankingEntry('Pacome ROUGÉ', 85.5)],
  regressions: [rankingEntry('Bob MARTIN', -42)],
  mostPerfs: [{ player: player('Pacome ROUGÉ'), count: 4, games: 18 }],
  mostContres: [],
  ...overrides,
})

const render = (theme: HighlightsPosterTheme, data = highlights()) =>
  renderHighlightsPoster({
    highlights: toPosterHighlights(data, theme, 3),
    format: imageFormats['instagram-portrait'],
    fonts: noFonts,
    logo: null,
  })

test('the games poster opposes the biggest perfs to the biggest contres', () => {
  const html = render('games')

  assert.ok(html.includes('Perfs &amp; contres'))
  assert.ok(html.includes('Tops &amp; flops du club'))
  assert.ok(html.includes('Depuis le début de la saison · Saison 2026/2027'))
  assert.ok(html.includes('Bat Ada LOVELACE (912,5 pts) · 12/10'))
  assert.ok(html.includes('Battu par Zoé (500 pts) · 12/10'))
  assert.ok(html.includes('212,5'))
  assert.ok(!html.includes('class="watermark"'))
})

test('a poster keeps three entries per section and escapes names', () => {
  const html = render('games')

  assert.equal(html.match(/class="highlight"/g)?.length, 4)
  assert.ok(html.includes('Léa &lt;B&gt;'))
  assert.ok(!html.includes('>D<'))
})

test('the streaks poster tells the dates and the ongoing streaks', () => {
  const html = render('streaks')

  assert.ok(html.includes('Séries de la saison'))
  assert.ok(html.includes('Du 20/09 au 08/11 · en cours'))
  assert.ok(html.includes('victoires'))
  assert.ok(html.includes('Le 04/10'))
  assert.ok(html.includes('>défaite<'))
})

test('the progressions poster signs the season points', () => {
  const html = render('progressions')

  assert.ok(html.includes('+85,5'))
  assert.ok(html.includes('−42'))
  assert.ok(html.includes('700 → 785,5 pts'))
})

test('an empty section says so', () => {
  const html = render('counts')

  assert.ok(html.includes('Sur 18 parties'))
  assert.ok(html.includes('Aucune contre pour l’instant'))
})

test('the title and subtitle can be overridden', () => {
  const html = renderHighlightsPoster({
    highlights: toPosterHighlights(highlights(), 'games', 3),
    format: imageFormats['facebook-link'],
    title: 'Mon titre',
    subtitle: 'Mon sous-titre',
    highlightedClubName: 'TT Mellinet',
    fonts: noFonts,
    logo: null,
  })

  assert.ok(html.includes('Mon titre'))
  assert.ok(html.includes('Mon sous-titre'))
  assert.ok(html.includes('TT Mellinet'))
  assert.ok(html.includes('columns-2'))
})

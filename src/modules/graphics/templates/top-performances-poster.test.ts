import assert from 'node:assert/strict'
import test from 'node:test'
import { imageFormats } from '../formats.js'
import { fallbackFontStack } from '../fonts.js'
import type { PosterPerformance, PosterTopPerformances } from '../view-model.js'
import { renderTopPerformancesPoster } from './top-performances-poster.js'

const noFonts = { css: '', fontFamily: fallbackFontStack }

const posterPerformance = (
  overrides: Partial<PosterPerformance> = {}
): PosterPerformance => ({
  rank: 1,
  playerName: 'Jean Dupont',
  playerPoints: 1150,
  opponentName: 'Paul Martin',
  opponentPoints: 1462,
  teamName: 'Mellinet 3',
  opponentTeamName: 'Rezé 2',
  division: 'Départementale 1',
  pool: 'Poule A',
  pointsDifference: 312,
  pointsWon: 22,
  setsFor: 3,
  setsAgainst: 1,
  ...overrides,
})

const render = (
  performances: PosterPerformance[],
  overrides: Partial<PosterTopPerformances> = {}
) =>
  renderTopPerformancesPoster({
    topPerformances: {
      season: '2025/2026',
      phase: 1,
      dayNumber: 4,
      performances,
      ...overrides,
    },
    format: imageFormats['instagram-portrait'],
    fonts: noFonts,
    logo: null,
  })

test('a perf shows both players, their points and the gap', () => {
  const html = render([posterPerformance()])

  assert.ok(html.includes('Jean Dupont'))
  assert.ok(html.includes('1150 pts'))
  assert.ok(html.includes('Paul Martin'))
  assert.ok(html.includes('1462 pts'))
  assert.ok(html.includes('+312'))
  assert.ok(html.includes('Victoire 3-1'))
  assert.ok(html.includes('Mellinet 3 · Départementale 1 · Poule A'))
})

test('the title and subtitle default to the championship day', () => {
  const html = render([posterPerformance()])

  assert.ok(html.includes('Top perfs'))
  assert.ok(html.includes('Journée 4 · Saison 2025/2026 · Phase 1'))
  assert.ok(html.includes('>J4</div>'))
})

test('only the biggest perf gets the highlighted card', () => {
  const html = render([
    posterPerformance(),
    posterPerformance({ rank: 2, pointsDifference: 200 }),
    posterPerformance({ rank: 3, pointsDifference: 100 }),
  ])

  assert.equal(html.match(/<article class="perf first"/g)?.length, 1)
  assert.equal(html.match(/<article class="perf/g)?.length, 3)
})

test('a day without perf renders a placeholder', () => {
  assert.ok(render([]).includes('Aucune perf sur cette journée'))
})

test('player names cannot inject html', () => {
  const html = render([posterPerformance({ playerName: '<b>x</b>' })])

  assert.ok(!html.includes('<b>x</b>'))
  assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;'))
})

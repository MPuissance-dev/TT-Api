import assert from 'node:assert/strict'
import test from 'node:test'
import type { ChampionshipDayInsights } from '../../encounters/day-insights.js'
import { imageFormats } from '../formats.js'
import { fallbackFontStack } from '../fonts.js'
import { renderDayInsightsPoster } from './day-insights-poster.js'

const insights = (
  overrides: Partial<ChampionshipDayInsights> = {}
): ChampionshipDayInsights => ({
  winRates: [
    {
      playerName: 'Chloé Bernard',
      matchesPlayed: 4,
      matchesWon: 4,
      percentage: 100,
    },
  ],
  pointsGains: [
    {
      playerName: 'Alice Dupont',
      pointsWon: 22.5,
      matchesPlayed: 2,
      matchesWon: 2,
    },
  ],
  ...overrides,
})

const render = (data: ChampionshipDayInsights = insights()) =>
  renderDayInsightsPoster({
    dayNumber: 4,
    season: '2026/2027',
    phase: 1,
    insights: data,
    format: imageFormats['instagram-portrait'],
    fonts: { css: '', fontFamily: fallbackFontStack },
    logo: null,
    highlightedClubName: 'Mellinet TT',
  })

test('shows season win rates and the biggest points gains of the day', () => {
  const html = render()

  assert.ok(html.includes('Les insolites de la journée'))
  assert.ok(html.includes('Journée 4 · Saison 2026/2027 · Phase 1'))
  assert.ok(html.includes('Depuis le début de saison'))
  assert.ok(html.includes('4/4'))
  assert.ok(html.includes('100 %'))
  assert.ok(html.includes('Plus gros gains de points'))
  assert.ok(html.includes('Alice Dupont'))
  assert.ok(html.includes('+22,5 pts'))
  assert.ok(!html.includes('belle'))
  assert.ok(html.includes('Mellinet TT'))
})

test('sizes points gain bars relative to the biggest gain', () => {
  const html = render(
    insights({
      pointsGains: [
        { playerName: 'A', pointsWon: 20, matchesPlayed: 3, matchesWon: 3 },
        { playerName: 'B', pointsWon: 10, matchesPlayed: 3, matchesWon: 2 },
      ],
    })
  )

  assert.ok(html.includes('class="rate gain" style="--pct: 100.0%"'))
  assert.ok(html.includes('class="rate gain" style="--pct: 50.0%"'))
})

test('renders explicit empty states when a day has no standout results', () => {
  const html = render({ winRates: [], pointsGains: [] })

  assert.ok(html.includes('Pas encore assez de matchs joués'))
  assert.ok(html.includes('Aucun point gagné sur la journée'))
})

test('escapes names included in statistic cards', () => {
  const html = render(
    insights({
      winRates: [
        {
          playerName: '<b>Alice</b>',
          matchesPlayed: 3,
          matchesWon: 3,
          percentage: 100,
        },
      ],
    })
  )

  assert.ok(!html.includes('<b>Alice</b>'))
  assert.ok(html.includes('&lt;b&gt;Alice&lt;/b&gt;'))
})

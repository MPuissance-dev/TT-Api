import assert from 'node:assert/strict'
import test from 'node:test'
import type { ClubTeamStanding } from '../../teams/standings.js'
import { imageFormats } from '../formats.js'
import { fallbackFontStack } from '../fonts.js'
import { renderTeamStandingsPoster } from './team-standings-poster.js'

const standing = (
  overrides: Partial<ClubTeamStanding> = {}
): ClubTeamStanding => ({
  teamName: 'Mellinet TT 1',
  divisionName: 'Régionale 2',
  poolName: 'Poule A',
  rank: 2,
  teamCount: 8,
  points: 14,
  played: 5,
  wins: 4,
  draws: 1,
  losses: 0,
  neighbours: [
    {
      rank: 1,
      teamName: 'TT Rezé 1',
      points: 15,
      isClubTeam: false,
      isCurrent: false,
    },
    {
      rank: 2,
      teamName: 'Mellinet TT 1',
      points: 14,
      isClubTeam: true,
      isCurrent: true,
    },
    {
      rank: 3,
      teamName: 'TT Nantes 2',
      points: 12,
      isClubTeam: false,
      isCurrent: false,
    },
  ],
  ...overrides,
})

const render = (
  standings: ClubTeamStanding[],
  latestDayNumber: number | null = 5
) =>
  renderTeamStandingsPoster({
    standings,
    season: '2026/2027',
    phase: 1,
    latestDayNumber,
    format: imageFormats['instagram-portrait'],
    fonts: { css: '', fontFamily: fallbackFontStack },
    logo: null,
    highlightedClubName: 'Mellinet TT',
  })

test('shows the rank, the record and the teams around each team', () => {
  const html = render([standing()])

  assert.ok(html.includes('Classements des équipes'))
  assert.ok(html.includes('Après la journée 5 · Saison 2026/2027 · Phase 1'))
  assert.ok(html.includes('>J5<'))
  assert.ok(html.includes('2<sup>e</sup>'))
  assert.ok(html.includes('/8'))
  assert.ok(html.includes('Régionale 2 · Poule A'))
  assert.ok(html.includes('14 pts'))
  assert.ok(html.includes('4 V · 1 N · 0 D'))
  assert.ok(html.includes('TT Rezé 1'))
  assert.ok(html.includes('TT Nantes 2'))
  assert.ok(html.includes('class="mini-row current club"'))
})

test('celebrates a leading team', () => {
  const html = render([standing({ rank: 1 })])

  assert.ok(html.includes('class="standing leader"'))
  assert.ok(html.includes('1<sup>er</sup>'))
})

test('omits the day when no encounter has been played yet', () => {
  const html = render([standing()], null)

  assert.ok(html.includes('Saison 2026/2027 · Phase 1'))
  assert.ok(!html.includes('Après la journée'))
  assert.ok(!html.includes('class="watermark"'))
})

test('renders an explicit empty state', () => {
  assert.ok(render([]).includes('Aucun classement disponible'))
})

test('escapes team names', () => {
  const html = render([standing({ teamName: '<b>Club</b>' })])

  assert.ok(!html.includes('<b>Club</b>'))
  assert.ok(html.includes('&lt;b&gt;Club&lt;/b&gt;'))
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright'
import { imageFormatNames, imageFormats } from './formats.js'
import { renderEncountersPoster } from './templates/encounters-poster.js'
import { renderDayInsightsPoster } from './templates/day-insights-poster.js'
import { renderProgressionPoster } from './templates/monthly-progression-poster.js'
import { renderTopPerformancesPoster } from './templates/top-performances-poster.js'
import { renderTeamStandingsPoster } from './templates/team-standings-poster.js'
import { renderHighlightsPoster } from './templates/highlights-poster.js'
import type { ChampionshipDayInsights } from '../encounters/day-insights.js'
import type { ClubTeamStanding } from '../teams/standings.js'
import type { PosterEncounter, PosterPerformance } from './view-model.js'

/**
 * Deliberately unreasonable data: the layout clamps every text line so a card
 * keeps a constant height, and the capacity of a format must hold even then.
 */
const overflowingEncounter = (index: number): PosterEncounter => ({
  division: 'Championnat Départemental Première Division',
  pool: 'Poule A',
  season: '2025/2026',
  phase: 2,
  championshipDayNumber: 1,
  playedAt: '2026-01-10T18:00:00.000Z',
  status: 'PLAYED',
  homeScore: 14,
  awayScore: 6,
  homeTeam: {
    name: `Association Sportive et Culturelle de Saint-Herblain ${String(index)}`,
    clubName: 'Association Sportive et Culturelle de Saint-Herblain',
    clubNumber: '12440004',
    lineup: Array.from({ length: 8 }, (_, player) => ({
      fullName: `Jean-Baptiste de La Rochefoucauld ${String(player)}`,
      points: 1287,
    })),
  },
  awayTeam: {
    name: `Union Sportive Municipale de Rezé ${String(index)}`,
    clubName: 'Union Sportive Municipale de Rezé',
    clubNumber: '12440099',
    lineup: Array.from({ length: 8 }, (_, player) => ({
      fullName: `Marie-Charlotte Vandenbergh ${String(player)}`,
      points: 998,
    })),
  },
})

/**
 * Height the cards really span, versus the room they are given. Measured from
 * their boxes so that it holds for any number of columns.
 */
const measureCardStack = ({
  container: containerSelector,
  card: cardSelector,
}: {
  container: string
  card: string
}) => {
  const container = document.querySelector(containerSelector)
  if (container === null) {
    return { needed: 0, available: 0, clipped: 0 }
  }

  const bounds = container.getBoundingClientRect()
  const cards = [...container.querySelectorAll(cardSelector)].map((card) =>
    card.getBoundingClientRect()
  )
  const top = Math.min(...cards.map((card) => card.top))
  const bottom = Math.max(...cards.map((card) => card.bottom))
  const clipped = cards.filter(
    (card) =>
      card.top < bounds.top ||
      card.bottom > bounds.bottom ||
      card.left < bounds.left ||
      card.right > bounds.right
  ).length

  return {
    needed: Math.round(bottom - top),
    available: container.clientHeight,
    clipped,
  }
}

test('no format overflows when filled to capacity with oversized data', async () => {
  const browser = await chromium.launch()

  try {
    for (const name of imageFormatNames) {
      const format = imageFormats[name]
      const html = renderEncountersPoster({
        encounters: Array.from({ length: format.maxEncounters }, (_, index) =>
          overflowingEncounter(index + 1)
        ),
        format,
        highlightedClubName:
          'Association Sportive et Culturelle de Saint-Herblain',
        highlightedClubNumber: '12440004',
      })

      const context = await browser.newContext({
        viewport: { width: format.width, height: format.height },
        locale: 'fr-FR',
        timezoneId: 'Europe/Paris',
      })

      try {
        const page = await context.newPage()
        await page.setContent(html, { waitUntil: 'load' })
        await page.evaluate(() => document.fonts.ready)

        const { needed, available, clipped } = await page.evaluate(
          measureCardStack,
          {
            container: '.cards',
            card: '.card',
          }
        )

        assert.ok(
          needed <= available,
          `${name} needs ${String(needed)}px for ${String(format.maxEncounters)} encounters but only has ${String(available)}px`
        )
        assert.equal(clipped, 0, `${name} clips ${String(clipped)} cards`)
      } finally {
        await context.close()
      }
    }
  } finally {
    await browser.close()
  }
})

const overflowingPerformance = (rank: number): PosterPerformance => ({
  rank,
  playerName: `Jean-Baptiste de La Rochefoucauld-Vandenbergh ${String(rank)}`,
  playerPoints: 1287,
  opponentName: 'Marie-Charlotte de Saint-Exupéry-Vandenbergh',
  opponentPoints: 2999,
  teamName: 'Association Sportive et Culturelle de Saint-Herblain 12',
  opponentTeamName: 'Union Sportive Municipale de Rezé 4',
  division: 'Championnat Départemental Première Division',
  pool: 'Poule A',
  pointsDifference: 1712,
  pointsWon: 40,
  setsFor: 3,
  setsAgainst: 2,
})

test('no format overflows with the top perfs of a day', async () => {
  const browser = await chromium.launch()

  try {
    for (const name of imageFormatNames) {
      const format = imageFormats[name]
      const html = renderTopPerformancesPoster({
        topPerformances: {
          season: '2025/2026',
          phase: 2,
          dayNumber: 10,
          performances: [1, 2, 3].map(overflowingPerformance),
        },
        format,
        highlightedClubName:
          'Association Sportive et Culturelle de Saint-Herblain',
      })

      const context = await browser.newContext({
        viewport: { width: format.width, height: format.height },
        locale: 'fr-FR',
        timezoneId: 'Europe/Paris',
      })

      try {
        const page = await context.newPage()
        await page.setContent(html, { waitUntil: 'load' })
        await page.evaluate(() => document.fonts.ready)

        const { needed, available, clipped } = await page.evaluate(
          measureCardStack,
          { container: '.perfs', card: '.perf' }
        )

        assert.ok(
          needed <= available,
          `${name} needs ${String(needed)}px for 3 perfs but only has ${String(available)}px`
        )
        assert.equal(clipped, 0, `${name} clips ${String(clipped)} perfs`)
      } finally {
        await context.close()
      }
    }
  } finally {
    await browser.close()
  }
})

test('no format overflows with the top 5 progressions of the month', async () => {
  const browser = await chromium.launch()

  try {
    for (const name of imageFormatNames) {
      const format = imageFormats[name]
      const html = renderProgressionPoster({
        progressionRanking: {
          season: '2026/2027',
          progressions: [1, 2, 3, 4, 5].map((rank) => ({
            rank,
            playerName: `Jean-Baptiste de La Rochefoucauld-Vandenbergh ${String(rank)}`,
            referencePoints: 2987.25,
            currentPoints: 3127.75,
            progression: 140.5,
          })),
        },
        format,
        highlightedClubName:
          'Association Sportive et Culturelle de Saint-Herblain',
      })

      const context = await browser.newContext({
        viewport: { width: format.width, height: format.height },
        locale: 'fr-FR',
        timezoneId: 'Europe/Paris',
      })

      try {
        const page = await context.newPage()
        await page.setContent(html, { waitUntil: 'load' })
        await page.evaluate(() => document.fonts.ready)

        const { needed, available, clipped } = await page.evaluate(
          measureCardStack,
          { container: '.progressions', card: '.progress' }
        )

        assert.ok(
          needed <= available,
          `${name} needs ${String(needed)}px for 5 progressions but only has ${String(available)}px`
        )
        assert.equal(clipped, 0, `${name} clips ${String(clipped)} cards`)
      } finally {
        await context.close()
      }
    }
  } finally {
    await browser.close()
  }
})

test('no format overflows with day insights', async () => {
  const browser = await chromium.launch()
  const longName = 'Jean-Baptiste de La Rochefoucauld-Vandenbergh'
  const insights: ChampionshipDayInsights = {
    winRates: Array.from({ length: 10 }, (_, rank) => ({
      playerName: `${longName} ${String(rank)}`,
      matchesPlayed: 120,
      matchesWon: 110,
      percentage: 91.7,
    })),
    pointsGains: Array.from({ length: 10 }, (_, rank) => ({
      playerName: `${longName} ${String(rank)}`,
      pointsWon: 123.5,
      matchesPlayed: 4,
      matchesWon: 4,
    })),
  }

  try {
    for (const name of imageFormatNames) {
      const format = imageFormats[name]
      const html = renderDayInsightsPoster({
        dayNumber: 10,
        season: '2026/2027',
        phase: 2,
        insights,
        format,
        highlightedClubName:
          'Association Sportive et Culturelle de Saint-Herblain',
      })
      const context = await browser.newContext({
        viewport: { width: format.width, height: format.height },
        locale: 'fr-FR',
        timezoneId: 'Europe/Paris',
      })

      try {
        const page = await context.newPage()
        await page.setContent(html, { waitUntil: 'load' })
        await page.evaluate(() => document.fonts.ready)
        const overflows = await page.evaluate(() => {
          const main = document.querySelector('.insights')
          const mainBottom = main?.getBoundingClientRect().bottom ?? 0
          return [
            ...[...document.querySelectorAll('.insight-card')]
              .filter((card) => {
                const content = card.querySelector('.insight-content')
                return (
                  (content !== null &&
                    content.scrollHeight > content.clientHeight + 2) ||
                  card.getBoundingClientRect().bottom > mainBottom + 1
                )
              })
              .map((card) => `card ${card.className}`),
            ...[...document.querySelectorAll('.rate')]
              .filter((row) => row.scrollWidth > row.clientWidth + 1)
              .map((row) => `row ${row.className}`),
          ]
        })

        assert.deepEqual(
          overflows,
          [],
          `${name} clips content inside an insight card`
        )
      } finally {
        await context.close()
      }
    }
  } finally {
    await browser.close()
  }
})

const overflowingStanding = (number: number): ClubTeamStanding => {
  const teamName = `Association Sportive de Saint-Herblain ${String(number)}`
  return {
    teamName,
    divisionName: 'Pré-Nationale Messieurs Pays de la Loire',
    poolName: `Poule ${String(number)}`,
    rank: 10,
    teamCount: 12,
    points: 188,
    played: 22,
    wins: 10,
    draws: 10,
    losses: 10,
    neighbours: [9, 10, 11].map((rank) => ({
      rank,
      teamName:
        rank === 10 ? teamName : `Entente Pongiste Vandenbergh ${String(rank)}`,
      points: 188,
      isClubTeam: rank === 10,
      isCurrent: rank === 10,
    })),
  }
}

test('no format overflows with the standings of many club teams', async () => {
  const browser = await chromium.launch()

  try {
    for (const teamCount of [1, 3, 8, 12]) {
      for (const name of imageFormatNames) {
        const format = imageFormats[name]
        const html = renderTeamStandingsPoster({
          standings: Array.from({ length: teamCount }, (_, index) =>
            overflowingStanding(index + 1)
          ),
          season: '2026/2027',
          phase: 2,
          latestDayNumber: 10,
          format,
          highlightedClubName:
            'Association Sportive et Culturelle de Saint-Herblain',
        })
        const context = await browser.newContext({
          viewport: { width: format.width, height: format.height },
          locale: 'fr-FR',
          timezoneId: 'Europe/Paris',
        })

        try {
          const page = await context.newPage()
          await page.setContent(html, { waitUntil: 'load' })
          await page.evaluate(() => document.fonts.ready)

          const { needed, available, clipped } = await page.evaluate(
            measureCardStack,
            { container: '.standings', card: '.standing' }
          )
          const overflowing = await page.evaluate(
            () =>
              [...document.querySelectorAll('.standing')].filter(
                (card) =>
                  card.scrollHeight > card.clientHeight + 1 ||
                  card.scrollWidth > card.clientWidth + 1
              ).length
          )

          assert.ok(
            needed <= available,
            `${name} needs ${String(needed)}px for ${String(teamCount)} teams but only has ${String(available)}px`
          )
          assert.equal(clipped, 0, `${name} clips ${String(clipped)} cards`)
          assert.equal(
            overflowing,
            0,
            `${name} overflows ${String(overflowing)} cards with ${String(teamCount)} teams`
          )
        } finally {
          await context.close()
        }
      }
    }
  } finally {
    await browser.close()
  }
})

test('no format overflows with the tops and flops of the club', async () => {
  const browser = await chromium.launch()
  const entries = [1, 2, 3].map((rank) => ({
    rank,
    playerName: `Jean-Baptiste de La Rochefoucauld-Vandenbergh ${String(rank)}`,
    detail:
      'Bat Marie-Charlotte de Saint-Exupéry-Vandenbergh (2999,5 pts) · 12/10',
    value: '−1712,5',
    unit: 'victoires',
  }))

  try {
    for (const name of imageFormatNames) {
      const format = imageFormats[name]
      const html = renderHighlightsPoster({
        highlights: {
          theme: 'games',
          season: '2026/2027',
          title: 'Le plus de perfs et de contres',
          top: { heading: '🚀 Plus grosses perfs', emptyMessage: '', entries },
          flop: {
            heading: '💥 Plus grosses contres',
            emptyMessage: '',
            entries,
          },
        },
        format,
        highlightedClubName:
          'Association Sportive et Culturelle de Saint-Herblain',
      })

      const context = await browser.newContext({
        viewport: { width: format.width, height: format.height },
        locale: 'fr-FR',
        timezoneId: 'Europe/Paris',
      })

      try {
        const page = await context.newPage()
        await page.setContent(html, { waitUntil: 'load' })
        await page.evaluate(() => document.fonts.ready)

        const { needed, available, clipped } = await page.evaluate(
          measureCardStack,
          { container: '.highlights', card: '.highlight' }
        )

        assert.ok(
          needed <= available,
          `${name} needs ${String(needed)}px for 6 highlights but only has ${String(available)}px`
        )
        assert.equal(clipped, 0, `${name} clips ${String(clipped)} cards`)
      } finally {
        await context.close()
      }
    }
  } finally {
    await browser.close()
  }
})

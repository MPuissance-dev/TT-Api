import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright'
import { imageFormatNames, imageFormats } from './formats.js'
import { renderEncountersPoster } from './templates/encounters-poster.js'
import { renderMonthlyProgressionPoster } from './templates/monthly-progression-poster.js'
import { renderTopPerformancesPoster } from './templates/top-performances-poster.js'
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
      const html = renderMonthlyProgressionPoster({
        monthlyProgression: {
          season: '2026/2027',
          progressions: [1, 2, 3, 4, 5].map((rank) => ({
            rank,
            playerName: `Jean-Baptiste de La Rochefoucauld-Vandenbergh ${String(rank)}`,
            monthlyPoints: 2987.25,
            virtualPoints: 3127.75,
            progression: 140.5,
            pendingGames: 12,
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

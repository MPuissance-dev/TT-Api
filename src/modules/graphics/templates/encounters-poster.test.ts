import assert from 'node:assert/strict'
import test from 'node:test'
import { imageFormats } from '../formats.js'
import { fallbackFontStack } from '../fonts.js'
import type { PosterEncounter } from '../view-model.js'
import {
  escapeHtml,
  isHighlightedClubWin,
  formatCompetition,
  renderEncountersPoster,
} from './encounters-poster.js'

const noFonts = { css: '', fontFamily: fallbackFontStack }

const clubNumber = '12440004'

const encounter = (
  overrides: Partial<PosterEncounter> = {}
): PosterEncounter => ({
  division: 'Départementale 1',
  pool: 'Poule A',
  season: '2024/2025',
  phase: 1,
  championshipDayNumber: 3,
  playedAt: '2025-01-18T18:00:00.000Z',
  status: 'PLAYED',
  homeScore: 12,
  awayScore: 8,
  homeTeam: {
    name: 'Mellinet 1',
    clubName: 'Mellinet TT',
    clubNumber: clubNumber,
    lineup: [{ fullName: 'Jean Dupont', points: 1200 }],
  },
  awayTeam: {
    name: 'Rezé 2',
    clubName: 'TT Rezé',
    clubNumber: '12440099',
    lineup: [],
  },
  ...overrides,
})

const render = (encounters: PosterEncounter[], format = 'instagram-portrait') =>
  renderEncountersPoster({
    encounters,
    format: imageFormats[format as keyof typeof imageFormats],
    fonts: noFonts,
    logo: null,
  })

test('special characters coming from the data are escaped', () => {
  assert.equal(
    escapeHtml('<b>"A" & \'B\'</b>'),
    '&lt;b&gt;&quot;A&quot; &amp; &#39;B&#39;&lt;/b&gt;'
  )
})

test('a team name containing markup cannot inject html', () => {
  const html = render([
    encounter({
      homeTeam: {
        name: '<script>alert(1)</script>',
        clubName: 'Club',
        clubNumber: '1',
        lineup: [],
      },
    }),
  ])

  assert.ok(!html.includes('<script>'))
  assert.ok(html.includes('&lt;script&gt;'))
})

test('the document is sized exactly like the requested format', () => {
  const html = render([encounter()], 'facebook-link')

  assert.ok(html.includes('width: 1200px'))
  assert.ok(html.includes('height: 630px'))
})

test('a played encounter shows the score, a scheduled one shows VS', () => {
  assert.ok(
    render([encounter()]).includes(
      '<span class="winner">12</span><span class="separator">-</span><span class="loser">8</span>'
    )
  )
  assert.ok(
    render([
      encounter({ status: 'SCHEDULED', homeScore: null, awayScore: null }),
    ]).includes('VS')
  )
})

test('the title and subtitle default to the first encounter', () => {
  const html = render([encounter()])

  assert.ok(html.includes('Journée 3'))
  assert.ok(html.includes('Saison 2024/2025 · Phase 1'))
})

test('encounters beyond the capacity of the format are summarised', () => {
  // Every format shows up to 9 encounters.
  const html = render(
    Array.from({ length: 11 }, () => encounter()),
    'facebook-link'
  )

  assert.ok(html.includes('+2 autres'))
  assert.equal(html.match(/<article class="card/g)?.length, 9)
})

test('an empty result renders a placeholder instead of an empty poster', () => {
  const html = render([])

  assert.ok(html.includes('Aucune rencontre à afficher'))
  assert.ok(html.includes('Rencontres'))
})

test('the followed club is flagged so the layout can emphasise it', () => {
  const html = renderEncountersPoster({
    encounters: [encounter()],
    format: imageFormats['instagram-portrait'],
    fonts: noFonts,
    highlightedClubNumber: clubNumber,
  })

  assert.ok(html.includes('class="team left highlight"'))
  assert.ok(!html.includes('class="team right highlight"'))
})

test('a win of the followed club is celebrated', () => {
  const html = renderEncountersPoster({
    encounters: [encounter()],
    format: imageFormats['instagram-portrait'],
    fonts: noFonts,
    highlightedClubNumber: clubNumber,
  })

  assert.ok(html.includes('class="card club win"'))
  assert.ok(html.includes('class="status win">Victoire'))
  assert.ok(!html.includes('Terminé'))
})

test('only a strict win of the followed club counts', () => {
  const club = clubNumber

  assert.ok(isHighlightedClubWin(encounter(), club))
  // Away win of the club.
  assert.ok(
    isHighlightedClubWin(
      encounter({
        homeScore: 8,
        awayScore: 12,
        homeTeam: {
          name: 'Rezé 2',
          clubName: 'TT Rezé',
          clubNumber: '12440099',
          lineup: [],
        },
        awayTeam: {
          name: 'Mellinet 1',
          clubName: 'Mellinet TT',
          clubNumber: club,
          lineup: [],
        },
      }),
      club
    )
  )
  assert.ok(
    !isHighlightedClubWin(encounter({ homeScore: 8, awayScore: 12 }), club)
  )
  assert.ok(
    !isHighlightedClubWin(encounter({ homeScore: 10, awayScore: 10 }), club)
  )
  assert.ok(
    !isHighlightedClubWin(
      encounter({ status: 'SCHEDULED', homeScore: null, awayScore: null }),
      club
    )
  )
  assert.ok(!isHighlightedClubWin(encounter(), undefined))
  // Derby: both teams belong to the club.
  assert.ok(
    !isHighlightedClubWin(
      encounter({
        awayTeam: {
          name: 'Mellinet 2',
          clubName: 'Mellinet TT',
          clubNumber: club,
          lineup: [],
        },
      }),
      club
    )
  )
})

test('a loss of the followed club keeps the regular card', () => {
  const html = renderEncountersPoster({
    encounters: [encounter({ homeScore: 8, awayScore: 12 })],
    format: imageFormats['instagram-portrait'],
    fonts: noFonts,
    highlightedClubNumber: clubNumber,
  })

  assert.ok(!html.includes('card win'))
  assert.ok(html.includes('Terminé'))
})

test('the club is recognised by its number, not by its name', () => {
  const html = renderEncountersPoster({
    encounters: [encounter()],
    format: imageFormats['instagram-portrait'],
    fonts: noFonts,
    highlightedClubName: 'Mellinet TT',
    highlightedClubNumber: '99999999',
  })

  assert.ok(!html.includes('card win'))
  assert.ok(!html.includes('highlight"'))
})

test('the time is shown as announced, without any time zone shift', () => {
  const html = render([encounter({ playedAt: '2026-01-11T14:30:00.000Z' })])

  assert.ok(html.includes('dimanche 11 janvier · 14h30'))
})

test('a round hour is shown without minutes', () => {
  const html = render([encounter({ playedAt: '2026-01-10T17:00:00.000Z' })])

  assert.ok(html.includes('samedi 10 janvier · 17h'))
})

test('an unknown time is hidden rather than shown as midnight', () => {
  const html = render([encounter({ playedAt: '2026-01-11T00:00:00.000Z' })])

  assert.ok(html.includes('dimanche 11 janvier<'))
  assert.ok(!html.includes('0h'))
})

test('the pool is not repeated when the division label already names it', () => {
  assert.equal(
    formatCompetition(
      encounter({
        division: 'D44 D1 Seniors Messieurs Poule 2',
        pool: 'Poule 2',
      })
    ),
    'D44 D1 Seniors Messieurs Poule 2'
  )
  assert.equal(formatCompetition(encounter()), 'Départementale 1 · Poule A')
})

test('a draw keeps both scores emphasised', () => {
  const html = render([encounter({ homeScore: 10, awayScore: 10 })])

  assert.ok(!html.includes('class="loser"'))
})

test('every encounter of the followed club gets the blue edge', () => {
  const html = renderEncountersPoster({
    encounters: [encounter({ homeScore: 8, awayScore: 12 })],
    format: imageFormats['instagram-portrait'],
    fonts: noFonts,
    logo: null,
    highlightedClubNumber: clubNumber,
  })

  assert.ok(html.includes('class="card club"'))
})

test('the status is rendered as a badge styled by its kind', () => {
  assert.ok(
    render([
      encounter({ status: 'SCHEDULED', homeScore: null, awayScore: null }),
    ]).includes('class="status scheduled">À venir')
  )
  assert.ok(
    render([
      encounter({ status: 'REPORTED', homeScore: null, awayScore: null }),
    ]).includes('class="status reported">Reporté')
  )
})

test('the day number is shown as a watermark under an overline', () => {
  const html = render([encounter()])

  assert.ok(html.includes('class="watermark" aria-hidden="true">J3<'))
  assert.ok(html.includes('class="overline">Championnat par équipes<'))
  assert.ok(
    !render([encounter({ championshipDayNumber: null })]).includes(
      'class="watermark"'
    )
  )
})

test('the logo is embedded when provided and omitted otherwise', () => {
  const logo = 'data:image/jpeg;base64,AAAA'
  const html = renderEncountersPoster({
    encounters: [encounter()],
    format: imageFormats['instagram-portrait'],
    fonts: noFonts,
    logo,
  })

  assert.ok(html.includes(`<img class="logo" src="${logo}"`))
  assert.ok(!render([encounter()]).includes('class="logo"'))
})

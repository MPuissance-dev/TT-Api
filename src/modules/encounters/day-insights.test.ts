import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildChampionshipDayInsights,
  type DayInsightEncounter,
} from './day-insights.js'

const clubNumber = '12440004'

const player = (id: string) => ({
  id,
  firstName: id,
  lastName: 'Player',
})

const opponent = (id: string) => ({
  id,
  firstName: id,
  lastName: 'Opponent',
})

type InsightGame = DayInsightEncounter['matches'][number]

const game = (
  number: number,
  home: InsightGame['homePlayer'],
  away: InsightGame['awayPlayer'],
  overrides: Partial<InsightGame> = {}
): InsightGame => ({
  number,
  type: 'single',
  winner: 'home',
  homePlayer: home,
  awayPlayer: away,
  ...overrides,
})

const encounter = (
  dayNumber: number,
  matches: InsightGame[],
  overrides: Partial<DayInsightEncounter> = {}
): DayInsightEncounter => ({
  id: `day-${String(dayNumber)}`,
  status: 'played',
  championship_day_number: dayNumber,
  played_at: new Date(`2026-09-${String(20 + dayNumber)}T18:00:00.000Z`),
  pool: {
    name: 'Poule A',
    division: { name: 'Départementale 1', phase: 2 },
  },
  homeTeam: {
    name: `Mellinet ${String(dayNumber)}`,
    club: { numero: clubNumber },
  },
  awayTeam: { name: 'TT Rezé 1', club: { numero: '12440099' } },
  matches,
  ...overrides,
})

test('ranks club singles win percentages since the start of the season', () => {
  const phaseOne = encounter(
    5,
    [
      game(1, player('Clara'), opponent('Q')),
      game(2, player('Clara'), opponent('R')),
    ],
    {
      id: 'phase-1',
      pool: {
        name: 'Poule A',
        division: { name: 'Départementale 1', phase: 1 },
      },
    }
  )
  const dayOne = encounter(1, [
    game(1, player('Alice'), opponent('A')),
    game(2, player('Alice'), opponent('B')),
    game(3, player('Alice'), opponent('C')),
    game(4, player('Bob'), opponent('D')),
    game(5, player('Bob'), opponent('E')),
    game(6, player('Bob'), opponent('F'), { winner: 'away' }),
    game(7, player('Clara'), opponent('G')),
    game(8, player('Dave'), opponent('H')),
    game(9, player('Dave'), opponent('I')),
    game(10, player('Dave'), opponent('J')),
    game(11, player('Eve'), opponent('K'), { type: 'double' }),
  ])
  const dayTwo = encounter(2, [
    game(1, player('Alice'), opponent('L'), { winner: 'away' }),
    game(2, player('Bob'), opponent('M')),
  ])
  const dayThree = encounter(3, [
    game(1, player('Eve'), opponent('N')),
    game(2, player('Eve'), opponent('O')),
    game(3, player('Eve'), opponent('P')),
  ])

  const insights = buildChampionshipDayInsights(
    [phaseOne, dayOne, dayTwo, dayThree],
    clubNumber,
    { dayNumber: 2, phase: 2 }
  )

  assert.deepEqual(
    insights.winRates.map(
      ({ playerName, matchesWon, matchesPlayed, percentage }) => [
        playerName,
        matchesWon,
        matchesPlayed,
        percentage,
      ]
    ),
    [
      ['Clara Player', 3, 3, 100],
      ['Dave Player', 3, 3, 100],
      ['Alice Player', 3, 4, 75],
      ['Bob Player', 3, 4, 75],
    ]
  )
  assert.ok(
    !insights.winRates.some(({ playerName }) => playerName.startsWith('Eve'))
  )
})

test('ranks the ranking points won by club players over the selected day', () => {
  const lineup = [
    { player_id: 'Alice', points: 1000 },
    { player_id: 'Bob', points: 1500 },
    { player_id: 'Clara', points: 800 },
    { player_id: 'A', points: 1200 },
    { player_id: 'B', points: 1010 },
    { player_id: 'C', points: 1200 },
    { player_id: 'D', points: 1400 },
    { player_id: 'E', points: 900 },
  ]
  const insights = buildChampionshipDayInsights(
    [
      encounter(1, [game(1, player('Clara'), opponent('A'))], { lineup }),
      encounter(
        2,
        [
          // Perf against 200 more points: +17.
          game(1, player('Alice'), opponent('A')),
          // Normal loss against 10 more points: -5.
          game(2, player('Alice'), opponent('B'), { winner: 'away' }),
          // Normal win against 100 fewer points: +4.
          game(3, player('Bob'), opponent('D')),
          // Contre against 600 fewer points: -29.
          game(4, player('Bob'), opponent('E'), { winner: 'away' }),
          // Unknown opponent points: ignored.
          game(5, player('Clara'), opponent('Z')),
          game(6, player('Clara'), opponent('C'), { type: 'double' }),
        ],
        { lineup }
      ),
      encounter(
        2,
        [game(1, opponent('C'), player('Clara'), { winner: 'away' })],
        {
          id: 'away-day-2',
          homeTeam: { name: 'TT Nantes 3', club: { numero: '12440088' } },
          awayTeam: { name: 'Mellinet 4', club: { numero: clubNumber } },
          lineup,
        }
      ),
    ],
    clubNumber,
    { dayNumber: 2, phase: 2 }
  )

  assert.deepEqual(insights.pointsGains, [
    {
      playerName: 'Clara Player',
      pointsWon: 28,
      matchesPlayed: 1,
      matchesWon: 1,
    },
    {
      playerName: 'Alice Player',
      pointsWon: 12,
      matchesPlayed: 2,
      matchesWon: 1,
    },
  ])
})

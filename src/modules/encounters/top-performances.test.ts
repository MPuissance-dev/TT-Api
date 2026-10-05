import assert from 'node:assert/strict'
import test from 'node:test'
import {
  findTopPerformances,
  type PerformanceEncounter,
} from './top-performances.js'

const club = { name: 'Mellinet TT', numero: '12440004' }
const otherClub = { name: 'TT Rezé', numero: '12440099' }
const mellinet = { id: 'team-mellinet', name: 'Mellinet 1', club }
const reze = { id: 'team-reze', name: 'Rezé 2', club: otherClub }

const player = (id: string) => ({ id, firstName: id, lastName: 'X' })

let encounterCount = 0

const encounter = (
  points: Record<string, number | null>,
  games: {
    home: string
    away: string
    winner: 'home' | 'away' | null
    type?: 'single' | 'double'
  }[],
  overrides: Partial<PerformanceEncounter> = {}
): PerformanceEncounter => {
  encounterCount += 1
  return {
    id: `encounter-${String(encounterCount)}`,
    played_at: new Date('2026-01-10T18:00:00.000Z'),
    homeTeam: mellinet,
    awayTeam: reze,
    lineup: Object.entries(points).map(([player_id, value]) => ({
      player_id,
      points: value,
    })),
    matches: games.map((game, index) => ({
      number: index + 1,
      type: game.type ?? 'single',
      winner: game.winner,
      set_details: '11/9 8/11 11/5 11/7',
      homePlayer: player(game.home),
      awayPlayer: player(game.away),
    })),
    ...overrides,
  }
}

test('the biggest perfs of the club come first, three at most', () => {
  const day = [
    encounter({ a: 800, b: 900, c: 700, d: 1200, e: 1000, f: 950 }, [
      { home: 'a', away: 'b', winner: 'home' },
      { home: 'c', away: 'd', winner: 'home' },
      { home: 'e', away: 'f', winner: 'home' },
    ]),
    encounter({ g: 600, h: 850, i: 500, j: 520 }, [
      { home: 'g', away: 'h', winner: 'home' },
      { home: 'i', away: 'j', winner: 'home' },
    ]),
  ]

  const top = findTopPerformances(day, club.numero)

  assert.deepEqual(
    top.map((perf) => [perf.player.id, perf.pointsDifference, perf.pointsWon]),
    [
      ['c', 500, 40],
      ['g', 250, 17],
      ['a', 100, 10],
    ]
  )
})

test('only wins against a player with more points are perfs', () => {
  const day = [
    encounter({ a: 1000, b: 900, c: 800, d: 800, e: 700, f: 900 }, [
      // A normal win.
      { home: 'a', away: 'b', winner: 'home' },
      // Same points: no perf.
      { home: 'c', away: 'd', winner: 'home' },
      // A loss, even against a better player.
      { home: 'e', away: 'f', winner: 'away' },
    ]),
  ]

  assert.deepEqual(findTopPerformances(day, club.numero), [])
})

test('only players of the club count, whatever side they play on', () => {
  const day = [
    encounter(
      { a: 600, b: 900, c: 1000, d: 700 },
      [
        // A perf of the opposing club.
        { home: 'a', away: 'b', winner: 'home' },
        // A perf of the club, playing away.
        { home: 'c', away: 'd', winner: 'away' },
      ],
      { homeTeam: reze, awayTeam: mellinet }
    ),
  ]

  const [perf, ...others] = findTopPerformances(day, club.numero)

  assert.equal(others.length, 0)
  assert.equal(perf?.player.id, 'd')
  assert.equal(perf?.opponent.id, 'c')
  assert.equal(perf?.team, mellinet)
  assert.equal(perf?.opponentTeam, reze)
  assert.equal(perf?.side, 'away')
})

test('doubles, unplayed games and unknown points are ignored', () => {
  const day = [
    encounter({ a: 500, b: 900, c: 500, d: null, e: 500, f: 900 }, [
      { home: 'a', away: 'b', winner: 'home', type: 'double' },
      { home: 'c', away: 'd', winner: 'home' },
      { home: 'e', away: 'f', winner: null },
    ]),
  ]

  assert.deepEqual(findTopPerformances(day, club.numero), [])
})

test('the limit can be raised', () => {
  const day = [
    encounter(
      { a: 500, b: 600, c: 500, d: 700, e: 500, f: 800, g: 500, h: 900 },
      [
        { home: 'a', away: 'b', winner: 'home' },
        { home: 'c', away: 'd', winner: 'home' },
        { home: 'e', away: 'f', winner: 'home' },
        { home: 'g', away: 'h', winner: 'home' },
      ]
    ),
  ]

  assert.equal(findTopPerformances(day, club.numero, 5).length, 4)
})

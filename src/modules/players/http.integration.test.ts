import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from '../../server.js'
import { createTestDatabase } from '../../db/testing/test-database.js'
import { seedDatabase } from '../../db/seed.js'
import { eq } from 'drizzle-orm'
import {
  criterium_results,
  encounter_lineup,
  player_games,
  players,
  seasons,
} from '../../db/schemas/index.js'
import { seasonNameFromDate, seasonStartYear } from '../seasons/season.js'
import { todayInFrance } from './virtual-points.js'

const databaseUrl = process.env.DATABASE_URL

if (databaseUrl === undefined) {
  throw new Error(
    'DATABASE_URL is required to run HTTP integration tests against PostgreSQL'
  )
}

const testConfig = {
  PORT: '0',
  DATABASE_URL: databaseUrl,
  FFTT_CLUB_NUMBER: 'P001',
}

const alice = {
  id: '00000000-0000-0000-0000-000000000031',
  fullName: 'Alice Dupont',
  points: 500,
}
const bob = {
  id: '00000000-0000-0000-0000-000000000032',
  fullName: 'Bob Martin',
  points: 750,
}
const clara = {
  id: '00000000-0000-0000-0000-000000000033',
  fullName: 'Clara Durand',
  points: 600,
}
const david = {
  id: '00000000-0000-0000-0000-000000000034',
  fullName: 'David Petit',
  points: 800,
}
const paris1 = {
  id: '00000000-0000-0000-0000-000000000021',
  name: 'TT Paris 1',
  clubName: 'TT Paris',
}
const paris2 = {
  id: '00000000-0000-0000-0000-000000000022',
  name: 'TT Paris 2',
  clubName: 'TT Paris',
}
const lyon1 = {
  id: '00000000-0000-0000-0000-000000000023',
  name: 'TT Lyon 1',
  clubName: 'TT Lyon',
}
const nationaleDay1 = {
  id: '00000000-0000-0000-0000-000000000061',
  championshipDayNumber: 1,
  played_at: '2026-01-10T00:00:00.000Z',
  status: 'PLAYED',
  homeTeam: paris1,
  awayTeam: lyon1,
  homeScore: 3,
  awayScore: 1,
}

const setUp = async (t: test.TestContext) => {
  const testDatabase = createTestDatabase()
  await testDatabase.truncate()
  await seedDatabase(testDatabase.database)

  const app = await createServer({ logger: false, config: testConfig })

  t.after(async () => {
    await app.close()
    await testDatabase.close()
  })

  const get = async (url: string) => {
    const response = await app.inject({ method: 'GET', url })
    return { statusCode: response.statusCode, body: response.json() }
  }

  return Object.assign(get, { database: testDatabase.database, app })
}

test('GET /api/players/:playerId details the games of a player over a phase', async (t) => {
  const get = await setUp(t)

  const { statusCode, body } = await get(
    `/api/players/${alice.id}?season=2025/2026&phase=2`
  )

  assert.equal(statusCode, 200)
  assert.deepEqual(body, {
    ...alice,
    firstName: 'Alice',
    lastName: 'Dupont',
    clubName: 'TT Paris',
    season: '2025/2026',
    phase: 2,
    record: {
      encounters: 1,
      // A perf against a player 100 points above.
      pointsDelta: 10,
      singles: { won: 1, lost: 0 },
      doubles: { won: 1, lost: 0 },
    },
    seasonRecord: null,
    teams: [{ team: paris1, appearances: 1 }],
    encounters: [
      {
        encounter: nationaleDay1,
        category: 'senior',
        team: paris1,
        points: 500,
        pointsDelta: 10,
        games: [
          {
            number: 1,
            type: 'SINGLE',
            partner: null,
            opponents: [clara],
            result: 'WON',
            scoreFor: 3,
            scoreAgainst: 1,
            setDetails: '11/9 8/11 11/5 11/7',
            opponentPoints: 600,
            pointsDelta: 10,
          },
          {
            number: 2,
            type: 'DOUBLE',
            partner: bob,
            opponents: [clara, david],
            result: 'WON',
            scoreFor: 3,
            scoreAgainst: 0,
            setDetails: null,
            // Doubles do not count towards the individual points.
            opponentPoints: null,
            pointsDelta: null,
          },
        ],
      },
    ],
    otherGames: [],
  })
})

test('GET /api/players/:playerId includes criterium games from the season but not team championships', async (t) => {
  const get = await setUp(t)

  await get.database.insert(player_games).values([
    {
      player_id: alice.id,
      played_on: '2026-01-18',
      opponent_name: 'CRITERIUM Opponent',
      opponent_points: 700,
      won: true,
      event_label: 'FED_Critérium Fédéral',
      validated: true,
      points_result: 6,
    },
    {
      player_id: alice.id,
      played_on: '2026-01-18',
      opponent_name: 'TEAM Opponent',
      opponent_points: 650,
      won: false,
      event_label: 'FED_Championnat de France par Equipes Masculin',
      validated: true,
      points_result: -4,
    },
    {
      player_id: alice.id,
      played_on: '2025-05-10',
      opponent_name: 'LAST SEASON Opponent',
      opponent_points: 600,
      won: true,
      event_label: 'FED_Critérium Fédéral',
      validated: true,
      points_result: 5,
    },
    {
      player_id: alice.id,
      played_on: '2026-01-25',
      opponent_name: 'VETERANS Opponent',
      opponent_points: 800,
      won: true,
      coefficient: 0.75,
      event_label: 'FED_Championnat de France Vétérans',
      validated: false,
    },
    {
      player_id: alice.id,
      played_on: '2026-02-01',
      opponent_name: 'FORFEIT Opponent',
      opponent_points: 600,
      won: true,
      forfeit: true,
      event_label: 'FED_Championnat de France par Equipes Masculin',
      validated: true,
      points_result: 0,
    },
  ])

  const { body } = await get(
    `/api/players/${alice.id}?season=2025/2026&phase=2`
  )

  // Every competition of the season counts, forfeits aside.
  assert.deepEqual(body.seasonRecord, { won: 2, lost: 1 })
  // The individual championships are not the team one, shown from the sheets.
  assert.deepEqual(body.otherGames, [
    {
      playedOn: '2026-01-18',
      event: 'FED_Critérium Fédéral',
      opponentName: 'CRITERIUM Opponent',
      opponentPoints: 700,
      result: 'WON',
      forfeit: false,
      pointsDelta: 6,
    },
    {
      playedOn: '2026-01-25',
      event: 'FED_Championnat de France Vétérans',
      opponentName: 'VETERANS Opponent',
      opponentPoints: 800,
      result: 'WON',
      forfeit: false,
      pointsDelta: null,
    },
  ])
})

test('GET /api/players/:playerId reads the games from the side of the player', async (t) => {
  const get = await setUp(t)

  const { body } = await get(
    `/api/players/${clara.id}?season=2025/2026&phase=2`
  )

  assert.deepEqual(body.record.singles, { won: 0, lost: 1 })
  assert.deepEqual(body.encounters[0].games[0], {
    number: 1,
    type: 'SINGLE',
    partner: null,
    opponents: [alice],
    result: 'LOST',
    scoreFor: 1,
    scoreAgainst: 3,
    setDetails: '9/11 11/8 5/11 7/11',
    // A contre against a player 100 points below.
    opponentPoints: 500,
    pointsDelta: -8,
  })
  assert.equal(body.record.pointsDelta, -8)
})

test('GET /api/players/:playerId counts the encounters a player only appears on the result sheet of', async (t) => {
  const get = await setUp(t)

  const { body } = await get(`/api/players/${bob.id}?season=2025/2026&phase=2`)

  assert.deepEqual(body.teams, [
    { team: paris1, appearances: 1 },
    { team: paris2, appearances: 1 },
  ])
  assert.deepEqual(body.record, {
    encounters: 2,
    // No points on the result sheets of bob's encounters.
    pointsDelta: 0,
    singles: { won: 0, lost: 1 },
    doubles: { won: 1, lost: 0 },
  })
})

test('GET /api/players/:playerId is empty for a phase not played, and 404 for an unknown player', async (t) => {
  const get = await setUp(t)

  const { statusCode, body } = await get(
    `/api/players/${alice.id}?season=2025/2026&phase=1`
  )
  assert.equal(statusCode, 200)
  assert.deepEqual([body.teams, body.encounters], [[], []])
  assert.equal(body.record.encounters, 0)

  assert.equal(
    (await get('/api/players/00000000-0000-0000-0000-000000000099')).statusCode,
    404
  )
  assert.equal((await get('/api/players/not-an-id')).statusCode, 404)
})

test('GET /api/players/:playerId covers every category and tells each encounter apart', async (t) => {
  const get = await setUp(t)
  await get.database.insert(encounter_lineup).values({
    encounter_id: '00000000-0000-0000-0000-000000000063',
    player_id: alice.id,
    team_id: paris1.id,
  })

  const { body } = await get(
    `/api/players/${alice.id}?season=2025/2026&phase=2`
  )

  assert.deepEqual(
    body.encounters.map(
      (entry: { encounter: { id: string }; category: string }) => [
        entry.encounter.id,
        entry.category,
      ]
    ),
    [
      [nationaleDay1.id, 'senior'],
      ['00000000-0000-0000-0000-000000000063', 'youth'],
    ]
  )
  assert.deepEqual(body.teams, [{ team: paris1, appearances: 2 }])
  assert.equal(body.record.encounters, 2)
})

test('GET /api/players/ranking ranks the club players on their virtual points', async (t) => {
  const get = await setUp(t)
  const startYear = seasonStartYear(seasonNameFromDate())
  const syncedAt = new Date('2026-10-05T08:00:00.000Z')

  await get.database
    .update(players)
    .set({
      monthlyPoints: 500,
      initialPoints: 505,
      licenseNumber: '1',
      gamesSyncedAt: syncedAt,
    })
    .where(eq(players.id, alice.id))
  await get.database
    .update(players)
    .set({ monthlyPoints: 520, licenseNumber: '2', gamesSyncedAt: syncedAt })
    .where(eq(players.id, bob.id))

  const gameOf = (playerId: string, playedOn: string) => ({
    player_id: playerId,
    played_on: playedOn,
    opponent_name: 'ADVERSAIRE Test',
    opponent_points: 800,
    won: true,
    validated: false,
  })
  await get.database.insert(player_games).values([
    // A perf 300 points above, not validated yet: worth 22 points.
    gameOf(alice.id, todayInFrance()),
    {
      ...gameOf(alice.id, `${startYear}-09-20`),
      validated: true,
      points_result: -5,
    },
    // Last season: ignored.
    {
      ...gameOf(bob.id, `${startYear}-05-10`),
      validated: true,
      points_result: 40,
    },
    { ...gameOf(bob.id, todayInFrance()), forfeit: true },
  ])

  const response = await get('/api/players/ranking')

  assert.equal(response.statusCode, 200)
  assert.equal(response.body.clubNumber, 'P001')
  assert.equal(response.body.clubName, 'TT Paris')
  assert.equal(response.body.syncedAt, syncedAt.toISOString())
  assert.deepEqual(response.body.players, [
    {
      rank: 1,
      player: { id: alice.id, fullName: alice.fullName, points: 522 },
      licenseNumber: '1',
      initialPoints: 505,
      monthlyPoints: 500,
      virtualPoints: 522,
      pendingPoints: 22,
      seasonPoints: 17,
      playedGames: 2,
      pendingGames: 1,
    },
    {
      rank: 2,
      player: { id: bob.id, fullName: bob.fullName, points: 520 },
      licenseNumber: '2',
      // No official value: the monthly points less the validated games.
      initialPoints: 520,
      monthlyPoints: 520,
      virtualPoints: 520,
      pendingPoints: 0,
      seasonPoints: 0,
      playedGames: 0,
      pendingGames: 0,
    },
  ])

  const byPending = await get('/api/players/ranking?sort=pendingPoints')
  assert.deepEqual(
    byPending.body.players.map((entry: { rank: number }) => entry.rank),
    [1, 2]
  )

  const byInitial = await get('/api/players/ranking?sort=initialPoints')
  assert.deepEqual(
    byInitial.body.players.map(
      (entry: { player: { id: string } }) => entry.player.id
    ),
    [bob.id, alice.id]
  )

  const invalid = await get('/api/players/ranking?sort=unknown')
  assert.equal(invalid.statusCode, 400)
})

test('GET /api/players/highlights lists the tops and flops of the club', async (t) => {
  const get = await setUp(t)
  const startYear = seasonStartYear(seasonNameFromDate())
  const syncedAt = new Date('2026-10-05T08:00:00.000Z')

  await get.database
    .update(players)
    .set({ monthlyPoints: 500, initialPoints: 500, gamesSyncedAt: syncedAt })
    .where(eq(players.id, alice.id))

  const gameOf = (playedOn: string, opponentPoints: number, won: boolean) => ({
    player_id: alice.id,
    played_on: playedOn,
    opponent_name: `ADVERSAIRE ${playedOn}`,
    opponent_points: opponentPoints,
    won,
    validated: true,
    points_result: 0,
  })
  await get.database
    .insert(player_games)
    .values([
      { ...gameOf(`${startYear}-09-10`, 800, true), points_result: 22 },
      gameOf(`${startYear}-09-11`, 450, true),
      { ...gameOf(`${startYear}-09-12`, 300, false), points_result: -12.5 },
    ])

  const { statusCode, body } = await get('/api/players/highlights')

  assert.equal(statusCode, 200)
  assert.equal(body.clubName, 'TT Paris')
  assert.equal(body.syncedAt, syncedAt.toISOString())
  assert.deepEqual(body.perfs, [
    {
      player: { id: alice.id, fullName: alice.fullName, points: 500 },
      playedOn: `${startYear}-09-10`,
      event: null,
      opponentName: `ADVERSAIRE ${startYear}-09-10`,
      opponentPoints: 800,
      playerPoints: 500,
      pointsDifference: 300,
      pointsDelta: 22,
      validated: true,
    },
  ])
  assert.deepEqual(
    body.contres.map(
      (contre: { pointsDifference: number }) => contre.pointsDifference
    ),
    [200]
  )
  assert.deepEqual(body.winStreaks, [
    {
      player: { id: alice.id, fullName: alice.fullName, points: 500 },
      length: 2,
      from: `${startYear}-09-10`,
      to: `${startYear}-09-11`,
      ongoing: false,
    },
  ])
  assert.deepEqual(body.lossStreaks, [])
  assert.deepEqual(
    body.progressions.map(
      (entry: { seasonPoints: number }) => entry.seasonPoints
    ),
    [9.5]
  )
  assert.deepEqual(body.regressions, [])
})

test('GET /api/players/criterium groups the Critérium fédéral games of the club by tour', async (t) => {
  const get = await setUp(t)
  await get.database
    .update(players)
    .set({ monthlyPoints: 500 })
    .where(eq(players.id, alice.id))

  const gameOf = (playerId: string, playedOn: string) => ({
    player_id: playerId,
    played_on: playedOn,
    opponent_name: 'ADVERSAIRE Test',
    opponent_points: 500,
    won: true,
    coefficient: 1.5,
    event_label: 'FED_Critérium Fédéral',
    validated: false,
  })
  await get.database.insert(player_games).values([
    { ...gameOf(alice.id, '2026-10-10'), validated: true, points_result: 9 },
    // A normal loss between equals, estimated with the 1.5 coefficient.
    { ...gameOf(alice.id, '2026-10-11'), won: false },
    { ...gameOf(bob.id, '2026-11-15'), forfeit: true },
    // Neither the team championship nor another season count.
    {
      ...gameOf(alice.id, '2026-10-17'),
      event_label: 'FED_Championnat de France par Equipes Masculin',
      coefficient: 1,
    },
    gameOf(alice.id, '2026-05-16'),
  ])
  const [season] = await get.database
    .insert(seasons)
    .values({ name: '2026/2027', startYear: 2026 })
    .onConflictDoNothing()
    .returning()
  await get.database.insert(criterium_results).values({
    season_id: season!.id,
    player_id: alice.id,
    tour: 1,
    played_on: '2026-10-11',
    division_fftt_id: '1001',
    division_label: 'D44_D1 SENIORS MESSIEURS (M)',
    rank: 4,
  })

  const response = await get('/api/players/criterium?season=2026/2027')

  assert.equal(response.statusCode, 200)
  assert.equal(response.body.clubName, 'TT Paris')
  assert.equal(response.body.season, '2026/2027')
  assert.equal(response.body.coefficient, 1.5)
  assert.deepEqual(response.body.tours, [
    {
      number: 1,
      start: '2026-10-10',
      end: '2026-10-11',
      players: [
        {
          player: { ...alice, points: 500 },
          division: 'D1 Seniors Messieurs',
          rank: 4,
          won: 1,
          lost: 1,
          pointsDelta: 1.5,
          pendingGames: 1,
          games: [
            {
              playedOn: '2026-10-10',
              opponentName: 'ADVERSAIRE Test',
              opponentPoints: 500,
              result: 'WON',
              forfeit: false,
              validated: true,
              pointsDelta: 9,
            },
            {
              playedOn: '2026-10-11',
              opponentName: 'ADVERSAIRE Test',
              opponentPoints: 500,
              result: 'LOST',
              forfeit: false,
              validated: false,
              pointsDelta: -7.5,
            },
          ],
        },
      ],
    },
    {
      number: 2,
      start: '2026-11-15',
      end: '2026-11-15',
      players: [
        {
          player: bob,
          division: null,
          rank: null,
          won: 0,
          lost: 0,
          pointsDelta: 0,
          pendingGames: 0,
          games: [
            {
              playedOn: '2026-11-15',
              opponentName: 'ADVERSAIRE Test',
              opponentPoints: 500,
              result: 'WON',
              forfeit: true,
              validated: false,
              pointsDelta: null,
            },
          ],
        },
      ],
    },
    { number: 3, start: null, end: null, players: [] },
    { number: 4, start: null, end: null, players: [] },
  ])

  const invalid = await get('/api/players/criterium?season=2026')
  assert.equal(invalid.statusCode, 400)
})

test('GET /api/graphics/monthly-progression-poster/preview shows the players who won points this month', async (t) => {
  const get = await setUp(t)
  const syncedAt = new Date()

  for (const [player, monthlyPoints] of [
    [alice, 500],
    [bob, 520],
  ] as const) {
    await get.database
      .update(players)
      .set({ monthlyPoints, gamesSyncedAt: syncedAt })
      .where(eq(players.id, player.id))
  }
  await get.database.insert(player_games).values([
    {
      player_id: alice.id,
      played_on: todayInFrance(),
      opponent_name: 'ADVERSAIRE Test',
      opponent_points: 800,
      won: true,
      validated: false,
    },
    {
      player_id: bob.id,
      played_on: todayInFrance(),
      opponent_name: 'ADVERSAIRE Test',
      opponent_points: 400,
      won: false,
      validated: false,
    },
  ])

  const response = await get.app.inject({
    method: 'GET',
    url: '/api/graphics/monthly-progression-poster/preview?format=instagram-square',
  })

  assert.equal(response.statusCode, 200)
  assert.match(response.headers['content-type'] as string, /text\/html/)
  assert.ok(response.body.includes(alice.fullName))
  assert.ok(response.body.includes('+22'))
  // A player who lost points is left out.
  assert.ok(!response.body.includes(bob.fullName))

  const invalid = await get.app.inject({
    method: 'GET',
    url: '/api/graphics/monthly-progression-poster/preview?limit=20',
  })
  assert.equal(invalid.statusCode, 400)
})

test('GET /api/graphics/season-progression-poster/preview ranks season gains', async (t) => {
  const get = await setUp(t)
  const syncedAt = new Date()

  for (const [player, monthlyPoints] of [
    [alice, 500],
    [bob, 520],
    [clara, 610],
  ] as const) {
    await get.database
      .update(players)
      .set({ monthlyPoints, gamesSyncedAt: syncedAt })
      .where(eq(players.id, player.id))
  }
  await get.database.insert(player_games).values([
    {
      player_id: alice.id,
      played_on: todayInFrance(),
      opponent_name: 'ADVERSAIRE Test',
      opponent_points: 800,
      won: true,
      validated: false,
    },
    {
      player_id: bob.id,
      played_on: todayInFrance(),
      opponent_name: 'ADVERSAIRE Test',
      opponent_points: 400,
      won: false,
      validated: true,
      points_result: 30,
    },
  ])

  const response = await get.app.inject({
    method: 'GET',
    url: '/api/graphics/season-progression-poster/preview?format=instagram-square',
  })

  assert.equal(response.statusCode, 200)
  assert.match(response.headers['content-type'] as string, /text\/html/)
  assert.ok(response.body.includes('Top progressions de la saison'))
  assert.ok(response.body.includes('Depuis le début de la saison'))
  assert.ok(response.body.includes(bob.fullName))
  assert.ok(response.body.includes(alice.fullName))
  assert.ok(!response.body.includes(clara.fullName))
  assert.ok(
    response.body.indexOf(bob.fullName) < response.body.indexOf(alice.fullName)
  )
  assert.ok(response.body.includes('490'))
  assert.ok(response.body.includes('+30'))
})

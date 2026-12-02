import assert from 'node:assert/strict'
import test, { before, beforeEach, after } from 'node:test'
import { asc, eq } from 'drizzle-orm'
import { createTestDatabase } from '../../db/testing/test-database.js'
import {
  clubs,
  criterium_results,
  divisions,
  seasons,
  encounter_lineup,
  encounter_matches,
  encounters,
  player_games,
  players,
  pool_team,
  team_ranking,
  pools,
  teams,
} from '../../db/schemas/index.js'
import { createFfttSynchronizer } from './synchronizer.js'
import { createFakeFfttClient } from './testing/fake-client.js'
import {
  buildScenario,
  divisionOnlyLink,
  mainClubNumber,
  opponentClubNumber,
  poolId,
  thirdClubNumber,
} from './testing/scenario.js'

const testDatabase = createTestDatabase()
const { database } = testDatabase

const defaultSeason = '2025/2026'

const synchronizerOf = (scenario = buildScenario()) => {
  const fake = createFakeFfttClient(scenario)
  const synchronizer = createFfttSynchronizer(fake.client, database, () => {
    /* empty */
  })
  return { fake, synchronizer }
}

const synchronize = async (
  scenario = buildScenario(),
  season = defaultSeason,
  force = false
) => {
  const { fake, synchronizer } = synchronizerOf(scenario)
  const summary = await synchronizer.synchronizeClub({
    clubNumber: mainClubNumber,
    season,
    force,
  })
  return { summary, fake }
}

/** A correction of an already published result sheet is only read when forced. */
const synchronizeForced = (scenario = buildScenario()) =>
  synchronize(scenario, defaultSeason, true)

before(async () => {
  await testDatabase.truncate()
})

beforeEach(async () => {
  await testDatabase.truncate()
})

after(async () => {
  await testDatabase.close()
})

test('rejects a club number that is not numeric', async () => {
  const fake = createFakeFfttClient(buildScenario())
  const synchronizer = createFfttSynchronizer(fake.client, database, () => {
    /* empty */
  })

  await assert.rejects(
    () => synchronizer.synchronizeClub({ clubNumber: '44A123' }),
    /must contain only digits/
  )
})

test('persists the club, its opponents and their teams', async () => {
  await synchronize()

  const storedClubs = await database
    .select()
    .from(clubs)
    .orderBy(asc(clubs.numero))
  assert.deepEqual(
    storedClubs.map((club) => club.numero),
    [thirdClubNumber, mainClubNumber, opponentClubNumber].sort()
  )

  const storedTeams = await database.select().from(teams)
  assert.equal(storedTeams.length, 3)
  assert.deepEqual(storedTeams.map((team) => team.ffttId).sort(), [
    '111',
    '222',
    '333',
  ])
})

test('stores the pool FFTT identifier and not the whole result link', async () => {
  await synchronize()

  const storedPools = await database.select().from(pools)
  assert.equal(
    storedPools.length,
    1,
    'only the pool the club plays in should be persisted'
  )
  assert.equal(storedPools[0]?.ffttId, poolId)
  assert.equal(storedPools[0]?.name, 'Poule A')
})

test('persists only the encounters involving the club', async () => {
  await synchronize()

  const storedEncounters = await database
    .select()
    .from(encounters)
    .orderBy(asc(encounters.championship_day_number))

  assert.deepEqual(
    storedEncounters.map((encounter) => encounter.championship_day_number),
    [1, 2, 3]
  )
})

test('keeps the announced calendar day when converting FFTT dates', async () => {
  await synchronize()

  const storedEncounters = await database
    .select()
    .from(encounters)
    .orderBy(asc(encounters.championship_day_number))

  assert.deepEqual(
    storedEncounters.map((encounter) =>
      encounter.played_at.toISOString().slice(0, 10)
    ),
    ['2025-09-13', '2025-09-27', '2025-10-18']
  )
})

test('fills in the start time of the level, as the FFTT only gives the day', async () => {
  await synchronize()

  const storedEncounters = await database
    .select()
    .from(encounters)
    .orderBy(asc(encounters.championship_day_number))

  // The scenario pool is a Départementale, played at 8:30.
  assert.deepEqual(
    storedEncounters.map((encounter) =>
      encounter.played_at.toISOString().slice(11, 16)
    ),
    ['08:30', '08:30', '08:30']
  )
})

test('derives the encounter status from the scores and the reschedule', async () => {
  await synchronize()

  const storedEncounters = await database
    .select()
    .from(encounters)
    .orderBy(asc(encounters.championship_day_number))

  assert.deepEqual(
    storedEncounters.map((encounter) => encounter.status),
    ['played', 'scheduled', 'reported']
  )
})

test('updates a rescheduled encounter instead of duplicating it', async () => {
  await synchronize()

  const rescheduled = buildScenario()
  const poolEncounters = rescheduled.encountersByPool?.[`6789:${poolId}`]
  assert.ok(poolEncounters !== undefined)
  const firstEncounter = poolEncounters[0]
  assert.ok(firstEncounter !== undefined)
  firstEncounter.plannedDate = '20/09/2025'
  firstEncounter.actualDate = '20/09/2025'

  await synchronize(rescheduled)

  const storedEncounters = await database
    .select()
    .from(encounters)
    .orderBy(asc(encounters.championship_day_number))

  assert.equal(
    storedEncounters.length,
    3,
    'the rescheduled encounter must be updated, not duplicated'
  )
  assert.equal(
    storedEncounters[0]?.played_at.toISOString().slice(0, 10),
    '2025-09-20'
  )
})

test('updates a scheduled encounter when its result is published', async () => {
  const scheduled = buildScenario()
  const scheduledPool = scheduled.encountersByPool?.[`6789:${poolId}`]
  assert.ok(scheduledPool !== undefined)
  const pending = scheduledPool[0]
  assert.ok(pending !== undefined)
  // Before the match is played the FFTT publishes neither a score nor a result sheet.
  delete pending.homeScore
  delete pending.awayScore
  delete pending.detailsLink

  await synchronize(scheduled)

  const beforeResult = await database.select().from(encounters)
  assert.equal(beforeResult.length, 3)
  assert.equal(
    beforeResult.find((row) => row.championship_day_number === 1)?.status,
    'scheduled'
  )

  await synchronize()

  const afterResult = await database
    .select()
    .from(encounters)
    .orderBy(asc(encounters.championship_day_number))

  assert.equal(
    afterResult.length,
    3,
    'publishing the result must not create a second encounter'
  )
  assert.equal(afterResult[0]?.status, 'played')
  assert.equal(afterResult[0]?.home_score, 14)
  assert.equal(afterResult[0]?.away_score, 6)
})

test('is idempotent across repeated synchronizations', async () => {
  await synchronize()
  await synchronize()

  const [
    storedClubs,
    storedTeams,
    storedPools,
    storedEncounters,
    storedLineups,
  ] = await Promise.all([
    database.select().from(clubs),
    database.select().from(teams),
    database.select().from(pools),
    database.select().from(encounters),
    database.select().from(encounter_lineup),
  ])

  assert.equal(storedClubs.length, 3)
  assert.equal(storedTeams.length, 3)
  assert.equal(storedPools.length, 1)
  assert.equal(storedEncounters.length, 3)
  assert.equal(storedLineups.length, 3)
})

test('attaches every player to their own club', async () => {
  await synchronize()

  const storedClubs = await database.select().from(clubs)
  const clubIdByNumber = new Map(
    storedClubs.map((club) => [club.numero, club.id])
  )
  const storedPlayers = await database.select().from(players)

  const byLicense = new Map(
    storedPlayers.map((player) => [player.ffttId, player])
  )
  assert.equal(byLicense.get('L1')?.clubId, clubIdByNumber.get(mainClubNumber))
  assert.equal(
    byLicense.get('L3')?.clubId,
    clubIdByNumber.get(opponentClubNumber)
  )
})

test('downloads a club roster only when a result sheet needs it', async () => {
  const { fake } = await synchronize()

  assert.deepEqual(
    fake.calls.filter((call) => call.startsWith('listLicensesByClub')),
    [
      `listLicensesByClub:${mainClubNumber}`,
      `listLicensesByClub:${opponentClubNumber}`,
    ],
    'only the club itself and the opponent of the published result sheet'
  )

  const storedPlayers = await database.select().from(players)
  assert.equal(
    storedPlayers.some((player) => player.ffttId === 'L4'),
    false,
    'Nantes ASPTT has not been faced yet, its roster is not downloaded'
  )
})

test('downloads a club roster at most once per synchronization', async () => {
  const scenario = buildScenario()
  const poolEncounters = scenario.encountersByPool?.[`6789:${poolId}`]
  assert.ok(poolEncounters !== undefined)
  // Two published result sheets, both involving Nantes ASPTT.
  const published = poolEncounters[0]
  assert.ok(published !== undefined)
  const publishedLink = published.detailsLink
  assert.ok(publishedLink !== undefined)
  for (const pending of poolEncounters.slice(2)) {
    pending.detailsLink = publishedLink
  }

  const { fake } = await synchronize(scenario)

  const rosterCalls = fake.calls.filter((call) =>
    call.startsWith('listLicensesByClub')
  )
  assert.equal(
    rosterCalls.length,
    new Set(rosterCalls).size,
    'no club roster must be downloaded twice'
  )
  assert.equal(rosterCalls.length, 3)
})

test('records the lineup of both teams and reports the players it could not match', async () => {
  const { summary } = await synchronize()

  const storedLineups = await database.select().from(encounter_lineup)
  assert.equal(storedLineups.length, 3)

  assert.equal(summary.lineups, 3)
  assert.equal(
    summary.unmatchedPlayers,
    1,
    'INCONNU Xavier has no license and must be reported'
  )
})

test('reports accurate entity counts in the summary', async () => {
  const { summary } = await synchronize()

  assert.equal(summary.clubs, 3)
  assert.equal(summary.teams, 3)
  assert.equal(summary.players, 3)
  assert.equal(summary.divisions, 1)
  assert.equal(summary.pools, 1)
  assert.equal(summary.encounters, 3)
  assert.equal(summary.skippedEncounters, 0)
})

test('fails when the FFTT application is not authorized', async () => {
  const scenario = buildScenario()
  scenario.initialization = {
    applicationAuthorized: false,
    message: 'Application suspendue',
  }
  const fake = createFakeFfttClient(scenario)
  const synchronizer = createFfttSynchronizer(fake.client, database, () => {
    /* empty */
  })

  await assert.rejects(
    () =>
      synchronizer.synchronizeClub({
        clubNumber: mainClubNumber,
        verifyAccess: true,
      }),
    /Application suspendue/
  )
})

test('fails when the club is unknown to the FFTT', async () => {
  const scenario = buildScenario()
  scenario.clubs = []
  const fake = createFakeFfttClient(scenario)
  const synchronizer = createFfttSynchronizer(fake.client, database, () => {
    /* empty */
  })

  await assert.rejects(
    () => synchronizer.synchronizeClub({ clubNumber: mainClubNumber }),
    /FFTT club not found/
  )
})

test('matches player names whatever the order FFTT uses', async () => {
  const scenario = buildScenario()
  const details = scenario.encounterDetails?.['987654']
  assert.ok(details !== undefined)
  details.players = [
    // FFTT alternates between `NOM Prenom` and `Prenom NOM`, and composed names vary in order.
    { homePlayerLabel: 'Alice MARTIN', awayPlayerLabel: 'Bob DURAND' },
    { homePlayerLabel: 'Chloé BERNARD', awayPlayerLabel: 'INCONNU Xavier' },
  ]

  const { summary } = await synchronize(scenario)

  assert.equal(summary.lineups, 3)
  assert.equal(summary.unmatchedPlayers, 1)
})

test('does not create an encounter when the FFTT date is unusable', async () => {
  const scenario = buildScenario()
  const poolEncounters = scenario.encountersByPool?.[`6789:${poolId}`]
  assert.ok(poolEncounters !== undefined)
  const pending = poolEncounters[2]
  assert.ok(pending !== undefined)
  pending.plannedDate = '32/13/2025'
  delete pending.actualDate

  const { summary } = await synchronize(scenario)

  assert.equal(summary.encounters, 2)
  assert.equal(summary.skippedEncounters, 1)
  assert.equal(summary.skippedEncounterReasons.missingDate, 1)
})

test('stores the team labels and their rank inside the club', async () => {
  await synchronize()

  const storedTeams = await database
    .select()
    .from(teams)
    .orderBy(asc(teams.name))

  assert.deepEqual(
    storedTeams.map((team) => ({ name: team.name, number: team.number })),
    [
      { name: 'Mellinet TT 1', number: 1 },
      { name: 'Nantes ASPTT 3', number: 3 },
      { name: 'St Herblain TT 2', number: 2 },
    ]
  )
})

test('splits the division label into a name, a level and a phase', async () => {
  await synchronize()

  const [division] = await database.select().from(divisions)
  assert.equal(division?.name, 'Départementale 1')
  assert.equal(division?.level, 'Départementale')
  assert.equal(division?.phase, 1)
})

test('keeps each season separate instead of overwriting the previous one', async () => {
  await synchronize(buildScenario(), '2024/2025')
  await synchronize(buildScenario(), '2025/2026')

  const storedSeasons = await database
    .select()
    .from(seasons)
    .orderBy(asc(seasons.name))
  assert.deepEqual(
    storedSeasons.map((season) => season.name),
    ['2024/2025', '2025/2026']
  )

  const storedDivisions = await database.select().from(divisions)
  assert.equal(
    storedDivisions.length,
    2,
    'the same FFTT division must exist once per season'
  )

  const storedPools = await database.select().from(pools)
  assert.equal(storedPools.length, 2)

  const storedEncounters = await database.select().from(encounters)
  assert.equal(
    storedEncounters.length,
    6,
    'each season keeps its own encounters'
  )

  const storedTeams = await database.select().from(teams)
  assert.equal(
    storedTeams.length,
    3,
    'a team keeps a single identity across seasons'
  )
})

test('rejects a malformed season label', async () => {
  const fake = createFakeFfttClient(buildScenario())
  const synchronizer = createFfttSynchronizer(fake.client, database, () => {
    /* empty */
  })

  await assert.rejects(
    () =>
      synchronizer.synchronizeClub({
        clubNumber: mainClubNumber,
        season: '2025-2026',
      }),
    /Expected the 2025\/2026 format/
  )
})

test('fills the lineup of an encounter that was still scheduled', async () => {
  const scheduled = buildScenario()
  const scheduledPool = scheduled.encountersByPool?.[`6789:${poolId}`]
  assert.ok(scheduledPool !== undefined)
  const pending = scheduledPool[0]
  assert.ok(pending !== undefined)
  delete pending.homeScore
  delete pending.awayScore
  delete pending.detailsLink

  await synchronize(scheduled)
  assert.equal(
    (await database.select().from(encounter_lineup)).length,
    0,
    'an encounter that is not played yet has no lineup'
  )

  const { summary } = await synchronize()

  const storedLineups = await database.select().from(encounter_lineup)
  assert.equal(storedLineups.length, 3)
  assert.equal(summary.lineups, 3)
})

test('replaces the lineup when the FFTT corrects the result sheet', async () => {
  await synchronize()

  const storedPlayers = await database.select().from(players)
  const playerIdByLicense = new Map(
    storedPlayers.map((player) => [player.ffttId, player.id])
  )

  const corrected = buildScenario()
  const details = corrected.encounterDetails?.['987654']
  assert.ok(details !== undefined)
  details.players = [
    { homePlayerLabel: 'BERNARD Chloé', awayPlayerLabel: 'DURAND Bob' },
  ]

  await synchronizeForced(corrected)

  const storedLineups = await database.select().from(encounter_lineup)
  assert.equal(
    storedLineups.length,
    2,
    'a player removed from the result sheet must leave the lineup'
  )
  assert.equal(
    storedLineups.some(
      (lineup) => lineup.player_id === playerIdByLicense.get('L1')
    ),
    false,
    'Alice Martin no longer plays this encounter'
  )
})

test('keeps the stored lineup when the FFTT stops publishing the result sheet', async () => {
  await synchronize()

  const withoutSheet = buildScenario()
  const poolEncounters = withoutSheet.encountersByPool?.[`6789:${poolId}`]
  assert.ok(poolEncounters !== undefined)
  const played = poolEncounters[0]
  assert.ok(played !== undefined)
  delete played.detailsLink

  await synchronize(withoutSheet)

  assert.equal(
    (await database.select().from(encounter_lineup)).length,
    3,
    'a missing result sheet must not erase what was already recorded'
  )
})

test('records each player under the team they played for', async () => {
  await synchronize()

  const storedPlayers = await database.select().from(players)
  const playerIdByLicense = new Map(
    storedPlayers.map((player) => [player.ffttId, player.id])
  )
  const storedTeams = await database.select().from(teams)
  const teamIdByName = new Map(
    storedTeams.map((team) => [team.normalizedName, team.id])
  )

  const storedLineups = await database.select().from(encounter_lineup)
  const teamIdByPlayer = new Map(
    storedLineups.map((lineup) => [lineup.player_id, lineup.team_id])
  )

  assert.equal(
    teamIdByPlayer.get(playerIdByLicense.get('L1') ?? ''),
    teamIdByName.get('mellinet tt 1')
  )
  assert.equal(
    teamIdByPlayer.get(playerIdByLicense.get('L3') ?? ''),
    teamIdByName.get('st herblain tt 2')
  )
})

test('refreshes the points of a player between two synchronizations', async () => {
  await synchronize()

  const promoted = buildScenario()
  const roster = promoted.licensesByClub?.[mainClubNumber]
  assert.ok(roster !== undefined)
  const alice = roster[0]
  assert.ok(alice !== undefined)
  alice.points = 1380

  await synchronize(promoted)

  const storedPlayers = await database.select().from(players)
  assert.equal(
    storedPlayers.find((player) => player.ffttId === 'L1')?.points,
    1380
  )
  assert.equal(storedPlayers.length, 3, 'the player must not be duplicated')
})

test('detaches a team that left the pool', async () => {
  await synchronize()
  assert.equal((await database.select().from(pool_team)).length, 3)

  const shrunk = buildScenario()
  const rankings = shrunk.rankingsByPool?.[`6789:${poolId}`]
  assert.ok(rankings !== undefined)
  shrunk.rankingsByPool![`6789:${poolId}`] = rankings.slice(0, 2)

  await synchronize(shrunk)

  assert.equal(
    (await database.select().from(pool_team)).length,
    2,
    'a withdrawn team must not stay attached to the pool'
  )
})

test('still records the encounter when its result sheet cannot be read', async () => {
  const unreachableSheet = buildScenario()
  delete unreachableSheet.encounterDetails

  const { summary } = await synchronize(unreachableSheet)

  const storedEncounters = await database
    .select()
    .from(encounters)
    .orderBy(asc(encounters.championship_day_number))
  assert.equal(storedEncounters.length, 3)
  assert.equal(storedEncounters[0]?.status, 'played')
  assert.equal(storedEncounters[0]?.home_score, 14)
  assert.equal(summary.lineups, 0)
})

const encounterMatchesOfFirstDay = async () => {
  const storedEncounters = await database
    .select()
    .from(encounters)
    .orderBy(asc(encounters.championship_day_number))
  const first = storedEncounters[0]
  assert.ok(first !== undefined)

  return database
    .select()
    .from(encounter_matches)
    .where(eq(encounter_matches.encounter_id, first.id))
    .orderBy(asc(encounter_matches.number))
}

test('records every game of a result sheet with its score and its sets', async () => {
  const { summary } = await synchronize()

  const matches = await encounterMatchesOfFirstDay()
  assert.equal(matches.length, 4)
  assert.equal(summary.matches, 4)

  const first = matches[0]
  assert.equal(first?.type, 'single')
  assert.equal(first?.home_score, 3)
  assert.equal(first?.away_score, 1)
  assert.equal(first?.winner, 'home')
  assert.equal(first?.set_details, '11/9 8/11 11/5 11/7')

  assert.equal(matches[1]?.winner, 'away')
})

test('records a double as a single game holding two players per side', async () => {
  await synchronize()

  const storedPlayers = await database.select().from(players)
  const idOf = (license: string) =>
    storedPlayers.find((player) => player.ffttId === license)?.id

  const double = (await encounterMatchesOfFirstDay())[2]
  assert.equal(double?.type, 'double')
  assert.equal(double?.home_player_id, idOf('L1'))
  assert.equal(double?.home_player2_id, idOf('L2'))
  assert.equal(double?.away_player_id, idOf('L3'))
  assert.equal(
    double?.away_player2_id,
    null,
    'an unlicensed opponent leaves the slot empty'
  )
})

test('leaves the winner unknown for a game that was not played', async () => {
  await synchronize()

  const forfeit = (await encounterMatchesOfFirstDay())[3]
  assert.equal(forfeit?.winner, null)
  assert.equal(forfeit?.home_score, null)
  assert.equal(forfeit?.away_score, null)
})

test('replaces the games when the FFTT corrects the result sheet', async () => {
  await synchronize()
  assert.equal((await encounterMatchesOfFirstDay()).length, 4)

  const corrected = buildScenario()
  const details = corrected.encounterDetails?.['987654']
  assert.ok(details !== undefined)
  details.games = details.games.slice(0, 2)
  const firstGame = details.games[0]
  assert.ok(firstGame !== undefined)
  firstGame.homeScore = 1
  firstGame.awayScore = 3

  await synchronizeForced(corrected)

  const matches = await encounterMatchesOfFirstDay()
  assert.equal(matches.length, 2, 'the removed games must not linger')
  assert.equal(matches[0]?.winner, 'away', 'the corrected score must win')
})

test('puts the players back on their side when the result sheet is swapped', async () => {
  const reference = await synchronize()
  const expectedMatches = await encounterMatchesOfFirstDay()
  const expectedLineup = await database.select().from(encounter_lineup)
  assert.ok(reference.summary.lineups > 0)

  const swapped = buildScenario()
  const details = swapped.encounterDetails?.['987654']
  assert.ok(details !== undefined)
  details.homeTeamLabel = 'St Herblain TT 2'
  details.awayTeamLabel = 'Mellinet TT 1'
  details.players = details.players.map((pair) => ({
    homePlayerLabel: pair.awayPlayerLabel,
    awayPlayerLabel: pair.homePlayerLabel,
  }))
  details.games = details.games.map((game) => ({
    homePlayerLabel: game.awayPlayerLabel,
    awayPlayerLabel: game.homePlayerLabel,
    ...(game.awayScore === undefined ? {} : { homeScore: game.awayScore }),
    ...(game.homeScore === undefined ? {} : { awayScore: game.homeScore }),
    ...(game.setDetails === undefined
      ? {}
      : { setDetails: '9/11 11/8 5/11 7/11' }),
  }))

  await testDatabase.truncate()
  await synchronize(swapped)

  const matches = await encounterMatchesOfFirstDay()
  const storedPlayers = await database.select().from(players)
  const licenseOf = (id: string | null) =>
    storedPlayers.find((player) => player.id === id)?.ffttId ?? null

  assert.equal(matches[0]?.winner, 'home')
  assert.equal(matches[0]?.home_score, 3)
  assert.equal(matches[0]?.set_details, '11/9 8/11 11/5 11/7')
  assert.equal(licenseOf(matches[0]?.home_player_id ?? null), 'L1')
  assert.equal(licenseOf(matches[0]?.away_player_id ?? null), 'L3')
  assert.equal(matches.length, expectedMatches.length)
  assert.equal(matches[1]?.winner, 'away')

  const lineup = await database.select().from(encounter_lineup)
  const storedTeams = await database.select().from(teams)
  const mellinet = storedTeams.find(
    (team) => team.normalizedName === 'mellinet tt 1'
  )
  const alice = lineup.find((member) => licenseOf(member.player_id) === 'L1')
  assert.equal(lineup.length, expectedLineup.length)
  assert.equal(alice?.team_id, mellinet?.id, 'Alice plays for the home team')
  assert.equal(alice?.position, 'A')
})

test('trusts the pool standings over the club numbers published on the encounter', async () => {
  await synchronize()
  const expectedLineup = await database.select().from(encounter_lineup)

  const wrongClubs = buildScenario()
  const encounter =
    wrongClubs.encountersByPool?.[
      Object.keys(wrongClubs.encountersByPool ?? {})[0] ?? ''
    ]?.[0]
  assert.ok(encounter !== undefined)
  // Once the results are entered, the FFTT may give both sides the same club.
  encounter.homeClubNumber = opponentClubNumber
  encounter.awayClubNumber = opponentClubNumber

  await testDatabase.truncate()
  const { summary } = await synchronize(wrongClubs)

  const lineup = await database.select().from(encounter_lineup)
  const storedPlayers = await database.select().from(players)
  const storedTeams = await database.select().from(teams)
  const mellinet = storedTeams.find(
    (team) => team.normalizedName === 'mellinet tt 1'
  )
  const alice = lineup.find(
    (member) =>
      storedPlayers.find((player) => player.id === member.player_id)?.ffttId ===
      'L1'
  )

  assert.equal(lineup.length, expectedLineup.length)
  assert.equal(summary.unmatchedPlayers, 1, 'only the unlicensed opponent')
  assert.equal(alice?.team_id, mellinet?.id)
  assert.equal(alice?.position, 'A')
})

test('skips an empty slot of the result sheet without counting it as unmatched', async () => {
  const incomplete = buildScenario()
  const details = incomplete.encounterDetails?.['987654']
  assert.ok(details !== undefined)
  details.players = [
    { homePlayerLabel: 'MARTIN Alice', awayPlayerLabel: 'DURAND Bob' },
    { homePlayerLabel: 'BERNARD Chloé' },
  ]
  details.games = [
    { homePlayerLabel: 'BERNARD Chloé', homeScore: 3, awayScore: 0 },
  ]

  const { summary } = await synchronize(incomplete)

  assert.equal((await database.select().from(encounter_lineup)).length, 3)
  assert.equal(summary.unmatchedPlayers, 0)
  const matches = await encounterMatchesOfFirstDay()
  assert.equal(matches.length, 1)
  assert.equal(matches[0]?.away_player_id, null)
  assert.equal(matches[0]?.winner, 'home')
})

test('does not duplicate the games across synchronizations', async () => {
  await synchronize()
  await synchronize()

  assert.equal((await database.select().from(encounter_matches)).length, 4)
})

test('records the standings of a pool with their tie breakers', async () => {
  const { summary } = await synchronize()

  const storedTeams = await database.select().from(teams)
  const mellinet = storedTeams.find(
    (team) => team.normalizedName === 'mellinet tt 1'
  )
  const standings = await database.select().from(team_ranking)

  assert.equal(standings.length, 3)
  assert.equal(summary.rankings, 3)

  const leader = standings.find((row) => row.team_id === mellinet?.id)
  assert.equal(leader?.rank, 1)
  assert.equal(leader?.points, 3)
  assert.equal(leader?.played, 1)
  assert.equal(leader?.wins, 1)
  assert.equal(leader?.losses, 0)
  assert.equal(leader?.games_won, 14)
  assert.equal(leader?.games_lost, 6)
})

test('refreshes the standings instead of piling them up', async () => {
  await synchronize()

  const nextDay = buildScenario()
  const rankings = nextDay.rankingsByPool?.[`6789:${poolId}`]
  assert.ok(rankings !== undefined)
  const leader = rankings[0]
  assert.ok(leader !== undefined)
  leader.matchPoints = 6
  leader.matchesPlayed = 2
  leader.wins = 2

  await synchronize(nextDay)

  const standings = await database.select().from(team_ranking)
  assert.equal(standings.length, 3)
  assert.equal(
    standings.find((row) => row.points === 6)?.wins,
    2,
    'the standings of the pool must be updated in place'
  )
})

test('records the slot of every player on the result sheet', async () => {
  await synchronize()

  const storedPlayers = await database.select().from(players)
  const idOf = (license: string) =>
    storedPlayers.find((player) => player.ffttId === license)?.id

  const lineups = await database.select().from(encounter_lineup)
  const positionOf = (playerId: string | undefined) =>
    lineups.find((lineup) => lineup.player_id === playerId)?.position

  assert.equal(positionOf(idOf('L1')), 'A')
  assert.equal(positionOf(idOf('L3')), 'W')
  assert.equal(positionOf(idOf('L2')), 'B')
})

test('only the pools the club plays in have their ranking downloaded', async () => {
  const fake = createFakeFfttClient(buildScenario())
  const synchronizer = createFfttSynchronizer(fake.client, database, () => {
    /* empty */
  })

  await synchronizer.synchronizeClub({ clubNumber: mainClubNumber })

  assert.equal(
    fake.countCalls('listPoolRankings'),
    1,
    'the ranking of the pool the club is absent from is never requested'
  )
})

test('every pool is inspected when the teams do not name theirs', async () => {
  const scenario = buildScenario()
  scenario.teamsByClub = {
    [mainClubNumber]: (scenario.teamsByClub?.[mainClubNumber] ?? []).map(
      (team) => ({ ...team, divisionLink: divisionOnlyLink })
    ),
  }

  const fake = createFakeFfttClient(scenario)
  const synchronizer = createFfttSynchronizer(fake.client, database, () => {
    /* empty */
  })
  const summary = await synchronizer.synchronizeClub({
    clubNumber: mainClubNumber,
  })

  assert.equal(
    fake.countCalls('listPoolRankings'),
    2,
    'the ranking is the only way left to find the pools of the club'
  )
  assert.equal(summary.pools, 1, 'the foreign pool is still left out')
})

const firstDayEncounter = async () => {
  const [first] = await database
    .select()
    .from(encounters)
    .orderBy(asc(encounters.championship_day_number))
  assert.ok(first !== undefined)
  return first
}

test('does not download again the result sheet of a complete encounter', async () => {
  const initial = await synchronize()
  assert.equal(initial.fake.countCalls('getEncounterDetails'), 1)
  assert.equal(initial.summary.skippedSheets, 0)

  const { fake, summary } = await synchronize()

  assert.equal(fake.countCalls('getEncounterDetails'), 0)
  assert.equal(summary.skippedSheets, 1)
  assert.equal(
    (await encounterMatchesOfFirstDay()).length,
    4,
    'the stored games must be kept'
  )
  assert.equal(
    (await database.select().from(encounter_lineup)).length > 0,
    true
  )
})

test('reuses the clubs already stored instead of searching them again', async () => {
  const initial = await synchronize()
  assert.ok(initial.fake.countCalls('searchClubs') > 1)

  const { fake, summary } = await synchronize()

  assert.equal(
    fake.countCalls('searchClubs'),
    1,
    'only the synchronized club itself is refreshed'
  )
  assert.equal(summary.clubs, 1)
})

test('downloads again the result sheet when the final score changes', async () => {
  await synchronize()

  const corrected = buildScenario()
  const published = corrected.encountersByPool?.[`6789:${poolId}`]?.[0]
  assert.ok(published !== undefined)
  published.homeScore = 13
  published.awayScore = 7

  const { fake, summary } = await synchronize(corrected)

  assert.equal(fake.countCalls('getEncounterDetails'), 1)
  assert.equal(summary.skippedSheets, 0)
})

test('downloads every result sheet and club again when forced', async () => {
  await synchronize()

  const { fake, summary } = await synchronizeForced()

  assert.equal(fake.countCalls('getEncounterDetails'), 1)
  assert.ok(fake.countCalls('searchClubs') > 1)
  assert.equal(summary.skippedSheets, 0)
})

test('synchronizes a single encounter and applies the corrections of its sheet', async () => {
  await synchronize()
  const encounter = await firstDayEncounter()

  const corrected = buildScenario()
  const details = corrected.encounterDetails?.['987654']
  assert.ok(details !== undefined)
  details.games = details.games.slice(0, 2)
  const { fake, synchronizer } = synchronizerOf(corrected)

  const summary = await synchronizer.synchronizeEncounter(encounter.id)

  assert.ok(summary !== undefined)
  assert.equal(summary.encounters, 1)
  assert.equal(fake.countCalls('getEncounterDetails'), 1)
  assert.equal(fake.countCalls('listPools'), 0)
  assert.equal(fake.countCalls('listTeams'), 0)
  assert.equal((await encounterMatchesOfFirstDay()).length, 2)
})

test('returns nothing when synchronizing an unknown encounter', async () => {
  await synchronize()
  const { synchronizer } = synchronizerOf()

  const summary = await synchronizer.synchronizeEncounter(
    '00000000-0000-4000-8000-000000000000'
  )

  assert.equal(summary, undefined)
})

test('records the points printed on the result sheet for each player', async () => {
  await synchronize()

  const lineup = await database
    .select({
      points: encounter_lineup.points,
      firstName: players.firstName,
    })
    .from(encounter_lineup)
    .innerJoin(players, eq(encounter_lineup.player_id, players.id))
    .orderBy(asc(players.firstName))

  assert.deepEqual(lineup, [
    { firstName: 'Alice', points: 1250 },
    { firstName: 'Bob', points: 2071 },
    { firstName: 'Chloé', points: null },
  ])
})

test('downloads again a complete result sheet stored without its points', async () => {
  await synchronize()
  await database.update(encounter_lineup).set({ points: null })

  const { fake, summary } = await synchronize()

  assert.equal(fake.countCalls('getEncounterDetails'), 1)
  assert.equal(summary.skippedSheets, 0)
  const points = await database
    .select({ points: encounter_lineup.points })
    .from(encounter_lineup)
  assert.ok(points.some((row) => row.points !== null))
})

test('downloads the games of the club competitors to compute their virtual points', async () => {
  const scenario = buildScenario()
  const [alice, chloe] = scenario.licensesByClub![mainClubNumber]!
  alice!.type = 'T'
  alice!.monthlyPoints = 1262
  alice!.initialPoints = 1200
  scenario.licensesByClub![opponentClubNumber]![0]!.type = 'T'
  scenario.validatedGamesByLicense = {
    [alice!.licenseNumber]: [
      {
        licenseNumber: alice!.licenseNumber,
        result: 'V',
        date: '14/09/2025',
        opponentName: 'DURAND Bob',
        resultPoints: 5,
        eventCoefficient: 1,
        gameId: '1',
      },
      {
        licenseNumber: alice!.licenseNumber,
        result: 'V',
        date: '10/05/2025',
        opponentName: 'LAST Season',
        resultPoints: 40,
        gameId: '0',
      },
    ],
  }
  scenario.gamesByLicense = {
    [alice!.licenseNumber]: [
      {
        date: '14/09/2025',
        opponentName: 'DURAND Bob',
        opponentRanking: '1100',
        victory: 'V',
        isForfeit: false,
        gameId: '1',
      },
      {
        date: '28/09/2025',
        opponentName: 'PETIT Denis',
        opponentRanking: '1600',
        victory: 'V',
        isForfeit: false,
        gameId: '2',
      },
    ],
  }

  const { summary, fake } = await synchronize(scenario)

  assert.equal(summary.playerGames, 2)
  // Only the competitors of the followed club are looked up.
  assert.deepEqual(
    fake.calls.filter((call) => /^list(Validated)?Games:/.test(call)).sort(),
    [
      `listGames:${alice!.licenseNumber}`,
      `listValidatedGames:${alice!.licenseNumber}`,
    ]
  )

  const [stored] = await database
    .select()
    .from(players)
    .where(eq(players.ffttId, alice!.externalId))
  assert.equal(stored?.licenseNumber, alice!.licenseNumber)
  assert.equal(stored?.monthlyPoints, 1262)
  assert.equal(stored?.initialPoints, 1200)
  assert.notEqual(stored?.gamesSyncedAt, null)

  const games = await database
    .select({
      playedOn: player_games.played_on,
      validated: player_games.validated,
      pointsResult: player_games.points_result,
      opponentPoints: player_games.opponent_points,
    })
    .from(player_games)
    .where(eq(player_games.player_id, stored!.id))
    .orderBy(asc(player_games.played_on))
  assert.deepEqual(games, [
    {
      playedOn: '2025-09-14',
      validated: true,
      pointsResult: 5,
      opponentPoints: 1100,
    },
    {
      playedOn: '2025-09-28',
      validated: false,
      pointsResult: null,
      opponentPoints: 1600,
    },
  ])

  const [chloeRow] = await database
    .select({ gamesSyncedAt: players.gamesSyncedAt })
    .from(players)
    .where(eq(players.ffttId, chloe!.externalId))
  assert.equal(chloeRow?.gamesSyncedAt, null)

  // A new synchronization replaces the games instead of adding them again.
  await synchronize(scenario)
  const again = await database
    .select({ id: player_games.id })
    .from(player_games)
    .where(eq(player_games.player_id, stored!.id))
  assert.equal(again.length, 2)
})

test('records the Critérium fédéral échelon and place of the club players', async () => {
  const scenario = buildScenario()
  const [alice] = scenario.licensesByClub![mainClubNumber]!
  alice!.type = 'T'
  scenario.gamesByLicense = {
    [alice!.licenseNumber]: [
      {
        date: '11/10/2025',
        opponentName: 'DURAND Bob',
        opponentRanking: '1100',
        victory: 'V',
        isForfeit: false,
        eventLabel: 'FED_Critérium Fédéral',
      },
    ],
  }
  scenario.organizations = [
    { externalId: '1', label: 'FFTT', code: 'FEDE' },
    { externalId: '51', label: 'DEPARTEMENT', code: 'D12' },
    { externalId: '99', label: 'AUTRE DEPARTEMENT', code: 'D13' },
  ]
  const event = (externalId: string) => ({
    externalId,
    organizationExternalId: '1',
    label: 'FED_Critérium Fédéral',
    type: 'I' as const,
    category: 'C' as const,
  })
  scenario.eventsByOrganization = { '1': [event('100'), event('200')] }
  const division = (externalId: string, label: string) => ({
    externalId,
    organizationExternalId: '51',
    eventExternalId: '200',
    label,
  })
  scenario.divisionsByEvent = {
    '51:200': [division('2001', 'D12_D1 SENIORS MESSIEURS (M)')],
    '51:100': [division('1001', 'D12_D1 SENIORS MESSIEURS (M)')],
  }
  scenario.individualToursByDivision = {
    '200:2001': [
      { label: 'T2 Gr1', tableId: 'T2', date: '15/11/2026' },
      { label: 'T1 Gr1', tableId: 'T1', date: '12/10/2026' },
    ],
    '100:1001': [
      { label: 'T2 Gr1', tableId: 'T2' },
      { label: 'T1 Gr1', tableId: 'T1', date: '12/10/2025' },
    ],
  }
  scenario.individualRankingsByTable = {
    '100:1001:T1': [
      { rank: 1, lastName: 'DURAND', points: 1100, clubName: 'ST HERBLAIN TT' },
      { rank: 2, lastName: 'MARTIN', points: 1250, clubName: 'MELLINET TT' },
    ],
  }

  const { fake } = await synchronize(scenario)

  // The newest event belongs to another season, and other departments are skipped.
  assert.equal(fake.countCalls('listIndividualRankings'), 1)
  assert.equal(fake.countCalls('listDivisions:99'), 0)
  const results = await database
    .select({
      tour: criterium_results.tour,
      playedOn: criterium_results.played_on,
      divisionLabel: criterium_results.division_label,
      rank: criterium_results.rank,
    })
    .from(criterium_results)
  assert.deepEqual(results, [
    {
      tour: 1,
      playedOn: '2025-10-12',
      divisionLabel: 'D12_D1 SENIORS MESSIEURS (M)',
      rank: 2,
    },
  ])
})

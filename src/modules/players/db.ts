import {
  and,
  asc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  lt,
  or,
  sql,
} from 'drizzle-orm'
import { db, type Database } from '../../db/index.js'
import {
  clubs,
  criterium_results,
  divisions,
  encounter_lineup,
  encounter_matches,
  encounters,
  player_games,
  players,
  pools,
  seasons,
} from '../../db/schemas/index.js'
import type { ChampionshipPhase } from '../seasons/season.js'
import { seasonStartYear } from '../seasons/season.js'
import { isCriteriumFederal } from './criterium.js'

/** Every category is covered: a player can play senior, youth and veteran championships alike. */
export interface PlayerDetailsCriteria {
  season: string
  phase: ChampionshipPhase
}

export const buildFindPlayerDetails =
  (database: Database) =>
  async (playerId: string, criteria: PlayerDetailsCriteria) => {
    const [player] = await database
      .select({
        id: players.id,
        firstName: players.firstName,
        lastName: players.lastName,
        points: players.points,
        clubName: clubs.name,
      })
      .from(players)
      .innerJoin(clubs, eq(players.clubId, clubs.id))
      .where(eq(players.id, playerId))
    if (player === undefined) {
      return undefined
    }

    const poolsOfPhase = database
      .select({ id: pools.id })
      .from(pools)
      .innerJoin(divisions, eq(pools.divisionId, divisions.id))
      .innerJoin(seasons, eq(divisions.seasonId, seasons.id))
      .where(
        and(
          eq(seasons.name, criteria.season),
          eq(divisions.phase, criteria.phase)
        )
      )

    // A player can be named on a game without being part of the published lineup.
    const lineupEncounters = database
      .select({ id: encounter_lineup.encounter_id })
      .from(encounter_lineup)
      .where(eq(encounter_lineup.player_id, playerId))
    const gameEncounters = database
      .select({ id: encounter_matches.encounter_id })
      .from(encounter_matches)
      .where(
        or(
          eq(encounter_matches.home_player_id, playerId),
          eq(encounter_matches.home_player2_id, playerId),
          eq(encounter_matches.away_player_id, playerId),
          eq(encounter_matches.away_player2_id, playerId)
        )
      )

    const playedEncounters = await database.query.encounters.findMany({
      where: and(
        inArray(encounters.pool_id, poolsOfPhase),
        or(
          inArray(encounters.id, lineupEncounters),
          inArray(encounters.id, gameEncounters)
        )
      ),
      orderBy: [
        sql`${encounters.championship_day_number} asc nulls last`,
        asc(encounters.played_at),
      ],
      with: {
        pool: { with: { division: true } },
        homeTeam: { with: { club: true } },
        awayTeam: { with: { club: true } },
        // The whole lineup: the points of the opponents are needed too.
        lineup: true,
        matches: {
          orderBy: asc(encounter_matches.number),
          with: {
            homePlayer: true,
            homePlayer2: true,
            awayPlayer: true,
            awayPlayer2: true,
          },
        },
      },
    })

    const seasonStartYearNumber = seasonStartYear(criteria.season)
    const playerGames = await database
      .select({
        played_on: player_games.played_on,
        opponent_name: player_games.opponent_name,
        opponent_points: player_games.opponent_points,
        won: player_games.won,
        forfeit: player_games.forfeit,
        event_label: player_games.event_label,
        validated: player_games.validated,
        points_result: player_games.points_result,
      })
      .from(player_games)
      .where(
        and(
          eq(player_games.player_id, playerId),
          gte(player_games.played_on, `${seasonStartYearNumber}-07-01`),
          lt(player_games.played_on, `${seasonStartYearNumber + 1}-07-01`)
        )
      )
      .orderBy(asc(player_games.played_on), asc(player_games.opponent_name))

    return { player, encounters: playedEncounters, playerGames }
  }

export type FindPlayerDetails = ReturnType<typeof buildFindPlayerDetails>

export const findPlayerDetails = buildFindPlayerDetails(db)

export type PlayerDetailsResult = NonNullable<
  Awaited<ReturnType<typeof findPlayerDetails>>
>

/**
 * Club players whose individual games are synchronized, with their games of
 * the season starting on `seasonStart` (`YYYY-MM-DD`).
 */
export const buildFindClubRanking =
  (database: Database) => async (clubNumber: string, seasonStart: string) => {
    const [club] = await database
      .select({ id: clubs.id, name: clubs.name })
      .from(clubs)
      .where(eq(clubs.numero, clubNumber))
    if (club === undefined) {
      return { clubName: null, players: [], games: [] }
    }

    const rankedPlayers = await database
      .select({
        id: players.id,
        firstName: players.firstName,
        lastName: players.lastName,
        licenseNumber: players.licenseNumber,
        initialPoints: players.initialPoints,
        monthlyPoints: players.monthlyPoints,
        gamesSyncedAt: players.gamesSyncedAt,
      })
      .from(players)
      .where(
        and(
          eq(players.clubId, club.id),
          isNotNull(players.gamesSyncedAt),
          isNotNull(players.monthlyPoints)
        )
      )

    const games =
      rankedPlayers.length === 0
        ? []
        : await database
            .select({
              playerId: player_games.player_id,
              playedOn: player_games.played_on,
              opponentName: player_games.opponent_name,
              opponentPoints: player_games.opponent_points,
              won: player_games.won,
              forfeit: player_games.forfeit,
              coefficient: player_games.coefficient,
              validated: player_games.validated,
              pointsResult: player_games.points_result,
              eventLabel: player_games.event_label,
            })
            .from(player_games)
            .where(
              and(
                inArray(
                  player_games.player_id,
                  rankedPlayers.map((player) => player.id)
                ),
                gte(player_games.played_on, seasonStart)
              )
            )

    return { clubName: club.name, players: rankedPlayers, games }
  }

export type FindClubRanking = ReturnType<typeof buildFindClubRanking>

export const findClubRanking = buildFindClubRanking(db)

export type ClubRankingRows = Awaited<ReturnType<FindClubRanking>>

/**
 * Critérium fédéral games of the club players between `from` included and
 * `to` excluded (`YYYY-MM-DD`), with their échelon and place at each tour of
 * the season.
 */
export const buildFindClubCriterium =
  (database: Database) =>
  async (clubNumber: string, season: string, from: string, to: string) => {
    const [club] = await database
      .select({ id: clubs.id, name: clubs.name })
      .from(clubs)
      .where(eq(clubs.numero, clubNumber))
    if (club === undefined) {
      return { clubName: null, games: [], results: [] }
    }

    const results = await database
      .select({
        playerId: criterium_results.player_id,
        tour: criterium_results.tour,
        playedOn: criterium_results.played_on,
        divisionLabel: criterium_results.division_label,
        rank: criterium_results.rank,
      })
      .from(criterium_results)
      .innerJoin(seasons, eq(criterium_results.season_id, seasons.id))
      .innerJoin(players, eq(criterium_results.player_id, players.id))
      .where(and(eq(players.clubId, club.id), eq(seasons.name, season)))

    const games = await database
      .select({
        playerId: players.id,
        firstName: players.firstName,
        lastName: players.lastName,
        points: players.points,
        monthlyPoints: players.monthlyPoints,
        playedOn: player_games.played_on,
        opponentName: player_games.opponent_name,
        opponentPoints: player_games.opponent_points,
        won: player_games.won,
        forfeit: player_games.forfeit,
        coefficient: player_games.coefficient,
        validated: player_games.validated,
        pointsResult: player_games.points_result,
        eventLabel: player_games.event_label,
      })
      .from(player_games)
      .innerJoin(players, eq(player_games.player_id, players.id))
      .where(
        and(
          eq(players.clubId, club.id),
          gte(player_games.played_on, from),
          lt(player_games.played_on, to),
          // Narrows the scan; the accents are checked by isCriteriumFederal.
          ilike(player_games.event_label, '%rit%rium f%d%ral%')
        )
      )

    return {
      clubName: club.name,
      games: games.filter((game) => isCriteriumFederal(game.eventLabel)),
      results,
    }
  }

export type FindClubCriterium = ReturnType<typeof buildFindClubCriterium>

export const findClubCriterium = buildFindClubCriterium(db)

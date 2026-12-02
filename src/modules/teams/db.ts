import {
  and,
  asc,
  countDistinct,
  desc,
  eq,
  inArray,
  max,
  or,
  sql,
} from 'drizzle-orm'
import { db, type Database } from '../../db/index.js'
import {
  clubs,
  divisions,
  encounter_lineup,
  encounter_matches,
  encounters,
  players,
  pools,
  seasons,
  team_ranking,
  teams,
} from '../../db/schemas/index.js'
import type { ChampionshipPhase } from '../seasons/season.js'
import type { DivisionCategory } from '../divisions/division.js'
import type { PoolStandingRow } from './standings.js'

export interface TeamDetailsCriteria {
  season: string
  phase: ChampionshipPhase
  category: DivisionCategory
}

export const buildFindTeamDetails =
  (database: Database) =>
  async (teamId: string, criteria: TeamDetailsCriteria) => {
    const team = await database.query.teams.findFirst({
      where: eq(teams.id, teamId),
      with: { club: true },
    })
    if (team === undefined) {
      return undefined
    }

    // A team keeps its identity across seasons, so everything is read for one phase only.
    const poolsOfPhase = database
      .select({ id: pools.id })
      .from(pools)
      .innerJoin(divisions, eq(pools.divisionId, divisions.id))
      .innerJoin(seasons, eq(divisions.seasonId, seasons.id))
      .where(
        and(
          eq(seasons.name, criteria.season),
          eq(divisions.phase, criteria.phase),
          eq(divisions.category, criteria.category)
        )
      )

    const calendar = await database.query.encounters.findMany({
      where: and(
        inArray(encounters.pool_id, poolsOfPhase),
        or(eq(encounters.home_team, teamId), eq(encounters.away_team, teamId))
      ),
      orderBy: [
        sql`${encounters.championship_day_number} asc nulls last`,
        asc(encounters.played_at),
      ],
      with: {
        homeTeam: { with: { club: true } },
        awayTeam: { with: { club: true } },
      },
    })

    // The ranking tells the pool of the team; its encounters do when no ranking is known yet.
    const [ranked] = await database
      .select({ poolId: team_ranking.pool_id })
      .from(team_ranking)
      .where(
        and(
          eq(team_ranking.team_id, teamId),
          inArray(team_ranking.pool_id, poolsOfPhase)
        )
      )
      .limit(1)
    const poolId = ranked?.poolId ?? calendar[0]?.pool_id

    const pool =
      poolId === undefined
        ? undefined
        : await database.query.pools.findFirst({
            where: eq(pools.id, poolId),
            with: { division: true },
          })

    const ranking =
      poolId === undefined
        ? []
        : await database
            .select({
              ranking: team_ranking,
              team: { id: teams.id, name: teams.name },
              clubName: clubs.name,
            })
            .from(team_ranking)
            .innerJoin(teams, eq(team_ranking.team_id, teams.id))
            .innerJoin(clubs, eq(teams.clubId, clubs.id))
            .where(eq(team_ranking.pool_id, poolId))
            .orderBy(sql`${team_ranking.rank} asc nulls last`, asc(teams.name))

    const encounterIds = calendar.map((encounter) => encounter.id)
    const appearances = countDistinct(encounter_lineup.encounter_id)
    const roster =
      encounterIds.length === 0
        ? []
        : await database
            .select({
              id: players.id,
              firstName: players.firstName,
              lastName: players.lastName,
              points: players.points,
              appearances,
            })
            .from(encounter_lineup)
            .innerJoin(players, eq(encounter_lineup.player_id, players.id))
            .where(
              and(
                eq(encounter_lineup.team_id, teamId),
                inArray(encounter_lineup.encounter_id, encounterIds)
              )
            )
            .groupBy(players.id)
            .orderBy(
              desc(appearances),
              desc(players.points),
              asc(players.lastName)
            )

    // Each single won brings one point to the team; doubles are shared and left out.
    const singles =
      encounterIds.length === 0
        ? []
        : await database
            .select({
              encounterId: encounter_matches.encounter_id,
              homePlayerId: encounter_matches.home_player_id,
              awayPlayerId: encounter_matches.away_player_id,
              winner: encounter_matches.winner,
            })
            .from(encounter_matches)
            .where(
              and(
                inArray(encounter_matches.encounter_id, encounterIds),
                eq(encounter_matches.type, 'single')
              )
            )
    const playsHome = new Map(
      calendar.map((encounter) => [
        encounter.id,
        encounter.home_team === teamId,
      ])
    )
    const results = new Map<string, { wins: number; losses: number }>()
    for (const single of singles) {
      const home = playsHome.get(single.encounterId)
      const playerId = home ? single.homePlayerId : single.awayPlayerId
      if (playerId === null || single.winner === null) continue
      const result = results.get(playerId) ?? { wins: 0, losses: 0 }
      if ((single.winner === 'home') === home) result.wins += 1
      else result.losses += 1
      results.set(playerId, result)
    }

    return {
      team,
      pool,
      ranking,
      calendar,
      roster: roster.map((player) => ({
        ...player,
        ...(results.get(player.id) ?? { wins: 0, losses: 0 }),
      })),
    }
  }

export type FindTeamDetails = ReturnType<typeof buildFindTeamDetails>

export const findTeamDetails = buildFindTeamDetails(db)

export interface ClubStandingsCriteria extends TeamDetailsCriteria {
  clubNumber: string
}

/**
 * Whole rankings of the pools where the club has a team, plus the latest
 * championship day played there so posters can tell how fresh they are.
 */
export const buildFindClubStandingRows =
  (database: Database) =>
  async (
    criteria: ClubStandingsCriteria
  ): Promise<{ rows: PoolStandingRow[]; latestDayNumber: number | null }> => {
    const poolsOfPhase = database
      .select({ id: pools.id })
      .from(pools)
      .innerJoin(divisions, eq(pools.divisionId, divisions.id))
      .innerJoin(seasons, eq(divisions.seasonId, seasons.id))
      .where(
        and(
          eq(seasons.name, criteria.season),
          eq(divisions.phase, criteria.phase),
          eq(divisions.category, criteria.category)
        )
      )
    const poolsOfClub = database
      .select({ id: team_ranking.pool_id })
      .from(team_ranking)
      .innerJoin(teams, eq(team_ranking.team_id, teams.id))
      .innerJoin(clubs, eq(teams.clubId, clubs.id))
      .where(
        and(
          eq(clubs.numero, criteria.clubNumber),
          inArray(team_ranking.pool_id, poolsOfPhase)
        )
      )

    const rows = await database
      .select({
        poolId: pools.id,
        poolName: pools.name,
        divisionName: divisions.name,
        divisionLevel: divisions.level,
        teamId: teams.id,
        teamName: teams.name,
        teamNumber: teams.number,
        clubNumber: clubs.numero,
        rank: team_ranking.rank,
        points: team_ranking.points,
        played: team_ranking.played,
        wins: team_ranking.wins,
        draws: team_ranking.draws,
        losses: team_ranking.losses,
      })
      .from(team_ranking)
      .innerJoin(pools, eq(team_ranking.pool_id, pools.id))
      .innerJoin(divisions, eq(pools.divisionId, divisions.id))
      .innerJoin(teams, eq(team_ranking.team_id, teams.id))
      .innerJoin(clubs, eq(teams.clubId, clubs.id))
      .where(inArray(team_ranking.pool_id, poolsOfClub))

    const [latest] = await database
      .select({ dayNumber: max(encounters.championship_day_number) })
      .from(encounters)
      .where(
        and(
          inArray(encounters.pool_id, poolsOfClub),
          eq(encounters.status, 'played')
        )
      )

    return { rows, latestDayNumber: latest?.dayNumber ?? null }
  }

export type FindClubStandingRows = ReturnType<typeof buildFindClubStandingRows>

export const findClubStandingRows = buildFindClubStandingRows(db)

export interface ClubTeamsCriteria {
  season: string
  phase: ChampionshipPhase
  clubNumber: string
}

/** Teams of the club over one phase, every championship, with their pool ranking. */
export const buildFindClubTeams =
  (database: Database) => async (criteria: ClubTeamsCriteria) => {
    const club = await database.query.clubs.findFirst({
      where: eq(clubs.numero, criteria.clubNumber),
    })

    const teamRows = await database
      .select({
        team: { id: teams.id, name: teams.name, number: teams.number },
        category: divisions.category,
        division: divisions.name,
        pool: pools.name,
        rank: team_ranking.rank,
        points: team_ranking.points,
        played: team_ranking.played,
        wins: team_ranking.wins,
        draws: team_ranking.draws,
        losses: team_ranking.losses,
      })
      .from(team_ranking)
      .innerJoin(pools, eq(team_ranking.pool_id, pools.id))
      .innerJoin(divisions, eq(pools.divisionId, divisions.id))
      .innerJoin(seasons, eq(divisions.seasonId, seasons.id))
      .innerJoin(teams, eq(team_ranking.team_id, teams.id))
      .innerJoin(clubs, eq(teams.clubId, clubs.id))
      .where(
        and(
          eq(clubs.numero, criteria.clubNumber),
          eq(seasons.name, criteria.season),
          eq(divisions.phase, criteria.phase)
        )
      )

    return { clubName: club?.name ?? null, teams: teamRows }
  }

export type FindClubTeams = ReturnType<typeof buildFindClubTeams>

export const findClubTeams = buildFindClubTeams(db)

export type TeamDetailsResult = NonNullable<
  Awaited<ReturnType<typeof findTeamDetails>>
>

import { and, eq, gte, ilike, inArray, lt } from 'drizzle-orm'
import {
  criterium_results,
  player_games,
  type CriteriumResultInsert,
} from '../../../db/schemas/index.js'
import { nameKey, normalizeName } from '../../../shared/text.js'
import { groupTours, isCriteriumFederal } from '../../players/criterium.js'
import { seasonStartYear } from '../../seasons/season.js'
import { parseFfttDate } from '../mappers.js'
import type {
  FfttDivision,
  FfttEvent,
  FfttIndividualRanking,
  FfttLicense,
  FfttOrganization,
} from '../models.js'
import type { ClubRoster, SynchronizationContext } from './context.js'

type CriteriumResultRecord = Omit<
  CriteriumResultInsert,
  'id' | 'season_id' | 'createdAt' | 'updatedAt'
>

/** A tour published by the federation may be dated a few days off ours. */
const tourMarginDays = 7

const isoDay = (date: Date): string => date.toISOString().slice(0, 10)

const shiftDays = (day: string, days: number): string =>
  isoDay(new Date(Date.parse(day) + days * 86_400_000))

/** Departmental divisions first, where most players play, up to the national ones. */
const criteriumOrganizations = (
  organizations: FfttOrganization[],
  clubNumber: string
): FfttOrganization[] => {
  const rankOf = (code: string): number | undefined => {
    if (code === `D${clubNumber.slice(2, 4)}`) return 0
    if (code === `L${clubNumber.slice(0, 2)}`) return 1
    if (/^Z\d+$/.test(code)) return 2
    if (code === 'FEDE') return 3
    return undefined
  }
  return [
    ...new Map(organizations.map((org) => [org.externalId, org])).values(),
  ]
    .filter((org) => rankOf(org.code) !== undefined)
    .sort((left, right) => rankOf(left.code)! - rankOf(right.code)!)
}

/**
 * Matches a place of the ranking, which only gives the last name and the club,
 * to a club player; namesakes are told apart by their points.
 */
const matchLicense = (
  ranking: FfttIndividualRanking,
  licenses: readonly FfttLicense[]
): FfttLicense | undefined =>
  licenses
    .filter(
      (license) => nameKey(license.lastName) === nameKey(ranking.lastName)
    )
    .sort(
      (left, right) =>
        Math.abs(
          (left.monthlyPoints ?? left.points ?? 0) - (ranking.points ?? 0)
        ) -
        Math.abs(
          (right.monthlyPoints ?? right.points ?? 0) - (ranking.points ?? 0)
        )
    )[0]

/**
 * Downloads the échelon and the place of the club players at each tour of the
 * Critérium fédéral, from the tours they played according to their games. The
 * results stored before are kept when the federation cannot be reached.
 */
export const synchronizeCriteriumResults = async (
  context: SynchronizationContext,
  roster: ClubRoster,
  clubName: string
): Promise<void> => {
  const licenses = roster.licenses.filter(
    (license) =>
      license.clubNumber === context.clubNumber &&
      roster.playerIds.has(license.externalId)
  )
  const playerIds = licenses.map((license) =>
    roster.playerIds.get(license.externalId)!
  )
  if (playerIds.length === 0) {
    return
  }

  const startYear = seasonStartYear(context.seasonName)
  const seasonStart = `${startYear}-07-01`
  const seasonEnd = `${startYear + 1}-07-01`
  const games = (
    await context.database
      .select({
        playerId: player_games.player_id,
        playedOn: player_games.played_on,
        eventLabel: player_games.event_label,
      })
      .from(player_games)
      .where(
        and(
          inArray(player_games.player_id, playerIds),
          gte(player_games.played_on, seasonStart),
          lt(player_games.played_on, seasonEnd),
          ilike(player_games.event_label, '%rit%rium f%d%ral%')
        )
      )
  ).filter((game) => isCriteriumFederal(game.eventLabel))
  if (games.length === 0) {
    return
  }

  const tours = groupTours(games.map((game) => game.playedOn))
  const tourOf = (day: string) =>
    tours.findIndex(
      (tour) =>
        day >= shiftDays(tour.start, -tourMarginDays) &&
        day <= shiftDays(tour.end, tourMarginDays)
    )
  const expected = new Set(
    games.map((game) => `${game.playerId}|${tourOf(game.playedOn)}`)
  )

  try {
    const { client } = context
    const organizations = criteriumOrganizations(
      [
        ...(await client.listOrganizations('L')),
        ...(await client.listOrganizations('D')),
      ],
      context.clubNumber
    )
    const divisionsByOrganization = new Map<string, Promise<FfttDivision[]>>()
    const divisionsOf = (organization: FfttOrganization, event: FfttEvent) => {
      const key = `${organization.externalId}:${event.externalId}`
      if (!divisionsByOrganization.has(key)) {
        divisionsByOrganization.set(
          key,
          client
            .listDivisions(organization.externalId, event.externalId, 'I')
            .then((divisions) =>
              divisions.filter((division) => /\w_/.test(division.label))
            )
        )
      }
      return divisionsByOrganization.get(key)!
    }

    const toursOf = async (event: FfttEvent, division: FfttDivision) =>
      (await client.listIndividualTours(event.externalId, division.externalId))
        .map((tour) => {
          const date = parseFfttDate(tour.date)
          return {
            ...tour,
            number: Number(tour.label.match(/^T(\d+)/i)?.[1] ?? 0),
            day: date === undefined ? undefined : isoDay(date),
          }
        })
        .filter((tour) => tour.number > 0)

    // The federation creates a new Critérium event every season, without
    // telling which: the season of an event shows in the dates of its tours.
    const [firstOrganization] = organizations
    const events = (await client.listEvents('1', 'I'))
      .filter(
        (event) => event.category === 'C' && isCriteriumFederal(event.label)
      )
      .sort((left, right) => Number(right.externalId) - Number(left.externalId))
    let event: FfttEvent | undefined
    for (const candidate of events.slice(0, 3)) {
      if (firstOrganization === undefined) break
      const divisions = await divisionsOf(firstOrganization, candidate)
      for (const division of divisions.slice(0, 3)) {
        const day = (await toursOf(candidate, division)).find(
          (tour) => tour.day !== undefined
        )?.day
        if (day !== undefined) {
          if (day >= seasonStart && day < seasonEnd) event = candidate
          break
        }
      }
      if (event !== undefined) break
    }
    if (event === undefined) {
      context.log('FFTT Critérium fédéral event not found', {
        season: context.seasonName,
      })
      return
    }

    const clubKey = normalizeName(clubName)
    const results = new Map<string, CriteriumResultRecord>()
    for (const organization of organizations) {
      const divisions = await divisionsOf(organization, event)
      await Promise.all(
        divisions.map(async (division) => {
          for (const tour of await toursOf(event, division)) {
            if (tour.day === undefined || tourOf(tour.day) < 0) continue

            const rankings = await client.listIndividualRankings(
              event.externalId,
              division.externalId,
              tour.tableId
            )
            for (const ranking of rankings) {
              if (normalizeName(ranking.clubName) !== clubKey) continue

              const license = matchLicense(ranking, licenses)
              const playerId =
                license === undefined
                  ? undefined
                  : roster.playerIds.get(license.externalId)
              const key = `${playerId}|${tourOf(tour.day)}`
              if (playerId === undefined || results.has(key)) continue

              results.set(key, {
                player_id: playerId,
                tour: tour.number,
                played_on: tour.day,
                division_fftt_id: division.externalId,
                division_label: division.label,
                rank: ranking.rank,
              })
            }
          }
        })
      )
      if ([...expected].every((key) => results.has(key))) break
    }

    await context.database.transaction(async (transaction) => {
      await transaction
        .delete(criterium_results)
        .where(
          and(
            eq(criterium_results.season_id, context.seasonId),
            inArray(criterium_results.player_id, playerIds)
          )
        )
      if (results.size > 0) {
        await transaction.insert(criterium_results).values(
          [...results.values()].map((result) => ({
            ...result,
            season_id: context.seasonId,
          }))
        )
      }
    })
    context.log('FFTT Critérium fédéral results synchronized', {
      count: results.size,
    })
  } catch (error) {
    context.log('FFTT Critérium fédéral results could not be synchronized', {
      reason: error instanceof Error ? error.message : String(error),
    })
  }
}

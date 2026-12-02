import type { PlayerGameInsert } from '../../../db/schemas/index.js'
import { nameKey } from '../../../shared/text.js'
import { seasonStartYear } from '../../seasons/season.js'
import { fallbackCoefficientOf } from '../../players/criterium.js'
import { parseFfttDate } from '../mappers.js'
import type {
  FfttLicense,
  FfttPlayerMatch,
  FfttPlayerResult,
} from '../models.js'
import { findMonthlyPointsByLicense, replacePlayerGames } from './repository.js'
import type { ClubRoster, SynchronizationContext } from './context.js'

export type PlayerGameRecord = Omit<
  PlayerGameInsert,
  'id' | 'player_id' | 'createdAt' | 'updatedAt'
>

const isoDay = (date: Date): string => date.toISOString().slice(0, 10)

/**
 * SPID gives the points of the opponent, possibly behind a national rank such
 * as `N°12 - 2850`. An old style class (`12` for 1200 to 1299) is turned into
 * the lowest points of the class.
 */
export const parseOpponentPoints = (
  value: string | undefined
): number | undefined => {
  const numbers = value?.match(/\d+(?:[.,]\d+)?/g)
  const last = numbers?.at(-1)
  if (last === undefined) {
    return undefined
  }

  const points = Number(last.replace(',', '.'))
  return points < 100 ? points * 100 : points
}

const gameKey = (date: string | undefined, opponentName: string | undefined) =>
  `${date ?? ''}|${nameKey(opponentName ?? '')}`

const isAbsent = (opponentName: string) =>
  /^absent\b/i.test(opponentName.trim())

/** A zero for a current-month game is provisional until monthly points publish. */
const hasPublishedPoints = (
  pointsResult: number | undefined,
  playedOn: string,
  currentMonth: string
): boolean =>
  pointsResult !== undefined &&
  !(pointsResult === 0 && playedOn.startsWith(currentMonth))

/**
 * Merges the federation's games with every game known to SPID, keeping the
 * ones of the season only. Games without published points still wait for their
 * official result and are stored as not validated.
 */
export const mergePlayerGames = (
  validatedGames: FfttPlayerMatch[],
  spidGames: FfttPlayerResult[],
  seasonName: string,
  asOf = new Date()
): PlayerGameRecord[] => {
  const currentMonth = asOf.toISOString().slice(0, 7)
  const seasonStart = isoDay(
    new Date(Date.UTC(seasonStartYear(seasonName), 6, 1))
  )
  const inSeason = (date: string | undefined): string | undefined => {
    const parsed = parseFfttDate(date)
    if (parsed === undefined) {
      return undefined
    }

    const day = isoDay(parsed)
    return day >= seasonStart ? day : undefined
  }

  const spidById = new Map<string, FfttPlayerResult>()
  const spidByKey = new Map<string, FfttPlayerResult>()
  for (const game of spidGames) {
    if (game.gameId !== undefined) {
      spidById.set(game.gameId, game)
    }
    spidByKey.set(gameKey(game.date, game.opponentName), game)
  }

  const matchedSpid = new Set<FfttPlayerResult>()
  const records: PlayerGameRecord[] = []

  for (const game of validatedGames) {
    const playedOn = inSeason(game.date)
    if (playedOn === undefined) {
      continue
    }

    const spid =
      (game.gameId === undefined ? undefined : spidById.get(game.gameId)) ??
      spidByKey.get(gameKey(game.date, game.opponentName))
    if (spid !== undefined) {
      matchedSpid.add(spid)
    }

    const opponentName = game.opponentName ?? spid?.opponentName ?? ''
    const validated = hasPublishedPoints(
      game.resultPoints,
      playedOn,
      currentMonth
    )
    records.push({
      fftt_id: game.gameId ?? spid?.gameId ?? null,
      played_on: playedOn,
      opponent_name: opponentName,
      opponent_license_number:
        game.opponentLicenseNumber ?? spid?.opponentLicenseNumber ?? null,
      opponent_points: parseOpponentPoints(spid?.opponentRanking) ?? null,
      won: game.result === 'V',
      forfeit: (spid?.isForfeit ?? false) || isAbsent(opponentName),
      coefficient:
        game.eventCoefficient ??
        spid?.eventCoefficient ??
        fallbackCoefficientOf(spid?.eventLabel),
      event_label: spid?.eventLabel ?? null,
      validated,
      points_result: validated ? (game.resultPoints ?? null) : null,
    })
  }

  for (const game of spidGames) {
    const playedOn = inSeason(game.date)
    if (matchedSpid.has(game) || playedOn === undefined) {
      continue
    }

    records.push({
      fftt_id: game.gameId ?? null,
      played_on: playedOn,
      opponent_name: game.opponentName,
      opponent_license_number: game.opponentLicenseNumber ?? null,
      opponent_points: parseOpponentPoints(game.opponentRanking) ?? null,
      won: game.victory === 'V',
      forfeit: game.isForfeit || isAbsent(game.opponentName),
      coefficient:
        game.eventCoefficient ?? fallbackCoefficientOf(game.eventLabel),
      event_label: game.eventLabel ?? null,
      validated: false,
      points_result: null,
    })
  }

  return records.sort((left, right) =>
    left.played_on.localeCompare(right.played_on)
  )
}

/**
 * A game is worth points according to the monthly points of both players, but
 * SPID gives the opponent's points of the phase. For the games still waiting
 * for their official result, the opponent's monthly points are used when the
 * opponent is known locally.
 */
export const withOpponentMonthlyPoints = (
  records: readonly PlayerGameRecord[],
  monthlyPointsByLicense: ReadonlyMap<string, number>
): PlayerGameRecord[] =>
  records.map((record) => {
    const monthlyPoints =
      record.validated || !record.opponent_license_number
        ? undefined
        : monthlyPointsByLicense.get(record.opponent_license_number)
    return monthlyPoints === undefined
      ? record
      : { ...record, opponent_points: monthlyPoints }
  })

/** Only competitors play games, so promotional licenses are not looked up. */
const playsCompetitions = (license: FfttLicense) => license.type === 'T'

/**
 * Downloads the individual games of every competitor of the followed club, to
 * compute their virtual points. A player whose games cannot be downloaded
 * keeps the ones stored before.
 */
export const synchronizePlayerGames = async (
  context: SynchronizationContext,
  roster: ClubRoster
): Promise<void> => {
  const competitors = roster.licenses.filter(
    (license) =>
      license.clubNumber === context.clubNumber && playsCompetitions(license)
  )
  const monthlyPointsByLicense = await findMonthlyPointsByLicense(
    context.database
  )

  await Promise.all(
    competitors.map(async (license) => {
      const playerId = roster.playerIds.get(license.externalId)
      if (playerId === undefined) {
        return
      }

      try {
        const [validatedGames, spidGames] = await Promise.all([
          context.client.listValidatedGames(license.licenseNumber),
          context.client.listGames(license.licenseNumber),
        ])
        const records = withOpponentMonthlyPoints(
          mergePlayerGames(validatedGames, spidGames, context.seasonName),
          monthlyPointsByLicense
        )
        await replacePlayerGames(context.database, playerId, records)
        context.summary.playerGames += records.length
      } catch (error) {
        context.log('FFTT player games could not be synchronized', {
          licenseNumber: license.licenseNumber,
          reason: error instanceof Error ? error.message : String(error),
        })
      }
    })
  )
}

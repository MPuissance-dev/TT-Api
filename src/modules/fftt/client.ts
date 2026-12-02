import { createHash, createHmac } from 'node:crypto'
import { XMLParser } from 'fast-xml-parser'
import {
  createConcurrencyLimiter,
  createPacer,
} from '../../shared/concurrency.js'
import { withRetry } from '../../shared/retry.js'
import type {
  FfttClub,
  FfttClubDetails,
  FfttClubSearch,
  FfttDivision,
  FfttEncounter,
  FfttEncounterDetails,
  FfttEncounterDetailsQuery,
  FfttEvent,
  FfttEventCategory,
  FfttEventType,
  FfttIndividualRanking,
  FfttIndividualTour,
  FfttInitialization,
  FfttLicense,
  FfttLicenseDetails,
  FfttOrganization,
  FfttOrganizationType,
  FfttPlayerMatch,
  FfttPlayerResult,
  FfttPlayerSummary,
  FfttPool,
  FfttTeam,
  FfttTeamRanking,
  FfttTeamType,
} from './models.js'

const defaultBaseUrl = 'https://www.fftt.com/mobile/pxml'
const requestTimeoutMs = 10_000
const defaultAttempts = 5
const defaultRetryDelayMs = 1_000
const defaultMaxConcurrentRequests = 4
/** Minimum spacing between two requests, so the FFTT never sees a burst. */
const defaultMinRequestIntervalMs = 200
/** Applied when the FFTT reports a rate limit without stating how long to wait. */
const defaultRateLimitCooldownMs = 15_000
const rateLimitedStatus = 429

export interface FfttClientConfig {
  applicationCode?: string | undefined
  password?: string | undefined
  serie?: string | undefined
  baseUrl?: string | undefined
  endpoint?: string | undefined
  /** Total number of attempts per request, the first one included. */
  attempts?: number | undefined
  /** Delay before the second attempt, doubled after each new failure. */
  retryDelayMs?: number | undefined
  /** Maximum number of requests sent to the FFTT at the same time. */
  maxConcurrentRequests?: number | undefined
  /** Minimum delay between two requests, whatever the concurrency. */
  minRequestIntervalMs?: number | undefined
  /** Fallback pause when the FFTT rate limits without a `Retry-After` header. */
  rateLimitCooldownMs?: number | undefined
  onRetry?:
    ((message: string, context: Record<string, unknown>) => void) | undefined
  sleep?: ((delayMs: number) => Promise<void>) | undefined
}

/** A FFTT response that carries an HTTP status, as opposed to a network failure. */
export class FfttHttpError extends Error {
  constructor(
    readonly status: number,
    /** Delay requested through the `Retry-After` header, when there was one. */
    readonly retryAfterMs?: number | undefined
  ) {
    super(`FFTT API request failed with status ${status}`)
    this.name = 'FfttHttpError'
  }
}

/**
 * `Retry-After` is either a number of seconds or an HTTP date, and a rate
 * limited service is free to send neither.
 */
const retryAfterMs = (header: string | null): number | undefined => {
  if (header === null || header.trim().length === 0) {
    return undefined
  }

  const seconds = Number(header)
  if (!Number.isNaN(seconds)) {
    return seconds <= 0 ? undefined : seconds * 1_000
  }

  const date = Date.parse(header)
  if (Number.isNaN(date)) {
    return undefined
  }

  const delayMs = date - Date.now()
  return delayMs <= 0 ? undefined : delayMs
}

/** A functional error reported inside the XML body: retrying would not help. */
export class FfttApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FfttApiError'
  }
}

const isRetryable = (error: unknown): boolean => {
  if (error instanceof FfttApiError) {
    return false
  }

  if (error instanceof FfttHttpError) {
    // Only the failures the FFTT may recover from on its own.
    return (
      error.status === 408 ||
      error.status === rateLimitedStatus ||
      error.status >= 500
    )
  }

  // Timeouts, resets and DNS failures are all worth another attempt.
  return true
}

interface FfttRequestParameters {
  serie: string
  tm: string
  tmc: string
  id: string
}

type XmlNode = Record<string, unknown>

/**
 * The FFTT publishes its XML in ISO-8859-1, which `Response.text()` would
 * decode as UTF-8, turning every accented letter into U+FFFD for good. The
 * charset is read from the Content-Type header, then from the XML prolog.
 */
const decodeResponse = async (response: Response): Promise<string> => {
  const bytes = new Uint8Array(await response.arrayBuffer())
  const fromHeader = /charset\s*=\s*"?([\w-]+)/i.exec(
    response.headers.get('content-type') ?? ''
  )?.[1]
  const prolog = new TextDecoder('latin1').decode(bytes.subarray(0, 200))
  const fromProlog = /^\s*<\?xml[^>]*encoding\s*=\s*["']([\w-]+)["']/i.exec(
    prolog
  )?.[1]

  for (const charset of [fromHeader, fromProlog]) {
    if (charset === undefined) {
      continue
    }
    try {
      return new TextDecoder(charset).decode(bytes)
    } catch {
      // Unknown charset label: try the next hint.
    }
  }

  return new TextDecoder('utf-8').decode(bytes)
}

const parser = new XMLParser({
  ignoreAttributes: true,
  parseTagValue: false,
  isArray: (name) =>
    [
      'organisme',
      'epreuve',
      'division',
      'equipe',
      'poule',
      'tour',
      'classement',
      'joueur',
      'partie',
    ].includes(name),
})

const requiredConfig = (name: string, value: string | undefined): string => {
  if (value === undefined || value.length === 0) {
    throw new Error(`Missing FFTT configuration: ${name}`)
  }

  return value
}

const formatTimestamp = (date: Date): string => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
    .formatToParts(date)
    .reduce<Record<string, string>>((result, part) => {
      result[part.type] = part.value
      return result
    }, {})

  return `${parts.year}${parts.month}${parts.day}${parts.hour}${parts.minute}${parts.second}${String(
    date.getMilliseconds()
  ).padStart(3, '0')}`
}

const createRequestParameters = (
  config: FfttClientConfig,
  date = new Date()
): FfttRequestParameters => {
  const password = requiredConfig('FFTT_PWD', config.password)
  const timestamp = formatTimestamp(date)
  // MD5 is imposed by the FFTT API signature (tmc = HMAC-SHA1(md5(password), tm)); nothing is stored.
  const passwordHash = createHash('md5').update(password).digest('hex')

  return {
    serie: requiredConfig('FFTT_SERIE', config.serie),
    tm: timestamp,
    tmc: createHmac('sha1', passwordHash).update(timestamp).digest('hex'),
    id: requiredConfig('FFTT_APPLICATION_CODE', config.applicationCode),
  }
}

const isXmlNode = (value: unknown): value is XmlNode =>
  typeof value === 'object' && value !== null

const findNodes = (value: unknown, name: string): XmlNode[] => {
  if (Array.isArray(value)) {
    return value.flatMap((item) => findNodes(item, name))
  }

  if (!isXmlNode(value)) {
    return []
  }

  // The parser yields a lone object when a tag appears once and an array when
  // it repeats, so both shapes are narrowed down to a list of nodes.
  const found = value[name]
  const matches = (Array.isArray(found) ? found : [found]).filter(isXmlNode)

  const nested = Object.entries(value)
    .filter(([key]) => key !== name)
    .flatMap(([, child]) => findNodes(child, name))

  return [...matches, ...nested]
}

/**
 * The FFTT reports a functional error either as a bare `<erreur>` text node or
 * as a structured one, so the search cannot be limited to object nodes.
 */
const findErrorMessage = (value: unknown): string | undefined => {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findErrorMessage(item)
      if (found !== undefined) {
        return found
      }
    }

    return undefined
  }

  if (!isXmlNode(value)) {
    return undefined
  }

  for (const [key, child] of Object.entries(value)) {
    if (key === 'erreur') {
      return typeof child === 'string' ? child : JSON.stringify(child)
    }

    const found = findErrorMessage(child)
    if (found !== undefined) {
      return found
    }
  }

  return undefined
}

const text = (node: XmlNode, field: string): string | undefined => {
  const value = node[field]
  const scalarValue = Array.isArray(value) ? value[0] : value

  if (typeof scalarValue === 'number') {
    return String(scalarValue)
  }

  return typeof scalarValue === 'string' && scalarValue.length > 0
    ? scalarValue
    : undefined
}

const requiredText = (node: XmlNode, field: string): string => {
  const value = text(node, field)
  if (value === undefined) {
    throw new Error(
      `Missing FFTT response field: ${field} for node ${JSON.stringify(node)}`
    )
  }

  return value
}

const requiredTeam = (node: XmlNode, field: string): string => {
  let value = text(node, field)
  value ??= 'Exempt'
  return value
}

const numberValue = (node: XmlNode, field: string): number | undefined => {
  const value = text(node, field)
  if (value === undefined) {
    return undefined
  } else if (value === '-') {
    return 0
  }

  const parsed = Number(value)
  if (Number.isNaN(parsed)) {
    throw new TypeError(
      `Invalid numeric FFTT response field ${field}: ${value}`
    )
  }

  return parsed
}

const resultPointsValue = (node: XmlNode): number | undefined =>
  text(node, 'pointres') === '-' ? undefined : numberValue(node, 'pointres')

const mapClub = (node: XmlNode): FfttClub => ({
  externalId: requiredText(node, 'idclub'),
  number: requiredText(node, 'numero'),
  name: requiredText(node, 'nom'),
  ...(text(node, 'validation') === undefined
    ? {}
    : { validationDate: text(node, 'validation') }),
})

const mapClubDetails = (node: XmlNode): FfttClubDetails => ({
  externalId: requiredText(node, 'idclub'),
  number: requiredText(node, 'numero'),
  ...(text(node, 'nomsalle') === undefined
    ? {}
    : { roomName: text(node, 'nomsalle') }),
  ...(text(node, 'adressesalle1') === undefined
    ? {}
    : { address1: text(node, 'adressesalle1') }),
  ...(text(node, 'adressesalle2') === undefined
    ? {}
    : { address2: text(node, 'adressesalle2') }),
  ...(text(node, 'adressesalle3') === undefined
    ? {}
    : { address3: text(node, 'adressesalle3') }),
  ...(text(node, 'codepsalle') === undefined
    ? {}
    : { postalCode: text(node, 'codepsalle') }),
  ...(text(node, 'villesalle') === undefined
    ? {}
    : { city: text(node, 'villesalle') }),
  ...(text(node, 'web') === undefined ? {} : { website: text(node, 'web') }),
  ...(numberValue(node, 'latitude') === undefined
    ? {}
    : { latitude: numberValue(node, 'latitude') }),
  ...(numberValue(node, 'longitude') === undefined
    ? {}
    : { longitude: numberValue(node, 'longitude') }),
})

const mapOrganization = (node: XmlNode): FfttOrganization => ({
  externalId: requiredText(node, 'id'),
  label: requiredText(node, 'libelle'),
  code: requiredText(node, 'code'),
  ...(text(node, 'idpere') === undefined
    ? {}
    : { parentExternalId: text(node, 'idpere') }),
})

const mapEvent = (node: XmlNode, type: FfttEventType): FfttEvent => ({
  externalId: requiredText(node, 'idepreuve'),
  organizationExternalId: requiredText(node, 'idorga'),
  label: requiredText(node, 'libelle'),
  type,
  category: requiredText(node, 'typepreuve') as FfttEventCategory,
})

const mapDivision = (
  node: XmlNode,
  organizationExternalId: string,
  eventExternalId: string
): FfttDivision => ({
  externalId: requiredText(node, 'iddivision'),
  organizationExternalId,
  eventExternalId,
  label: requiredText(node, 'libelle'),
})

const mapIndividualTour = (node: XmlNode): FfttIndividualTour => {
  const link = requiredText(node, 'lien')

  return {
    label: requiredText(node, 'libelle'),
    tableId: linkParameter(link, 'cx_tableau') ?? link,
    ...(text(node, 'date') === undefined ? {} : { date: text(node, 'date') }),
  }
}

/** `clt` holds the points, prefixed by the national rank of numbered players: `N748 - 2135`. */
const rankingPoints = (value: string | undefined): number | undefined => {
  const points = /(\d+)\s*$/.exec(value ?? '')?.[1]
  return points === undefined ? undefined : Number(points)
}

const mapIndividualRanking = (node: XmlNode): FfttIndividualRanking => {
  const points = rankingPoints(text(node, 'clt'))
  return {
    rank: numberValue(node, 'rang') ?? 0,
    lastName: requiredText(node, 'nom'),
    ...(points === undefined ? {} : { points }),
    clubName: text(node, 'club') ?? '',
  }
}

const mapTeam = (node: XmlNode): FfttTeam => ({
  label: requiredText(node, 'libequipe'),
  divisionLabel: requiredText(node, 'libdivision'),
  ...(text(node, 'liendivision') === undefined
    ? {}
    : { divisionLink: text(node, 'liendivision') }),
  ...(text(node, 'idepr') === undefined
    ? {}
    : { eventExternalId: text(node, 'idepr') }),
  ...(text(node, 'libepr') === undefined
    ? {}
    : { eventLabel: text(node, 'libepr') }),
})

export const linkParameter = (
  link: string,
  name: string
): string | undefined => {
  const value = new URLSearchParams(link.replace(/^.*\?/, '')).get(name)
  return value === null || value.length === 0 ? undefined : value
}

const mapPool = (node: XmlNode, divisionExternalId: string): FfttPool => {
  const link = requiredText(node, 'lien')

  return {
    externalId: linkParameter(link, 'cx_poule') ?? link,
    divisionExternalId,
    label: requiredText(node, 'libelle'),
    link,
  }
}

const extractChampionshipDayNumber = (
  label: string | undefined
): number | undefined => {
  const match = label?.match(/\btour\s+n\D*(\d+)/i)
  return match === undefined || match === null ? undefined : Number(match[1])
}

const mapEncounter = (node: XmlNode): FfttEncounter => ({
  label: requiredText(node, 'libelle'),
  homeTeamLabel: requiredTeam(node, 'equa'),
  awayTeamLabel: requiredTeam(node, 'equb'),
  ...(numberValue(node, 'scorea') === undefined
    ? {}
    : { homeScore: numberValue(node, 'scorea') }),
  ...(numberValue(node, 'scoreb') === undefined
    ? {}
    : { awayScore: numberValue(node, 'scoreb') }),
  ...(text(node, 'dateprevue') === undefined
    ? {}
    : { plannedDate: text(node, 'dateprevue') }),
  ...(text(node, 'datereelle') === undefined
    ? {}
    : { actualDate: text(node, 'datereelle') }),
  ...(text(node, 'lien') === undefined
    ? {}
    : { detailsLink: text(node, 'lien') }),
  ...(text(node, 'ncluba') === undefined
    ? {}
    : { homeClubNumber: text(node, 'ncluba') }),
  ...(text(node, 'nclubb') === undefined
    ? {}
    : { awayClubNumber: text(node, 'nclubb') }),
  ...(text(node, 'poule') === undefined
    ? {}
    : { poolExternalId: text(node, 'poule') }),
  ...(extractChampionshipDayNumber(text(node, 'libelle')) === undefined
    ? {}
    : {
        championshipDayNumber: extractChampionshipDayNumber(
          text(node, 'libelle')
        ),
      }),
  isLive: text(node, 'live') === '1',
})

const mapRanking = (
  node: XmlNode,
  fallbackPoolLabel: string
): FfttTeamRanking => ({
  poolLabel: text(node, 'poule') ?? fallbackPoolLabel,
  rank: numberValue(node, 'clt') ?? 0,
  teamLabel: requiredText(node, 'equipe'),
  matchesPlayed: numberValue(node, 'joue') ?? 0,
  matchPoints: numberValue(node, 'pts') ?? 0,
  clubNumber: requiredText(node, 'numero'),
  ...(text(node, 'idequipe') === undefined
    ? {}
    : { teamExternalId: text(node, 'idequipe') }),
  ...(text(node, 'idclub') === undefined
    ? {}
    : { clubExternalId: text(node, 'idclub') }),
  wins: numberValue(node, 'vic') ?? 0,
  losses: numberValue(node, 'def') ?? 0,
  draws: numberValue(node, 'nul') ?? 0,
  penalties: numberValue(node, 'pf') ?? 0,
  gamesWon: numberValue(node, 'pg') ?? 0,
  gamesLost: numberValue(node, 'pp') ?? 0,
})

const mapLicense = (node: XmlNode): FfttLicense => ({
  externalId: requiredText(node, 'idlicence'),
  licenseNumber: requiredText(node, 'licence'),
  firstName: requiredText(node, 'prenom'),
  lastName: requiredText(node, 'nom'),
  clubNumber: requiredText(node, 'numclub'),
  clubName: requiredText(node, 'nomclub'),
  ...(text(node, 'sexe') === undefined
    ? {}
    : { gender: text(node, 'sexe') as 'M' | 'F' }),
  ...(text(node, 'type') === undefined
    ? {}
    : { type: text(node, 'type') as 'T' | 'P' }),
  ...(text(node, 'certif') === undefined
    ? {}
    : { medicalCertificate: text(node, 'certif') }),
  ...(text(node, 'validation') === undefined
    ? {}
    : { validationDate: text(node, 'validation') }),
  ...(text(node, 'echelon') === undefined
    ? {}
    : { echelon: text(node, 'echelon') }),
  ...(numberValue(node, 'place') === undefined
    ? {}
    : { nationalRank: numberValue(node, 'place') }),
  ...(numberValue(node, 'point') === undefined
    ? {}
    : { points: numberValue(node, 'point') }),
  ...(text(node, 'cat') === undefined
    ? {}
    : { ageCategory: text(node, 'cat') }),
  ...(numberValue(node, 'pointm') === undefined
    ? {}
    : { monthlyPoints: numberValue(node, 'pointm') }),
  ...(numberValue(node, 'apointm') === undefined
    ? {}
    : { previousMonthlyPoints: numberValue(node, 'apointm') }),
  ...(numberValue(node, 'initm') === undefined
    ? {}
    : { initialPoints: numberValue(node, 'initm') }),
})

const mapLicenseDetails = (node: XmlNode): FfttLicenseDetails => ({
  ...mapLicense(node),
  ...(text(node, 'mutation') === undefined
    ? {}
    : { mutationDate: text(node, 'mutation') }),
  ...(text(node, 'natio') === undefined
    ? {}
    : { nationality: text(node, 'natio') }),
  ...(text(node, 'arb') === undefined
    ? {}
    : { refereeGrade: text(node, 'arb') }),
  ...(text(node, 'ja') === undefined ? {} : { umpireGrade: text(node, 'ja') }),
  ...(text(node, 'tech') === undefined
    ? {}
    : { technicianGrade: text(node, 'tech') }),
  ...(text(node, 'naissance') === undefined
    ? {}
    : { birthDate: text(node, 'naissance') }),
})

const mapPlayerSummary = (node: XmlNode): FfttPlayerSummary => ({
  licenseNumber: requiredText(node, 'licence'),
  firstName: requiredText(node, 'prenom'),
  lastName: requiredText(node, 'nom'),
  clubName: requiredText(node, 'nclub'),
  clubNumber: requiredText(node, 'club'),
  ...(text(node, 'clast') === undefined
    ? {}
    : { ranking: text(node, 'clast') }),
})

const optional = <Key extends string, Value>(
  key: Key,
  value: Value | undefined
): Partial<Record<Key, Value>> =>
  value === undefined ? {} : ({ [key]: value } as Record<Key, Value>)

const mapPlayerMatch = (node: XmlNode): FfttPlayerMatch => ({
  licenseNumber: requiredText(node, 'licence'),
  result: requiredText(node, 'vd') === 'V' ? 'V' : 'D',
  ...optional('opponentLicenseNumber', text(node, 'advlic')),
  ...optional('dayNumber', numberValue(node, 'numjourn')),
  ...optional('championshipCode', text(node, 'codechamp')),
  ...optional('date', text(node, 'date')),
  ...optional('opponentName', text(node, 'advnompre')),
  ...optional('resultPoints', resultPointsValue(node)),
  ...optional('eventCoefficient', numberValue(node, 'coefchamp')),
  ...optional('opponentOfficialRanking', text(node, 'advclaof')),
  ...optional('gameId', text(node, 'idpartie')),
})

const mapPlayerResult = (node: XmlNode): FfttPlayerResult => ({
  opponentName: requiredText(node, 'nom'),
  victory: requiredText(node, 'victoire') === 'V' ? 'V' : 'D',
  isForfeit: text(node, 'forfait') === '1',
  ...optional('date', text(node, 'date')),
  ...optional('opponentLicenseNumber', text(node, 'licence')),
  ...optional('opponentRanking', text(node, 'classement')),
  ...optional('eventLabel', text(node, 'epreuve')),
  ...optional('eventCoefficient', numberValue(node, 'coefchamp')),
  ...optional('gameId', text(node, 'idpartie')),
})

const licenseNumberPattern = /^\d+$/

const assertLicenseNumber = (licenseNumber: string) => {
  if (!licenseNumberPattern.test(licenseNumber)) {
    throw new Error('The FFTT license number must contain only digits')
  }
}

export const createFfttClient = (config: FfttClientConfig) => {
  const limit = createConcurrencyLimiter(
    config.maxConcurrentRequests ?? defaultMaxConcurrentRequests
  )
  const pacer = createPacer(
    config.minRequestIntervalMs ?? defaultMinRequestIntervalMs,
    config.sleep === undefined ? {} : { sleep: config.sleep }
  )

  const sendOnce = async (
    script: string,
    params: Record<string, string>
  ): Promise<unknown> => {
    // The signature embeds a timestamp, so it is rebuilt for every attempt.
    const query = new URLSearchParams({
      ...createRequestParameters(config),
      ...params,
    })
    const endpoint =
      config.endpoint !== undefined && script === 'xml_liste_joueur_o.php'
        ? config.endpoint
        : `${config.baseUrl ?? defaultBaseUrl}/${script}`
    const response = await fetch(`${endpoint}?${query.toString()}`, {
      signal: AbortSignal.timeout(requestTimeoutMs),
    })

    if (!response.ok) {
      throw new FfttHttpError(
        response.status,
        retryAfterMs(response.headers.get('retry-after'))
      )
    }

    const parsed = parser.parse(await decodeResponse(response))
    const errorMessage = findErrorMessage(parsed)
    if (errorMessage !== undefined) {
      throw new FfttApiError(`FFTT API returned an error: ${errorMessage}`)
    }

    return parsed
  }

  const request = async (
    script: string,
    params: Record<string, string>
  ): Promise<unknown> =>
    limit(() =>
      withRetry(
        async () => {
          await pacer.acquire()
          return sendOnce(script, params)
        },
        {
          attempts: config.attempts ?? defaultAttempts,
          baseDelayMs: config.retryDelayMs ?? defaultRetryDelayMs,
          isRetryable,
          delayFor: (error, _attempt, backoffDelayMs) => {
            if (
              !(error instanceof FfttHttpError) ||
              error.status !== rateLimitedStatus
            ) {
              return backoffDelayMs
            }

            // Being rate limited concerns every request, not just this one, so
            // the whole client is held back and the wait happens in the pacer
            // rather than here.
            pacer.pause(
              Math.max(
                error.retryAfterMs ??
                  config.rateLimitCooldownMs ??
                  defaultRateLimitCooldownMs,
                backoffDelayMs
              )
            )
            return 0
          },
          onRetry: (error, attempt, delayMs) => {
            config.onRetry?.('FFTT request failed, retrying', {
              script,
              attempt,
              delayMs,
              reason: error instanceof Error ? error.message : String(error),
            })
          },
          ...(config.sleep === undefined ? {} : { sleep: config.sleep }),
        }
      )
    )

  const nodes = async (
    script: string,
    node: string,
    params: Record<string, string>
  ): Promise<XmlNode[]> => findNodes(await request(script, params), node)

  return {
    async initialize(): Promise<FfttInitialization> {
      const result = (await request('xml_initialisation.php', {})) as Record<
        string,
        unknown
      >
      const initialization = findNodes(result, 'initialisation')[0]
      if (initialization === undefined) {
        throw new Error('Missing FFTT initialization response')
      }

      return {
        applicationAuthorized: text(initialization, 'appli') === '1',
        ...(text(initialization, 'message') === undefined
          ? {}
          : { message: text(initialization, 'message') }),
      }
    },

    async listClubsByDepartment(department: string): Promise<FfttClub[]> {
      return (
        await nodes('xml_club_dep2.php', 'club', { dep: department })
      ).map(mapClub)
    },

    async searchClubs(search: FfttClubSearch): Promise<FfttClub[]> {
      const entries = Object.entries({
        dep: search.department,
        ville: search.city,
        numero: search.number,
        code: search.postalCode,
      }).filter(([, value]) => value !== undefined)
      if (entries.length !== 1) {
        throw new Error(
          'FFTT club search requires exactly one search criterion'
        )
      }

      return (
        await nodes(
          'xml_club_b.php',
          'club',
          Object.fromEntries(entries) as Record<string, string>
        )
      ).map(mapClub)
    },

    async getClubDetails(
      clubNumber: string,
      teamId?: string
    ): Promise<FfttClubDetails> {
      const result = (
        await nodes('xml_club_detail.php', 'club', {
          club: clubNumber,
          ...(teamId === undefined ? {} : { idequipe: teamId }),
        })
      )[0]
      if (result === undefined) {
        throw new Error(`FFTT club not found: ${clubNumber}`)
      }

      return mapClubDetails(result)
    },

    async listOrganizations(
      type: FfttOrganizationType,
      parentId?: string
    ): Promise<FfttOrganization[]> {
      return (
        await nodes('xml_organisme.php', 'organisme', {
          type,
          ...(parentId === undefined ? {} : { pere: parentId }),
        })
      ).map(mapOrganization)
    },

    async listEvents(
      organizationId: string,
      type: FfttEventType
    ): Promise<FfttEvent[]> {
      return (
        await nodes('xml_epreuve.php', 'epreuve', {
          organisme: organizationId,
          type,
        })
      ).map((node) => mapEvent(node, type))
    },

    async listDivisions(
      organizationId: string,
      eventId: string,
      type: FfttEventType
    ): Promise<FfttDivision[]> {
      return (
        await nodes('xml_division.php', 'division', {
          organisme: organizationId,
          epreuve: eventId,
          type,
        })
      ).map((node) => mapDivision(node, organizationId, eventId))
    },

    /** Tours of an individual division, each with its own ranking table. */
    async listIndividualTours(
      eventId: string,
      divisionId: string
    ): Promise<FfttIndividualTour[]> {
      return (
        await nodes('xml_result_indiv.php', 'tour', {
          action: 'poule',
          epr: eventId,
          res_division: divisionId,
        })
      ).map(mapIndividualTour)
    },

    async listIndividualRankings(
      eventId: string,
      divisionId: string,
      tableId: string
    ): Promise<FfttIndividualRanking[]> {
      return (
        await nodes('xml_result_indiv.php', 'classement', {
          action: 'classement',
          epr: eventId,
          res_division: divisionId,
          cx_tableau: tableId,
        })
      ).map(mapIndividualRanking)
    },

    async listTeams(
      clubNumber: string,
      type: FfttTeamType = ''
    ): Promise<FfttTeam[]> {
      return (
        await nodes('xml_equipe.php', 'equipe', { numclu: clubNumber, type })
      ).map(mapTeam)
    },

    async listPools(divisionId: string): Promise<FfttPool[]> {
      return (
        await nodes('xml_result_equ.php', 'poule', {
          action: 'poule',
          auto: '1',
          D1: divisionId,
        })
      ).map((node) => mapPool(node, divisionId))
    },

    /**
     * `classement` is the current standing. `initial` lists the teams in the
     * order of the pool draw, with up to date points but a `clt` that is not a
     * rank: it is only a fallback for a pool without a standing yet.
     */
    async listPoolRankings(
      divisionId: string,
      poolId?: string
    ): Promise<FfttTeamRanking[]> {
      const rankingsOf = async (action: 'classement' | 'initial') =>
        (
          await nodes('xml_result_equ.php', 'classement', {
            action,
            auto: '1',
            D1: divisionId,
            ...(poolId === undefined ? {} : { cx_poule: poolId }),
          })
        ).map((node) => mapRanking(node, poolId ?? divisionId))

      const rankings = await rankingsOf('classement')
      return rankings.length > 0 ? rankings : rankingsOf('initial')
    },

    async listPoolEncounters(
      divisionId: string,
      poolId?: string
    ): Promise<FfttEncounter[]> {
      return (
        await nodes('xml_result_equ.php', 'tour', {
          action: '',
          auto: '1',
          D1: divisionId,
          ...(poolId === undefined ? {} : { cx_poule: poolId }),
        })
      ).map(mapEncounter)
    },

    async listEncounters(poolIds: string[]): Promise<FfttEncounter[]> {
      if (poolIds.length === 0) {
        return []
      }

      return (
        await nodes('xml_rencontre_equ.php', 'tour', {
          poule: poolIds.join('|'),
        })
      ).map(mapEncounter)
    },

    async getEncounterDetails(
      query: FfttEncounterDetailsQuery
    ): Promise<FfttEncounterDetails> {
      const result = (await request('xml_chp_renc.php', {
        is_retour: query.isReturn,
        phase: query.phase,
        res_1: query.result1,
        res_2: query.result2,
        renc_id: query.encounterId,
        equip_1: query.team1,
        equip_2: query.team2,
        equip_id1: query.teamId1,
        equip_id2: query.teamId2,
      })) as Record<string, unknown>
      const resultNode = findNodes(result, 'resultat')[0]
      if (resultNode === undefined) {
        throw new Error(`FFTT encounter not found: ${query.encounterId}`)
      }

      return {
        homeTeamLabel: requiredText(resultNode, 'equa'),
        awayTeamLabel: requiredText(resultNode, 'equb'),
        ...(numberValue(resultNode, 'resa') === undefined
          ? {}
          : { homeScore: numberValue(resultNode, 'resa') }),
        ...(numberValue(resultNode, 'resb') === undefined
          ? {}
          : { awayScore: numberValue(resultNode, 'resb') }),
        players: findNodes(result, 'joueur').map((node) => ({
          ...(text(node, 'xja') === undefined
            ? {}
            : { homePlayerLabel: text(node, 'xja') }),
          ...(text(node, 'xca') === undefined
            ? {}
            : { homePlayerRanking: text(node, 'xca') }),
          ...(text(node, 'xjb') === undefined
            ? {}
            : { awayPlayerLabel: text(node, 'xjb') }),
          ...(text(node, 'xcb') === undefined
            ? {}
            : { awayPlayerRanking: text(node, 'xcb') }),
        })),
        games: findNodes(result, 'partie').map((node) => ({
          ...(text(node, 'ja') === undefined
            ? {}
            : { homePlayerLabel: text(node, 'ja') }),
          ...(numberValue(node, 'scorea') === undefined
            ? {}
            : { homeScore: numberValue(node, 'scorea') }),
          ...(text(node, 'jb') === undefined
            ? {}
            : { awayPlayerLabel: text(node, 'jb') }),
          ...(numberValue(node, 'scoreb') === undefined
            ? {}
            : { awayScore: numberValue(node, 'scoreb') }),
          ...(text(node, 'detail') === undefined
            ? {}
            : { setDetails: text(node, 'detail') }),
        })),
      }
    },

    async listPlayersByClub(clubNumber: string): Promise<FfttPlayerSummary[]> {
      if (!/^\d+$/.test(clubNumber)) {
        throw new Error('The FFTT club number must contain only digits')
      }

      return (
        await nodes('xml_liste_joueur_o.php', 'joueur', { club: clubNumber })
      ).map(mapPlayerSummary)
    },

    async listLicensesByClub(clubNumber: string): Promise<FfttLicense[]> {
      if (!/^\d+$/.test(clubNumber)) {
        throw new Error('The FFTT club number must contain only digits')
      }

      return (
        await nodes('xml_licence_b.php', 'licence', { club: clubNumber })
      ).map(mapLicense)
    },

    async getLicense(licenseNumber: string): Promise<FfttLicenseDetails> {
      const result = (
        await nodes('xml_licence_b.php', 'licence', { licence: licenseNumber })
      )[0]
      if (result === undefined) {
        throw new Error(`FFTT license not found: ${licenseNumber}`)
      }

      return mapLicenseDetails(result)
    },

    /** Games validated by the federation, with the points they were worth. */
    async listValidatedGames(
      licenseNumber: string
    ): Promise<FfttPlayerMatch[]> {
      assertLicenseNumber(licenseNumber)
      return (
        await nodes('xml_partie_mysql.php', 'partie', {
          licence: licenseNumber,
        })
      ).map(mapPlayerMatch)
    },

    /** Every game known to SPID, including the ones not validated yet. */
    async listGames(licenseNumber: string): Promise<FfttPlayerResult[]> {
      assertLicenseNumber(licenseNumber)
      return (
        await nodes('xml_partie.php', 'partie', { numlic: licenseNumber })
      ).map(mapPlayerResult)
    },
  }
}

export type FfttClient = ReturnType<typeof createFfttClient>

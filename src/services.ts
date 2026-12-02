import {
  countChampionshipDayDates,
  findEncounter,
  searchEncounterGames,
  searchEncounters,
  type CountChampionshipDayDates,
  type FindEncounter,
  type SearchEncounterGames,
  type SearchEncounters,
} from './modules/encounters/db.js'
import {
  findClubCriterium,
  findClubRanking,
  findPlayerDetails,
  type FindClubCriterium,
  type FindClubRanking,
  type FindPlayerDetails,
} from './modules/players/db.js'
import {
  findClubStandingRows,
  findClubTeams,
  findTeamDetails,
  type FindClubStandingRows,
  type FindClubTeams,
  type FindTeamDetails,
} from './modules/teams/db.js'
import { pingDatabase } from './db/index.js'
import { createFfttClient, type FfttClient } from './modules/fftt/client.js'
import {
  createFfttSynchronizer,
  type FfttSynchronizer,
} from './modules/fftt/index.js'

export interface AppServices {
  encounters: {
    searchEncounters: SearchEncounters
    countChampionshipDayDates: CountChampionshipDayDates
    findEncounter: FindEncounter
    searchEncounterGames: SearchEncounterGames
  }
  teams: {
    findTeamDetails: FindTeamDetails
    findClubStandingRows: FindClubStandingRows
    findClubTeams: FindClubTeams
  }
  players: {
    findPlayerDetails: FindPlayerDetails
    findClubRanking: FindClubRanking
    findClubCriterium: FindClubCriterium
  }
  fftt: FfttClient
  ffttSynchronization: FfttSynchronizer
  graphics: {
    /** Club name emphasised on generated posters. */
    highlightedClubName?: string | undefined
  }
  /** FFTT number of the club the API is built for, used to flag its own teams. */
  followedClubNumber?: string | undefined
  /** Key callers must present to trigger an FFTT synchronization; none closes those routes. */
  synchronizationApiKey?: string | undefined
  /** Rejects when the database cannot be reached, used by GET /health. */
  checkDatabase: () => Promise<void>
}

const unconfiguredClient = createFfttClient({})

export const services: AppServices = {
  encounters: {
    searchEncounters,
    countChampionshipDayDates,
    findEncounter,
    searchEncounterGames,
  },
  teams: {
    findTeamDetails,
    findClubStandingRows,
    findClubTeams,
  },
  players: {
    findPlayerDetails,
    findClubRanking,
    findClubCriterium,
  },
  fftt: unconfiguredClient,
  ffttSynchronization: createFfttSynchronizer(unconfiguredClient),
  graphics: {},
  checkDatabase: pingDatabase,
}

import type { ImageFormat } from '../formats.js'
import { loadEmbeddedFonts, type EmbeddedFonts } from '../fonts.js'
import { loadEmbeddedLogo } from '../logo.js'
import type {
  ClubTeamStanding,
  StandingNeighbour,
} from '../../teams/standings.js'
import { formatCompetition } from './encounters-poster.js'
import {
  defaultOverline,
  escapeHtml,
  renderPosterDocument,
} from './poster-shell.js'

export interface TeamStandingsPosterInput {
  readonly standings: ClubTeamStanding[]
  readonly season: string
  readonly phase: number
  /** Latest championship day played in the pools, shown as the watermark. */
  readonly latestDayNumber: number | null
  readonly format: ImageFormat
  readonly title?: string | undefined
  readonly subtitle?: string | undefined
  readonly highlightedClubName?: string | undefined
  readonly fonts?: EmbeddedFonts | undefined
  readonly logo?: string | null | undefined
}

const defaultTitle = 'Classements des équipes'

const defaultSubtitle = (input: TeamStandingsPosterInput): string =>
  [
    ...(input.latestDayNumber === null
      ? []
      : [`Après la journée ${String(input.latestDayNumber)}`]),
    `Saison ${input.season}`,
    `Phase ${String(input.phase)}`,
  ].join(' · ')

const ordinal = (rank: number | null): string =>
  rank === null ? '–' : `${String(rank)}<sup>${rank === 1 ? 'er' : 'e'}</sup>`

const count = (value: number | null): string =>
  value === null ? '–' : String(value)

/**
 * Lays the cards out on a grid sized from the number of teams, so that a club
 * with three teams gets wide cards and one with ten still fits.
 */
const gridOf = (
  teamCount: number,
  format: ImageFormat
): { columns: number; rows: number } => {
  const columns =
    format.columns === 2
      ? Math.min(teamCount, teamCount <= 6 ? 3 : 4)
      : teamCount <= 3
        ? 1
        : 2
  return {
    columns: Math.max(columns, 1),
    rows: Math.max(Math.ceil(teamCount / Math.max(columns, 1)), 1),
  }
}

const renderNeighbour = (neighbour: StandingNeighbour): string => {
  const classes = [
    'mini-row',
    ...(neighbour.isCurrent ? ['current'] : []),
    ...(neighbour.isClubTeam ? ['club'] : []),
  ]
  return `<li class="${classes.join(' ')}">
        <span class="mini-rank">${count(neighbour.rank)}</span>
        <span class="mini-name">${escapeHtml(neighbour.teamName)}</span>
        <span class="mini-points">${count(neighbour.points)}</span>
      </li>`
}

const renderStanding = (standing: ClubTeamStanding): string => {
  const leader = standing.rank === 1 ? ' leader' : ''

  return `<article class="standing${leader}">
    <div class="standing-head">
      <div class="standing-rank">
        <span class="rank-value">${ordinal(standing.rank)}</span>
        <span class="rank-total">/${String(standing.teamCount)}</span>
      </div>
      <div class="standing-team">
        <div class="team-name">${escapeHtml(standing.teamName)}</div>
        <div class="team-division">${escapeHtml(
          formatCompetition({
            division: standing.divisionName,
            pool: standing.poolName,
          })
        )}</div>
        <div class="team-record">
          <strong>${count(standing.points)} pts</strong>
          <span>${count(standing.wins)} V · ${count(standing.draws)} N · ${count(standing.losses)} D</span>
        </div>
      </div>
    </div>
    <ol class="mini">${standing.neighbours.map(renderNeighbour).join('')}</ol>
  </article>`
}

const renderStandingStyles = (): string => `
    .standings {
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
      grid-template-rows: repeat(var(--rows), minmax(0, auto));
      align-content: center;
      gap: calc(14 * var(--unit));
      overflow: hidden;
      /* Shrinks every card when the grid gets crowded. */
      --u: calc(var(--unit) * var(--fit));
    }
    .standing {
      min-width: 0;
      min-height: 0;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: calc(10 * var(--u));
      padding: calc(14 * var(--u)) calc(18 * var(--u));
      border: calc(1 * var(--unit)) solid rgba(255, 255, 255, 0.14);
      border-left: calc(5 * var(--unit)) solid var(--club-blue);
      border-radius: calc(18 * var(--unit));
      background: rgba(255, 255, 255, 0.06);
    }
    .standing.leader { background: linear-gradient(120deg, rgba(70, 144, 180, 0.32), rgba(255, 255, 255, 0.06) 70%); }
    .standing-head {
      display: flex;
      align-items: center;
      gap: calc(16 * var(--u));
      min-width: 0;
    }
    .standing-rank {
      flex: none;
      display: flex;
      align-items: baseline;
      min-width: calc(92 * var(--u));
    }
    .rank-value {
      font-size: calc(54 * var(--u));
      font-weight: 900;
      line-height: 1;
      color: var(--club-blue);
    }
    .leader .rank-value { color: #fff; }
    .rank-value sup { font-size: 0.45em; vertical-align: top; margin-left: calc(2 * var(--u)); }
    .rank-total { font-size: calc(22 * var(--u)); font-weight: 700; color: var(--text-muted); }
    .standing-team {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: calc(3 * var(--u));
    }
    .team-name, .team-division, .mini-name {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .team-name { font-size: calc(26 * var(--u)); font-weight: 800; }
    .team-division { font-size: calc(17 * var(--u)); color: var(--text-muted); }
    .team-record {
      display: flex;
      flex-wrap: wrap;
      column-gap: calc(12 * var(--u));
      font-size: calc(18 * var(--u));
      color: var(--text-soft);
    }
    .team-record > * { white-space: nowrap; }
    .team-record strong { color: #fff; font-weight: 900; }
    .mini {
      margin: 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: calc(3 * var(--u));
    }
    .mini-row {
      display: flex;
      align-items: center;
      gap: calc(10 * var(--u));
      padding: calc(3 * var(--u)) calc(12 * var(--u));
      border-radius: calc(12 * var(--u));
      background: rgba(255, 255, 255, 0.04);
      font-size: calc(17 * var(--u));
      color: var(--text-soft);
    }
    .mini-row.club { color: var(--club-blue); font-weight: 700; }
    .mini-row.current { background: rgba(70, 144, 180, 0.5); color: #fff; font-weight: 800; }
    .mini-rank { flex: none; min-width: calc(22 * var(--u)); text-align: center; font-weight: 800; }
    .mini-name { flex: 1; min-width: 0; }
    .mini-points { flex: none; font-weight: 800; }
    .mini-points::after { content: " pts"; font-weight: 400; color: var(--text-muted); }
    .mini-row.current .mini-points::after { color: var(--text-soft); }`

/** One card per team of the club: its rank and the teams around it. */
export const renderTeamStandingsPoster = (
  input: TeamStandingsPosterInput
): string => {
  const fonts = input.fonts ?? loadEmbeddedFonts()
  const logo = input.logo === undefined ? loadEmbeddedLogo() : input.logo
  const { columns, rows } = gridOf(input.standings.length, input.format)
  // Cards are designed for five rows on the reference portrait format: they
  // shrink past what the canvas holds and grow a little for a few teams.
  const comfortableRows =
    input.format.columns === 2
      ? 2.4
      : (5 * input.format.height) /
        input.format.width /
        (1.25 * input.format.textScale)
  const fit = Math.min(1.25, comfortableRows / rows)
  const content =
    input.standings.length === 0
      ? '<div class="empty">Aucun classement disponible</div>'
      : input.standings.map(renderStanding).join('')

  return renderPosterDocument({
    format: input.format,
    fonts,
    logo,
    overline: defaultOverline,
    title: input.title ?? defaultTitle,
    subtitle: input.subtitle ?? defaultSubtitle(input),
    dayNumber: input.latestDayNumber,
    styles: renderStandingStyles(),
    content,
    mainClass: 'standings',
    bodyStyle: `--columns: ${String(columns)}; --rows: ${String(rows)}; --fit: ${fit.toFixed(3)}`,
    footerStart: input.highlightedClubName,
    footerEnd: 'Point classements',
  })
}

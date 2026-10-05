import type { ImageFormat, PosterDensity } from '../formats.js'
import { loadEmbeddedFonts, type EmbeddedFonts } from '../fonts.js'
import { loadEmbeddedLogo } from '../logo.js'
import type { PosterEncounter, PosterTeam } from '../view-model.js'
import { hasKnownTime } from '../../divisions/schedule.js'
import {
  defaultOverline,
  escapeHtml,
  renderPosterDocument,
} from './poster-shell.js'

export { escapeHtml } from './poster-shell.js'

export interface EncountersPosterInput {
  readonly encounters: PosterEncounter[]
  readonly format: ImageFormat
  /** Defaults to the championship day of the first encounter. */
  readonly title?: string | undefined
  /** Defaults to the season and phase of the first encounter. */
  readonly subtitle?: string | undefined
  /** Club name displayed in the footer. */
  readonly highlightedClubName?: string | undefined
  /** FFTT number of the club whose teams and wins are emphasised. */
  readonly highlightedClubNumber?: string | undefined
  readonly fonts?: EmbeddedFonts | undefined
  /** Logo data URI. Defaults to the logo of the graphic directory, `null` disables it. */
  readonly logo?: string | null | undefined
  /** Small caps line above the title. */
  readonly overline?: string | undefined
}

/**
 * Encounter dates are Paris wall-clock times stored on the UTC calendar, so
 * they are formatted in UTC: converting them to Paris would shift the time.
 */
const dateFormatter = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})

const formatTime = (date: Date): string => {
  const hours = String(date.getUTCHours())
  const minutes = date.getUTCMinutes()
  return minutes === 0
    ? `${hours}h`
    : `${hours}h${String(minutes).padStart(2, '0')}`
}

const formatPlayedAt = (playedAt: string): string => {
  const date = new Date(playedAt)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  const day = dateFormatter.format(date)
  // Midnight means the FFTT gave no time and no default applies to the level.
  return hasKnownTime(date) ? `${day} · ${formatTime(date)}` : day
}

/** The winning side is emphasised, the losing one dimmed; a draw keeps both. */
const renderScore = (encounter: PosterEncounter): string => {
  if (encounter.status !== 'PLAYED') {
    return `<div class="score pending">VS</div>`
  }
  const home = encounter.homeScore ?? 0
  const away = encounter.awayScore ?? 0
  const side = (score: number, other: number) =>
    `<span class="${score < other ? 'loser' : 'winner'}">${String(score)}</span>`

  return `<div class="score">${side(home, away)}<span class="separator">-</span>${side(away, home)}</div>`
}

const statusLabels: Record<PosterEncounter['status'], string> = {
  PLAYED: 'Terminé',
  SCHEDULED: 'À venir',
  REPORTED: 'Reporté',
}

const defaultTitle = (encounters: PosterEncounter[]): string => {
  const first = encounters[0]
  return first?.championshipDayNumber == null
    ? 'Rencontres'
    : `Journée ${String(first.championshipDayNumber)}`
}

const defaultSubtitle = (encounters: PosterEncounter[]): string => {
  const first = encounters[0]
  return first === undefined
    ? ''
    : `Saison ${first.season} · Phase ${String(first.phase)}`
}

const isClubTeam = (
  team: PosterTeam,
  highlightedClubNumber: string | undefined
): boolean =>
  highlightedClubNumber !== undefined &&
  team.clubNumber === highlightedClubNumber

export const isHighlightedClubWin = (
  encounter: PosterEncounter,
  highlightedClubNumber: string | undefined
): boolean => {
  if (
    encounter.status !== 'PLAYED' ||
    encounter.homeScore === null ||
    encounter.awayScore === null
  ) {
    return false
  }
  const home = isClubTeam(encounter.homeTeam, highlightedClubNumber)
  const away = isClubTeam(encounter.awayTeam, highlightedClubNumber)
  if (home === away) {
    return false
  }
  return home
    ? encounter.homeScore > encounter.awayScore
    : encounter.awayScore > encounter.homeScore
}

const renderTeam = (
  team: PosterTeam,
  alignment: 'left' | 'right',
  highlightedClubNumber: string | undefined,
  density: PosterDensity
): string => {
  const highlighted = isClubTeam(team, highlightedClubNumber)
  const lineup =
    density === 'regular'
      ? team.lineup.map((player) => escapeHtml(player.fullName)).join(' · ')
      : ''
  const club =
    density === 'dense'
      ? ''
      : `<div class="team-club">${escapeHtml(team.clubName)}</div>`

  return `<div class="team ${alignment}${highlighted ? ' highlight' : ''}">
      <div class="team-name">${escapeHtml(team.name)}</div>
      ${club}
      ${lineup === '' ? '' : `<div class="lineup">${lineup}</div>`}
    </div>`
}

/** The FFTT often repeats the pool in the division label ("… Poule 2 · Poule 2"). */
export const formatCompetition = (
  encounter: Pick<PosterEncounter, 'division' | 'pool'>
): string =>
  encounter.division.toLowerCase().includes(encounter.pool.toLowerCase())
    ? encounter.division
    : `${encounter.division} · ${encounter.pool}`

const renderEncounter = (
  encounter: PosterEncounter,
  highlightedClubNumber: string | undefined,
  density: PosterDensity
): string => {
  const win = isHighlightedClubWin(encounter, highlightedClubNumber)
  const status = win ? 'Victoire' : statusLabels[encounter.status]
  const statusClass = win ? 'win' : encounter.status.toLowerCase()
  const club =
    isClubTeam(encounter.homeTeam, highlightedClubNumber) ||
    isClubTeam(encounter.awayTeam, highlightedClubNumber)
  const classes = ['card', ...(club ? ['club'] : []), ...(win ? ['win'] : [])]

  return `<article class="${classes.join(' ')}">
    <div class="card-meta">
      <span>${escapeHtml(formatCompetition(encounter))}</span>
      <span>${escapeHtml(formatPlayedAt(encounter.playedAt))}</span>
    </div>
    <div class="card-body">
      ${renderTeam(encounter.homeTeam, 'left', highlightedClubNumber, density)}
      <div class="score-block">
        ${renderScore(encounter)}
        <div class="status ${statusClass}">${escapeHtml(status)}</div>
      </div>
      ${renderTeam(encounter.awayTeam, 'right', highlightedClubNumber, density)}
    </div>
  </article>`
}

const renderEmptyState = (): string =>
  `<div class="empty">Aucune rencontre à afficher</div>`

/** Styles of the encounter cards; the frame comes from the poster shell. */
const renderCardStyles = (): string => `
    .cards {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: calc(20 * var(--unit));
      min-height: 0;
      /* Guarantees the stack can never spill over the footer, whatever the data. */
      overflow: hidden;
    }
    .card {
      background: rgba(255, 255, 255, 0.07);
      border: calc(1 * var(--unit)) solid rgba(255, 255, 255, 0.12);
      border-radius: calc(24 * var(--unit));
      padding: calc(24 * var(--unit)) calc(28 * var(--unit));
      display: flex;
      flex-direction: column;
      gap: calc(14 * var(--unit));
      /* Natural height: a short list must not stretch its cards to fill the poster. */
      flex: 0 0 auto;
    }
    .card-meta {
      display: flex;
      justify-content: space-between;
      gap: calc(16 * var(--unit));
      font-size: calc(20 * var(--unit));
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: calc(0.5 * var(--unit));
    }
    /*
     * Every text line is clamped so a card has the same height whatever the
     * data. Without this, one long club name would wrap and push the stack
     * past the bottom of the poster.
     */
    .card-meta span,
    .team-name,
    .team-club,
    .lineup {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .card-meta span:last-child { flex: none; }
    .card-body {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      gap: calc(20 * var(--unit));
      align-items: center;
    }
    .team { min-width: 0; }
    .team.right { text-align: right; }
    .team-name {
      font-size: calc(34 * var(--unit));
      font-weight: 800;
      line-height: 1.15;
    }
    .team-club { font-size: calc(22 * var(--unit)); color: var(--text-soft); }
    .team.highlight .team-name { color: var(--club-blue); }
    .lineup {
      margin-top: calc(6 * var(--unit));
      font-size: calc(18 * var(--unit));
      color: var(--text-muted);
      line-height: 1.3;
    }
    .score-block {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: calc(6 * var(--unit));
    }
    .score {
      display: flex;
      align-items: baseline;
      gap: calc(10 * var(--unit));
      padding: calc(2 * var(--unit)) calc(20 * var(--unit));
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.08);
      border: calc(1 * var(--unit)) solid rgba(255, 255, 255, 0.1);
      font-size: calc(48 * var(--unit));
      font-weight: 900;
      white-space: nowrap;
    }
    .score .loser { color: var(--text-muted); font-weight: 700; }
    .score .separator { color: var(--text-muted); font-weight: 400; }
    .score.pending { color: var(--club-blue); }
    .status {
      padding: calc(2 * var(--unit)) calc(12 * var(--unit));
      border-radius: 999px;
      border: calc(1.5 * var(--unit)) solid transparent;
      font-size: calc(15 * var(--unit));
      font-weight: 700;
      letter-spacing: calc(1 * var(--unit));
      color: var(--text-muted);
      text-transform: uppercase;
      white-space: nowrap;
    }
    .status.played { background: rgba(255, 255, 255, 0.1); }
    .status.scheduled { border-color: var(--club-blue); color: var(--club-blue); }
    .status.reported {
      border-color: var(--text-muted);
      text-decoration: line-through;
    }
    .status.win { background: var(--text); color: var(--club-blue-dark); }
    /* Thin blue edge on every encounter of the club, win or not. */
    .card.club { box-shadow: inset calc(6 * var(--unit)) 0 0 var(--club-blue); }
.card.win {
      background: linear-gradient(
        135deg,
        var(--club-blue) 0%,
        var(--club-blue-dark) 100%
      );
      border-color: rgba(255, 255, 255, 0.35);
      box-shadow:
        inset calc(6 * var(--unit)) 0 0 var(--text),
        0 0 calc(24 * var(--unit)) rgba(70, 144, 180, 0.35);
    }
    /* On the blue card, the club's own blue would vanish: everything is white. */
    .card.win .card-meta,
    .card.win .team-club,
    .card.win .lineup { color: rgba(255, 255, 255, 0.8); }
    .card.win .team.highlight .team-name,
    .card.win .score { color: var(--text); }
    .card.win .score {
      background: rgba(0, 0, 0, 0.18);
      border-color: rgba(255, 255, 255, 0.25);
    }
    .card.win .score .loser,
    .card.win .score .separator { color: rgba(255, 255, 255, 0.7); }
    body.compact .cards { gap: calc(16 * var(--unit)); }
    body.compact .card {
      padding: calc(18 * var(--unit)) calc(24 * var(--unit));
      gap: calc(10 * var(--unit));
    }
    body.dense .cards { gap: calc(16 * var(--unit)); }
    body.dense .card {
      padding: calc(10 * var(--unit)) calc(24 * var(--unit));
      gap: calc(4 * var(--unit));
      border-radius: calc(18 * var(--unit));
    }
    body.dense .card-meta { font-size: calc(17 * var(--unit)); }
    body.dense .team-name { font-size: calc(30 * var(--unit)); }
    body.dense .score {
      font-size: calc(36 * var(--unit));
      line-height: 1;
      padding: 0 calc(16 * var(--unit));
    }
    body.dense .score-block { gap: calc(3 * var(--unit)); }
    body.dense .status {
      font-size: calc(12 * var(--unit));
      line-height: 1.1;
      padding: 0 calc(10 * var(--unit));
    }
    body.columns-2 .cards {
      display: grid;
      grid-auto-flow: column;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-template-rows: repeat(var(--rows), auto);
      align-content: center;
      column-gap: calc(20 * var(--unit));
    }
    /* Half-width cards: a lighter score leaves more room to the team names. */
    body.columns-2 .card-body { gap: calc(12 * var(--unit)); }
    body.columns-2 .team-name { font-size: calc(27 * var(--unit)); }
    body.columns-2 .score { font-size: calc(32 * var(--unit)); padding: 0 calc(12 * var(--unit)); }`

/** Builds the standalone HTML document of the encounters of a day. */
export const renderEncountersPoster = (
  input: EncountersPosterInput
): string => {
  const { encounters, format, highlightedClubName, highlightedClubNumber } =
    input
  const fonts = input.fonts ?? loadEmbeddedFonts()
  const logo = input.logo === undefined ? loadEmbeddedLogo() : input.logo
  const overline = input.overline ?? defaultOverline
  const dayNumber = encounters[0]?.championshipDayNumber ?? null
  const visible = encounters.slice(0, format.maxEncounters)
  const hiddenCount = encounters.length - visible.length

  const title = input.title ?? defaultTitle(encounters)
  const subtitle = input.subtitle ?? defaultSubtitle(encounters)

  const cards =
    visible.length === 0
      ? renderEmptyState()
      : visible
          .map((encounter) =>
            renderEncounter(encounter, highlightedClubNumber, format.density)
          )
          .join('')

  return renderPosterDocument({
    format,
    fonts,
    logo,
    overline,
    title,
    subtitle,
    dayNumber,
    styles: renderCardStyles(),
    content: cards,
    mainClass: 'cards',
    bodyStyle: `--rows: ${String(Math.max(Math.ceil(visible.length / format.columns), 1))}`,
    footerStart: highlightedClubName,
    footerEnd:
      hiddenCount > 0
        ? `+${String(hiddenCount)} autre${hiddenCount > 1 ? 's' : ''}`
        : '',
  })
}

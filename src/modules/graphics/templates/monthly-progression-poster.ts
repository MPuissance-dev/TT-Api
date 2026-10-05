import type { ImageFormat } from '../formats.js'
import { loadEmbeddedFonts, type EmbeddedFonts } from '../fonts.js'
import { loadEmbeddedLogo } from '../logo.js'
import type {
  PosterMonthlyProgression,
  PosterProgression,
} from '../view-model.js'
import { escapeHtml, renderPosterDocument } from './poster-shell.js'

export interface MonthlyProgressionPosterInput {
  readonly monthlyProgression: PosterMonthlyProgression
  readonly format: ImageFormat
  /** Defaults to "Top progressions du mois". */
  readonly title?: string | undefined
  /** Defaults to the reference ranking and the season. */
  readonly subtitle?: string | undefined
  /** Club name displayed in the footer. */
  readonly highlightedClubName?: string | undefined
  readonly fonts?: EmbeddedFonts | undefined
  /** Logo data URI. Defaults to the logo of the graphic directory, `null` disables it. */
  readonly logo?: string | null | undefined
  /** Small caps line above the title. */
  readonly overline?: string | undefined
}

const defaultTitle = 'Top progressions du mois'

const defaultSubtitle = (progression: PosterMonthlyProgression): string =>
  `Depuis le dernier classement mensuel · Saison ${progression.season}`

const formatPoints = (points: number): string =>
  points.toLocaleString('fr-FR', {
    maximumFractionDigits: 2,
    useGrouping: false,
  })

const formatGames = (count: number): string =>
  `${String(count)} partie${count > 1 ? 's' : ''}`

const renderProgression = (progression: PosterProgression): string => {
  const classes = ['progress', ...(progression.rank === 1 ? ['first'] : [])]

  return `<article class="${classes.join(' ')}">
    <div class="rank">${String(progression.rank)}</div>
    <div class="progress-main">
      <div class="progress-name">${escapeHtml(progression.playerName)}</div>
      <div class="progress-points">
        <span>${escapeHtml(formatPoints(progression.monthlyPoints))}</span>
        <span class="arrow">→</span>
        <strong>${escapeHtml(formatPoints(progression.virtualPoints))} pts</strong>
        <span class="games">· ${escapeHtml(formatGames(progression.pendingGames))}</span>
      </div>
    </div>
    <div class="progress-gain">
      <div class="gain-value">+${escapeHtml(formatPoints(progression.progression))}</div>
      <div class="gain-label">pts</div>
    </div>
  </article>`
}

const renderEmptyState = (): string =>
  `<div class="empty">Aucune progression depuis le dernier classement</div>`

/** Styles of the progression cards; the frame comes from the poster shell. */
const renderProgressionStyles = (): string => `
    .progressions {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: calc(20 * var(--unit));
      min-height: 0;
      overflow: hidden;
    }
    .progress {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      gap: calc(26 * var(--unit));
      padding: calc(18 * var(--unit)) calc(30 * var(--unit));
      background: rgba(255, 255, 255, 0.07);
      border: calc(1 * var(--unit)) solid rgba(255, 255, 255, 0.12);
      border-radius: calc(22 * var(--unit));
      box-shadow: inset calc(6 * var(--unit)) 0 0 var(--club-blue);
    }
    .progress.first {
      background: linear-gradient(135deg, var(--club-blue) 0%, var(--club-blue-dark) 100%);
      border-color: rgba(255, 255, 255, 0.35);
      box-shadow:
        inset calc(6 * var(--unit)) 0 0 var(--text),
        0 0 calc(24 * var(--unit)) rgba(70, 144, 180, 0.35);
    }
    .rank {
      flex: none;
      width: calc(72 * var(--unit));
      height: calc(72 * var(--unit));
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
      border: calc(3 * var(--unit)) solid var(--club-blue);
      color: var(--club-blue);
      font-size: calc(40 * var(--unit));
      font-weight: 900;
    }
    .progress.first .rank {
      background: var(--text);
      border-color: var(--text);
      color: var(--club-blue-dark);
    }
    .progress-main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: calc(4 * var(--unit));
    }
    /* Every line is clamped so a card keeps the same height whatever the data. */
    .progress-name,
    .progress-points {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .progress-name {
      font-size: calc(38 * var(--unit));
      font-weight: 800;
      line-height: 1.15;
    }
    .progress-points {
      font-size: calc(22 * var(--unit));
      color: var(--text-soft);
    }
    .progress-points strong { color: var(--text); font-weight: 700; }
    .progress-points .arrow,
    .progress-points .games { color: var(--text-muted); }
    .progress-gain {
      flex: none;
      display: flex;
      align-items: baseline;
      gap: calc(6 * var(--unit));
    }
    .gain-value {
      font-size: calc(60 * var(--unit));
      font-weight: 900;
      line-height: 1;
      color: var(--club-blue);
    }
    .gain-label {
      font-size: calc(20 * var(--unit));
      font-weight: 700;
      text-transform: uppercase;
      color: var(--text-muted);
    }
    /* On the blue card, the club's own blue would vanish: everything is white. */
    .progress.first .gain-value,
    .progress.first .progress-points strong { color: var(--text); }
    .progress.first .progress-points,
    .progress.first .progress-points .arrow,
    .progress.first .progress-points .games,
    .progress.first .gain-label { color: rgba(255, 255, 255, 0.8); }
    /* Wide and short formats: lighter cards so the five fit the height. */
    body.columns-2 .progressions { gap: calc(12 * var(--unit)); }
    body.columns-2 .progress { padding: calc(10 * var(--unit)) calc(26 * var(--unit)); }
    body.columns-2 .rank {
      width: calc(56 * var(--unit));
      height: calc(56 * var(--unit));
      font-size: calc(30 * var(--unit));
    }
    body.columns-2 .progress-name { font-size: calc(32 * var(--unit)); }
    body.columns-2 .progress-main { gap: 0; }
    body.columns-2 .gain-value { font-size: calc(48 * var(--unit)); }`

/** Builds the standalone HTML document of the best progressions of the month. */
export const renderMonthlyProgressionPoster = (
  input: MonthlyProgressionPosterInput
): string => {
  const { monthlyProgression, format } = input
  const fonts = input.fonts ?? loadEmbeddedFonts()
  const logo = input.logo === undefined ? loadEmbeddedLogo() : input.logo
  const { progressions } = monthlyProgression

  return renderPosterDocument({
    format,
    fonts,
    logo,
    overline: input.overline ?? 'Classement du club',
    title: input.title ?? defaultTitle,
    subtitle: input.subtitle ?? defaultSubtitle(monthlyProgression),
    dayNumber: null,
    styles: renderProgressionStyles(),
    content:
      progressions.length === 0
        ? renderEmptyState()
        : progressions.map(renderProgression).join(''),
    mainClass: 'progressions',
    footerStart: input.highlightedClubName,
    footerEnd: 'Points virtuels',
  })
}

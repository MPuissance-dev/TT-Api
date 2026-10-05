import type { ImageFormat } from '../formats.js'
import { loadEmbeddedFonts, type EmbeddedFonts } from '../fonts.js'
import { loadEmbeddedLogo } from '../logo.js'
import type { PosterPerformance, PosterTopPerformances } from '../view-model.js'
import { formatCompetition } from './encounters-poster.js'
import {
  defaultOverline,
  escapeHtml,
  renderPosterDocument,
} from './poster-shell.js'

export interface TopPerformancesPosterInput {
  readonly topPerformances: PosterTopPerformances
  readonly format: ImageFormat
  /** Defaults to "Top perfs". */
  readonly title?: string | undefined
  /** Defaults to the championship day, season and phase. */
  readonly subtitle?: string | undefined
  /** Club name displayed in the footer. */
  readonly highlightedClubName?: string | undefined
  readonly fonts?: EmbeddedFonts | undefined
  /** Logo data URI. Defaults to the logo of the graphic directory, `null` disables it. */
  readonly logo?: string | null | undefined
  /** Small caps line above the title. */
  readonly overline?: string | undefined
}

const defaultTitle = 'Top perfs'

const defaultSubtitle = (topPerformances: PosterTopPerformances): string =>
  `Journée ${String(topPerformances.dayNumber)} · Saison ${topPerformances.season} · Phase ${String(topPerformances.phase)}`

const formatPoints = (points: number): string => `${String(points)} pts`

const renderScore = (performance: PosterPerformance): string =>
  performance.setsFor === null || performance.setsAgainst === null
    ? 'Victoire'
    : `Victoire ${String(performance.setsFor)}-${String(performance.setsAgainst)}`

const renderPerformance = (performance: PosterPerformance): string => {
  const classes = ['perf', ...(performance.rank === 1 ? ['first'] : [])]

  return `<article class="${classes.join(' ')}">
    <div class="rank">${String(performance.rank)}</div>
    <div class="perf-main">
      <div class="perf-meta">${escapeHtml(`${performance.teamName} · ${formatCompetition(performance)}`)}</div>
      <div class="perf-player">
        <span class="name">${escapeHtml(performance.playerName)}</span>
        <span class="points">${escapeHtml(formatPoints(performance.playerPoints))}</span>
      </div>
      <div class="perf-opponent">
        <span class="verb">bat</span>
        <span class="name">${escapeHtml(performance.opponentName)}</span>
        <span class="points">${escapeHtml(formatPoints(performance.opponentPoints))}</span>
      </div>
    </div>
    <div class="perf-gap">
      <div class="gap-value">+${String(performance.pointsDifference)}</div>
      <div class="gap-label">pts d'écart</div>
      <div class="perf-score">${escapeHtml(renderScore(performance))}</div>
    </div>
  </article>`
}

const renderEmptyState = (): string =>
  `<div class="empty">Aucune perf sur cette journée</div>`

/** Styles of the perf cards; the frame comes from the poster shell. */
const renderPerformanceStyles = (): string => `
    .perfs {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: calc(28 * var(--unit));
      min-height: 0;
      overflow: hidden;
    }
    .perf {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      gap: calc(28 * var(--unit));
      padding: calc(26 * var(--unit)) calc(32 * var(--unit));
      background: rgba(255, 255, 255, 0.07);
      border: calc(1 * var(--unit)) solid rgba(255, 255, 255, 0.12);
      border-radius: calc(24 * var(--unit));
      box-shadow: inset calc(6 * var(--unit)) 0 0 var(--club-blue);
    }
    .perf.first {
      background: linear-gradient(135deg, var(--club-blue) 0%, var(--club-blue-dark) 100%);
      border-color: rgba(255, 255, 255, 0.35);
      box-shadow:
        inset calc(6 * var(--unit)) 0 0 var(--text),
        0 0 calc(24 * var(--unit)) rgba(70, 144, 180, 0.35);
    }
    .rank {
      flex: none;
      width: calc(84 * var(--unit));
      height: calc(84 * var(--unit));
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
      border: calc(3 * var(--unit)) solid var(--club-blue);
      color: var(--club-blue);
      font-size: calc(46 * var(--unit));
      font-weight: 900;
    }
    .perf.first .rank {
      background: var(--text);
      border-color: var(--text);
      color: var(--club-blue-dark);
    }
    .perf-main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: calc(6 * var(--unit));
    }
    /* Every line is clamped so a card keeps the same height whatever the data. */
    .perf-meta,
    .perf-player,
    .perf-opponent {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .perf-meta {
      font-size: calc(18 * var(--unit));
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: calc(0.5 * var(--unit));
    }
    .perf-player .name {
      font-size: calc(40 * var(--unit));
      font-weight: 800;
      line-height: 1.15;
    }
    .perf-opponent { font-size: calc(24 * var(--unit)); color: var(--text-soft); }
    .perf-opponent .verb { color: var(--text-muted); }
    .points {
      margin-left: calc(8 * var(--unit));
      font-size: calc(22 * var(--unit));
      font-weight: 600;
      color: var(--text-muted);
    }
    .perf-gap {
      flex: none;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: calc(2 * var(--unit));
    }
    .gap-value {
      font-size: calc(64 * var(--unit));
      font-weight: 900;
      line-height: 1;
      color: var(--club-blue);
    }
    .gap-label {
      font-size: calc(16 * var(--unit));
      font-weight: 700;
      letter-spacing: calc(1 * var(--unit));
      text-transform: uppercase;
      color: var(--text-muted);
    }
    .perf-score {
      margin-top: calc(6 * var(--unit));
      font-size: calc(18 * var(--unit));
      color: var(--text-soft);
    }
    /* On the blue card, the club's own blue would vanish: everything is white. */
    .perf.first .gap-value { color: var(--text); }
    .perf.first .perf-meta,
    .perf.first .gap-label,
    .perf.first .points,
    .perf.first .perf-opponent .verb { color: rgba(255, 255, 255, 0.8); }
    .perf.first .perf-opponent,
    .perf.first .perf-score { color: var(--text); }
    /* Wide and short formats: lighter cards so the three fit the height. */
    body.columns-2 .perfs { gap: calc(20 * var(--unit)); }
    body.columns-2 .perf { padding: calc(18 * var(--unit)) calc(28 * var(--unit)); }
    body.columns-2 .perf-main { gap: calc(2 * var(--unit)); }`

/** Builds the standalone HTML document of the top perfs of a day. */
export const renderTopPerformancesPoster = (
  input: TopPerformancesPosterInput
): string => {
  const { topPerformances, format } = input
  const fonts = input.fonts ?? loadEmbeddedFonts()
  const logo = input.logo === undefined ? loadEmbeddedLogo() : input.logo
  const { performances } = topPerformances

  return renderPosterDocument({
    format,
    fonts,
    logo,
    overline: input.overline ?? defaultOverline,
    title: input.title ?? defaultTitle,
    subtitle: input.subtitle ?? defaultSubtitle(topPerformances),
    dayNumber: topPerformances.dayNumber,
    styles: renderPerformanceStyles(),
    content:
      performances.length === 0
        ? renderEmptyState()
        : performances.map(renderPerformance).join(''),
    mainClass: 'perfs',
    footerStart: input.highlightedClubName,
    footerEnd: 'Victoires contre mieux classés',
  })
}

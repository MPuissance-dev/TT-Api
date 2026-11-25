import type { ImageFormat } from '../formats.js'
import { loadEmbeddedFonts, type EmbeddedFonts } from '../fonts.js'
import { loadEmbeddedLogo } from '../logo.js'
import type { ChampionshipDayInsights } from '../../encounters/day-insights.js'
import { escapeHtml, renderPosterDocument } from './poster-shell.js'

export interface DayInsightsPosterInput {
  readonly dayNumber: number
  readonly season: string
  readonly phase: number
  readonly insights: ChampionshipDayInsights
  readonly format: ImageFormat
  readonly title?: string | undefined
  readonly subtitle?: string | undefined
  readonly highlightedClubName?: string | undefined
  readonly fonts?: EmbeddedFonts | undefined
  readonly logo?: string | null | undefined
}

const signedPoints = (points: number): string =>
  `${points > 0 ? '+' : ''}${points.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}`

const renderWinRates = (
  winRates: ChampionshipDayInsights['winRates']
): string =>
  winRates.length === 0
    ? '<div class="insight-empty">Pas encore assez de matchs joués</div>'
    : `<ol class="rates">${winRates
        .map(
          (
            entry,
            index
          ) => `<li class="rate" style="--pct: ${String(entry.percentage)}%">
            <span class="rate-rank">${String(index + 1)}</span>
            <span class="rate-name">${escapeHtml(entry.playerName)}</span>
            <span class="rate-record">${String(entry.matchesWon)}/${String(entry.matchesPlayed)}</span>
            <span class="rate-pct">${String(Math.round(entry.percentage))} %</span>
          </li>`
        )
        .join('')}</ol>`

const renderPointsGains = (
  gains: ChampionshipDayInsights['pointsGains']
): string => {
  if (gains.length === 0) {
    return '<div class="insight-empty">Aucun point gagné sur la journée</div>'
  }
  const maxGain = Math.max(...gains.map((entry) => entry.pointsWon))
  const barPercentage = (points: number): number =>
    maxGain > 0 ? Math.max(0, Math.min(100, (points / maxGain) * 100)) : 0

  return `<ol class="rates gains">${gains
    .map(
      (
        entry,
        index
      ) => `<li class="rate gain" style="--pct: ${barPercentage(entry.pointsWon).toFixed(1)}%">
            <span class="rate-rank">${String(index + 1)}</span>
            <span class="rate-name">${escapeHtml(entry.playerName)}</span>
            <span class="rate-record">${String(entry.matchesWon)}/${String(entry.matchesPlayed)}</span>
            <span class="gain-points">${signedPoints(entry.pointsWon)} pts</span>
          </li>`
    )
    .join('')}</ol>`
}

const renderInsightStyles = (): string => `
    .insights {
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-template-rows: minmax(0, 1fr);
      grid-template-areas: "rates gains";
      gap: calc(16 * var(--unit));
      overflow: hidden;
    }
    .card-rates { grid-area: rates; }
    .card-gains { grid-area: gains; }
    .insight-card {
      min-width: 0;
      min-height: 0;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      gap: calc(12 * var(--unit));
      padding: calc(18 * var(--unit)) calc(20 * var(--unit));
      border: calc(1 * var(--unit)) solid rgba(255, 255, 255, 0.14);
      border-top: calc(4 * var(--unit)) solid var(--club-blue);
      border-radius: calc(20 * var(--unit));
      background: rgba(255, 255, 255, 0.06);
    }
    .insight-heading {
      flex: none;
      color: var(--club-blue);
      font-size: calc(21 * var(--unit));
      font-weight: 800;
      letter-spacing: calc(0.8 * var(--unit));
      text-transform: uppercase;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .insight-note {
      margin-top: calc(-8 * var(--unit));
      color: var(--text-muted);
      font-size: calc(15 * var(--unit));
    }
    .insight-content {
      min-height: 0;
      display: flex;
      flex: 1;
      flex-direction: column;
      justify-content: center;
      gap: calc(12 * var(--unit));
      overflow: hidden;
    }
    .insight-empty {
      color: var(--text-muted);
      font-size: calc(22 * var(--unit));
      text-align: center;
    }
    .rate-name {
      min-width: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .card-rates .insight-content,
    .card-gains .insight-content { justify-content: flex-start; }
    .rates {
      flex: 1;
      margin: 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: calc(6 * var(--unit));
    }
    .rate {
      display: flex;
      align-items: center;
      gap: calc(10 * var(--unit));
      padding: calc(7 * var(--unit)) calc(12 * var(--unit)) calc(7 * var(--unit)) calc(6 * var(--unit));
      border-radius: calc(22 * var(--unit));
      background: linear-gradient(90deg, rgba(70, 144, 180, 0.5) var(--pct), rgba(255, 255, 255, 0.05) var(--pct));
      font-size: calc(22 * var(--unit));
    }
    .rate-rank {
      flex: none;
      width: calc(32 * var(--unit));
      height: calc(32 * var(--unit));
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
      background: var(--club-blue-dark);
      font-size: calc(16 * var(--unit));
      font-weight: 800;
    }
    .rate-name { flex: 1; font-weight: 700; }
    .rate-record { flex: none; color: var(--text-soft); font-size: calc(16 * var(--unit)); }
    .rate-pct { flex: none; min-width: calc(60 * var(--unit)); font-weight: 900; text-align: right; }
    .gain-points {
      flex: none;
      min-width: calc(110 * var(--unit));
      font-weight: 900;
      text-align: right;
      white-space: nowrap;
    }
    body.columns-2 .insights { gap: calc(12 * var(--unit)); }
    body.columns-2 .insight-card { padding: calc(12 * var(--unit)) calc(16 * var(--unit)); gap: calc(8 * var(--unit)); }
    body.columns-2 .insight-heading { font-size: calc(17 * var(--unit)); }
    body.columns-2 .insight-content { gap: calc(6 * var(--unit)); }
    body.columns-2 .rate { padding-top: calc(4 * var(--unit)); padding-bottom: calc(4 * var(--unit)); font-size: calc(17 * var(--unit)); }
    body.columns-2 .rate-rank { width: calc(26 * var(--unit)); height: calc(26 * var(--unit)); font-size: calc(14 * var(--unit)); }
    body.columns-2 .gain-points { min-width: calc(90 * var(--unit)); }`

/** Builds a graphic summary of the followed club's championship day. */
export const renderDayInsightsPoster = (
  input: DayInsightsPosterInput
): string => {
  const fonts = input.fonts ?? loadEmbeddedFonts()
  const logo = input.logo === undefined ? loadEmbeddedLogo() : input.logo
  const { insights } = input
  const content = `
    <section class="insight-card card-rates">
      <div class="insight-heading">📈 Top victoires en simple</div>
      <div class="insight-note">Depuis le début de saison · 3 simples minimum</div>
      <div class="insight-content">${renderWinRates(insights.winRates)}</div>
    </section>
    <section class="insight-card card-gains">
      <div class="insight-heading">🚀 Plus gros gains de points</div>
      <div class="insight-note">Sur la journée · barème FFTT</div>
      <div class="insight-content">${renderPointsGains(insights.pointsGains)}</div>
    </section>`

  return renderPosterDocument({
    format: input.format,
    fonts,
    logo,
    overline: 'Championnat par équipes',
    title: input.title ?? 'Les insolites de la journée',
    subtitle:
      input.subtitle ??
      `Journée ${String(input.dayNumber)} · Saison ${input.season} · Phase ${String(input.phase)}`,
    dayNumber: input.dayNumber,
    styles: renderInsightStyles(),
    content,
    mainClass: 'insights',
    footerStart: input.highlightedClubName,
    footerEnd: 'Faits marquants de la journée',
  })
}

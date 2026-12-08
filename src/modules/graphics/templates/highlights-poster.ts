import type { ImageFormat } from '../formats.js'
import { loadEmbeddedFonts, type EmbeddedFonts } from '../fonts.js'
import { loadEmbeddedLogo } from '../logo.js'
import type {
  PosterHighlight,
  PosterHighlightSection,
  PosterHighlights,
} from '../view-model.js'
import { escapeHtml, renderPosterDocument } from './poster-shell.js'

export interface HighlightsPosterInput {
  readonly highlights: PosterHighlights
  readonly format: ImageFormat
  /** Defaults to the title of the theme. */
  readonly title?: string | undefined
  /** Defaults to the season. */
  readonly subtitle?: string | undefined
  /** Club name displayed in the footer. */
  readonly highlightedClubName?: string | undefined
  readonly fonts?: EmbeddedFonts | undefined
  /** Logo data URI. Defaults to the logo of the graphic directory, `null` disables it. */
  readonly logo?: string | null | undefined
}

const renderHighlight = (highlight: PosterHighlight): string => `
      <li class="highlight">
        <div class="highlight-rank">${String(highlight.rank)}</div>
        <div class="highlight-main">
          <div class="highlight-name">${escapeHtml(highlight.playerName)}</div>
          <div class="highlight-detail">${escapeHtml(highlight.detail)}</div>
        </div>
        <div class="highlight-figure">
          <div class="highlight-value">${escapeHtml(highlight.value)}</div>
          <div class="highlight-unit">${escapeHtml(highlight.unit)}</div>
        </div>
      </li>`

const renderSection = (
  section: PosterHighlightSection,
  tone: 'top' | 'flop'
): string => `
    <section class="highlight-section ${tone}">
      <div class="section-heading">
        <span class="section-tag">${tone === 'top' ? 'Top' : 'Flop'}</span>
        <span class="section-title">${escapeHtml(section.heading)}</span>
      </div>
      ${
        section.entries.length === 0
          ? `<div class="section-empty">${escapeHtml(section.emptyMessage)}</div>`
          : `<ol class="highlight-list">${section.entries.map(renderHighlight).join('')}</ol>`
      }
    </section>`

/** Styles of the top and flop sections; the frame comes from the poster shell. */
const renderHighlightsStyles = (): string => `
    .highlights {
      --flop: #e0736b;
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: calc(56 * var(--unit));
      overflow: hidden;
    }
    .highlight-section {
      --tone: var(--club-blue);
      flex: 0 1 auto;
      min-height: 0;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: calc(16 * var(--unit));
    }
    .highlight-section.flop { --tone: var(--flop); }
    .section-heading {
      flex: none;
      display: flex;
      align-items: center;
      gap: calc(16 * var(--unit));
      min-width: 0;
    }
    .section-tag {
      flex: none;
      padding: calc(4 * var(--unit)) calc(14 * var(--unit));
      border-radius: 999px;
      background: var(--tone);
      color: #000000;
      font-size: calc(18 * var(--unit));
      font-weight: 900;
      letter-spacing: calc(2 * var(--unit));
      text-transform: uppercase;
    }
    .section-title {
      min-width: 0;
      font-size: calc(30 * var(--unit));
      font-weight: 800;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .section-empty {
      flex: none;
      padding: calc(28 * var(--unit)) 0;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: calc(26 * var(--unit));
      color: var(--text-muted);
    }
    .highlight-list {
      flex: 0 1 auto;
      min-height: 0;
      margin: 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
      gap: calc(14 * var(--unit));
    }
    .highlight {
      flex: none;
      display: flex;
      align-items: center;
      gap: calc(22 * var(--unit));
      padding: calc(16 * var(--unit)) calc(26 * var(--unit));
      background: rgba(255, 255, 255, 0.07);
      border: calc(1 * var(--unit)) solid rgba(255, 255, 255, 0.12);
      border-radius: calc(22 * var(--unit));
      box-shadow: inset calc(6 * var(--unit)) 0 0 var(--tone);
    }
    .highlight-rank {
      flex: none;
      width: calc(60 * var(--unit));
      height: calc(60 * var(--unit));
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
      border: calc(3 * var(--unit)) solid var(--tone);
      color: var(--tone);
      font-size: calc(32 * var(--unit));
      font-weight: 900;
    }
    .highlight-main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: calc(4 * var(--unit));
    }
    /* Every line is clamped so a card keeps the same height whatever the data. */
    .highlight-name,
    .highlight-detail {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .highlight-name {
      font-size: calc(34 * var(--unit));
      font-weight: 800;
      line-height: 1.15;
    }
    .highlight-detail {
      font-size: calc(21 * var(--unit));
      color: var(--text-soft);
    }
    .highlight-figure {
      flex: none;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: calc(2 * var(--unit));
    }
    .highlight-value {
      font-size: calc(50 * var(--unit));
      font-weight: 900;
      line-height: 1;
      color: var(--tone);
      white-space: nowrap;
    }
    .highlight-unit {
      font-size: calc(16 * var(--unit));
      font-weight: 700;
      text-transform: uppercase;
      color: var(--text-muted);
      white-space: nowrap;
    }
    /* Wide and short formats: the top and the flop side by side. */
    body.columns-2 .highlights { flex-direction: row; align-items: center; gap: calc(24 * var(--unit)); }
    body.columns-2 .highlight-section { flex: 1 1 0; }
    body.columns-2 .highlight-section { gap: calc(10 * var(--unit)); }
    body.columns-2 .section-title { font-size: calc(26 * var(--unit)); }
    body.columns-2 .highlight-list { gap: calc(10 * var(--unit)); }
    body.columns-2 .highlight { gap: calc(16 * var(--unit)); padding: calc(10 * var(--unit)) calc(18 * var(--unit)); }
    body.columns-2 .highlight-rank {
      width: calc(48 * var(--unit));
      height: calc(48 * var(--unit));
      font-size: calc(26 * var(--unit));
    }
    body.columns-2 .highlight-name { font-size: calc(30 * var(--unit)); }
    body.columns-2 .highlight-main { gap: 0; }
    body.columns-2 .highlight-value { font-size: calc(42 * var(--unit)); }`

/** Builds the standalone HTML document of a top and flop poster. */
export const renderHighlightsPoster = (
  input: HighlightsPosterInput
): string => {
  const { highlights } = input
  const fonts = input.fonts ?? loadEmbeddedFonts()
  const logo = input.logo === undefined ? loadEmbeddedLogo() : input.logo

  return renderPosterDocument({
    format: input.format,
    fonts,
    logo,
    overline: 'Tops & flops du club',
    title: input.title ?? highlights.title,
    subtitle:
      input.subtitle ??
      `Depuis le début de la saison · Saison ${highlights.season}`,
    dayNumber: null,
    styles: renderHighlightsStyles(),
    content: `${renderSection(highlights.top, 'top')}${renderSection(highlights.flop, 'flop')}`,
    mainClass: `highlights theme-${highlights.theme}`,
    footerStart: input.highlightedClubName,
    footerEnd: 'Toutes compétitions confondues',
  })
}

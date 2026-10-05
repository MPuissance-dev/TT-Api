import type { ImageFormat } from '../formats.js'
import type { EmbeddedFonts } from '../fonts.js'

/**
 * Frame shared by every poster: background, outlined day number, header with
 * the logo, and footer. Each poster only brings its own content and styles.
 */

const htmlEscapes: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

export const escapeHtml = (value: string): string =>
  value.replaceAll(/[&<>"']/g, (character) => htmlEscapes[character]!)

export const defaultOverline = 'Championnat par équipes'

/**
 * The stylesheet is driven by CSS custom properties so that a single set of
 * rules covers every format: the template only recomputes the scale factors.
 */
const renderShellStyles = (
  format: ImageFormat,
  fonts: EmbeddedFonts
): string => {
  // 1080 px wide is the reference design; wider formats scale proportionally.
  const scale = ((format.width / 1080) * format.textScale).toFixed(4)

  return `${fonts.css}
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: ${String(format.width)}px;
      height: ${String(format.height)}px;
      overflow: hidden;
    }
    body {
      --scale: ${scale};
      --unit: calc(var(--scale) * 1px);
      /* Club colours: black, white and blue RGB(70, 144, 180). */
      --club-blue: #4690b4;
      --club-blue-dark: #2c6482;
      --text: #ffffff;
      --text-muted: #a3a3a3;
      --text-soft: #d4d4d4;
      font-family: ${fonts.fontFamily};
      color: var(--text);
      background: linear-gradient(160deg, #000000 0%, #141414 55%, #000000 100%);
      -webkit-font-smoothing: antialiased;
    }
    .poster {
      position: relative;
      width: 100%;
      height: 100%;
      padding: calc(56 * var(--unit));
      display: flex;
      flex-direction: column;
      gap: calc(32 * var(--unit));
    }
    .poster > :not(.watermark) { position: relative; z-index: 1; }
    /* Outlined day number filling the empty space between the title and the logo. */
    .watermark {
      position: absolute;
      z-index: 0;
      top: calc(-30 * var(--unit));
      right: calc(260 * var(--unit));
      font-size: calc(280 * var(--unit));
      font-weight: 900;
      line-height: 1;
      letter-spacing: calc(-6 * var(--unit));
      color: transparent;
      -webkit-text-stroke: calc(2.5 * var(--unit)) rgba(70, 144, 180, 0.35);
      white-space: nowrap;
      pointer-events: none;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: calc(24 * var(--unit));
    }
    .heading {
      display: flex;
      flex-direction: column;
      gap: calc(8 * var(--unit));
      min-width: 0;
    }
    .overline {
      font-size: calc(20 * var(--unit));
      font-weight: 700;
      color: var(--club-blue);
      text-transform: uppercase;
      letter-spacing: calc(4 * var(--unit));
    }
    .logo {
      flex: none;
      width: calc(150 * var(--unit));
      height: calc(150 * var(--unit));
      /* The logo is a round badge on a black JPEG: crop the corners, melt the black. */
      border-radius: 50%;
      mix-blend-mode: lighten;
    }
    .title {
      font-size: calc(64 * var(--unit));
      font-weight: 800;
      line-height: 1.05;
      letter-spacing: calc(-1 * var(--unit));
    }
    .subtitle { font-size: calc(26 * var(--unit)); color: var(--text-muted); }
    .accent {
      width: calc(96 * var(--unit));
      height: calc(6 * var(--unit));
      background: var(--club-blue);
      border-radius: 999px;
      margin-top: calc(12 * var(--unit));
    }
    .empty {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: calc(32 * var(--unit));
      color: var(--text-muted);
    }
    .footer {
      display: flex;
      justify-content: space-between;
      font-size: calc(20 * var(--unit));
      color: #737373;
    }
    body.compact .poster { padding: calc(40 * var(--unit)); gap: calc(22 * var(--unit)); }
    body.compact .title { font-size: calc(52 * var(--unit)); }
    body.dense .poster { padding: calc(44 * var(--unit)); gap: calc(20 * var(--unit)); }
    body.dense .header { gap: calc(16 * var(--unit)); }
    body.dense .heading { gap: calc(4 * var(--unit)); }
    body.dense .overline { font-size: calc(17 * var(--unit)); }
    body.dense .logo { width: calc(110 * var(--unit)); height: calc(110 * var(--unit)); }
    body.dense .title { font-size: calc(48 * var(--unit)); }
    body.dense .subtitle { font-size: calc(22 * var(--unit)); }
    body.dense .accent { margin-top: calc(6 * var(--unit)); }
    body.dense .footer { font-size: calc(18 * var(--unit)); }
    body.columns-2 .watermark { font-size: calc(240 * var(--unit)); }`
}

export interface PosterDocumentInput {
  readonly format: ImageFormat
  readonly fonts: EmbeddedFonts
  /** Logo data URI, `null` or `undefined` to render without it. */
  readonly logo: string | null | undefined
  readonly overline: string
  readonly title: string
  readonly subtitle: string
  /** Day number outlined behind the header, hidden when `null`. */
  readonly dayNumber: number | null
  /** Styles specific to the content of the poster. */
  readonly styles: string
  /** Already escaped markup of the main area. */
  readonly content: string
  readonly mainClass: string
  readonly bodyStyle?: string | undefined
  readonly footerStart?: string | undefined
  readonly footerEnd?: string | undefined
}

/** Builds the standalone HTML document rendered by the browser. */
export const renderPosterDocument = (input: PosterDocumentInput): string => {
  const { format, logo, overline, title, subtitle, dayNumber } = input

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<style>${renderShellStyles(format, input.fonts)}${input.styles}</style>
</head>
<body class="${format.density} columns-${String(format.columns)}"${input.bodyStyle === undefined ? '' : ` style="${escapeHtml(input.bodyStyle)}"`}>
<div class="poster">
  ${dayNumber === null ? '' : `<div class="watermark" aria-hidden="true">J${String(dayNumber)}</div>`}
  <header class="header">
    <div class="heading">
      ${overline === '' ? '' : `<div class="overline">${escapeHtml(overline)}</div>`}
      <div class="title">${escapeHtml(title)}</div>
      ${subtitle === '' ? '' : `<div class="subtitle">${escapeHtml(subtitle)}</div>`}
      <div class="accent"></div>
    </div>
    ${logo == null ? '' : `<img class="logo" src="${escapeHtml(logo)}" alt="">`}
  </header>
  <main class="${input.mainClass}">${input.content}</main>
  <footer class="footer">
    <span>${escapeHtml(input.footerStart ?? '')}</span>
    <span>${escapeHtml(input.footerEnd ?? '')}</span>
  </footer>
</div>
</body>
</html>`
}

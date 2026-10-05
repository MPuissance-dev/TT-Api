/**
 * Social network image formats. Each one is rendered by its own layout variant
 * rather than by scaling a single design, so text stays readable everywhere.
 */
export interface ImageFormat {
  /** Identifier used in the API payload. */
  readonly name: ImageFormatName
  /** Human readable label, useful for the preview page and error messages. */
  readonly label: string
  readonly width: number
  readonly height: number
  /** How many encounters the layout can show without overflowing. */
  readonly maxEncounters: number
  /** Multiplier applied to the base typography of the template. */
  readonly textScale: number
  /**
   * How much each card shows. Rather than shrinking the text below
   * readability, tighter layouts drop secondary lines and spacing:
   * - `regular`: team name, club and lineup;
   * - `compact`: team name and club, tighter spacing;
   * - `dense`: team name only, so a full championship day (9 encounters)
   *   fits on a single post.
   */
  readonly density: PosterDensity
  /**
   * Columns of cards, filled top to bottom then left to right so the level
   * order still reads naturally. Wide and short formats need two.
   */
  readonly columns: 1 | 2
}

export type PosterDensity = 'regular' | 'compact' | 'dense'

export type ImageFormatName =
  | 'instagram-square'
  | 'instagram-portrait'
  | 'instagram-story'
  | 'facebook-square'
  | 'facebook-link'

export const imageFormats: Record<ImageFormatName, ImageFormat> = {
  'instagram-square': {
    name: 'instagram-square',
    label: 'Instagram square (1:1)',
    width: 1080,
    height: 1080,
    maxEncounters: 9,
    // Same design as the portrait, shrunk to fit a shorter canvas.
    textScale: 0.8,
    density: 'dense',
    columns: 1,
  },
  'instagram-portrait': {
    name: 'instagram-portrait',
    label: 'Instagram portrait (4:5)',
    width: 1080,
    height: 1350,
    maxEncounters: 9,
    textScale: 1,
    density: 'dense',
    columns: 1,
  },
  'instagram-story': {
    name: 'instagram-story',
    label: 'Instagram story (9:16)',
    width: 1080,
    height: 1920,
    maxEncounters: 9,
    // Taller than the portrait but not wider: bigger text would cut the names.
    textScale: 1.05,
    density: 'dense',
    columns: 1,
  },
  'facebook-square': {
    name: 'facebook-square',
    label: 'Facebook post (1:1)',
    width: 1200,
    height: 1200,
    maxEncounters: 9,
    // Same design as the Instagram portrait, shrunk to fit a shorter canvas.
    textScale: 0.8,
    density: 'dense',
    columns: 1,
  },
  'facebook-link': {
    name: 'facebook-link',
    label: 'Facebook link preview (1.91:1)',
    width: 1200,
    height: 630,
    maxEncounters: 9,
    // Too short for one column: the same cards on two, slightly smaller.
    textScale: 0.62,
    density: 'dense',
    columns: 2,
  },
}

export const imageFormatNames = Object.keys(imageFormats) as ImageFormatName[]

export const defaultImageFormat: ImageFormatName = 'instagram-portrait'

export const isImageFormatName = (value: string): value is ImageFormatName =>
  Object.hasOwn(imageFormats, value)

/** Resolves a format name coming from the outside world, or throws. */
export const resolveImageFormat = (value: string | undefined): ImageFormat => {
  const name = value ?? defaultImageFormat
  if (!isImageFormatName(name)) {
    throw new Error(
      `Unknown image format "${name}". Expected one of: ${imageFormatNames.join(', ')}.`
    )
  }
  return imageFormats[name]
}

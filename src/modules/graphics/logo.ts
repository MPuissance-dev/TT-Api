import { readdirSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { graphicDirectory } from './fonts.js'

const logoMimeTypes: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
}

const logoFileNamePattern = /^logo.*\.(?:jpe?g|png|webp|svg)$/i

/**
 * Reads the first `logo*` image of the graphic directory and inlines it as a
 * data URI, for the same hermeticity reasons as the fonts. Returns `undefined`
 * when no logo is installed, so the poster simply renders without it.
 */
export const loadEmbeddedLogo = (
  directory: string = graphicDirectory
): string | undefined => {
  let fileNames: string[]
  try {
    fileNames = readdirSync(directory)
  } catch {
    return undefined
  }

  const fileName = fileNames
    .filter((name) => logoFileNamePattern.test(name))
    .sort()[0]
  if (fileName === undefined) {
    return undefined
  }

  const mimeType = logoMimeTypes[extname(fileName).toLowerCase()]!
  const base64 = readFileSync(join(directory, fileName)).toString('base64')
  return `data:${mimeType};base64,${base64}`
}

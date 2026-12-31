/**
 * The `## Media` section holds a puzzle's images, sounds and videos by key, so that a clue or a design can name one
 * with `ref` instead of holding its (often very long) URI. Added to v4 in https://github.com/century-arcade/xdformat/pull/43
 *
 *     A17. Pictured: {!A sperm whale | ref: whale!} ~ AHAB
 *
 *     ## Design
 *
 *     A { background-image: ref(petal) }
 *
 *     ## Media
 *
 *     whale: https://example.com/whale.png
 *     petal: data:image/png;base64,iVBORw0KGgo=
 */

import type { ReportCode, SourceRange } from "../types"
import { unescapeQuoted } from "./declarations"

/** Each item's URI, by its key. Keys are lowercased because they are case-insensitive in xd */
export type Media = Record<string, string>

/** Only '## Media' itself, a section like '## Media Credits' is something else */
export const isMediaHeader = (line: string) => /^## +media\s*$/i.test(line)

const mediaKey = /^[\p{L}\p{N}_-]+$/u

/**
 * Finds and reads the Media section. It comes last in a file but is used by everything above it, so the parser
 * does this before reading anything else. `media` is undefined when there isn't a section.
 */
export function readMediaSection(lines: string[]) {
  let media: Media | undefined
  const errors: { message: string; line: number; code: ReportCode }[] = []
  /** Where each item's key and URI are, keys are lowercased */
  const entries: { key: string; range: SourceRange; value: SourceRange }[] = []
  /** Media sections which have another section after them */
  const notLast: number[] = []

  let headerLine: number | undefined
  lines.forEach((content, line) => {
    if (content.startsWith("## ")) {
      if (headerLine !== undefined) notLast.push(headerLine)
      headerLine = isMediaHeader(content) ? line : undefined
      if (headerLine !== undefined) media ??= {}
      return
    }

    const trimmed = content.trim()
    if (headerLine === undefined || !trimmed) return

    // The value runs to the end of the line, and isn't quoted
    const colon = trimmed.indexOf(":")
    const key = trimmed.slice(0, colon).trim()
    const uri = trimmed.slice(colon + 1).trim()
    if (colon === -1 || !uri) {
      errors.push({
        message: `A line in the Media section should be a key and a URI, like 'whale: https://example.com/whale.png'`,
        line,
        code: "media-line",
      })
    } else if (!mediaKey.test(key)) {
      errors.push({
        message: `'${key}' can't be a key in the Media section, keys are made of letters, digits, '-' and '_'`,
        line,
        code: "media-key",
      })
    } else if (findMedia(media, key) !== undefined) {
      errors.push({ message: `'${key}' is already in the Media section, a key can only be used once`, line, code: "media-duplicate-key" })
    } else {
      media![key.toLowerCase()] = uri
      const leading = content.length - content.trimStart().length
      entries.push({
        key: key.toLowerCase(),
        range: { line, start: leading, end: leading + key.length },
        value: { line, start: leading + trimmed.length - uri.length, end: leading + trimmed.length },
      })
    }
  })

  return { media, errors, notLast, entries }
}

/** The URI for a key in the Media section, in any case */
export function findMedia(media: Media | undefined, key: string): string | undefined {
  const lower = key.toLowerCase()
  return media && Object.prototype.hasOwnProperty.call(media, lower) ? media[lower] : undefined
}

/** The design properties which hold an image, as `url('...')` or `ref(key)` */
export const DESIGN_IMAGE_PROPERTIES = ["background-image", "foreground-image"] as const

/** The key in a design image's `ref(petal)`, or undefined for anything else, like a `url('...')` */
export const designImageRef = (value: string) =>
  value
    .trim()
    .match(/^ref\((.*)\)$/i)?.[1]
    .trim()

/** The URI of a design's `background-image` or `foreground-image`, from either `url('...')` or, through the Media section, `ref(key)` */
export function designImageURI(value: string, media?: Media): string | undefined {
  const ref = designImageRef(value)
  if (ref !== undefined) return findMedia(media, ref)
  const quoted = value.trim().match(/^url\(\s*(['"])(.*)\1\s*\)$/i)?.[2]
  return quoted === undefined ? undefined : unescapeQuoted(quoted)
}

import type { SourceRange } from "xd-crossword-tools-parser"
import type { Direction, XDDocument } from "./document"

/** A clue which some text mentions, like the '17-Across' in 'See 17-Across' */
export interface ClueMention {
  direction: Direction
  number: number
  range: SourceRange
}

/**
 * The clues a line of text mentions: '17-Across', '17 Down', and each number in a list like '17-, 23- and 45-Across',
 * which takes the direction at the end of the list
 */
export function clueMentions(text: string, line: number, from = 0, to = text.length): ClueMention[] {
  const mentions: ClueMention[] = []
  const part = text.slice(from, to)

  const explicit = [...part.matchAll(/(?<![\p{L}\p{N}])(\d+)[- ](across|down)(?![\p{L}\p{N}])/giu)]
  for (const match of explicit) {
    const start = from + match.index!
    mentions.push({ direction: match[2].toLowerCase() as Direction, number: Number(match[1]), range: { line, start, end: start + match[0].length } })
  }

  // The numbers of a list, '17-,' or '17- and', take the direction of the next explicit mention
  for (const match of part.matchAll(/(?<![\p{L}\p{N}])(\d+)-(?=\s*(?:,|and\b|or\b|&))/giu)) {
    const next = explicit.find((e) => e.index! > match.index!)
    if (!next) continue
    const start = from + match.index!
    mentions.push({ direction: next[2].toLowerCase() as Direction, number: Number(match[1]), range: { line, start, end: start + match[1].length } })
  }

  return mentions.sort((a, b) => a.range.start - b.range.start)
}

/** The clue references in the value of a `^Refs:` line: `A2 D4` */
export function refsMentions(doc: XDDocument, value: SourceRange): ClueMention[] {
  const text = doc.lines[value.line].slice(value.start, value.end)
  const mentions: ClueMention[] = []
  for (const match of text.matchAll(/(?<![\p{L}\p{N}])([AD])(\d+)(?![\p{L}\p{N}])/giu)) {
    const start = value.start + match.index!
    mentions.push({
      direction: match[1].toUpperCase() === "A" ? "across" : "down",
      number: Number(match[2]),
      range: { line: value.line, start, end: start + match[0].length },
    })
  }
  return mentions
}

/** A use of a Media section key: `ref: whale` in an xdown image or clip, or `ref(petal)` in a design */
export interface MediaRef {
  /** Lowercased, as keys are case-insensitive */
  key: string
  /** Where the key is */
  range: SourceRange
}

export function mediaRefs(text: string, line: number): MediaRef[] {
  const refs: MediaRef[] = []
  // An xdown attribute comes after the span's '|', or another attribute's ';'
  for (const match of text.matchAll(/[|;]\s*ref\s*:\s*([\p{L}\p{N}_-]+)/giu)) {
    const start = match.index! + match[0].length - match[1].length
    refs.push({ key: match[1].toLowerCase(), range: { line, start, end: start + match[1].length } })
  }
  for (const match of text.matchAll(/\bref\(\s*([\p{L}\p{N}_-]+)\s*\)/giu)) {
    const start = match.index! + match[0].indexOf(match[1], 4)
    refs.push({ key: match[1].toLowerCase(), range: { line, start, end: start + match[1].length } })
  }
  return refs
}

/** Every use of a Media section key in the file, outside of the Media section */
export function allMediaRefs(doc: XDDocument): MediaRef[] {
  const mediaLines = new Set(doc.sections.filter((s) => s.type === "media").flatMap((s) => range(s.headerLine, s.endLine)))
  return doc.lines.flatMap((text, line) => (mediaLines.has(line) || !text.includes("ref") ? [] : mediaRefs(text, line)))
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

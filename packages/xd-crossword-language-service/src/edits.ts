import type { EditorClueLineClue, SourceRange } from "xd-crossword-tools-parser"
import { sectionsOf, spellEntry, toPosition, toRange, type Entry, type XDDocument } from "./document"
import type { TextEdit } from "./types"

export const replace = (range: SourceRange, newText: string): TextEdit => ({ range: toRange(range), newText })

/** Replaces the whole file */
export function replaceDocument(doc: XDDocument, newText: string): TextEdit {
  const last = doc.lines.length - 1
  return { range: { start: toPosition(0, 0), end: toPosition(last, doc.lines[last].length) }, newText }
}

/** Removes lines, with their line breaks */
export function deleteLines(doc: XDDocument, from: number, to = from): TextEdit {
  if (to + 1 < doc.lines.length) return { range: { start: toPosition(from, 0), end: toPosition(to + 1, 0) }, newText: "" }
  // The last line has no line break after it, so take the one before it
  const start = from > 0 ? toPosition(from - 1, doc.lines[from - 1].length) : toPosition(0, 0)
  return { range: { start, end: toPosition(to, doc.lines[to].length) }, newText: "" }
}

/** Puts lines before the line `before`, or after the last line when `before` is past the end of the file */
export function insertLines(doc: XDDocument, before: number, lines: string[]): TextEdit {
  if (before < doc.lines.length) return { range: { start: toPosition(before, 0), end: toPosition(before, 0) }, newText: lines.join("\n") + "\n" }
  const last = doc.lines.length - 1
  const end = toPosition(last, doc.lines[last].length)
  return { range: { start: end, end }, newText: "\n" + lines.join("\n") }
}

/** The line after a clue line and the metadata lines which belong to it */
export function lineAfterClue(doc: XDDocument, clue: EditorClueLineClue) {
  let line = clue.line + 1
  while (doc.info?.clues.some((c) => c.type === "metadata" && c.line === line && c.reference === clue.reference)) line++
  return line
}

/** The last line of a section which isn't blank, or its header */
function lastContentLine(doc: XDDocument, section: { headerLine: number; endLine: number }) {
  for (let line = section.endLine; line > section.headerLine; line--) if (doc.lines[line].trim()) return line
  return section.headerLine
}

/** The clue line a stub adds for an entry, with the grid's answer: `A17. ~ CAT` */
export const clueStub = (entry: Entry) => `${entry.reference}. ~ ${spellEntry(entry.tiles)}`

/**
 * Edits which add a clue line for each entry, in number order among the clues of its direction. Across clues come
 * before down clues, with a blank line between them, and a file without a Clues section gets one
 */
export function addClueLines(doc: XDDocument, entries: Entry[], line: (entry: Entry) => string = clueStub): TextEdit[] {
  const clues = doc.info?.clues.filter((c): c is EditorClueLineClue => c.type === "clue") ?? []
  const section = sectionsOf(doc, "clues")[0]

  if (!section) {
    const across = entries.filter((e) => e.direction === "across").map(line)
    const down = entries.filter((e) => e.direction === "down").map(line)
    const body = [...across, ...(across.length && down.length ? [""] : []), ...down]
    // Above the Media section, which is long and hard to read
    const media = sectionsOf(doc, "media")[0]
    if (media) return [insertLines(doc, media.headerLine, ["## Clues", "", ...body, ""])]
    const endsBlank = !doc.lines[doc.lines.length - 1].trim()
    return [insertLines(doc, doc.lines.length, [...(endsBlank ? [] : [""]), "## Clues", "", ...body])]
  }

  // An empty section gets the across clues, then the down ones
  if (!clues.length) {
    const across = entries.filter((e) => e.direction === "across").map(line)
    const down = entries.filter((e) => e.direction === "down").map(line)
    const last = lastContentLine(doc, section)
    return [insertLines(doc, last + 1, ["", ...across, ...(across.length && down.length ? [""] : []), ...down])]
  }

  // Where each stub goes, stubs for the same place are written together in order
  const groups = new Map<string, { before: number; lines: string[]; blankBefore?: boolean; blankAfter?: boolean }>()
  for (const entry of entries) {
    const sameDirection = clues.filter((c) => c.direction === entry.direction)
    const earlier = sameDirection.filter((c) => c.number! < entry.number).sort((a, b) => a.line - b.line)
    const later = sameDirection.filter((c) => c.number! > entry.number).sort((a, b) => a.line - b.line)
    const firstDown = clues.filter((c) => c.direction === "down").sort((a, b) => a.line - b.line)[0]

    let place: { before: number; blankBefore?: boolean; blankAfter?: boolean }
    if (earlier.length) place = { before: lineAfterClue(doc, earlier[earlier.length - 1]) }
    else if (later.length) place = { before: later[0].line }
    else if (entry.direction === "across" && firstDown) place = { before: firstDown.line, blankAfter: true }
    // The first down clue goes after the across clues, with a blank line between them
    else place = { before: lastContentLine(doc, section) + 1, blankBefore: true }

    const key = `${place.before}:${place.blankBefore}:${place.blankAfter}`
    if (!groups.has(key)) groups.set(key, { ...place, lines: [] })
    groups.get(key)!.lines.push(line(entry))
  }

  return [...groups.values()].map((g) => insertLines(doc, g.before, [...(g.blankBefore ? [""] : []), ...g.lines, ...(g.blankAfter ? [""] : [])]))
}

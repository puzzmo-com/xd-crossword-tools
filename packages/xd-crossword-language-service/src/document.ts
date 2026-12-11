import {
  getCluePositionsForBoard,
  hasImplicitSections,
  spellLetterTile,
  xdToJSON,
  type CrosswordJSON,
  type EditorCellRow,
  type EditorClueLine,
  type EditorClueLineClue,
  type EditorInfo,
  type ParseMode,
  type SourceRange,
  type Tile,
} from "xd-crossword-tools-parser"
import type { Position, Range } from "./types"

export type Direction = "across" | "down"

/** A cell of the grid: `x` is its column and `y` its row, so it's `json.tiles[y][x]` */
export interface Cell {
  x: number
  y: number
}

/** An entry in the grid, which has a clue */
export interface Entry {
  direction: Direction
  number: number
  /** `A1` or `D1`, as a clue line writes it */
  reference: string
  cells: Cell[]
  tiles: Tile[]
  /** The clue lines for this entry, a slot can have more than one */
  clueLines: EditorClueLineClue[]
}

export interface Section {
  type: ParseMode
  /** The heading without its `## ` */
  title: string
  headerLine: number
  /** The last line of the section */
  endLine: number
}

/** The grids which are written a character per cell */
export type CellGrid = "grid" | "start" | "design" | "bars"

export interface CellAt extends Cell {
  grid: CellGrid
  range: SourceRange
  char: string
}

/** An xd file, read for an editor */
export interface XDDocument {
  text: string
  lines: string[]
  /** Read in strict mode with the editor info, undefined when the file can't be read for an editor (see `failure`) */
  json?: CrosswordJSON
  info?: EditorInfo
  failure?: { code: "implicit-sections" | "parse-failed"; message: string }
  sections: Section[]
  /** Every entry in the grid, across ones then down ones, by number */
  entries: Entry[]
}

/** Reads a file for the language service */
export function parseDocument(text: string): XDDocument {
  const lines = text.split("\n")
  const doc: XDDocument = { text, lines, sections: [], entries: [] }

  if (text && hasImplicitSections(text)) {
    doc.failure = {
      code: "implicit-sections",
      message: "This file has no '## ' section headings (xd v1 and v2 left them out), so an editor can't tell its sections apart",
    }
    return doc
  }

  try {
    doc.json = xdToJSON(text, true, true)
  } catch (error) {
    doc.failure = { code: "parse-failed", message: `xd-crossword-tools couldn't read this file: ${error instanceof Error ? error.message : String(error)}` }
    return doc
  }

  const info = doc.json.editorInfo!
  doc.info = info
  doc.sections = info.sections.map((s) => ({
    type: s.type,
    title: lines[s.startLine].replace(/^##\s*/, "").trim(),
    headerLine: s.startLine,
    endLine: Math.min(s.endLine, lines.length - 1),
  }))

  const clueLines = info.clues.filter((c): c is EditorClueLineClue => c.type === "clue")
  const positions = getCluePositionsForBoard(doc.json.tiles)
  for (const direction of ["across", "down"] as const) {
    positions.forEach((place, number) => {
      const tiles = place.tiles[direction]
      if (number === 0 || !tiles) return
      const { col, index } = place.position
      doc.entries.push({
        direction,
        number,
        reference: `${direction === "across" ? "A" : "D"}${number}`,
        cells: tiles.map((_, i) => (direction === "across" ? { x: col + i, y: index } : { x: col, y: index + i })),
        tiles,
        clueLines: clueLines.filter((c) => c.direction === direction && c.number === number),
      })
    })
  }

  return doc
}

// Ranges

export const toPosition = (line: number, character: number): Position => ({ line, character })

export const toRange = (r: SourceRange): Range => ({ start: toPosition(r.line, r.start), end: toPosition(r.line, r.end) })

/** Whether a position is in a range, or touching its end: a cursor just after a word is on it */
export const touches = (r: SourceRange, pos: Position) => r.line === pos.line && r.start <= pos.character && pos.character <= r.end

/** A line's text without the whitespace around it, or the start of the line when it's empty */
export function lineContentRange(doc: XDDocument, line: number): SourceRange {
  const index = Math.max(0, Math.min(line, doc.lines.length - 1))
  const content = doc.lines[index] ?? ""
  const start = content.length - content.trimStart().length
  return { line: index, start: content.trim() ? start : 0, end: content.trimEnd().length }
}

export const textOf = (doc: XDDocument, r: SourceRange) => doc.lines[r.line]?.slice(r.start, r.end) ?? ""

export const rangesOverlap = (a: Range, b: Range) =>
  !(a.end.line < b.start.line || (a.end.line === b.start.line && a.end.character < b.start.character)) &&
  !(b.end.line < a.start.line || (b.end.line === a.start.line && b.end.character < a.start.character))

// Finding things

export const sectionAt = (doc: XDDocument, line: number) => doc.sections.find((s) => s.headerLine <= line && line <= s.endLine)

export const sectionsOf = (doc: XDDocument, type: ParseMode) => doc.sections.filter((s) => s.type === type)

export const clueLineAt = (doc: XDDocument, line: number): EditorClueLine | undefined => doc.info?.clues.find((c) => c.line === line)

export const entryFor = (doc: XDDocument, direction: Direction | undefined, number: number | undefined) =>
  doc.entries.find((e) => e.direction === direction && e.number === number)

/** The entry a clue line is for, an across or down one */
export const entryForClueLine = (doc: XDDocument, clue: EditorClueLine) => entryFor(doc, clue.direction, clue.number)

/** The across and down entries through a cell */
export const entriesThrough = (doc: XDDocument, cell: Cell) => ({
  across: doc.entries.find((e) => e.direction === "across" && e.cells.some((c) => c.x === cell.x && c.y === cell.y)),
  down: doc.entries.find((e) => e.direction === "down" && e.cells.some((c) => c.x === cell.x && c.y === cell.y)),
})

const cellRows = (doc: XDDocument, grid: CellGrid): EditorCellRow[] => doc.info?.cells[grid] ?? []

/** The cell of the Grid, Start, Design grid or Bars under a position. A cursor just after the last cell of a row is on it */
export function cellAt(doc: XDDocument, pos: Position): CellAt | undefined {
  for (const grid of ["grid", "start", "design", "bars"] as const) {
    const rows = cellRows(doc, grid)
    const y = rows.findIndex((row) => row.line === pos.line)
    if (y === -1) continue
    const cells = rows[y].cells
    let x = cells.findIndex((c) => c.start <= pos.character && pos.character < c.end)
    if (x === -1 && cells.length && pos.character === cells[cells.length - 1].end) x = cells.length - 1
    if (x === -1) return undefined
    return { grid, x, y, range: cells[x], char: textOf(doc, cells[x]) }
  }
  return undefined
}

/** Where a cell of one of the grids is written */
export const cellRange = (doc: XDDocument, grid: CellGrid, cell: Cell): SourceRange | undefined => cellRows(doc, grid)[cell.y]?.cells[cell.x]

/** Every cell of a grid whose character is `char` */
export function cellsWithChar(doc: XDDocument, grid: CellGrid, char: string): SourceRange[] {
  return cellRows(doc, grid).flatMap((row) => row.cells.filter((c) => textOf(doc, c) === char))
}

// Spelling entries

/** The values a tile can hold, its solution first */
export function tileOptions(tile: Tile): string[] {
  switch (tile.type) {
    case "letter":
      return [spellLetterTile(tile)]
    case "rebus":
      return [tile.word]
    case "schrodinger":
      return tile.validOptions?.length ? tile.validOptions : [...tile.validLetters, ...tile.validRebuses.map((r) => r.letters)]
    case "blank":
      return []
  }
}

/**
 * The entry spelled with each tile's `option`th value, the solution for 0. A Schrödinger slot has a fill for each of
 * its options, a linked rule's cells take the same position
 */
export const spellEntry = (tiles: Tile[], option = 0) =>
  tiles
    .map((tile) => {
      const options = tileOptions(tile)
      return options[Math.min(option, options.length - 1)] ?? ""
    })
    .join("")

/** How many fills an entry has, more than one when it goes through a Schrödinger square */
export const fillCount = (tiles: Tile[]) => Math.max(1, ...tiles.map((t) => (t.type === "schrodinger" ? tileOptions(t).length : 1)))

/** The entry as it is in the grid for a person to read: `C?T`, with a rebus as `(HEART)` and a Schrödinger square as `[O|A]` */
export const entryPattern = (tiles: Tile[]) =>
  tiles
    .map((tile) => {
      if (tile.type === "rebus") return `(${tile.word})`
      if (tile.type === "schrodinger") return `[${tileOptions(tile).map((o) => o || "()").join("|")}]`
      return tileOptions(tile)[0] ?? ""
    })
    .join("")

/** Whether every cell of the entry is known, so the grid says what its answer is */
export const isEntryFilled = (tiles: Tile[]) => tiles.every((t) => t.type !== "letter" || !t.unfilled)

/**
 * Whether an answer is one the entry can hold: each tile takes one of its values (a rebus key also counts as its
 * value), and an unfilled cell takes any character
 */
export function answerFitsEntry(answer: string, tiles: Tile[]): boolean {
  const chars = [...answer]
  const fits = (i: number, t: number): boolean => {
    if (t === tiles.length) return i === chars.length
    const tile = tiles[t]
    if (tile.type === "letter" && tile.unfilled) return i < chars.length && fits(i + 1, t + 1)
    const values = [...tileOptions(tile)]
    if ((tile.type === "rebus" || tile.type === "schrodinger") && tile.symbol) values.push(tile.symbol)
    return values.some((value) => {
      const length = [...value].length
      return chars.slice(i, i + length).join("") === value && fits(i + length, t + 1)
    })
  }
  return fits(0, 0)
}

import { designStylesFor, spellLetterTile, xdownToPlainText, xdToJSON, type CrosswordJSON } from "xd-crossword-tools-parser"
import { encode, type PuzEncodeInput } from "./vendor/puzjs"

/** The .puz section which holds the original .xd document, so importing the .puz can be lossless */
export const xdPuzSectionCode = "XDOC"

/**
 * A metadata field as plain text, as .puz has no markup. Empty when the field isn't set, or is a
 * placeholder: the parser's "Not set" default, or the "N/A" which `puzToXD` writes for an empty string.
 */
const metaText = (json: CrosswordJSON, key: string) => {
  const value = json.meta[key]?.trim()
  if (!value || value === "Not set" || value === "N/A") return ""
  const display = json.metaDisplay?.[key]
  return (display ? xdownToPlainText(display) : value).trim()
}

/**
 * Converts a parsed .xd crossword into the input for the .puz encoder. Clues use their plain-text
 * form because .puz has no markup support, and Schrödinger squares use their first valid option.
 */
export const JSONToPuzInput = (json: CrosswordJSON): PuzEncodeInput => {
  const grid = json.tiles.map((row) =>
    row.map((tile) => {
      // .puz has no unknown letter, the embedded .xd keeps unfilled cells lossless
      if (tile.type === "letter") return spellLetterTile(tile)
      if (tile.type === "rebus") return tile.word
      if (tile.type === "schrodinger") return tile.validOptions?.[0] ?? tile.validLetters[0] ?? "."
      return "."
    }),
  )

  // Clue arrays are indexed by clue number
  const across: string[] = []
  const down: string[] = []
  for (const clue of json.clues.across) across[clue.number] = clue.plain ?? clue.body
  for (const clue of json.clues.down) down[clue.number] = clue.plain ?? clue.body

  // .puz can only circle a square, so when a puzzle has no circles its shaded or colored squares are circled instead.
  // This uses the styles a solver starts with, so a square shaded once the puzzle is solved isn't given away.
  const circles: number[] = []
  if (json.design) {
    const styles = designStylesFor(json.design)
    const width = grid[0].length
    const squaresStyled = (test: (style: Record<string, string>) => boolean) =>
      json.design!.positions.flatMap((row, rowIdx) =>
        row.flatMap((key, colIdx) => {
          const isLetter = grid[rowIdx]?.[colIdx] !== undefined && grid[rowIdx][colIdx] !== "."
          return isLetter && styles[key] && test(styles[key]) ? [rowIdx * width + colIdx] : []
        }),
      )

    circles.push(...squaresStyled((style) => style.decoration?.trim().toLowerCase() === "circle"))
    if (!circles.length) circles.push(...squaresStyled((style) => /^(shaded|#([0-9a-f]{2}){3,4})$/i.test(style.background?.trim() ?? "")))
  }

  // Pre-filled squares from the Start section go into the player's grid, flagged as given
  const progress: string[][] = grid.map((row) => row.map(() => "-"))
  const given: number[] = []
  json.start?.forEach((row, rowIdx) => {
    row.forEach((char, colIdx) => {
      if (!char || grid[rowIdx]?.[colIdx] === undefined || grid[rowIdx][colIdx] === ".") return
      const value = json.rebuses?.[char] ?? char
      progress[rowIdx][colIdx] = value.substring(0, 1)
      given.push(rowIdx * grid[0].length + colIdx)
    })
  })

  // .puz has a single credit string: a Byline is the credit as published, otherwise the editor goes after the author
  const author = metaText(json, "author")
  const editor = metaText(json, "editor")
  const credit = metaText(json, "byline") || [author, editor && `ed. ${editor}`].filter(Boolean).join(" / ")

  return {
    grid,
    progress,
    given,
    meta: {
      title: metaText(json, "title"),
      author: credit,
      copyright: metaText(json, "copyright"),
      // A one-line Notes field is the community convention, older .puz imports used a "description" field
      notes: json.notes || metaText(json, "notes") || metaText(json, "description"),
    },
    clues: { across, down },
    circles,
  }
}

/**
 * Converts a parsed .xd crossword into the bytes of a .puz file. Pass the original .xd document as `xd`
 * to embed it in the file (solvers ignore it), which lets `puzToXD` recreate it exactly.
 */
export const JSONToPuz = (json: CrosswordJSON, options?: { xd?: string }): Uint8Array => {
  const input = JSONToPuzInput(json)
  if (options?.xd) {
    const data = new TextEncoder().encode(options.xd)
    // A .puz section can't hold more than 64KB, the .puz is still complete without it
    if (data.length <= 0xffff) input.extraSections = [{ code: xdPuzSectionCode, data }]
  }
  return encode(input)
}

/** Converts an .xd document into the bytes of a .puz file, with the .xd embedded for lossless re-import */
export const xdToPuz = (xd: string): Uint8Array => JSONToPuz(xdToJSON(xd), { xd })

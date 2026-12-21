import { xdownToPlainText, type Clue, type CrosswordJSON, type Tile } from "xd-crossword-tools"
// @jaredreisinger/react-crossword data format
export interface CrosswordData {
  across: Record<number, ClueData>
  down: Record<number, ClueData>
}

export interface ClueData {
  clue: string
  answer: string
  row: number
  col: number
}

export function convertToCrosswordFormat(xdJson: CrosswordJSON): CrosswordData {
  const convert = (clues: Clue[]) => {
    const data: Record<number, ClueData> = {}
    for (const clue of clues) {
      if (!clue.tiles.length) continue
      data[clue.number] = {
        // The preview engine only takes strings, the preview has its own clue list for the markup
        clue: xdownToPlainText(clue.display),
        // One character per square, as the engine lays out the grid from the answers
        answer: clue.tiles.map(squareLetter).join(""),
        row: clue.position.index,
        col: clue.position.col,
      }
    }
    return data
  }

  return { across: convert(xdJson.clues.across), down: convert(xdJson.clues.down) }
}

/** What you'd type in a square: the first letter of a rebus, or of the first answer to a Schrödinger square */
const squareLetter = (tile: Tile) => {
  let fill = ""
  if (tile.type === "letter") fill = tile.letter
  if (tile.type === "rebus") fill = tile.word
  if (tile.type === "schrodinger") fill = tile.validLetters[0] ?? tile.validRebuses[0]?.letters
  return [...(fill || "?")][0].toUpperCase()
}

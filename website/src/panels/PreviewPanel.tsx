import React, { use, useEffect, useMemo, useRef } from "react"
import { CrosswordContext, CrosswordGrid, CrosswordProvider, type CrosswordProviderImperative } from "@jaredreisinger/react-crossword"
import { designStylesFor, type CrosswordJSON } from "xd-crossword-tools"

import { Bars } from "../components/Bars"
import { DesignOverLetters, DesignUnderLetters, lightDesign, styledSquares } from "../components/DesignLayers"
import { XDown } from "../components/XDown"
import { convertToCrosswordFormat } from "../utils/convertToCrosswordFormat"

const theme = {
  allowNonSquare: true,
  gridBackground: "#16191a",
  cellBackground: "#fff",
  cellBorder: "#16191a",
  textColor: "#16191a",
  numberColor: "#16191a",
  focusBackground: "#ffd84d",
  highlightBackground: "#dcebe0",
}

/** A playable version of the puzzle */
export const PreviewPanel = React.memo(({ crosswordJSON }: { crosswordJSON: CrosswordJSON }) => {
  const crossword = useRef<CrosswordProviderImperative>(null)
  const data = useMemo(() => convertToCrosswordFormat(crosswordJSON), [crosswordJSON])

  // The engine keeps the guesses in localStorage, so that they last through an edit to a clue. They're kept by
  // grid, so one puzzle's guesses don't turn up in the next, and only for the open puzzle
  const { tiles } = crosswordJSON
  const storageKey = useMemo(() => `guesses:${tiles.map((row) => row.map((t) => (t.type === "letter" ? t.letter : t.type[0])).join("")).join("/")}`, [tiles])
  const lastKey = useRef(storageKey)
  useEffect(() => {
    if (lastKey.current !== storageKey) localStorage.removeItem(lastKey.current)
    lastKey.current = storageKey
  }, [storageKey])

  if (!Object.keys(data.across).length && !Object.keys(data.down).length) {
    return <p className="empty">Once there's a grid and some clues, the puzzle will be here.</p>
  }

  const [title, author, editor] = ["title", "author", "editor"].map((key) => setMeta(crosswordJSON, key))
  const hasRebus = tiles.some((row) => row.some((t) => t.type === "rebus"))
  // A grid with missing squares isn't a rectangle, so doesn't get a frame
  const hasSpacer = tiles.some((row) => row.some((t) => t.type === "blank" && t.spacer))

  return (
    <div className="preview">
      <div className="preview-header">
        <div>
          <h1>{title ? <XDown components={title} /> : "Untitled"}</h1>
          <p>
            {author && (
              <>
                By <XDown components={author} />
              </>
            )}
            {author && editor && (
              <>
                , edited by <XDown components={editor} />
              </>
            )}
          </p>
        </div>
        <div className="button-row">
          <button type="button" onClick={() => crossword.current?.fillAllAnswers()}>
            Reveal
          </button>
          <button type="button" onClick={() => crossword.current?.reset()}>
            Clear
          </button>
        </div>
      </div>

      <CrosswordProvider key={storageKey} ref={crossword} data={data} theme={theme} useStorage storageKey={storageKey}>
        <div className="preview-body">
          <div className="preview-grid" style={{ maxWidth: tiles[0].length * 46 }}>
            <div className={hasSpacer ? undefined : "framed"}>
              <CrosswordGrid />
              <GridDesign crosswordJSON={crosswordJSON} />
            </div>
            {hasRebus && <p>In a rebus square, type its first letter.</p>}
          </div>
          <ClueList direction="across" crosswordJSON={crosswordJSON} />
          <ClueList direction="down" crosswordJSON={crosswordJSON} />
        </div>
      </CrosswordProvider>
    </div>
  )
})

/** A metadata value, unless it's one which says there isn't one */
const setMeta = ({ meta, metaDisplay }: CrosswordJSON, key: string) => (meta[key]?.trim().toLowerCase() === "not set" ? undefined : metaDisplay?.[key])

const ClueList = ({ direction, crosswordJSON }: { direction: "across" | "down"; crosswordJSON: CrosswordJSON }) => {
  const { focused, selectedDirection, selectedNumber, clues, handleClueSelected } = use(CrosswordContext)
  const inGrid = new Map(clues?.[direction].map((c) => [c.number, c]))

  return (
    <div className="preview-clues">
      <h2>{direction === "across" ? "Across" : "Down"}</h2>
      <ol>
        {crosswordJSON.clues[direction].map((clue, index) => {
          const number = String(clue.number)
          const isSelected = focused && selectedDirection === direction && selectedNumber === number
          return (
            <li
              key={index}
              className={[isSelected && "selected", inGrid.get(number)?.correct && "solved"].filter(Boolean).join(" ") || undefined}
              onClick={() => inGrid.has(number) && handleClueSelected(direction, number)}
            >
              <span className="clue-number">{number}</span>
              <span>
                <XDown components={clue.display} />
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** The engine only knows about letters and blocks, so the design, bars and spacers are drawn over its grid */
const GridDesign = ({ crosswordJSON }: { crosswordJSON: CrosswordJSON }) => {
  const { rows, cols, crosswordCorrect } = use(CrosswordContext)
  const { tiles, design, media } = crosswordJSON
  const squares = design ? styledSquares(crosswordJSON, designStylesFor(design, { solved: crosswordCorrect })) : []

  return (
    <svg className="grid-design" viewBox={`0 0 ${cols * 10} ${rows * 10}`} aria-hidden>
      {tiles.flatMap((row, y) =>
        row.map((tile, x) => tile.type === "blank" && tile.spacer && <rect key={`${x}-${y}`} x={x * 10} y={y * 10} width={10} height={10} fill="#fff" />)
      )}
      <DesignUnderLetters squares={squares} media={media} colors={lightDesign} isOverlay />
      <Bars tiles={tiles} />
      <DesignOverLetters squares={squares} media={media} />
    </svg>
  )
}

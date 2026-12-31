import React, { useEffect, useMemo, useRef, useState } from "react"
import { GRID_SELECTOR, type CrosswordJSON, type Tile } from "xd-crossword-tools"

import { Bars } from "../../components/Bars"
import {
  DesignBackgrounds,
  DesignMarks,
  DesignOverLetters,
  GridLines,
  gridColorsFor,
  gridThemes,
  squaresPath,
  squaresWhere,
  styledSquares,
} from "../../components/DesignLayers"
import type { Square } from "../../utils/editDesign"
import { describeStyle } from "./StyleInspector"

interface DesignGridProps {
  crosswordJSON: CrosswordJSON
  styles: Record<string, Record<string, string>>
  isDark: boolean
  selection: Square[]
  onSelect: (change: (selection: Square[]) => Square[]) => void
}

const isSame = (a: Square) => (b: Square) => a[0] === b[0] && a[1] === b[1]
const without = (selection: Square[], squares: Square[]) => selection.filter((s) => !squares.some(isSame(s)))
const withThem = (selection: Square[], squares: Square[]) => [...without(selection, squares), ...squares]

/** The puzzle as its design has it, with squares that can be selected */
export const DesignGrid = ({ crosswordJSON, styles, isDark, selection, onSelect }: DesignGridProps) => {
  const { tiles, clues, design, media } = crosswordJSON
  const [rows, cols] = [tiles.length, tiles[0].length]
  const theme = gridThemes[isDark ? "dark" : "light"]
  const squares = styledSquares(crosswordJSON, styles)
  const gridColors = gridColorsFor(styles[GRID_SELECTOR], theme)
  // A mini gets bigger squares, so that it isn't lost on the page
  const squareSize = Math.min(80, Math.max(46, 400 / cols))

  const numbers = useMemo(
    () => new Map([...clues.across, ...clues.down].map((c) => [`${c.position.index},${c.position.col}`, c.number])),
    [clues],
  )

  // Only one square is in the page's tab order, the arrow keys move between them
  const [current, setCurrent] = useState<Square>([0, 0])
  const grid = useRef<HTMLDivElement>(null)

  // A drag adds the squares it goes over, or takes them out when it starts on a selected one with Shift
  const drag = useRef<{ isAdding: boolean; last: Square } | null>(null)
  const clickClears = useRef(false)
  const pointerType = useRef("")

  // The button can come up anywhere, and a drag which starts outside the grid isn't more of the last one
  useEffect(() => {
    const endDrag = () => (drag.current = null)
    const events = ["pointerup", "pointercancel"] as const
    events.forEach((name) => window.addEventListener(name, endDrag))
    return () => events.forEach((name) => window.removeEventListener(name, endDrag))
  }, [])

  const squareAt = (e: React.SyntheticEvent): Square | undefined => {
    const button = (e.target as HTMLElement).closest<HTMLElement>("[data-row]")
    return button ? [Number(button.dataset.row), Number(button.dataset.col)] : undefined
  }

  const isSelected = (square: Square) => selection.some(isSame(square))
  const toggle = (square: Square) => onSelect((current) => (current.some(isSame(square)) ? without : withThem)(current, [square]))

  const handlePointerDown = (e: React.PointerEvent) => {
    pointerType.current = e.pointerType
    clickClears.current = false
    const square = squareAt(e)
    // A drag on a touch screen scrolls the page, so there a square is selected by its click
    if (!square || e.button !== 0 || e.pointerType === "touch") return

    const isMore = e.shiftKey || e.metaKey || e.ctrlKey
    drag.current = { isAdding: !(isMore && isSelected(square)), last: square }
    if (isMore) return toggle(square)
    clickClears.current = selection.length === 1 && isSelected(square)
    onSelect(() => [square])
  }

  const handlePointerOver = (e: React.PointerEvent) => {
    const square = squareAt(e)
    if (!drag.current || !square) return
    // A quick drag jumps over squares, so fill in the line between them
    const { last, isAdding } = drag.current
    const steps = Math.max(Math.abs(square[0] - last[0]), Math.abs(square[1] - last[1]))
    if (!steps) return
    const between = (from: number, to: number, step: number) => Math.round(from + ((to - from) * step) / steps)
    const line = Array.from({ length: steps }, (_, i): Square => [between(last[0], square[0], i + 1), between(last[1], square[1], i + 1)])
    drag.current.last = square
    clickClears.current = false
    onSelect((current) => (isAdding ? withThem : without)(current, line))
  }

  const handleClick = (e: React.MouseEvent) => {
    const square = squareAt(e)
    const isKeyboard = e.detail === 0
    if (!square) return
    if (isKeyboard || pointerType.current === "touch") toggle(square)
    else if (clickClears.current) onSelect(() => [])
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key]
    const square = squareAt(e)
    if (!step || !square) return
    e.preventDefault()
    grid.current?.querySelector<HTMLElement>(`[data-row="${square[0] + step[0]}"][data-col="${square[1] + step[1]}"]`)?.focus()
  }

  return (
    <div className={isDark ? "design-grid dark" : "design-grid"} style={{ maxWidth: cols * squareSize, aspectRatio: `${cols} / ${rows}` }}>
      <svg viewBox={`0 0 ${cols * 10} ${rows * 10}`} aria-hidden>
        <path d={squaresPath(squaresWhere(tiles, (tile) => tile.type !== "blank"))} fill={theme.square} />
        <path d={squaresPath(squaresWhere(tiles, (tile) => tile.type === "blank" && !tile.spacer))} fill={gridColors.block} />
        <DesignBackgrounds squares={squares} media={media} colors={theme} />
        <GridLines tiles={tiles} lines={gridColors.lines} outline={gridColors.outline} width={0.2} />
        <DesignMarks squares={squares} colors={theme} />
        <Bars tiles={tiles} squares={squares} color={theme.ink} />
        {tiles.flatMap((row, y) =>
          row.map((tile, x) => {
            const letters = lettersOf(tile)
            const color = styles[design?.positions[y]?.[x] ?? ""]?.color ?? theme.ink
            return (
              <g key={`${x}-${y}`} fill={color}>
                {numbers.has(`${y},${x}`) && (
                  <text x={x * 10 + 0.6} y={y * 10 + 2.9} fontSize={2.6}>
                    {numbers.get(`${y},${x}`)}
                  </text>
                )}
                <text x={x * 10 + 5} y={y * 10 + 7.6} fontSize={Math.min(6.6, 12 / letters.length)} textAnchor="middle">
                  {letters}
                </text>
              </g>
            )
          }),
        )}
        <DesignOverLetters squares={squares} media={media} />
      </svg>

      <div
        ref={grid}
        className="design-grid-squares"
        role="group"
        aria-label="Grid"
        style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}
        onPointerDown={handlePointerDown}
        onPointerOver={handlePointerOver}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onFocus={(e) => setCurrent(squareAt(e) ?? current)}
      >
        {tiles.flatMap((row, y) =>
          row.map((tile, x) => {
            const style = styles[design?.positions[y]?.[x] ?? ""]
            return (
              <button
                key={`${x}-${y}`}
                type="button"
                data-row={y}
                data-col={x}
                tabIndex={current[0] === y && current[1] === x ? 0 : -1}
                aria-pressed={isSelected([y, x])}
                aria-label={[
                  `Row ${y + 1}`,
                  `column ${x + 1}`,
                  tile.type === "blank" ? "block" : lettersOf(tile),
                  style && describeStyle(style),
                ]
                  .filter(Boolean)
                  .join(", ")}
              />
            )
          }),
        )}
      </div>
    </div>
  )
}

const lettersOf = (tile: Tile) => {
  if (tile.type === "letter") return tile.letter
  if (tile.type === "rebus") return tile.word
  if (tile.type === "schrodinger") return [...tile.validLetters, ...tile.validRebuses.map((r) => r.letters)].join("/")
  return ""
}

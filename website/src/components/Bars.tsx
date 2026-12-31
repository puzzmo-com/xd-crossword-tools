import React from "react"
import type { Tile } from "xd-crossword-tools"

import type { StyledSquare } from "./DesignLayers"

interface BarsProps {
  tiles: Tile[][]
  /** A square's border on the same edge gives its bar a color */
  squares?: StyledSquare[]
  color?: string
}

/** The lines which end words in a barred grid, for an SVG whose squares are 10 wide */
export const Bars = ({ tiles, squares = [], color = "#16191a" }: BarsProps) => {
  const styles = new Map(squares.map(({ row, col, style }) => [`${row},${col}`, style]))
  const colorAt = (row: number, col: number, edge: "top" | "left") => {
    const border = styles.get(`${row},${col}`)?.[`border-${edge}`]?.trim()
    return border?.startsWith("#") ? border : color
  }

  return (
    <g strokeWidth={1}>
      {tiles.flatMap((row, y) =>
        row.map((tile, x) => {
          const bars = tile.type === "blank" ? undefined : tile.design
          return (
            <React.Fragment key={`${x}-${y}`}>
              {bars?.includes("bar-left") && <path d={`M${x * 10} ${y * 10}v10`} stroke={colorAt(y, x, "left")} />}
              {bars?.includes("bar-top") && <path d={`M${x * 10} ${y * 10}h10`} stroke={colorAt(y, x, "top")} />}
            </React.Fragment>
          )
        }),
      )}
    </g>
  )
}

import React from "react"
import type { Tile } from "xd-crossword-tools"

/** The lines which end words in a barred grid, for an SVG whose squares are 10 wide */
export const Bars = ({ tiles, color = "#16191a" }: { tiles: Tile[][]; color?: string }) => (
  <g stroke={color} strokeWidth={1}>
    {tiles.flatMap((row, y) =>
      row.map((tile, x) => {
        const bars = tile.type === "blank" ? undefined : tile.design
        return (
          <React.Fragment key={`${x}-${y}`}>
            {bars?.includes("bar-left") && <path d={`M${x * 10} ${y * 10}v10`} />}
            {bars?.includes("bar-top") && <path d={`M${x * 10} ${y * 10}h10`} />}
          </React.Fragment>
        )
      }),
    )}
  </g>
)

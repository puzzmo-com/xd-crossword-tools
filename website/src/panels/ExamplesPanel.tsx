import React from "react"
import { GXDBrowser } from "./GXDBrowser"
import { exampleXDs } from "../exampleXDs"

export const ExamplesPanel = ({ xd, onSelect }: { xd: string; onSelect: (xd: string) => void }) => (
  <div className="examples">
    <h2>Examples</h2>
    <div className="example-list">
      {exampleXDs.map((example) => (
        <button key={example.title} type="button" aria-pressed={example.xd === xd} onClick={() => onSelect(example.xd)}>
          <GridThumbnail xd={example.xd} />
          <span>
            <strong>{example.title}</strong>
            <span>{example.note}</span>
          </span>
        </button>
      ))}
    </div>

    <h2>The gxd archive</h2>
    <p>
      Puzzles from the{" "}
      <a href="https://xd.saul.pw/data" target="_blank" rel="noopener noreferrer">
        gxd
      </a>{" "}
      dataset, which Puzzmo mirrored in March 2026.
    </p>
    <GXDBrowser onSelect={onSelect} />
  </div>
)

/** The shape of a puzzle's grid */
const GridThumbnail = ({ xd }: { xd: string }) => {
  const rows = xd.match(/^## Grid\n+((?:.+\n)+)/m)?.[1].trim().split("\n") ?? []
  const cols = rows[0]?.length ?? 0

  return (
    <svg className="thumbnail" viewBox={`-0.1 -0.1 ${cols + 0.2} ${rows.length + 0.2}`} aria-hidden>
      {rows.flatMap((row, y) =>
        [...row].map((cell, x) =>
          cell === "_" ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} className={/[.#]/.test(cell) ? "block" : undefined} />
        )
      )}
    </svg>
  )
}

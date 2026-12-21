import React, { use } from "react"
import { allExpanded } from "react-json-view-lite"
import type { Clue } from "xd-crossword-tools"

import { RootContext } from "../components/RootContext"
import { XDown } from "../components/XDown"
import { JSONPanel } from "./JSONPanel"

/** What `editorInfoAtCursor` says about the editor's cursor */
export const CursorPanel = () => {
  const { crosswordJSON, cursorInfo } = use(RootContext)
  if (!cursorInfo || cursorInfo.type === "noop") {
    return <p className="empty">Click on a clue, a square in the grid or some metadata in the editor to see what the library knows about it.</p>
  }

  return (
    <div className="cursor">
      <dl>
        {cursorInfo.type === "grid" && (
          <>
            <Row name="Square">
              Row {cursorInfo.position.index + 1}, column {cursorInfo.position.col + 1}
            </Row>
            <ClueRow clue={cursorInfo.clues.across} direction="across" />
            <ClueRow clue={cursorInfo.clues.down} direction="down" />
          </>
        )}
        {cursorInfo.type === "clue" && (
          <ClueRow
            clue={(cursorInfo.direction === "across" ? crosswordJSON?.clues.across : crosswordJSON?.clues.down)?.find((c) => c.number === cursorInfo.number)}
            direction={cursorInfo.direction}
          />
        )}
        {cursorInfo.type === "metadata" && (
          <Row name={cursorInfo.key}>
            <XDown components={crosswordJSON?.metaDisplay?.[cursorInfo.key.trim().toLowerCase()] ?? [["text", cursorInfo.value]]} />
          </Row>
        )}
      </dl>
      <h2>From editorInfoAtCursor</h2>
      <JSONPanel data={cursorInfo} expand={allExpanded} />
    </div>
  )
}

const Row = ({ name, children }: React.PropsWithChildren<{ name: string }>) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
)

const ClueRow = ({ clue, direction }: { clue: Clue | undefined; direction: string }) => {
  if (!clue) return null
  return (
    <Row name={`${clue.number} ${direction}`}>
      <XDown components={clue.display} />
      {clue.answer && <span className="answer">{clue.answer}</span>}
    </Row>
  )
}

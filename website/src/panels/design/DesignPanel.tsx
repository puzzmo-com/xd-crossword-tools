import React, { use, useState } from "react"
import { designStylesFor, type CrosswordJSON } from "xd-crossword-tools"

import { MigrateNotice, isPreV4 } from "../../components/MigrateNotice"
import { RootContext } from "../../components/RootContext"
import { setLook, type Square } from "../../utils/editDesign"
import { Choice } from "./controls"
import { DesignGrid } from "./DesignGrid"
import { GridFields, Looks, StyleInspector } from "./StyleInspector"

/**
 * Edits how squares look: select some, and set what they have. The xd file does this with named styles, which are worked out
 * from the squares, so there's nothing about them in here.
 */
export const DesignPanel = ({ crosswordJSON }: { crosswordJSON: CrosswordJSON }) => {
  const { editXD, undo, redo } = use(RootContext)
  const { design = { styles: {}, positions: [] }, tiles, media } = crosswordJSON

  // The reader who the design is being looked at as, and changed for
  const [reader, setReader] = useState({ dark: false, solved: false })
  const modes = (["dark", "solved"] as const).filter((mode) => reader[mode])

  // The file can have changed since these were selected
  const [selected, setSelected] = useState<Square[]>([])
  const selection = selected.filter(([row, col]) => tiles[row]?.[col])

  if (isPreV4(crosswordJSON)) {
    return (
      <div className="design-migrate">
        <MigrateNotice />
        <p className="empty">The design can be edited here once the file is v4.</p>
      </div>
    )
  }
  if (!tiles[0]?.length) return <p className="empty">Once there's a grid, you can design it here.</p>

  const styles = designStylesFor(design, reader)
  const clear = () => editXD((xd) => setLook(xd, selection, undefined))

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // These all do something else in a field
    if ((e.target as HTMLElement).matches("input:not([type=radio]), select")) return
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
      if (e.shiftKey) redo()
      else undo()
    } else if (e.key === "Escape") setSelected([])
    else if ((e.key === "Delete" || e.key === "Backspace") && selection.length && !modes.length) clear()
    else return
    e.preventDefault()
  }

  return (
    // Safari doesn't focus a button which is clicked, so this has the focus for the keys above
    <div className="design" tabIndex={-1} onKeyDown={handleKeyDown}>
      <div className="design-bar">
        <p className="muted">
          <span className="with-mouse">Click or drag to select squares, and hold Shift to add more.</span>
          <span className="with-touch">Tap squares to select them.</span>
        </p>

        <div className="design-readers">
          <div className="design-history">
            <button type="button" onClick={undo}>
              Undo
            </button>
            <button type="button" onClick={redo}>
              Redo
            </button>
          </div>
          <Choice
            label="Theme"
            options={[["light", "Light"], ["dark", "Dark"]]} // prettier-ignore
            value={reader.dark ? "dark" : "light"}
            onChange={(theme) => setReader({ ...reader, dark: theme === "dark" })}
          />
          <Choice
            label="Puzzle"
            options={[["unsolved", "Unsolved"], ["solved", "Solved"]]} // prettier-ignore
            value={reader.solved ? "solved" : "unsolved"}
            onChange={(state) => setReader({ ...reader, solved: state === "solved" })}
          />
        </div>
      </div>

      <div className="design-body">
        <DesignGrid crosswordJSON={crosswordJSON} styles={styles} isDark={reader.dark} selection={selection} onSelect={setSelected} />

        {selection.length ? (
          <StyleInspector
            // What's half typed is for the squares which were selected at the time
            key={JSON.stringify(selection)}
            selection={selection}
            design={design}
            styles={styles}
            media={media}
            modes={modes}
            onSelect={setSelected}
            onClear={clear}
          />
        ) : (
          <div className="inspector">
            <h2>No squares selected</h2>
            <Looks
              title="Select the squares with"
              design={design}
              styles={styles}
              media={media}
              isDark={reader.dark}
              onPick={(_, squares) => setSelected(squares)}
            />
            <GridFields design={design} styles={styles} modes={modes} />
          </div>
        )}
      </div>
    </div>
  )
}

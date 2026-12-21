import React, { useState } from "react"
import { compressToEncodedURIComponent } from "lz-string"
import type { CrosswordJSON } from "xd-crossword-tools"
import { plainMeta } from "../utils/meta"

// The print page is a static app: the whole puzzle travels lz-string
// compressed in the URL fragment, so there is no server round-trip.
const PRINT_PAGE_BASE = "https://print.puzzmo.com"

export const PrintPanel = ({ xd, crosswordJSON }: { xd: string; crosswordJSON: CrosswordJSON }) => {
  const [content, setContent] = useState({ includeGrid: true, includeClues: true })
  const [grid, setGrid] = useState({ showClueNumbers: true, fillLetters: false, boldLetters: false, darkGridLines: false })

  const openPrintPage = () => {
    const options = {
      title: plainMeta(crosswordJSON, "title"),
      authorString: plainMeta(crosswordJSON, "author"),
      autoprint: true,
      ...content,
      grid,
    }
    window.open(`${PRINT_PAGE_BASE}/#${compressToEncodedURIComponent(JSON.stringify({ xd, options }))}`, "_blank")
  }

  return (
    <div className="print">
      <fieldset>
        <legend>On the page</legend>
        <Check label="Grid" checked={content.includeGrid} onChange={(includeGrid) => setContent({ ...content, includeGrid })} />
        <Check label="Clues" checked={content.includeClues} onChange={(includeClues) => setContent({ ...content, includeClues })} />
      </fieldset>
      <fieldset disabled={!content.includeGrid}>
        <legend>In the grid</legend>
        <Check label="Clue numbers" checked={grid.showClueNumbers} onChange={(showClueNumbers) => setGrid({ ...grid, showClueNumbers })} />
        <Check label="Answers" checked={grid.fillLetters} onChange={(fillLetters) => setGrid({ ...grid, fillLetters })} />
        <Check label="Bold letters" checked={grid.boldLetters} onChange={(boldLetters) => setGrid({ ...grid, boldLetters })} />
        <Check label="Dark grid lines" checked={grid.darkGridLines} onChange={(darkGridLines) => setGrid({ ...grid, darkGridLines })} />
      </fieldset>
      <button type="button" className="primary" onClick={openPrintPage}>
        Open the print page
      </button>
      <p className="muted">The print page is still a work in progress.</p>
    </div>
  )
}

const Check = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) => (
  <label className="check">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    {label}
  </label>
)

import React, { use, useState } from "react"
import { JSONToPuz } from "xd-crossword-tools"

import { FilePicker } from "./FileDrop"
import { MigrateNotice } from "./MigrateNotice"
import { RootContext } from "./RootContext"
import { XDEditor } from "./XDEditor"
import { countProblems, visibleProblems } from "../panels/ProblemsPanel"
import { download } from "../utils/download"
import { importPuzzleMe } from "../utils/importPuzzleMe"
import { plainMeta } from "../utils/meta"

export const EditorPane = ({ onShowProblems }: { onShowProblems: () => void }) => {
  const { xd, crosswordJSON, diagnostics, cursor, openFiles, setImportError } = use(RootContext)
  const [showURL, setShowURL] = useState(false)
  const problems = visibleProblems(diagnostics)

  const downloadPuz = () => {
    if (!crosswordJSON) return
    try {
      const filename = `${plainMeta(crosswordJSON, "title") || "crossword"}.puz`
      download(filename, JSONToPuz(crosswordJSON, { xd }), "application/octet-stream")
    } catch (e) {
      setImportError(`Couldn't make a .puz from this puzzle: ${e instanceof Error ? e.message : "Unknown error"}`)
    }
  }

  return (
    <section className="editor-pane" aria-label="Editor">
      <div className="toolbar">
        <FilePicker label="Open file" onFiles={openFiles} />
        <button type="button" aria-expanded={showURL} onClick={() => setShowURL(!showURL)}>
          Import URL
        </button>
        <button type="button" className="toolbar-end" disabled={!crosswordJSON} onClick={downloadPuz}>
          Download .puz
        </button>
      </div>

      {showURL && <ImportURL onDone={() => setShowURL(false)} />}
      <MigrateNotice />

      <XDEditor />

      <div className="status-bar">
        <button type="button" onClick={onShowProblems}>
          {problems.length ? countProblems(problems) : "No problems"}
        </button>
        <span>
          Line {cursor.line + 1}, column {cursor.character + 1}
        </span>
      </div>
    </section>
  )
}

const ImportURL = ({ onDone }: { onDone: () => void }) => {
  const { setXD, setImportError } = use(RootContext)
  const [url, setURL] = useState("")
  const [isImporting, setIsImporting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!url.trim()) return

    setIsImporting(true)
    try {
      const { xd } = await importPuzzleMe(url.trim())
      setXD(xd)
      setImportError(null)
      onDone()
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Import failed")
      setIsImporting(false)
    }
  }

  return (
    <form className="import-url" onSubmit={handleSubmit} onKeyDown={(e) => e.key === "Escape" && onDone()}>
      <label htmlFor="import-url">A PuzzleMe link, or a page with a PuzzleMe puzzle in it</label>
      <div>
        <input
          id="import-url"
          type="url"
          placeholder="https://"
          value={url}
          onChange={(e) => setURL(e.target.value)}
          disabled={isImporting}
          autoFocus
        />
        <button type="submit" className="primary" disabled={isImporting || !url.trim()}>
          {isImporting ? "Importing" : "Import"}
        </button>
      </div>
    </form>
  )
}

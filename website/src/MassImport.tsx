import React, { useCallback, useState } from "react"
import JSZip from "jszip"
import { fileToXD, type CrosswordFileFormat } from "xd-crossword-tools"

import { FILE_TYPES, FileDrop, FilePicker } from "./components/FileDrop"
import { Header } from "./components/Header"
import { download } from "./utils/download"
import { importPuzzleMe } from "./utils/importPuzzleMe"
import { couldBePuzzleMeUrl } from "./utils/resolvePuzzleMeUrl"

type Conversion = { filename: string; from: string } & ({ xd: string } | { error: string })

// Human-readable labels for the format fileToXD detected.
const formatLabels: Record<CrosswordFileFormat, string> = {
  xd: "xd",
  jpz: "jpz",
  puz: "puz",
  amuse: "Amuse JSON",
  "uclick-xml": "UClick XML",
  "crossword-compiler-xml": "Crossword Compiler XML",
  "across-lite": "Across Text",
  "puzzleme-html": "PuzzleMe HTML",
  ipuz: "ipuz",
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Unknown error")
const toXDFilename = (filename: string) => filename.replace(/\.[^/.]+$/, "") + ".xd"
const plural = (count: number, name: string) => `${count} ${name}${count === 1 ? "" : "s"}`

const convertFile = async (file: File): Promise<Conversion> => {
  try {
    const { xd, format } = await fileToXD(file.name, file)
    return { filename: file.name, from: formatLabels[format], xd }
  } catch (error) {
    return { filename: file.name, from: "", error: messageOf(error) }
  }
}

const convertURL = async (url: string): Promise<Conversion> => {
  try {
    const { xd, id, title } = await importPuzzleMe(url)
    return { filename: `${id}.xd`, from: `PuzzleMe, ${title}`, xd }
  } catch (error) {
    return { filename: url, from: "", error: messageOf(error) }
  }
}

function MassImport() {
  const [results, setResults] = useState<Conversion[]>([])
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [urls, setURLs] = useState("")

  const convertAll = useCallback(async <T,>(items: T[], convert: (item: T) => Promise<Conversion>, batchSize: number, delay: number) => {
    setProgress({ done: 0, total: items.length })
    for (let i = 0; i < items.length; i += batchSize) {
      // A pause between batches keeps the page responsive, and is nicer to someone else's server
      if (i > 0) await new Promise((resolve) => setTimeout(resolve, delay))
      const converted = await Promise.all(items.slice(i, i + batchSize).map(convert))
      setResults((previous) => [...previous, ...converted])
      setProgress({ done: i + converted.length, total: items.length })
    }
    setProgress(null)
  }, [])

  const convertFiles = useCallback((files: File[]) => convertAll(files, convertFile, 5, 100), [convertAll])

  const validURLs = urls
    .split("\n")
    .map((url) => url.trim())
    .filter((url) => url && couldBePuzzleMeUrl(url))

  const handleURLs = async (e: React.FormEvent) => {
    e.preventDefault()
    await convertAll(validURLs, convertURL, 1, 500)
    setURLs("")
  }

  const converted = results.filter((r) => "xd" in r)
  const failed = results.length - converted.length

  const downloadAll = async () => {
    const zip = new JSZip()
    for (const result of converted) zip.file(toXDFilename(result.filename), result.xd)
    download(`converted-puzzles-${new Date().toISOString().split("T")[0]}.zip`, await zip.generateAsync({ type: "blob" }), "application/zip")
  }

  return (
    <>
      <Header page="mass-import" />
      <main className="mass-import">
        <div className="mass-import-sources">
          <h1>Mass import</h1>
          <p>Converts a lot of crosswords to xd in one go.</p>

          <h2>Files</h2>
          <p>Drop them anywhere on this page, or choose them. It reads {FILE_TYPES.slice(0, -1).join(", ")} and .puz.txt.</p>
          <FilePicker label="Choose files" className="primary" multiple onFiles={convertFiles} />

          <form onSubmit={handleURLs}>
            <h2>
              <label htmlFor="puzzleme-urls">PuzzleMe links</label>
            </h2>
            <p>One on each line. A page with a PuzzleMe puzzle in it works too.</p>
            <textarea
              id="puzzleme-urls"
              rows={8}
              placeholder="https://puzzleme.amuselabs.com/pmm/crossword?id=..."
              value={urls}
              onChange={(e) => setURLs(e.target.value)}
              disabled={!!progress}
            />
            <button type="submit" className="primary" disabled={!!progress || !validURLs.length}>
              {validURLs.length ? `Import ${plural(validURLs.length, "link")}` : "Import"}
            </button>
          </form>
        </div>

        <div className="mass-import-results">
          <div className="results-header">
            <p aria-live="polite">
              {progress
                ? `Converting ${progress.done} of ${progress.total}`
                : results.length
                  ? `${plural(converted.length, "puzzle")} converted${failed ? `, ${failed} failed` : ""}`
                  : "Converted puzzles will be listed here."}
            </p>
            {results.length > 0 && (
              <div className="button-row">
                <button type="button" onClick={downloadAll} disabled={!converted.length}>
                  Download all
                </button>
                <button type="button" onClick={() => setResults([])} disabled={!!progress}>
                  Clear
                </button>
              </div>
            )}
          </div>

          <ul className="results">
            {results.map((result, index) => (
              <li key={index}>
                <div>
                  <strong>{result.filename}</strong>
                  {result.from && <span className="muted">{result.from}</span>}
                </div>
                {"xd" in result ? (
                  <>
                    <button type="button" onClick={() => download(toXDFilename(result.filename), result.xd, "text/plain;charset=utf-8")}>
                      Download
                    </button>
                    <details>
                      <summary>Show the xd</summary>
                      <pre>{result.xd}</pre>
                    </details>
                  </>
                ) : (
                  <p className="error-text">{result.error}</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      </main>
      <FileDrop onFiles={convertFiles} />
    </>
  )
}

export default MassImport

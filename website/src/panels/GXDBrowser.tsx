import React, { useState, useEffect } from "react"
import { convertImplicitOrderedXDToExplicitHeaders, shouldConvertToExplicitHeaders } from "xd-crossword-tools"

const CDN_BASE = "https://puzmo.blob.core.windows.net/xdg-mirror"

type DecodedIndex = Record<string, { name: string; years: Record<string, string[]> }>

let cachedIndex: DecodedIndex | null = null
let cachedPub = ""
let cachedYear = ""

function decodeIndex(index: Record<string, [string, string, Record<string, string[]>]>): DecodedIndex {
  const tree: DecodedIndex = {}
  for (const [pub, [prefix, name, yearMap]] of Object.entries(index)) {
    const years: Record<string, string[]> = {}
    for (const [year, entries] of Object.entries(yearMap)) {
      years[year] =
        year === "_"
          ? entries // flat pub, filenames are complete
          : entries.map((e) => `${prefix}${year}-${e}`) // restore stripped prefix+year
    }
    tree[pub] = { name, years }
  }
  return tree
}

interface GXDBrowserProps {
  onSelect: (xd: string) => void
}

/** The gxd archive, by publication and year */
export function GXDBrowser({ onSelect }: GXDBrowserProps) {
  const [index, setIndex] = useState<DecodedIndex | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedPub, setSelectedPub] = useState(cachedPub)
  const [selectedYear, setSelectedYear] = useState(cachedYear)
  const [loadingFile, setLoadingFile] = useState<string | null>(null)

  useEffect(() => {
    if (cachedIndex) {
      setIndex(cachedIndex)
      return
    }
    setLoading(true)
    fetch(`${CDN_BASE}/index.json`)
      .then((r) => r.json())
      .then((raw) => {
        const decoded = decodeIndex(raw)
        cachedIndex = decoded
        setIndex(decoded)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!index || selectedPub) return
    const firstPub = Object.keys(index)[0]
    if (firstPub) {
      cachedPub = firstPub
      setSelectedPub(firstPub)
      const firstYear = Object.keys(index[firstPub].years)[0]
      if (firstYear) { cachedYear = firstYear; setSelectedYear(firstYear) }
    }
  }, [index])

  const handlePubChange = (pub: string) => {
    cachedPub = pub
    setSelectedPub(pub)
    if (index) {
      const firstYear = Object.keys(index[pub].years)[0]
      cachedYear = firstYear || ""
      setSelectedYear(cachedYear)
    }
  }

  const handleFileClick = async (pubKey: string, year: string, filename: string) => {
    setLoadingFile(filename)
    setError(null)
    try {
      const path = year === "_" ? `${pubKey}/${filename}.xd` : `${pubKey}/${year}/${filename}.xd`
      const response = await fetch(`${CDN_BASE}/${path}`)
      if (!response.ok) throw new Error(`Failed to fetch: ${response.status}`)
      let text = await response.text()
      if (shouldConvertToExplicitHeaders(text)) text = convertImplicitOrderedXDToExplicitHeaders(text)
      onSelect(text)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load puzzle")
    } finally {
      setLoadingFile(null)
    }
  }

  if (loading) return <p className="muted">Loading the archive</p>
  if (!index) return error ? <p className="error-text">The archive didn't load: {error}</p> : null

  const years = selectedPub ? Object.keys(index[selectedPub].years).sort().reverse() : []
  const files = (selectedPub && selectedYear && index[selectedPub].years[selectedYear]) || []
  const months = groupByMonth(files)
  const undated = files.filter((f) => !dateIn(f))

  const FileButton = ({ filename, label }: { filename: string; label: string }) => (
    <button
      type="button"
      title={filename}
      aria-busy={loadingFile === filename}
      disabled={loadingFile !== null}
      onClick={() => handleFileClick(selectedPub, selectedYear, filename)}
    >
      {label}
    </button>
  )

  return (
    <div className="gxd">
      <div className="gxd-pickers">
        <select aria-label="Publication" value={selectedPub} onChange={(e) => handlePubChange(e.target.value)}>
          {Object.entries(index).map(([key, { name }]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label="Year"
          value={selectedYear}
          onChange={(e) => {
            cachedYear = e.target.value
            setSelectedYear(e.target.value)
          }}
        >
          {years.map((year) => (
            <option key={year} value={year}>
              {year === "_" ? "Undated" : year}
            </option>
          ))}
        </select>
        <span className="muted">
          {files.length} puzzle{files.length === 1 ? "" : "s"}
        </span>
      </div>
      {error && <p className="error-text">{error}</p>}

      {months.map(([month, days]) => (
        <div key={month} className="gxd-month">
          <h3>{monthName(month)}</h3>
          <div>
            {days.map((filename) => (
              <FileButton key={filename} filename={filename} label={String(Number(dateIn(filename)![3]))} />
            ))}
          </div>
        </div>
      ))}
      {undated.length > 0 && (
        <div className="gxd-undated">
          {undated.map((filename) => (
            <FileButton key={filename} filename={filename} label={filename} />
          ))}
        </div>
      )}
    </div>
  )
}

const dateIn = (filename: string) => filename.match(/(\d{4})-(\d{2})-(\d{2})/)

/** The dated puzzles by month, `[["2024-01", ["nyt2024-01-01", ...]], ...]` */
const groupByMonth = (files: string[]) => {
  const months: Record<string, string[]> = {}
  for (const file of files) {
    const date = dateIn(file)
    if (date) (months[`${date[1]}-${date[2]}`] ??= []).push(file)
  }
  return Object.entries(months).sort(([a], [b]) => a.localeCompare(b))
}

const monthName = (month: string) => new Date(`${month}-01`).toLocaleDateString(undefined, { month: "long", timeZone: "UTC" })

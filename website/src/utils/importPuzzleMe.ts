import { amuseToXD, decodePuzzleMeHTML } from "xd-crossword-tools"
import { resolvePuzzleMeUrl } from "./resolvePuzzleMeUrl"

/** Downloads a puzzle from a PuzzleMe URL, or from a page with a PuzzleMe embed in it, as xd */
export const importPuzzleMe = async (url: string) => {
  const { puzzleMeUrl } = await resolvePuzzleMeUrl(url)

  const response = await fetch(`https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(puzzleMeUrl)}`)
  if (!response.ok) {
    const body = (await response.text().catch(() => "")).trim()
    const detail = body ? `: ${body.slice(0, 300)}` : ""
    throw new Error(`Failed to fetch (${response.status} ${response.statusText})${detail}`)
  }

  const amuse = decodePuzzleMeHTML(await response.text())
  const { id, title } = amuse.data.attributes.amuse_data
  return { xd: amuseToXD(amuse), id: id || "puzzle", title: title || id || "puzzle" }
}

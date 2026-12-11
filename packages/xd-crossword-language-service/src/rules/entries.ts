import { isBarredGrid } from "xd-crossword-tools-parser"
import { cellRange, entriesThrough, entryFor, entryPattern, textOf, toRange } from "../document"
import { clueMentions, refsMentions } from "../mentions"
import { entryStart, metadataFor, type LintRule, type ReadDocument, type RuleDiagnostic } from "./rule"

/** The entries which have no clue: an across or down one, or a uniclue for the square they start at */
export function entriesWithoutClues(doc: ReadDocument) {
  const uniclues = new Set(doc.info.clues.filter((c) => c.type === "clue" && !c.direction && c.number !== undefined).map((c) => c.number))
  return doc.entries.filter((entry) => !entry.clueLines.length && !uniclues.has(entry.number))
}

export const entryWithoutClue: LintRule = {
  id: "entry-without-clue",
  description: "An entry in the grid which has no clue",
  severity: "warning",
  check: (doc) =>
    entriesWithoutClues(doc).map((entry) => ({ range: toRange(entryStart(doc, entry)), message: `${entry.reference} (${entryPattern(entry.tiles)}) has no clue` })),
}

/** A square which is only in one entry. Barred grids often have them on purpose, so they're skipped */
export const uncheckedSquare: LintRule = {
  id: "unchecked-square",
  description: "A square which is only in an across entry or a down entry, not both",
  severity: "hint",
  check(doc) {
    if (isBarredGrid(doc.json)) return []
    const diagnostics: RuleDiagnostic[] = []
    doc.json.tiles.forEach((row, y) =>
      row.forEach((tile, x) => {
        if (tile.type === "blank") return
        const { across, down } = entriesThrough(doc, { x, y })
        if (across && down) return
        const range = cellRange(doc, "grid", { x, y })
        const only = across ?? down
        if (range) diagnostics.push({ range: toRange(range), message: only ? `This square is only in ${only.reference}, it's unchecked` : `This square isn't in any entry` })
      }),
    )
    return diagnostics
  },
}

/** '17-Across' in a clue, or `^Refs: A17`, needs there to be a 17-Across */
export const clueReference: LintRule = {
  id: "clue-reference",
  description: "A clue which mentions an entry, like '17-Across', which isn't in the grid",
  severity: "warning",
  check(doc) {
    const diagnostics: RuleDiagnostic[] = []
    for (const clue of doc.info.clues) {
      const mentions =
        clue.type === "clue"
          ? clueMentions(doc.lines[clue.line], clue.line, clue.body.start, clue.body.end)
          : clue.key === "refs"
            ? refsMentions(doc, clue.value)
            : []
      for (const mention of mentions) {
        if (entryFor(doc, mention.direction, mention.number)) continue
        diagnostics.push({ range: toRange(mention.range), message: `There's no ${mention.number}-${mention.direction === "across" ? "Across" : "Down"} in the grid` })
      }
    }
    return diagnostics
  },
}

/**
 * A clue which mentions another, in a puzzle which lists those with `^Refs:`. Puzzmo's split character files use
 * them, as does any file which has a `^Refs:` line
 */
export const missingRefs: LintRule = {
  id: "missing-refs",
  description: "A clue which mentions another clue but doesn't list it in `^Refs:`, in a puzzle which uses them",
  severity: "info",
  check(doc) {
    const usesRefs = doc.info.clues.some((c) => c.type === "metadata" && c.key === "refs") || !!doc.json.meta.splitcharacter
    if (!usesRefs) return []

    const diagnostics: RuleDiagnostic[] = []
    for (const entry of doc.entries) {
      for (const clue of entry.clueLines) {
        const refs = metadataFor(doc, clue).find((m) => m.key === "refs")
        const listed = refs ? refsMentions(doc, refs.value).map((m) => `${m.direction}${m.number}`) : []
        for (const mention of clueMentions(doc.lines[clue.line], clue.line, clue.body.start, clue.body.end)) {
          if (listed.includes(`${mention.direction}${mention.number}`) || !entryFor(doc, mention.direction, mention.number)) continue
          diagnostics.push({
            range: toRange(mention.range),
            message: `${entry.reference} mentions '${textOf(doc, mention.range)}', which ${refs ? "its '^Refs:' doesn't list" : "needs a '^Refs:' line"}`,
          })
        }
      }
    }
    return diagnostics
  },
}

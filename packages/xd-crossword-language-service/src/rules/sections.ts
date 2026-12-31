import { cellsWithChar, lineContentRange, sectionsOf, textOf, toRange, type CellGrid } from "../document"
import { allMediaRefs } from "../mentions"
import type { LintRule, ReadDocument, RuleDiagnostic } from "./rule"

/** Whether a rebus key is in a cell of the grid */
export const isKeyInGrid = (doc: ReadDocument, key: string) =>
  doc.json.tiles.some((row) => row.some((t) => (t.type === "rebus" || t.type === "schrodinger") && t.symbol === key))

export const unusedRebusKey: LintRule = {
  id: "unused-rebus-key",
  description: "A key in the Rebus field which isn't in the grid",
  severity: "warning",
  check(doc) {
    return doc.info.rebusKeys
      .filter(({ key }) => !isKeyInGrid(doc, key))
      .map(({ key, range }) => ({ range: toRange(range), message: `The rebus key '${key}' isn't in the grid`, tags: ["unnecessary"] }))
  },
}

export const unusedMedia: LintRule = {
  id: "unused-media",
  description: "An item in the Media section which nothing refers to",
  severity: "info",
  check(doc) {
    const used = new Set(allMediaRefs(doc).map((r) => r.key))
    return doc.info.media
      .filter(({ key }) => !used.has(key))
      .map(({ key, range }) => ({
        range: toRange(range),
        message: `Nothing uses '${textOf(doc, range)}', with 'ref: ${key}' or 'ref(${key})'`,
        tags: ["unnecessary"],
      }))
  },
}

/** A grid which is written a character per cell should be the same shape as the puzzle's */
function checkShape(doc: ReadDocument, grid: Extract<CellGrid, "start" | "design">, name: string): RuleDiagnostic[] {
  const rows = doc.info.cells[grid]
  if (!rows.length) return []

  const tiles = doc.json.tiles
  const size = (widths: number[]) => `${Math.max(0, ...widths)}×${widths.length}`
  const mismatch = rows.findIndex((row, y) => row.cells.length !== tiles[y]?.length)
  if (mismatch === -1 && rows.length === tiles.length) return []

  // The first row which is a different width, or the last row when there are too few or too many
  const line = mismatch !== -1 ? rows[mismatch].line : rows[rows.length - 1].line
  const message = `The ${name} grid is ${size(rows.map((r) => r.cells.length))}, but the puzzle's Grid is ${size(tiles.map((r) => r.length))}`
  return [{ range: toRange(lineContentRange(doc, line)), message }]
}

export const designGridShape: LintRule = {
  id: "design-grid-shape",
  description: "A Design section whose grid isn't the same shape as the puzzle's",
  severity: "warning",
  check: (doc) => checkShape(doc, "design", "Design"),
}

export const startGridShape: LintRule = {
  id: "start-grid-shape",
  description: "A Start section which isn't the same shape as the puzzle's grid",
  severity: "warning",
  check: (doc) => checkShape(doc, "start", "Start"),
}

/** '.', '#' and spaces are unstyled cells in a design grid */
const isUnstyled = (char: string) => char === "." || char === "#" || char === " "

export const undefinedDesignStyle: LintRule = {
  id: "undefined-design-style",
  description: "A character in the Design section's grid which has no style rule",
  severity: "warning",
  check(doc) {
    // A cell can be styled only by a variant, like one which is circled once the puzzle is solved
    const design = doc.json.design
    const styles = { ...design?.styles, ...Object.assign({}, ...(design?.variants ?? []).map((v) => v.styles)) }
    const seen = new Set<string>()
    const diagnostics: RuleDiagnostic[] = []
    for (const row of doc.info.cells.design) {
      for (const cell of row.cells) {
        const char = textOf(doc, cell)
        if (isUnstyled(char) || char in styles || seen.has(char)) continue
        seen.add(char)
        const count = cellsWithChar(doc, "design", char).length
        diagnostics.push({
          range: toRange(cell),
          message: `'${char}' has no style rule${count > 1 ? ` (it's in ${count} cells)` : ""}, so its cells aren't styled`,
        })
      }
    }
    return diagnostics
  },
}

export const unusedDesignStyle: LintRule = {
  id: "unused-design-style",
  description: "A style rule whose character isn't in the Design section's grid",
  severity: "info",
  check(doc) {
    if (!sectionsOf(doc, "design").length) return []
    const used = new Set(doc.info.cells.design.flatMap((row) => row.cells.map((c) => textOf(doc, c))))
    return doc.info.designRules.flatMap((rule) =>
      rule.selectors
        // Grid marks no cells, and the parser points out a selector xd doesn't define
        .filter((s) => [...s.char].length === 1 && !used.has(s.char))
        .map((s) => ({
          range: toRange(s.range),
          message: `'${s.char}' isn't in the Design section's grid, so this style isn't used`,
          tags: ["unnecessary" as const],
        })),
    )
  },
}

const RECOMMENDED_FIELDS = ["Title", "Author"]

export const missingMetadata: LintRule = {
  id: "missing-metadata",
  description: "A puzzle without a Title or an Author",
  severity: "info",
  check(doc) {
    const metadata = sectionsOf(doc, "metadata")[0]
    if (!metadata) return []
    const missing = RECOMMENDED_FIELDS.filter((field) => !doc.info.metadata.some((m) => m.key === field.toLowerCase()))
    if (!missing.length) return []
    return [{ range: toRange(lineContentRange(doc, metadata.headerLine)), message: `The metadata has no ${missing.join(" or ")}` }]
  },
}

export const metadataDate: LintRule = {
  id: "metadata-date",
  description: "A Date which isn't written YYYY-MM-DD",
  severity: "info",
  check(doc) {
    return (
      doc.info.metadata
        // 'Not set' is what xd-crossword-tools writes for a puzzle without a date
        .filter((m) => m.key === "date" && !/^(\d{4}-\d{2}-\d{2}|not set|)$/i.test(textOf(doc, m.value).trim()))
        .map((m) => ({ range: toRange(m.value), message: `Dates are written YYYY-MM-DD, like 1955-01-01` }))
    )
  },
}

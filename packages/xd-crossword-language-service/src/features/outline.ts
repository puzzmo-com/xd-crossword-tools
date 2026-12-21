import { entryForClueLine, entryPattern, lineContentRange, sectionsOf, textOf, toPosition, toRange, type Section, type XDDocument } from "../document"
import { entriesWithoutClues } from "../rules/entries"
import type { ReadDocument } from "../rules"
import type { CodeLens, DocumentSymbol, FoldingRange, InlayHint, Range } from "../types"

/** The last line of a section which isn't blank */
function lastLine(doc: XDDocument, section: Section) {
  for (let line = section.endLine; line > section.headerLine; line--) if (doc.lines[line].trim()) return line
  return section.headerLine
}

const wholeLine = (doc: XDDocument, line: number): Range => ({ start: toPosition(line, 0), end: toPosition(line, doc.lines[line].length) })

const truncate = (text: string, length = 60) => (text.length > length ? text.slice(0, length - 1) + "…" : text)

export function getDocumentSymbols(doc: XDDocument): DocumentSymbol[] {
  const info = doc.info
  if (!info) return []

  return doc.sections.map((section) => {
    const end = lastLine(doc, section)
    const inSection = (line: number) => section.headerLine < line && line <= end
    const symbol: DocumentSymbol = {
      name: section.title,
      kind: "section",
      range: { start: toPosition(section.headerLine, 0), end: toPosition(end, doc.lines[end].length) },
      selectionRange: wholeLine(doc, section.headerLine),
    }

    let children: DocumentSymbol[] = []
    if (section.type === "metadata") {
      children = info.metadata
        .filter((m) => inSection(m.range.line))
        .map((m) => ({ name: textOf(doc, m.range), detail: truncate(textOf(doc, m.value)), kind: "field", range: wholeLine(doc, m.range.line), selectionRange: toRange(m.range) }))
    } else if (section.type === "grid" && doc.json?.tiles.length) {
      symbol.detail = `${doc.json.tiles[0].length}×${doc.json.tiles.length}`
    } else if (section.type === "clues") {
      children = info.clues.flatMap((c) =>
        c.type === "clue" && inSection(c.line)
          ? [{ name: c.reference, detail: truncate(textOf(doc, c.body)), kind: "clue" as const, range: wholeLine(doc, c.line), selectionRange: toRange(c.referenceRange) }]
          : [],
      )
    } else if (section.type === "design") {
      children = info.designRules
        .filter((r) => r.selectors.length && inSection(r.selectors[0].range.line))
        .map((r) => ({
          name: r.selectors.map((s) => s.char).join(", "),
          detail: truncate(r.declarations.map((d) => `${d.property}: ${d.value}`).join("; ")),
          kind: "rule",
          range: wholeLine(doc, r.selectors[0].range.line),
          selectionRange: toRange(r.selectors[0].range),
        }))
    } else if (section.type === "media") {
      children = info.media
        .filter((m) => inSection(m.range.line))
        .map((m) => ({ name: textOf(doc, m.range), detail: truncate(textOf(doc, m.value), 40), kind: "key", range: wholeLine(doc, m.range.line), selectionRange: toRange(m.range) }))
    }

    if (children.length) symbol.children = children
    return symbol
  })
}

export function getFoldingRanges(doc: XDDocument): FoldingRange[] {
  return doc.sections.map((s) => ({ startLine: s.headerLine, endLine: lastLine(doc, s) })).filter((r) => r.endLine > r.startLine)
}

/** For a clue line which doesn't have an answer yet, what the grid has */
export function getInlayHints(doc: XDDocument, range?: Range): InlayHint[] {
  const hints: InlayHint[] = []
  for (const clue of doc.info?.clues ?? []) {
    if (clue.type !== "clue" || clue.answers.length) continue
    if (range && (clue.line < range.start.line || clue.line > range.end.line)) continue
    const entry = entryForClueLine(doc, clue)
    if (!entry) continue
    const end = lineContentRange(doc, clue.line).end
    hints.push({ position: toPosition(clue.line, end), label: ` ~ ${entryPattern(entry.tiles)}`, tooltip: `${entry.reference} in the grid` })
  }
  return hints
}

/** Whether the blocks of a grid look the same when it's turned upside down */
function isSymmetric(tiles: NonNullable<XDDocument["json"]>["tiles"]) {
  const height = tiles.length
  return tiles.every((row, y) => row.length === tiles[0].length && row.every((t, x) => (t.type === "blank") === (tiles[height - 1 - y][row.length - 1 - x]?.type === "blank")))
}

/** A summary above the Grid and Clues sections */
export function getCodeLenses(doc: XDDocument): CodeLens[] {
  const json = doc.json
  if (!json) return []
  const lenses: CodeLens[] = []

  const grid = sectionsOf(doc, "grid")[0]
  if (grid && json.tiles.length) {
    const blocks = json.tiles.flat().filter((t) => t.type === "blank").length
    const parts = [`${json.tiles[0].length}×${json.tiles.length}`, `${doc.entries.length} entries`, `${blocks} blocks`, isSymmetric(json.tiles) ? "symmetric" : "not symmetric"]
    lenses.push({ range: wholeLine(doc, grid.headerLine), title: parts.join(" · ") })
  }

  const clues = sectionsOf(doc, "clues")[0]
  if (clues) {
    const count = (direction: string) => doc.info!.clues.filter((c) => c.type === "clue" && c.direction === direction).length
    const missing = entriesWithoutClues(doc as ReadDocument).length
    const parts = [`${count("across")} across`, `${count("down")} down`, ...(missing ? [`${missing} ${missing === 1 ? "entry" : "entries"} without a clue`] : [])]
    lenses.push({ range: wholeLine(doc, clues.headerLine), title: parts.join(" · ") })
  }
  return lenses
}

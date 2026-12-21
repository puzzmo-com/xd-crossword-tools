import type { SourceRange } from "xd-crossword-tools-parser"
import {
  cellRange,
  cellsWithChar,
  entriesThrough,
  entryFor,
  entryForClueLine,
  textOf,
  toRange,
  type Entry,
  type XDDocument,
} from "../document"
import { replace } from "../edits"
import { allMediaRefs, clueMentions, refsMentions } from "../mentions"
import { targetAt, type Target } from "../targets"
import type { DocumentHighlight, Position, Range, RenameResult } from "../types"

const gridCells = (doc: XDDocument, entry: Entry) => entry.cells.map((cell) => cellRange(doc, "grid", cell)).filter((r): r is SourceRange => !!r)

/** Every mention of an entry in the clues: '17-Across' in a clue, and `A17` in a `^Refs:` line */
function mentionsOf(doc: XDDocument, entry: Entry): SourceRange[] {
  return (doc.info?.clues ?? []).flatMap((clue) => {
    const mentions =
      clue.type === "clue"
        ? clueMentions(doc.lines[clue.line], clue.line, clue.body.start, clue.body.end)
        : clue.key === "refs"
          ? refsMentions(doc, clue.value)
          : []
    return mentions.filter((m) => m.direction === entry.direction && m.number === entry.number).map((m) => m.range)
  })
}

/** The entry a target is about, for a clue, a mention or a cell */
function entryOf(doc: XDDocument, target: Target): Entry | undefined {
  if (target.kind === "clue" || target.kind === "clue-metadata") return entryForClueLine(doc, target.clue)
  if (target.kind === "mention") return entryFor(doc, target.mention.direction, target.mention.number)
  return undefined
}

/** The rebus key a target is about: a key in the Rebus field, or a cell of the Grid or Start which holds one */
function rebusKeyOf(doc: XDDocument, target: Target): string | undefined {
  if (target.kind === "rebus-key") return target.key
  if (target.kind === "cell" && (target.cell.grid === "grid" || target.cell.grid === "start")) {
    return doc.info?.rebusKeys.some((k) => k.key === target.cell.char) ? target.cell.char : undefined
  }
  return undefined
}

const mediaKeyOf = (target: Target) => (target.kind === "media-key" ? target.key : target.kind === "media-ref" ? target.ref.key : undefined)

const designCharOf = (target: Target) =>
  target.kind === "design-selector" ? target.char : target.kind === "cell" && target.cell.grid === "design" && !".# ".includes(target.cell.char) ? target.cell.char : undefined

/** Where a rebus key is declared, and every cell which holds it */
function rebusKeyPlaces(doc: XDDocument, key: string) {
  return {
    declarations: (doc.info?.rebusKeys ?? []).filter((k) => k.key === key).map((k) => k.range),
    uses: [...cellsWithChar(doc, "grid", key), ...cellsWithChar(doc, "start", key)],
  }
}

function mediaKeyPlaces(doc: XDDocument, key: string) {
  return {
    declarations: (doc.info?.media ?? []).filter((m) => m.key === key).map((m) => m.range),
    uses: allMediaRefs(doc)
      .filter((r) => r.key === key)
      .map((r) => r.range),
  }
}

function designCharPlaces(doc: XDDocument, char: string) {
  return {
    declarations: (doc.info?.designRules ?? []).flatMap((r) => r.selectors.filter((s) => s.char === char).map((s) => s.range)),
    uses: cellsWithChar(doc, "design", char),
  }
}

export function getDocumentHighlights(doc: XDDocument, pos: Position): DocumentHighlight[] {
  const target = targetAt(doc, pos)
  if (!target) return []
  const highlight = (ranges: SourceRange[], kind: DocumentHighlight["kind"]) => ranges.map((r) => ({ range: toRange(r), kind }))
  const places = (found: { declarations: SourceRange[]; uses: SourceRange[] }) => [...highlight(found.declarations, "write"), ...highlight(found.uses, "read")]

  // The cell under the cursor, its entries in the grid, and their clues
  if (target.kind === "cell" && target.cell.grid === "grid") {
    const { across, down } = entriesThrough(doc, target.cell)
    const entries = [across, down].filter((e): e is Entry => !!e)
    const cells = entries.flatMap((e) => gridCells(doc, e)).filter((r) => r.start !== target.range.start || r.line !== target.range.line)
    return [...highlight([target.range], "write"), ...highlight(cells, "read"), ...highlight(entries.flatMap((e) => e.clueLines.map((c) => c.referenceRange)), "text")]
  }
  if (target.kind === "cell" && target.cell.grid !== "design") {
    const under = cellRange(doc, "grid", target.cell)
    return [...highlight([target.range], "write"), ...highlight(under ? [under] : [], "read")]
  }

  const entry = entryOf(doc, target)
  if (entry) {
    return [
      ...highlight(entry.clueLines.map((c) => c.referenceRange), "write"),
      ...highlight(gridCells(doc, entry), "read"),
      ...highlight(mentionsOf(doc, entry), "text"),
    ]
  }

  const rebusKey = rebusKeyOf(doc, target)
  if (rebusKey) return places(rebusKeyPlaces(doc, rebusKey))
  const mediaKey = mediaKeyOf(target)
  if (mediaKey) return places(mediaKeyPlaces(doc, mediaKey))
  const designChar = designCharOf(target)
  if (designChar) return places(designCharPlaces(doc, designChar))
  return []
}

export function getDefinition(doc: XDDocument, pos: Position): Range[] {
  const target = targetAt(doc, pos)
  if (!target) return []

  // From a cell to its clues, and its rebus key's rule
  if (target.kind === "cell" && target.cell.grid === "grid") {
    const { across, down } = entriesThrough(doc, target.cell)
    const clues = [across, down].flatMap((e) => e?.clueLines.map((c) => c.referenceRange) ?? [])
    const rebus = rebusKeyOf(doc, target)
    return [...clues, ...(rebus ? rebusKeyPlaces(doc, rebus).declarations : [])].map(toRange)
  }

  // From a clue to its entry in the grid, and from a mention to the clue it mentions
  if (target.kind === "mention") {
    const entry = entryFor(doc, target.mention.direction, target.mention.number)
    if (!entry) return []
    return (entry.clueLines.length ? entry.clueLines.map((c) => c.referenceRange) : gridCells(doc, entry).slice(0, 1)).map(toRange)
  }
  const entry = entryOf(doc, target)
  if (entry) return gridCells(doc, entry).slice(0, 1).map(toRange)

  const rebusKey = rebusKeyOf(doc, target)
  if (rebusKey) return (target.kind === "rebus-key" ? rebusKeyPlaces(doc, rebusKey).uses : rebusKeyPlaces(doc, rebusKey).declarations).map(toRange)
  const mediaKey = mediaKeyOf(target)
  if (mediaKey && target.kind === "media-ref") return mediaKeyPlaces(doc, mediaKey).declarations.map(toRange)
  const designChar = designCharOf(target)
  if (designChar && target.kind === "cell") return designCharPlaces(doc, designChar).declarations.map(toRange)
  return []
}

export function getReferences(doc: XDDocument, pos: Position, includeDeclaration = true): Range[] {
  const target = targetAt(doc, pos)
  if (!target) return []
  const found = (places: { declarations: SourceRange[]; uses: SourceRange[] }) => [...(includeDeclaration ? places.declarations : []), ...places.uses].map(toRange)

  const entry = entryOf(doc, target)
  if (entry) return [...(includeDeclaration ? entry.clueLines.map((c) => c.referenceRange) : []), ...mentionsOf(doc, entry)].map(toRange)

  const rebusKey = rebusKeyOf(doc, target)
  if (rebusKey) return found(rebusKeyPlaces(doc, rebusKey))
  const mediaKey = mediaKeyOf(target)
  if (mediaKey) return found(mediaKeyPlaces(doc, mediaKey))
  const designChar = designCharOf(target)
  if (designChar) return found(designCharPlaces(doc, designChar))
  return []
}

// Renaming

/** Characters which can't be a rebus key: letters, the grid's markers, and the Rebus field's syntax */
const notRebusKey = (char: string) => /^[A-Z]$/.test(char) || "#._?|,()\\= \t".includes(char)

type Renameable = { kind: "rebus key" | "media key" | "design style"; name: string; places: { declarations: SourceRange[]; uses: SourceRange[] } }

function renameable(doc: XDDocument, target: Target): Renameable | undefined {
  const rebusKey = rebusKeyOf(doc, target)
  if (rebusKey) return { kind: "rebus key", name: rebusKey, places: rebusKeyPlaces(doc, rebusKey) }
  const mediaKey = mediaKeyOf(target)
  if (mediaKey) return { kind: "media key", name: textOf(doc, target.range), places: mediaKeyPlaces(doc, mediaKey) }
  const designChar = designCharOf(target)
  if (designChar) return { kind: "design style", name: designChar, places: designCharPlaces(doc, designChar) }
  return undefined
}

export function prepareRename(doc: XDDocument, pos: Position): { range: Range; placeholder: string } | { error: string } {
  const target = targetAt(doc, pos)
  const found = target && renameable(doc, target)
  if (!target || !found) return { error: "Only rebus keys, Media section keys and design styles can be renamed" }
  return { range: toRange(target.range), placeholder: found.name }
}

export function getRenameEdits(doc: XDDocument, pos: Position, newName: string): RenameResult {
  const target = targetAt(doc, pos)
  const found = target && renameable(doc, target)
  if (!target || !found) return { error: "Only rebus keys, Media section keys and design styles can be renamed" }

  if (found.kind === "rebus key" || found.kind === "design style") {
    if ([...newName].length !== 1) return { error: `A ${found.kind} is a single character` }
    if (found.kind === "rebus key" && notRebusKey(newName)) return { error: `'${newName}' can't be a rebus key: A-Z are letters, and '#', '.', '_' and '?' have meanings in the grid` }
    if (found.kind === "design style" && ".# ".includes(newName)) return { error: `'${newName}' is an unstyled cell in a design` }
    const taken =
      found.kind === "rebus key"
        ? doc.info?.rebusKeys.some((k) => k.key === newName) || cellsWithChar(doc, "grid", newName).length > 0
        : doc.info?.designRules.some((r) => r.selectors.some((s) => s.char === newName)) || cellsWithChar(doc, "design", newName).length > 0
    if (taken && newName !== found.name) return { error: `'${newName}' is already used` }
  } else {
    if (!/^[\p{L}\p{N}_-]+$/u.test(newName)) return { error: "A Media section key is made of letters, digits, '-' and '_'" }
    if (newName.toLowerCase() !== found.name.toLowerCase() && doc.info?.media.some((m) => m.key === newName.toLowerCase())) return { error: `'${newName}' is already in the Media section` }
  }

  return { edits: [...found.places.declarations, ...found.places.uses].map((range) => replace(range, newName)) }
}

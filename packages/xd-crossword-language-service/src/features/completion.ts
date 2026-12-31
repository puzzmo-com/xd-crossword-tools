import { entryFor, entryPattern, fillCount, sectionAt, spellEntry, toPosition, type Section, type XDDocument } from "../document"
import { refsMentions } from "../mentions"
import { entriesWithoutClues } from "../rules/entries"
import type { ReadDocument } from "../rules"
import { CLUE_METADATA_KEYS, DESIGN_PROPERTIES, METADATA_FIELDS, SECTIONS } from "../spec"
import type { CompletionItem, Position, Range } from "../types"

/** Characters which an editor should ask for completions after */
export const completionTriggerCharacters = ["#", " ", "~", "^", ":", "(", "."]

const sortKey = (entry: { direction: string; number: number }) =>
  `${entry.direction === "across" ? 0 : 1}${String(entry.number).padStart(5, "0")}`

export function getCompletions(doc: XDDocument, pos: Position): CompletionItem[] {
  const text = doc.lines[pos.line] ?? ""
  const before = text.slice(0, pos.character)
  const from = (start: number): Range => ({ start: toPosition(pos.line, start), end: pos })

  // A section heading
  if (/^#{1,2}( [^#]*)?$/.test(before) && !text.slice(pos.character).trim()) {
    const present = new Set(doc.sections.map((s) => s.title.toLowerCase()))
    return SECTIONS.filter((s) => !present.has(s.name.toLowerCase())).map((s, i) => ({
      label: `## ${s.name}`,
      kind: "section",
      documentation: s.doc,
      insertText: `## ${s.name}`,
      range: { start: toPosition(pos.line, 0), end: toPosition(pos.line, text.length) },
      sortText: String(i).padStart(2, "0"),
    }))
  }

  // A Media section key in an xdown image or clip
  const mediaRef = before.match(/[|;]\s*ref\s*:\s*([\p{L}\p{N}_-]*)$/u) ?? before.match(/\bref\(\s*([\p{L}\p{N}_-]*)$/u)
  if (mediaRef) return mediaKeys(doc, from(pos.character - mediaRef[1].length))

  const section = sectionAt(doc, pos.line)
  if (!section || !doc.json) return []
  switch (section.type) {
    case "metadata":
      return metadataCompletions(doc, pos, before, from)
    case "clues":
      return clueCompletions(doc as ReadDocument, pos, text, before, from)
    case "design":
      return designCompletions(doc, section, pos, before, from)
  }
  return []
}

function mediaKeys(doc: XDDocument, range: Range): CompletionItem[] {
  return (doc.info?.media ?? []).map((m) => ({
    label: m.key,
    kind: "reference",
    detail: doc.json?.media?.[m.key]?.slice(0, 60),
    insertText: m.key,
    range,
  }))
}

function metadataCompletions(doc: XDDocument, pos: Position, before: string, from: (start: number) => Range): CompletionItem[] {
  const indent = before.length - before.trimStart().length
  if (!before.includes(":")) {
    const used = new Set(doc.info?.metadata.filter((m) => m.range.line !== pos.line).map((m) => m.key))
    return METADATA_FIELDS.filter((f) => !used.has(f.name.toLowerCase())).map((f, i) => ({
      label: f.name,
      kind: "field",
      documentation: f.doc,
      insertText: `${f.name}: `,
      range: from(indent),
      sortText: String(i).padStart(2, "0"),
    }))
  }

  // Today, for a Date with no value yet
  const date = before.match(/^\s*date\s*:\s*$/i)
  if (date) {
    const today = new Date().toISOString().slice(0, 10)
    return [{ label: today, kind: "value", detail: "Today", insertText: today, range: from(pos.character) }]
  }
  return []
}

function clueCompletions(doc: ReadDocument, pos: Position, text: string, before: string, from: (start: number) => Range): CompletionItem[] {
  // The start of a clue line: the entries which don't have a clue yet
  const start = before.match(/^\s*([AD]?\d*)$/i)
  if (start && !text.slice(pos.character).trim()) {
    return entriesWithoutClues(doc).map((entry) => ({
      label: entry.reference,
      kind: "clue",
      detail: entryPattern(entry.tiles),
      insertText: `${entry.reference}. `,
      range: from(before.length - start[1].length),
      sortText: sortKey(entry),
    }))
  }

  // A clue metadata key, after 'A1 ^'
  const metaKey = before.match(/^\s*\S+\s+\^([\w-]*)$/)
  if (metaKey) {
    return CLUE_METADATA_KEYS.map((k) => ({
      label: k.name,
      kind: "field",
      documentation: k.doc,
      insertText: `${k.name}: `,
      range: from(pos.character - metaKey[1].length),
    }))
  }

  // The clues a '^Refs:' line can list
  const refs = before.match(/^\s*\S+\s+\^refs\s*:(.*?)([AD]?\d*)$/i)
  if (refs) {
    const listed = new Set(refsMentions(doc, { line: pos.line, start: 0, end: text.length }).map((m) => `${m.direction}${m.number}`))
    return doc.entries
      .filter((e) => !listed.has(`${e.direction}${e.number}`))
      .map((e) => ({
        label: e.reference,
        kind: "reference",
        detail: entryPattern(e.tiles),
        insertText: e.reference,
        range: from(pos.character - refs[2].length),
        sortText: sortKey(e),
      }))
  }

  // An answer, after a ' ~ '
  const answer = before.match(/\s~\s*(\S*)$/)
  const reference = text.match(/^\s*([AD])(\d+)\s*\./i)
  if (answer && reference) {
    const entry = entryFor(doc, reference[1].toUpperCase() === "A" ? "across" : "down", Number(reference[2]))
    if (!entry) return []
    const fills = [...new Set(Array.from({ length: fillCount(entry.tiles) }, (_, i) => spellEntry(entry.tiles, i)))]
    return fills.map((fill, i) => ({
      label: fill,
      kind: "answer",
      detail: `${entry.reference} in the grid`,
      insertText: fill,
      range: from(pos.character - answer[1].length),
      sortText: String(i).padStart(2, "0"),
    }))
  }
  return []
}

function designCompletions(
  doc: XDDocument,
  section: Section,
  pos: Position,
  before: string,
  from: (start: number) => Range,
): CompletionItem[] {
  // Only inside a rule's '{ ... }', where a quoted value can have a '}', or its own quote mark after a '\'
  let inside = false
  let quote: string | undefined
  let escaped = false
  // What's before the '{', so that Grid's properties are only offered for Grid and a cell's for a cell
  let selectors = ""
  for (const char of [...doc.lines.slice(section.headerLine + 1, pos.line), before].join("\n")) {
    if (quote) {
      if (escaped) escaped = false
      else if (char === "\\") escaped = true
      else if (char === quote) quote = undefined
    } else if (!inside) {
      if (char === "{") inside = true
      else selectors += char
    } else if (char === "'" || char === '"') quote = char
    else if (char === "}") {
      inside = false
      selectors = ""
    }
  }
  if (!inside) return []
  const isGrid = selectors.split(",").some((s) => s.trim() === "Grid")
  const properties = DESIGN_PROPERTIES.filter((p) => !!p.grid === isGrid)

  const value = before.match(/(?:^|[{;])\s*([\w-]+)\s*:\s*([^;]*)$/)
  if (value) {
    const property = DESIGN_PROPERTIES.find((p) => p.name === value[1].toLowerCase())
    return (property?.values ?? []).map((v) => ({ label: v, kind: "value", insertText: v, range: from(pos.character - value[2].length) }))
  }

  const property = before.match(/(?:^|[{;])\s*([\w-]*)$/)
  if (!property) return []
  return properties.map((p) => ({
    label: p.name,
    kind: "property",
    documentation: p.doc,
    insertText: `${p.name}: `,
    range: from(pos.character - property[1].length),
  }))
}

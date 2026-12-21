import { migrateXDToV4 } from "xd-crossword-migrator"
import { addHeadersToImplicitSections } from "xd-crossword-tools-parser"
import { getDiagnostics } from "../diagnostics"
import {
  cellAt,
  cellRange,
  cellsWithChar,
  clueLineAt,
  entryForClueLine,
  isEntryFilled,
  rangesOverlap,
  spellEntry,
  textOf,
  type XDDocument,
} from "../document"
import { addClueLines, deleteLines, insertLines, lineAfterClue, replace, replaceDocument } from "../edits"
import { entriesWithoutClues } from "../rules/entries"
import { isKeyInGrid } from "../rules/sections"
import type { ReadDocument } from "../rules"
import type { CodeAction, Diagnostic, LanguageServiceOptions, Range, TextEdit } from "../types"

/** Fixes for the diagnostics in a range */
export function getCodeActions(doc: XDDocument, range: Range, options: LanguageServiceOptions = {}): CodeAction[] {
  const diagnostics = getDiagnostics(doc, options)
  const actions: CodeAction[] = []
  const seen = new Set<string>()
  const add = (action: CodeAction) => {
    const key = action.kind + action.title + JSON.stringify(action.edits)
    if (seen.has(key)) return
    seen.add(key)
    actions.push(action)
  }

  for (const diagnostic of diagnostics) {
    if (!rangesOverlap(diagnostic.range, range)) continue
    for (const action of fixesFor(doc, diagnostic)) add({ ...action, diagnostics: [diagnostic] })
  }

  // A pre-v4 file can be migrated from anywhere in it, not only from one of its deprecations
  if (diagnostics.some((d) => d.code === "deprecated-syntax")) {
    const migrated = migrateXDToV4(doc.text)
    if (migrated !== doc.text) add({ title: "Migrate this file to xd v4", kind: "source", edits: [replaceDocument(doc, migrated)] })
  }
  return actions
}

type Fix = Omit<CodeAction, "diagnostics">

function fixesFor(doc: XDDocument, diagnostic: Diagnostic): Fix[] {
  const quickfix = (title: string, edits: TextEdit[], isPreferred = false): Fix => ({ title, kind: "quickfix", edits, isPreferred })
  const line = diagnostic.range.start.line
  const at = { line, start: diagnostic.range.start.character, end: diagnostic.range.end.character }

  switch (diagnostic.code) {
    case "implicit-sections": {
      // It throws until there are enough sections to know which is which, as when a file is being typed
      try {
        return [quickfix("Add '## ' headings for each section", [replaceDocument(doc, addHeadersToImplicitSections(doc.text))], true)]
      } catch {
        return []
      }
    }

    case "deprecated-syntax": {
      const migrated = migrateXDToV4(doc.text)
      return migrated === doc.text ? [] : [quickfix("Migrate this file to xd v4", [replaceDocument(doc, migrated)], true)]
    }

    case "indented-header": {
      const indent = doc.lines[line].length - doc.lines[line].trimStart().length
      return [quickfix("Remove the indentation", [replace({ line, start: 0, end: indent }, "")], true)]
    }

    case "invalid-clue": {
      const reference = doc.lines[line].match(/^(\s*[AD]\d+)/i)
      if (!diagnostic.message.includes("needs a '.'") || !reference) return []
      return [quickfix(`Add a '.' after '${reference[1].trim()}'`, [replace({ line, start: reference[1].length, end: reference[1].length }, ".")], true)]
    }

    case "clue-not-in-grid":
    case "uniclue-not-in-grid": {
      const clue = clueLineAt(doc, line)
      const last = clue?.type === "clue" ? lineAfterClue(doc, clue) - 1 : line
      return [quickfix(last > line ? "Remove this clue and its metadata" : "Remove this clue", [deleteLines(doc, line, last)])]
    }

    case "orphan-clue-metadata":
      return [quickfix("Remove this line", [deleteLines(doc, line)])]

    case "undeclared-rebus-key":
      return undeclaredKeyFixes(doc, textOf(doc, at), quickfix)

    case "answer-mismatch": {
      const clue = clueLineAt(doc, line)
      const entry = clue && entryForClueLine(doc, clue)
      if (!entry) return []
      const fixes: Fix[] = []
      if (isEntryFilled(entry.tiles) && !entry.tiles.some((t) => t.type === "schrodinger")) {
        const fill = spellEntry(entry.tiles)
        fixes.push(quickfix(`Change the answer to '${fill}', as in the grid`, [replace(at, fill)], true))
      }

      // The grid can take the answer when it's a letter per cell
      const answer = [...textOf(doc, at)]
      if (answer.length === entry.tiles.length && answer.every((c) => /^[A-Z]$/.test(c)) && entry.tiles.every((t) => t.type === "letter")) {
        const edits = entry.cells.flatMap((cell, i) => {
          const range = cellRange(doc, "grid", cell)
          return range && textOf(doc, range) !== answer[i] ? [replace(range, answer[i])] : []
        })
        if (edits.length) fixes.push(quickfix(`Change ${entry.reference} in the grid to '${answer.join("")}'`, edits))
      }
      return fixes
    }

    case "entry-without-clue": {
      const cell = cellAt(doc, diagnostic.range.start)
      const missing = entriesWithoutClues(doc as ReadDocument)
      // Two entries can start at the cell, the message says which one this is
      const entry = cell && missing.find((e) => e.cells[0].x === cell.x && e.cells[0].y === cell.y && diagnostic.message.startsWith(e.reference + " "))
      if (!entry) return []
      const fixes = [quickfix(`Add a clue for ${entry.reference}`, addClueLines(doc, [entry]), true)]
      if (missing.length > 1) fixes.push(quickfix(`Add clues for all ${missing.length} entries without one`, addClueLines(doc, missing)))
      return fixes
    }

    case "missing-refs": {
      const clue = clueLineAt(doc, line)
      const mention = textOf(doc, at).match(/^(\d+)[- ]?(across|down)?/i)
      if (clue?.type !== "clue" || !mention) return []
      const direction = (mention[2] ?? diagnostic.message.match(/(across|down)/i)?.[1] ?? "").toLowerCase()
      const ref = `${direction === "down" ? "D" : "A"}${mention[1]}`
      const existing = doc.info?.clues.find((c) => c.type === "metadata" && c.key === "refs" && c.reference === clue.reference && c.line > clue.line && c.line < lineAfterClue(doc, clue))
      if (existing?.type === "metadata") {
        const end = { line: existing.line, start: existing.value.end, end: existing.value.end }
        return [quickfix(`Add ${ref} to the '^Refs:'`, [replace(end, (textOf(doc, existing.value) ? " " : "") + ref)], true)]
      }
      return [quickfix(`Add '${clue.reference} ^Refs: ${ref}'`, [insertLines(doc, lineAfterClue(doc, clue), [`${clue.reference} ^Refs: ${ref}`])], true)]
    }

    case "unused-rebus-key":
      return unusedRebusFixes(doc as ReadDocument, at, quickfix)

    case "unused-media":
      return [quickfix(`Remove '${textOf(doc, at)}' from the Media section`, [deleteLines(doc, line)])]
  }
  return []
}

function undeclaredKeyFixes(doc: XDDocument, char: string, quickfix: (title: string, edits: TextEdit[], isPreferred?: boolean) => Fix): Fix[] {
  if (!char.trim()) return []
  const cells = cellsWithChar(doc, "grid", char)

  // A lowercase letter is most likely meant to be a letter
  if (/^[a-z]$/.test(char)) {
    return [quickfix(`Change ${cells.length > 1 ? `every '${char}'` : `'${char}'`} in the grid to '${char.toUpperCase()}'`, cells.map((c) => replace(c, char.toUpperCase())), true)]
  }

  const rule = `${char}=${char}`
  const rebus = doc.info?.metadata.filter((m) => m.key === "rebus").pop()
  if (rebus) {
    const end = { line: rebus.value.line, start: rebus.value.end, end: rebus.value.end }
    return [quickfix(`Declare '${char}' in the Rebus field`, [replace(end, (textOf(doc, rebus.value) ? " " : "") + rule)], true)]
  }
  const lastField = doc.info?.metadata[doc.info.metadata.length - 1]
  const metadata = doc.sections.find((s) => s.type === "metadata")
  const before = lastField ? lastField.range.line + 1 : metadata ? metadata.headerLine + 1 : 0
  return [quickfix(`Add 'Rebus: ${rule}' to the metadata`, [insertLines(doc, before, [`Rebus: ${rule}`])], true)]
}

function unusedRebusFixes(doc: ReadDocument, at: { line: number; start: number; end: number }, quickfix: (title: string, edits: TextEdit[], isPreferred?: boolean) => Fix): Fix[] {
  const key = doc.info.rebusKeys.find((k) => k.range.line === at.line && k.range.start === at.start)
  if (!key) return []
  // A rule which links several keys can only go when none of them are in the grid
  const keysOfRule = doc.info.rebusKeys.filter((k) => k.rule.start === key.rule.start && k.rule.line === key.rule.line)
  if (keysOfRule.some((k) => isKeyInGrid(doc, k.key))) return []

  const field = doc.info.metadata.find((m) => m.value.line === at.line)
  const rules = field ? textOf(doc, field.value).trim().split(/[ \t]+/) : []
  if (field && rules.length === 1) return [quickfix(`Remove the Rebus field, its only rule is '${textOf(doc, key.rule)}'`, [deleteLines(doc, at.line)])]

  // Take the rule and the space after it, or before it when it's the last
  const content = doc.lines[at.line]
  let { start, end } = key.rule
  const after = content.slice(end).match(/^[ \t]+/)?.[0].length ?? 0
  if (after && end + after < (field?.value.end ?? content.length)) end += after
  else start -= content.slice(0, start).match(/[ \t]+$/)?.[0].length ?? 0
  return [quickfix(`Remove the rebus rule '${textOf(doc, key.rule)}'`, [replace({ line: at.line, start, end }, "")], true)]
}

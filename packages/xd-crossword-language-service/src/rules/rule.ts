import type { CrosswordJSON, EditorClueLineClue, EditorClueLineMetadata, EditorInfo, SourceRange } from "xd-crossword-tools-parser"
import { cellRange, textOf, type Entry, type XDDocument } from "../document"
import type { Diagnostic, Severity } from "../types"

/** A document which could be read, which is the only kind the lint rules see */
export type ReadDocument = XDDocument & { json: CrosswordJSON; info: EditorInfo }

export type RuleDiagnostic = Omit<Diagnostic, "severity" | "code">

export interface LintRule {
  /** The diagnostic's code, and its key in `LanguageServiceOptions.severities` */
  id: string
  /** What it checks */
  description: string
  /** Its severity when the options don't give one */
  severity: Severity
  check(doc: ReadDocument): RuleDiagnostic[]
}

/** The character which splits an answer into words, when the file uses one */
export const splitCharacter = (doc: ReadDocument) => doc.json.meta.splitcharacter || (doc.info.clues.some((c) => c.type === "clue" && c.annotation.length) ? "|" : undefined)

/** Where an entry starts in the Grid */
export const entryStart = (doc: XDDocument, entry: Entry): SourceRange => cellRange(doc, "grid", entry.cells[0])!

/** The clue metadata lines for a clue line: those after it with its reference, up to the next clue line with that reference */
export function metadataFor(doc: ReadDocument, clue: EditorClueLineClue): EditorClueLineMetadata[] {
  const next = doc.info.clues.find((c) => c.type === "clue" && c.reference === clue.reference && c.line > clue.line)
  return doc.info.clues.filter(
    (c): c is EditorClueLineMetadata => c.type === "metadata" && c.reference === clue.reference && c.line > clue.line && (!next || c.line < next.line),
  )
}

/** Each answer of a clue line as written, with where it is */
export const writtenAnswers = (doc: XDDocument, clue: EditorClueLineClue) => clue.answers.map((range) => ({ range, text: textOf(doc, range) }))

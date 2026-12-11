/**
 * The shapes the language service works in. Positions and ranges are the Language Server Protocol's: lines and
 * characters count from 0, and a character is a UTF-16 code unit. Kinds and severities are names rather than the
 * protocol's numbers, as Monaco and LSP number them differently: the adapters convert them.
 */

export interface Position {
  line: number
  character: number
}

export interface Range {
  start: Position
  end: Position
}

export type Severity = "error" | "warning" | "info" | "hint"

export interface Diagnostic {
  range: Range
  severity: Severity
  /** A `ReportCode` from the parser, or the id of a lint rule (see `lintRules`) */
  code: string
  message: string
  /** `unnecessary` is for something which could be removed, an editor fades it out */
  tags?: "unnecessary"[]
}

export interface TextEdit {
  range: Range
  newText: string
}

export interface CodeAction {
  title: string
  /** `quickfix` fixes a diagnostic, `source` changes the whole file */
  kind: "quickfix" | "source"
  edits: TextEdit[]
  /** The diagnostics it fixes */
  diagnostics?: Diagnostic[]
  /** The fix an editor should offer first */
  isPreferred?: boolean
}

export interface Hover {
  /** Markdown */
  contents: string
  range?: Range
}

export type CompletionKind = "section" | "field" | "value" | "clue" | "answer" | "property" | "reference" | "keyword"

export interface CompletionItem {
  label: string
  kind: CompletionKind
  /** Shown next to the label */
  detail?: string
  /** Markdown */
  documentation?: string
  /** The text which replaces `range` */
  insertText: string
  range: Range
  sortText?: string
  filterText?: string
}

export interface DocumentHighlight {
  range: Range
  /** `write` is the place under the cursor, or where something is declared */
  kind: "text" | "read" | "write"
}

export type SymbolKind = "section" | "field" | "clue" | "key" | "rule"

export interface DocumentSymbol {
  name: string
  detail?: string
  kind: SymbolKind
  /** All of it, from its first line to its last */
  range: Range
  /** The part to select when it's picked, like a clue's reference */
  selectionRange: Range
  children?: DocumentSymbol[]
}

export interface FoldingRange {
  startLine: number
  endLine: number
}

export interface InlayHint {
  position: Position
  label: string
  tooltip?: string
}

export interface CodeLens {
  range: Range
  title: string
}

export type RenameResult = { edits: TextEdit[] } | { error: string }

export interface LanguageServiceOptions {
  /**
   * The severity of a diagnostic by its code, or `off` to drop it. Codes are the parser's `ReportCode`s and the ids
   * of the lint rules
   */
  severities?: Record<string, Severity | "off">
}

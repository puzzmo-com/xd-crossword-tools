import { getDiagnostics } from "./diagnostics"
import { parseDocument, type XDDocument } from "./document"
import { getCodeActions } from "./features/codeActions"
import { completionTriggerCharacters, getCompletions } from "./features/completion"
import { getHover } from "./features/hover"
import { getDefinition, getDocumentHighlights, getReferences, getRenameEdits, prepareRename } from "./features/navigation"
import { getCodeLenses, getDocumentSymbols, getFoldingRanges, getInlayHints } from "./features/outline"
import type {
  CodeAction,
  CodeLens,
  CompletionItem,
  Diagnostic,
  DocumentHighlight,
  DocumentSymbol,
  FoldingRange,
  Hover,
  InlayHint,
  LanguageServiceOptions,
  Position,
  Range,
  RenameResult,
} from "./types"

/** Everything an editor asks about an xd file. Each takes the file's text, which it reads once for any number of calls */
export interface XDLanguageService {
  /** The file read for the language service, the last one is kept */
  getDocument(text: string): XDDocument
  getDiagnostics(text: string): Diagnostic[]
  getHover(text: string, position: Position): Hover | undefined
  getCompletions(text: string, position: Position): CompletionItem[]
  /** The characters which an editor should ask for completions after */
  completionTriggerCharacters: string[]
  /** What to highlight for the thing under the cursor: a grid cell lights up its entries and their clues, a clue its cells */
  getDocumentHighlights(text: string, position: Position): DocumentHighlight[]
  getDefinition(text: string, position: Position): Range[]
  getReferences(text: string, position: Position, includeDeclaration?: boolean): Range[]
  prepareRename(text: string, position: Position): { range: Range; placeholder: string } | { error: string }
  getRenameEdits(text: string, position: Position, newName: string): RenameResult
  /** Fixes for the diagnostics in a range */
  getCodeActions(text: string, range: Range): CodeAction[]
  getDocumentSymbols(text: string): DocumentSymbol[]
  getFoldingRanges(text: string): FoldingRange[]
  getInlayHints(text: string, range?: Range): InlayHint[]
  getCodeLenses(text: string): CodeLens[]
}

export function createLanguageService(options: LanguageServiceOptions = {}): XDLanguageService {
  let last: { text: string; doc: XDDocument; diagnostics?: Diagnostic[] } | undefined
  const read = (text: string) => {
    if (last?.text !== text) last = { text, doc: parseDocument(text) }
    return last
  }
  const doc = (text: string) => read(text).doc

  return {
    getDocument: doc,
    getDiagnostics(text) {
      const cached = read(text)
      cached.diagnostics ??= getDiagnostics(cached.doc, options)
      return cached.diagnostics
    },
    getHover: (text, position) => getHover(doc(text), position),
    getCompletions: (text, position) => getCompletions(doc(text), position),
    completionTriggerCharacters,
    getDocumentHighlights: (text, position) => getDocumentHighlights(doc(text), position),
    getDefinition: (text, position) => getDefinition(doc(text), position),
    getReferences: (text, position, includeDeclaration) => getReferences(doc(text), position, includeDeclaration),
    prepareRename: (text, position) => prepareRename(doc(text), position),
    getRenameEdits: (text, position, newName) => getRenameEdits(doc(text), position, newName),
    getCodeActions: (text, range) => getCodeActions(doc(text), range, options),
    getDocumentSymbols: (text) => getDocumentSymbols(doc(text)),
    getFoldingRanges: (text) => getFoldingRanges(doc(text)),
    getInlayHints: (text, range) => getInlayHints(doc(text), range),
    getCodeLenses: (text) => getCodeLenses(doc(text)),
  }
}

import * as lsp from "vscode-languageserver"
import type * as xd from "xd-crossword-language-service"

// The language service already works in the protocol's lines, characters and ranges, so only its kinds, severities
// and edits need converting

const severities: Record<xd.Severity, lsp.DiagnosticSeverity> = {
  error: lsp.DiagnosticSeverity.Error,
  warning: lsp.DiagnosticSeverity.Warning,
  info: lsp.DiagnosticSeverity.Information,
  hint: lsp.DiagnosticSeverity.Hint,
}

export function toDiagnostic(d: xd.Diagnostic): lsp.Diagnostic {
  const diagnostic: lsp.Diagnostic = { range: d.range, severity: severities[d.severity], code: d.code, source: "xd", message: d.message }
  if (d.tags?.includes("unnecessary")) diagnostic.tags = [lsp.DiagnosticTag.Unnecessary]
  return diagnostic
}

export const toMarkdown = (value: string): lsp.MarkupContent => ({ kind: lsp.MarkupKind.Markdown, value })

export function toHover(hover: xd.Hover): lsp.Hover {
  return hover.range ? { contents: toMarkdown(hover.contents), range: hover.range } : { contents: toMarkdown(hover.contents) }
}

const completionKinds: Record<xd.CompletionKind, lsp.CompletionItemKind> = {
  section: lsp.CompletionItemKind.Module,
  field: lsp.CompletionItemKind.Field,
  value: lsp.CompletionItemKind.Value,
  clue: lsp.CompletionItemKind.Reference,
  answer: lsp.CompletionItemKind.Text,
  property: lsp.CompletionItemKind.Property,
  reference: lsp.CompletionItemKind.Reference,
  keyword: lsp.CompletionItemKind.Keyword,
}

export function toCompletionItem(item: xd.CompletionItem): lsp.CompletionItem {
  const result: lsp.CompletionItem = {
    label: item.label,
    kind: completionKinds[item.kind],
    textEdit: { range: item.range, newText: item.insertText },
  }
  if (item.detail) result.detail = item.detail
  if (item.documentation) result.documentation = toMarkdown(item.documentation)
  if (item.sortText) result.sortText = item.sortText
  if (item.filterText) result.filterText = item.filterText
  return result
}

const highlightKinds: Record<xd.DocumentHighlight["kind"], lsp.DocumentHighlightKind> = {
  text: lsp.DocumentHighlightKind.Text,
  read: lsp.DocumentHighlightKind.Read,
  write: lsp.DocumentHighlightKind.Write,
}

export const toDocumentHighlight = (h: xd.DocumentHighlight): lsp.DocumentHighlight => ({ range: h.range, kind: highlightKinds[h.kind] })

export const toLocation = (uri: string, range: xd.Range): lsp.Location => ({ uri, range })

/** The service's edits are all to the file being edited */
export const toWorkspaceEdit = (uri: string, edits: xd.TextEdit[]): lsp.WorkspaceEdit => ({ changes: { [uri]: edits } })

export function toCodeAction(uri: string, action: xd.CodeAction): lsp.CodeAction {
  const result: lsp.CodeAction = {
    title: action.title,
    kind: action.kind === "quickfix" ? lsp.CodeActionKind.QuickFix : lsp.CodeActionKind.Source,
    edit: toWorkspaceEdit(uri, action.edits),
  }
  if (action.diagnostics) result.diagnostics = action.diagnostics.map(toDiagnostic)
  if (action.isPreferred) result.isPreferred = true
  return result
}

/** Whether a client which asked for `only` these kinds wants an action, kinds are hierarchical (`source` covers `source.fixAll`) */
export const wantsKind = (kind: string, only: string[] | undefined) => !only || only.some((k) => kind === k || kind.startsWith(`${k}.`))

const symbolKinds: Record<xd.SymbolKind, lsp.SymbolKind> = {
  section: lsp.SymbolKind.Module,
  field: lsp.SymbolKind.Property,
  clue: lsp.SymbolKind.String,
  key: lsp.SymbolKind.Key,
  rule: lsp.SymbolKind.Class,
}

export function toDocumentSymbol(symbol: xd.DocumentSymbol): lsp.DocumentSymbol {
  const result: lsp.DocumentSymbol = {
    name: symbol.name,
    kind: symbolKinds[symbol.kind],
    range: symbol.range,
    selectionRange: symbol.selectionRange,
  }
  if (symbol.detail) result.detail = symbol.detail
  if (symbol.children?.length) result.children = symbol.children.map(toDocumentSymbol)
  return result
}

export const toFoldingRange = (f: xd.FoldingRange): lsp.FoldingRange => ({ startLine: f.startLine, endLine: f.endLine })

export function toInlayHint(hint: xd.InlayHint): lsp.InlayHint {
  const result: lsp.InlayHint = { position: hint.position, label: hint.label }
  if (hint.tooltip) result.tooltip = hint.tooltip
  return result
}

/** The lenses are summaries to read, so their command does nothing: an editor shows a lens without a command id as text */
export const toCodeLens = (lens: xd.CodeLens): lsp.CodeLens => ({ range: lens.range, command: { title: lens.title, command: "" } })

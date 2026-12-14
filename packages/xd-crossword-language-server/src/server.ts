import * as lsp from "vscode-languageserver"
import { TextDocument } from "vscode-languageserver-textdocument"
import {
  completionTriggerCharacters,
  createLanguageService,
  type Severity,
  type XDLanguageService,
} from "xd-crossword-language-service"
import * as convert from "./convert"

/** What a client can set, in its `initializationOptions` or in the `xd` section of its settings */
export interface XDServerSettings {
  /** The severity of a diagnostic by its code, or `off` to drop it, see `lintRules` and the parser's `ReportCode`s */
  severities?: Record<string, Severity | "off">
}

const severityNames = new Set(["error", "warning", "info", "hint", "off"])

/** Keeps the settings it understands from whatever a client sent */
export function readSettings(value: unknown): XDServerSettings {
  const severities = (value as XDServerSettings | undefined)?.severities
  if (!severities || typeof severities !== "object") return {}
  const valid = Object.entries(severities).filter(([, severity]) => severityNames.has(severity))
  return { severities: Object.fromEntries(valid) }
}

/**
 * Answers a client's requests about xd files on `connection`, and starts listening on it. It only uses the protocol,
 * so the connection can come from `vscode-languageserver/node` (as the `xd-language-server` command does) or from
 * `vscode-languageserver/browser` in a web worker
 */
export function startXDLanguageServer(connection: lsp.Connection): void {
  const documents = new lsp.TextDocuments(TextDocument)
  let settings: XDServerSettings = {}

  // A service keeps the last file it read, so each open file gets its own
  const services = new Map<string, XDLanguageService>()
  const serviceFor = (uri: string) => {
    let service = services.get(uri)
    if (!service) {
      service = createLanguageService({ severities: settings.severities })
      services.set(uri, service)
    }
    return service
  }

  /** Runs `fn` with the open file's text, a request for a file the client hasn't opened gets `fallback` */
  const withFile = <T>(uri: string, fallback: T, fn: (service: XDLanguageService, text: string) => T): T => {
    const document = documents.get(uri)
    return document ? fn(serviceFor(uri), document.getText()) : fallback
  }

  const validate = (document: TextDocument) =>
    connection.sendDiagnostics({
      uri: document.uri,
      version: document.version,
      diagnostics: serviceFor(document.uri).getDiagnostics(document.getText()).map(convert.toDiagnostic),
    })

  connection.onInitialize((params) => {
    settings = readSettings(params.initializationOptions)
    return {
      capabilities: {
        textDocumentSync: lsp.TextDocumentSyncKind.Incremental,
        hoverProvider: true,
        completionProvider: { triggerCharacters: completionTriggerCharacters },
        documentHighlightProvider: true,
        definitionProvider: true,
        referencesProvider: true,
        renameProvider: { prepareProvider: true },
        codeActionProvider: { codeActionKinds: [lsp.CodeActionKind.QuickFix, lsp.CodeActionKind.Source] },
        documentSymbolProvider: true,
        foldingRangeProvider: true,
        inlayHintProvider: true,
        codeLensProvider: { resolveProvider: false },
      },
      serverInfo: { name: "xd-language-server" },
    }
  })

  connection.onDidChangeConfiguration(({ settings: changed }) => {
    settings = readSettings((changed as { xd?: unknown } | undefined)?.xd)
    services.clear()
    documents.all().forEach(validate)
  })

  documents.onDidChangeContent(({ document }) => validate(document))
  documents.onDidClose(({ document }) => {
    services.delete(document.uri)
    connection.sendDiagnostics({ uri: document.uri, diagnostics: [] })
  })

  connection.onHover(({ textDocument, position }) =>
    withFile(textDocument.uri, null, (service, text) => {
      const hover = service.getHover(text, position)
      return hover ? convert.toHover(hover) : null
    })
  )

  connection.onCompletion(({ textDocument, position }) =>
    withFile(textDocument.uri, [], (service, text) => service.getCompletions(text, position).map(convert.toCompletionItem))
  )

  connection.onDocumentHighlight(({ textDocument, position }) =>
    withFile(textDocument.uri, [], (service, text) => service.getDocumentHighlights(text, position).map(convert.toDocumentHighlight))
  )

  connection.onDefinition(({ textDocument, position }) =>
    withFile(textDocument.uri, [], (service, text) =>
      service.getDefinition(text, position).map((range) => convert.toLocation(textDocument.uri, range))
    )
  )

  connection.onReferences(({ textDocument, position, context }) =>
    withFile(textDocument.uri, [], (service, text) =>
      service.getReferences(text, position, context.includeDeclaration).map((range) => convert.toLocation(textDocument.uri, range))
    )
  )

  // A failed rename says why, so the client can show it
  connection.onPrepareRename(({ textDocument, position }) =>
    withFile(textDocument.uri, null, (service, text) => {
      const result = service.prepareRename(text, position)
      return "error" in result ? new lsp.ResponseError(lsp.LSPErrorCodes.RequestFailed, result.error) : result
    })
  )

  connection.onRenameRequest(({ textDocument, position, newName }) =>
    withFile(textDocument.uri, null, (service, text) => {
      const result = service.getRenameEdits(text, position, newName)
      return "error" in result
        ? new lsp.ResponseError(lsp.LSPErrorCodes.RequestFailed, result.error)
        : convert.toWorkspaceEdit(textDocument.uri, result.edits)
    })
  )

  connection.onCodeAction(({ textDocument, range, context }) =>
    withFile(textDocument.uri, [], (service, text) =>
      service
        .getCodeActions(text, range)
        .map((action) => convert.toCodeAction(textDocument.uri, action))
        .filter((action) => convert.wantsKind(action.kind!, context.only))
    )
  )

  connection.onDocumentSymbol(({ textDocument }) =>
    withFile(textDocument.uri, [], (service, text) => service.getDocumentSymbols(text).map(convert.toDocumentSymbol))
  )

  connection.onFoldingRanges(({ textDocument }) =>
    withFile(textDocument.uri, [], (service, text) => service.getFoldingRanges(text).map(convert.toFoldingRange))
  )

  connection.languages.inlayHint.on(({ textDocument, range }) =>
    withFile(textDocument.uri, [], (service, text) => service.getInlayHints(text, range).map(convert.toInlayHint))
  )

  connection.onCodeLens(({ textDocument }) =>
    withFile(textDocument.uri, [], (service, text) => service.getCodeLenses(text).map(convert.toCodeLens))
  )

  documents.listen(connection)
  connection.listen()
}

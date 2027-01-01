import type * as MonacoAPI from "monaco-editor"
import { createLanguageService, type XDLanguageService } from "./service"
import type {
  CompletionKind,
  Diagnostic,
  LanguageServiceOptions,
  Position,
  Range,
  Severity,
  SymbolKind,
  DocumentSymbol,
  TextEdit,
} from "./types"

type Monaco = typeof MonacoAPI
type Model = MonacoAPI.editor.ITextModel

export interface RegisterXDLanguageOptions extends LanguageServiceOptions {
  /** The language id for xd models, `xd` when not set */
  languageId?: string
  /** A language service to use, so the app can ask it things too, one is made when not given */
  service?: XDLanguageService
  /** Whether to set the Monarch tokenizer and language configuration, `xdMonarchLanguage` (true when not set) */
  tokenizer?: boolean
  /** How long to wait after an edit before updating a model's diagnostics, in ms (150 when not set) */
  debounce?: number
  /** Called with a model's diagnostics each time they're updated */
  onDiagnostics?: (model: Model, diagnostics: Diagnostic[]) => void
}

/**
 * Tokens for xd, which a Monaco theme can color: `keyword` for section headings, `across-clue`, `down-clue` and
 * `other-clue` for references, `answer`, `splits` for a ` // STAN|LEE` after the answers, `key` for metadata fields, clue
 * metadata and media keys, `todo` for a `[ WIP ]` hint, `xdown`, `xdown-attr`, `xdown-literal`, `design-rule` and `deprecated`
 *
 * What a line means depends on the section it's in (a grid row can be `###REA##`, and notes can have a ` ~ `), so each
 * kind of section is a state, which its heading switches to. Headings are what the parser reads as one: they start
 * with `## `, at the start of the line, in any case.
 */
export const xdMonarchLanguage: MonacoAPI.languages.IMonarchLanguage = {
  ignoreCase: true,
  defaultToken: "",
  tokenizer: {
    // Before any heading, which is all of a file without them
    root: [{ include: "@clues" }],

    headings: [
      [/^## (grid|start|bars).*/, { token: "keyword", switchTo: "@cells" }],
      [/^## clues.*/, { token: "keyword", switchTo: "@clues" }],
      [/^## metadata.*/, { token: "keyword", switchTo: "@metadata" }],
      [/^## +design\s*(:.*)?$/, { token: "keyword", switchTo: "@design" }],
      [/^## +media\s*$/, { token: "keyword", switchTo: "@media" }],
      [/^## .*/, { token: "keyword", switchTo: "@text" }],
    ],

    cells: [{ include: "@headings" }, [/.+/, ""]],

    // The notes, and any section xd doesn't know
    text: [{ include: "@headings" }, { include: "@xdown" }],

    metadata: [{ include: "@headings" }, [/^[^:]+:/, "key"], { include: "@xdown" }],

    media: [{ include: "@headings" }, [/^[^:]+:/, "key"], [/.+/, ""]],

    clues: [
      { include: "@headings" },
      [/^\s*[AD]\d+ *\^hint: *\[ WIP \]/, "todo"],
      // 'A1 ^Hint: ...', whose value can have a ' ~ ' which isn't an answer
      [/^[^.^]+\^[^:]*:/, { token: "key", switchTo: "@clueMetadata" }],
      [/^\s*A\d+\./, "across-clue"],
      [/^\s*D\d+\./, "down-clue"],
      // A uniclue ('1.'), or any other reference
      [/^[^.~]+\./, "other-clue"],
      // The answers, then the ' // STAN|LEE' which says where their words end
      [/( ~ .*?)( \/\/ .*)$/, ["answer", "splits"]],
      [/ ~( .*)?$/, "answer"],
      { include: "@xdown" },
    ],

    // The rest of a clue metadata line, the next line is back in the clues
    clueMetadata: [[/^/, { token: "", switchTo: "@clues" }], { include: "@xdown" }],

    // Rules like "O { decoration: circle }" or "A, B { border-top: true }", then the grid of their characters
    design: [
      { include: "@headings" },
      [/^\s*<\/?style>\s*$/, "deprecated"],
      // A style's character, or Grid
      [/[^\s{},]+(\s*,\s*[^\s{},]+)*\s*\{/, { token: "design-rule", switchTo: "@designRule" }],
      [/./, ""],
    ],

    // Inside a rule's braces, which can be over many lines, and have a '}' in a quoted value
    designRule: [
      { include: "@headings" },
      [/'(\\.|[^'\\])*'|"(\\.|[^"\\])*"/, "design-rule"],
      [/\}/, { token: "design-rule", switchTo: "@design" }],
      [/[^}'"]+|['"]/, "design-rule"],
    ],

    xdown: [
      // {\literal\} passes through untouched, '{\\}' is a line break
      [/\{\\.*?\\\}/, "xdown-literal"],
      // Attributes, e.g. "{@text | href: https://x.com@}" or "{!alt | src: https://x.png; display: block!}"
      [/[|;]\s*(href|src|ref|type|width|height|display|light|dark)\s*:/, "xdown-attr"],
      // Span delimiters, any ASCII punctuation is a type character
      [/\{[!-\/:-@[-`{-~]/, "xdown"],
      [/[!-\/:-@[-`{-~]\}/, "xdown"],
      [/[a-z0-9]+/, ""],
    ],
  },
}

export const xdLanguageConfiguration: MonacoAPI.languages.LanguageConfiguration = {
  brackets: [
    ["{", "}"],
    ["[", "]"],
    ["(", ")"],
  ],
  // The brackets in a clue are punctuation, Monaco would color each pair like code
  colorizedBracketPairs: [],
  autoClosingPairs: [
    { open: "{", close: "}" },
    { open: "[", close: "]" },
    { open: "(", close: ")" },
  ],
}

/**
 * Gives Monaco's xd models the language service: markers for its diagnostics, and completions, hovers, highlights, go
 * to definition, references, renames, quick fixes, the outline, folding, inlay hints and code lenses.
 *
 *     import * as monaco from "monaco-editor"
 *     import { registerXDLanguage } from "xd-crossword-language-service/monaco"
 *
 *     const xd = registerXDLanguage(monaco)
 *     monaco.editor.create(element, { language: "xd", value })
 *
 * Monaco is global, so call it once. `dispose` removes everything it registered.
 */
export function registerXDLanguage(monaco: Monaco, options: RegisterXDLanguageOptions = {}) {
  const id = options.languageId ?? "xd"
  const service = options.service ?? createLanguageService(options)
  const owner = "xd-language-service"
  const disposables: MonacoAPI.IDisposable[] = []

  if (!monaco.languages.getLanguages().some((l) => l.id === id)) monaco.languages.register({ id, extensions: [".xd"] })
  if (options.tokenizer !== false) {
    disposables.push(monaco.languages.setMonarchTokensProvider(id, xdMonarchLanguage))
    disposables.push(monaco.languages.setLanguageConfiguration(id, xdLanguageConfiguration))
  }

  // Converting between Monaco's 1-based lines and columns, and the service's 0-based ones

  const toPosition = (p: MonacoAPI.IPosition): Position => ({ line: p.lineNumber - 1, character: p.column - 1 })
  const fromRange = (r: Range): MonacoAPI.IRange => ({
    startLineNumber: r.start.line + 1,
    startColumn: r.start.character + 1,
    endLineNumber: r.end.line + 1,
    endColumn: r.end.character + 1,
  })
  const toRange = (r: MonacoAPI.IRange): Range => ({
    start: { line: r.startLineNumber - 1, character: r.startColumn - 1 },
    end: { line: r.endLineNumber - 1, character: r.endColumn - 1 },
  })
  const text = (model: Model) => model.getValue(monaco.editor.EndOfLinePreference.LF)
  const workspaceEdits = (model: Model, edits: TextEdit[]): MonacoAPI.languages.IWorkspaceTextEdit[] =>
    edits.map((e) => ({ resource: model.uri, textEdit: { range: fromRange(e.range), text: e.newText }, versionId: model.getVersionId() }))

  const severities: Record<Severity, MonacoAPI.MarkerSeverity> = {
    error: monaco.MarkerSeverity.Error,
    warning: monaco.MarkerSeverity.Warning,
    info: monaco.MarkerSeverity.Info,
    hint: monaco.MarkerSeverity.Hint,
  }
  const toMarker = (d: Diagnostic): MonacoAPI.editor.IMarkerData => ({
    ...fromRange(d.range),
    // An empty range would be invisible
    ...(d.range.start.line === d.range.end.line && d.range.start.character === d.range.end.character
      ? { endColumn: d.range.end.character + 2 }
      : {}),
    severity: severities[d.severity],
    message: d.message,
    code: d.code,
    source: "xd",
    tags: d.tags?.includes("unnecessary") ? [monaco.MarkerTag.Unnecessary] : undefined,
  })

  // Markers, for each xd model

  const timers = new Map<Model, ReturnType<typeof setTimeout>>()
  const validate = (model: Model) => {
    if (model.isDisposed() || model.getLanguageId() !== id) return
    const diagnostics = service.getDiagnostics(text(model))
    monaco.editor.setModelMarkers(model, owner, diagnostics.map(toMarker))
    options.onDiagnostics?.(model, diagnostics)
  }
  const watched = new Set<Model>()
  const watch = (model: Model) => {
    if (model.getLanguageId() !== id) return
    validate(model)
    if (watched.has(model)) return
    watched.add(model)
    disposables.push(
      model.onDidChangeContent(() => {
        clearTimeout(timers.get(model))
        timers.set(
          model,
          setTimeout(() => validate(model), options.debounce ?? 150),
        )
      }),
    )
  }
  monaco.editor.getModels().forEach(watch)
  disposables.push(monaco.editor.onDidCreateModel(watch))
  disposables.push(
    monaco.editor.onDidChangeModelLanguage(({ model }) =>
      model.getLanguageId() === id ? watch(model) : monaco.editor.setModelMarkers(model, owner, []),
    ),
  )
  disposables.push(
    monaco.editor.onWillDisposeModel((model) => {
      clearTimeout(timers.get(model))
      watched.delete(model)
    }),
  )

  // Providers

  const completionKinds: Record<CompletionKind, MonacoAPI.languages.CompletionItemKind> = {
    section: monaco.languages.CompletionItemKind.Module,
    field: monaco.languages.CompletionItemKind.Field,
    value: monaco.languages.CompletionItemKind.Value,
    clue: monaco.languages.CompletionItemKind.Reference,
    answer: monaco.languages.CompletionItemKind.Text,
    property: monaco.languages.CompletionItemKind.Property,
    reference: monaco.languages.CompletionItemKind.Reference,
    keyword: monaco.languages.CompletionItemKind.Keyword,
  }
  disposables.push(
    monaco.languages.registerCompletionItemProvider(id, {
      triggerCharacters: service.completionTriggerCharacters,
      provideCompletionItems: (model, position) => ({
        suggestions: service.getCompletions(text(model), toPosition(position)).map((item) => ({
          label: item.label,
          kind: completionKinds[item.kind],
          detail: item.detail,
          documentation: item.documentation ? { value: item.documentation } : undefined,
          insertText: item.insertText,
          range: fromRange(item.range),
          sortText: item.sortText,
          filterText: item.filterText,
        })),
      }),
    }),
  )

  disposables.push(
    monaco.languages.registerHoverProvider(id, {
      provideHover: (model, position) => {
        const hover = service.getHover(text(model), toPosition(position))
        return hover ? { contents: [{ value: hover.contents }], range: hover.range ? fromRange(hover.range) : undefined } : null
      },
    }),
  )

  const highlightKinds = {
    text: monaco.languages.DocumentHighlightKind.Text,
    read: monaco.languages.DocumentHighlightKind.Read,
    write: monaco.languages.DocumentHighlightKind.Write,
  }
  disposables.push(
    monaco.languages.registerDocumentHighlightProvider(id, {
      provideDocumentHighlights: (model, position) =>
        service
          .getDocumentHighlights(text(model), toPosition(position))
          .map((h) => ({ range: fromRange(h.range), kind: highlightKinds[h.kind] })),
    }),
  )

  disposables.push(
    monaco.languages.registerDefinitionProvider(id, {
      provideDefinition: (model, position) =>
        service.getDefinition(text(model), toPosition(position)).map((range) => ({ uri: model.uri, range: fromRange(range) })),
    }),
  )

  disposables.push(
    monaco.languages.registerReferenceProvider(id, {
      provideReferences: (model, position, context) =>
        service
          .getReferences(text(model), toPosition(position), context.includeDeclaration)
          .map((range) => ({ uri: model.uri, range: fromRange(range) })),
    }),
  )

  disposables.push(
    monaco.languages.registerRenameProvider(id, {
      resolveRenameLocation: (model, position) => {
        const found = service.prepareRename(text(model), toPosition(position))
        return "error" in found
          ? { range: fromRange({ start: toPosition(position), end: toPosition(position) }), text: "", rejectReason: found.error }
          : { range: fromRange(found.range), text: found.placeholder }
      },
      provideRenameEdits: (model, position, newName) => {
        const result = service.getRenameEdits(text(model), toPosition(position), newName)
        return "error" in result ? { edits: [], rejectReason: result.error } : { edits: workspaceEdits(model, result.edits) }
      },
    }),
  )

  disposables.push(
    monaco.languages.registerCodeActionProvider(
      id,
      {
        provideCodeActions: (model, range, context) => {
          const actions = service.getCodeActions(text(model), toRange(range)).map((action) => ({
            title: action.title,
            kind: action.kind,
            isPreferred: action.isPreferred,
            // The markers this fixes, so the editor can show the fix with the marker
            diagnostics: context.markers.filter((m) => action.diagnostics?.some((d) => d.code === m.code && d.message === m.message)),
            edit: { edits: workspaceEdits(model, action.edits) },
          }))
          return { actions, dispose: () => {} }
        },
      },
      { providedCodeActionKinds: ["quickfix", "source"] },
    ),
  )

  const symbolKinds: Record<SymbolKind, MonacoAPI.languages.SymbolKind> = {
    section: monaco.languages.SymbolKind.Module,
    field: monaco.languages.SymbolKind.Property,
    clue: monaco.languages.SymbolKind.String,
    key: monaco.languages.SymbolKind.Key,
    rule: monaco.languages.SymbolKind.Class,
  }
  const toSymbol = (s: DocumentSymbol): MonacoAPI.languages.DocumentSymbol => ({
    name: s.name,
    detail: s.detail ?? "",
    kind: symbolKinds[s.kind],
    tags: [],
    range: fromRange(s.range),
    selectionRange: fromRange(s.selectionRange),
    children: s.children?.map(toSymbol),
  })
  disposables.push(
    monaco.languages.registerDocumentSymbolProvider(id, {
      displayName: "xd",
      provideDocumentSymbols: (model) => service.getDocumentSymbols(text(model)).map(toSymbol),
    }),
  )

  disposables.push(
    monaco.languages.registerFoldingRangeProvider(id, {
      provideFoldingRanges: (model) => service.getFoldingRanges(text(model)).map((r) => ({ start: r.startLine + 1, end: r.endLine + 1 })),
    }),
  )

  disposables.push(
    monaco.languages.registerInlayHintsProvider(id, {
      provideInlayHints: (model, range) => ({
        hints: service.getInlayHints(text(model), toRange(range)).map((h) => ({
          label: h.label,
          tooltip: h.tooltip,
          position: { lineNumber: h.position.line + 1, column: h.position.character + 1 },
        })),
        dispose: () => {},
      }),
    }),
  )

  // A code lens needs a command, which here does nothing as a lens is only a summary
  const noop = "xd.codeLens.summary"
  disposables.push(monaco.editor.registerCommand(noop, () => {}))
  disposables.push(
    monaco.languages.registerCodeLensProvider(id, {
      provideCodeLenses: (model) => ({
        lenses: service
          .getCodeLenses(text(model))
          .map((lens) => ({ range: fromRange(lens.range), command: { id: noop, title: lens.title } })),
        dispose: () => {},
      }),
    }),
  )

  return {
    service,
    dispose() {
      timers.forEach((timer) => clearTimeout(timer))
      monaco.editor.getModels().forEach((model) => monaco.editor.setModelMarkers(model, owner, []))
      disposables.forEach((d) => d.dispose())
    },
  }
}

import { readFileSync } from "fs"
import { join } from "path"
import { PassThrough } from "stream"
import { TextDocument } from "vscode-languageserver-textdocument"
import {
  CodeActionKind,
  CodeActionRequest,
  CodeLensRequest,
  CompletionRequest,
  createConnection,
  createProtocolConnection,
  DefinitionRequest,
  DidChangeConfigurationNotification,
  DidChangeTextDocumentNotification,
  DidCloseTextDocumentNotification,
  DidOpenTextDocumentNotification,
  DocumentHighlightRequest,
  DocumentSymbolRequest,
  FoldingRangeRequest,
  HoverRequest,
  InitializedNotification,
  InitializeRequest,
  InlayHintRequest,
  PrepareRenameRequest,
  PublishDiagnosticsNotification,
  ReferencesRequest,
  RenameRequest,
  StreamMessageReader,
  StreamMessageWriter,
  type Diagnostic,
  type Position,
  type PublishDiagnosticsParams,
  type TextEdit,
  type WorkspaceEdit,
} from "vscode-languageserver/node"
import { wantsKind } from "./convert"
import { readSettings, startXDLanguageServer } from "./server"

const fixture = readFileSync(join(__dirname, "../../xd-crossword-language-service/src/fixtures/problems.xd"), "utf8")
const uri = "file:///puzzle.xd"

/** The position of `text` in `xd`, `offset` characters in */
function positionOf(xd: string, text: string, offset = 0): Position {
  const index = xd.indexOf(text)
  if (index === -1) throw new Error(`'${text}' isn't in the file`)
  const before = xd.slice(0, index + offset).split("\n")
  return { line: before.length - 1, character: before[before.length - 1].length }
}

const applyEdits = (text: string, edits: TextEdit[]) => TextDocument.applyEdits(TextDocument.create(uri, "xd", 1, text), edits)
const editsIn = (edit: WorkspaceEdit) => edit.changes![uri]
const summarise = (diagnostics: Diagnostic[]) =>
  diagnostics.map((d) => `${d.range.start.line + 1}:${d.range.start.character + 1} ${d.severity} ${d.code}${d.tags ? ` tags:${d.tags}` : ""}`)

/** A client talking to the server in this process, the reader and writer pair stands in for stdio */
async function startSession(initializationOptions?: unknown) {
  const toServer = new PassThrough()
  const toClient = new PassThrough()
  const server = createConnection(new StreamMessageReader(toServer), new StreamMessageWriter(toClient))
  startXDLanguageServer(server)

  const client = createProtocolConnection(new StreamMessageReader(toClient), new StreamMessageWriter(toServer))
  const published: PublishDiagnosticsParams[] = []
  const waiting: ((params: PublishDiagnosticsParams) => void)[] = []
  client.onNotification(PublishDiagnosticsNotification.type, (params) => {
    const resolve = waiting.shift()
    if (resolve) resolve(params)
    else published.push(params)
  })
  client.listen()

  const init = await client.sendRequest(InitializeRequest.type, {
    processId: null,
    rootUri: null,
    capabilities: {},
    initializationOptions,
  })
  await client.sendNotification(InitializedNotification.type, {})

  return {
    client,
    init,
    /** The next diagnostics the server sends */
    nextDiagnostics: () =>
      published.length ? Promise.resolve(published.shift()!) : new Promise<PublishDiagnosticsParams>((resolve) => waiting.push(resolve)),
    open: (text: string) =>
      client.sendNotification(DidOpenTextDocumentNotification.type, { textDocument: { uri, languageId: "xd", version: 1, text } }),
    dispose: () => {
      client.dispose()
      server.dispose()
    },
  }
}

type Session = Awaited<ReturnType<typeof startSession>>
let session: Session
afterEach(() => session?.dispose())

describe("the server", () => {
  it("says what it can do", async () => {
    session = await startSession()
    expect(session.init).toMatchInlineSnapshot(`
      {
        "capabilities": {
          "codeActionProvider": {
            "codeActionKinds": [
              "quickfix",
              "source",
            ],
          },
          "codeLensProvider": {
            "resolveProvider": false,
          },
          "completionProvider": {
            "triggerCharacters": [
              "#",
              " ",
              "~",
              "^",
              ":",
              "(",
              ".",
            ],
          },
          "definitionProvider": true,
          "documentHighlightProvider": true,
          "documentSymbolProvider": true,
          "foldingRangeProvider": true,
          "hoverProvider": true,
          "inlayHintProvider": true,
          "referencesProvider": true,
          "renameProvider": {
            "prepareProvider": true,
          },
          "textDocumentSync": 2,
        },
        "serverInfo": {
          "name": "xd-language-server",
        },
      }
    `)
  })

  it("sends diagnostics when a file opens, changes and closes", async () => {
    session = await startSession()
    await session.open(fixture)
    const opened = await session.nextDiagnostics()
    expect(opened.uri).toBe(uri)
    expect(opened.version).toBe(1)
    expect(opened.diagnostics.every((d) => d.source === "xd")).toBe(true)
    expect(summarise(opened.diagnostics)).toMatchInlineSnapshot(`
      [
        "22:1 1 invalid-clue",
        "24:1 1 orphan-clue-metadata",
        "26:1 1 design-grid-shape",
        "12:1 1 undeclared-rebus-key",
        "23:1 1 clue-not-in-grid",
        "29:5 2 design-value",
        "16:21 1 answer-mismatch",
        "20:12 1 answer-mismatch",
        "9:3 2 entry-without-clue",
        "18:16 2 clue-reference",
        "21:5 2 answer-in-clue",
        "17:13 2 duplicate-answer",
        "21:22 2 duplicate-answer",
        "9:4 4 unchecked-square",
        "12:1 4 unchecked-square",
        "12:4 4 unchecked-square",
        "5:16 2 unused-rebus-key tags:1",
        "37:1 3 unused-media tags:1",
        "33:1 2 design-grid-shape",
        "32:2 2 undefined-design-style",
        "1:1 3 missing-metadata",
        "4:7 3 metadata-date",
      ]
    `)

    // Fix the date with an incremental change
    const date = positionOf(fixture, "11 Dec 2026")
    await session.client.sendNotification(DidChangeTextDocumentNotification.type, {
      textDocument: { uri, version: 2 },
      contentChanges: [{ range: { start: date, end: { line: date.line, character: date.character + 11 } }, text: "2026-12-11" }],
    })
    const changed = await session.nextDiagnostics()
    expect(changed.version).toBe(2)
    expect(changed.diagnostics.map((d) => d.code)).not.toContain("metadata-date")
    expect(changed.diagnostics).toHaveLength(opened.diagnostics.length - 1)

    await session.client.sendNotification(DidCloseTextDocumentNotification.type, { textDocument: { uri } })
    expect((await session.nextDiagnostics()).diagnostics).toEqual([])
  })

  it("takes severities from the initialization options and settings", async () => {
    session = await startSession({ severities: { "unchecked-square": "off", "duplicate-answer": "error", "metadata-date": "loud" } })
    await session.open(fixture)
    const codes = (await session.nextDiagnostics()).diagnostics.map((d) => `${d.severity} ${d.code}`)
    expect(codes).not.toContain("4 unchecked-square")
    expect(codes).toContain("1 duplicate-answer")
    // A severity which isn't one is ignored
    expect(codes).toContain("3 metadata-date")

    await session.client.sendNotification(DidChangeConfigurationNotification.type, { settings: { xd: { severities: { "answer-mismatch": "off" } } } })
    const reconfigured = (await session.nextDiagnostics()).diagnostics.map((d) => `${d.severity} ${d.code}`)
    expect(reconfigured).not.toContain("1 answer-mismatch")
    expect(reconfigured).toContain("4 unchecked-square")
  })

  it("answers hovers, completions and highlights", async () => {
    session = await startSession()
    await session.open(fixture)
    await session.nextDiagnostics()
    const textDocument = { uri }

    const hover = await session.client.sendRequest(HoverRequest.type, { textDocument, position: positionOf(fixture, "CAT1") })
    expect(hover?.contents).toEqual({ kind: "markdown", value: expect.stringContaining("**A1**") })

    // A new line in the Clues section offers the entry without a clue
    const blank = positionOf(fixture, "\nD1. Taxi")
    const completions = await session.client.sendRequest(CompletionRequest.type, { textDocument, position: blank })
    const items = Array.isArray(completions) ? completions : completions?.items
    expect(items?.find((item) => item.label === "D3")).toMatchObject({
      kind: 18, // Reference
      detail: "TET",
      textEdit: { range: { start: blank, end: blank }, newText: expect.stringMatching(/^D3\. /) },
    })

    const highlights = await session.client.sendRequest(DocumentHighlightRequest.type, { textDocument, position: positionOf(fixture, "CAT1") })
    expect(highlights?.find((h) => h.kind === 3)?.range).toEqual({ start: positionOf(fixture, "CAT1"), end: positionOf(fixture, "CAT1", 1) })
    expect(highlights?.some((h) => h.kind === 1)).toBe(true)
  })

  it("goes from a cell to its clue and rebus rule, and finds a key's cells", async () => {
    session = await startSession()
    await session.open(fixture)
    await session.nextDiagnostics()
    const textDocument = { uri }
    const cell = positionOf(fixture, "CAT1", 3)

    const definition = await session.client.sendRequest(DefinitionRequest.type, { textDocument, position: cell })
    // The cell's clue, and the rule for its key
    expect(definition).toEqual([
      { uri, range: { start: positionOf(fixture, "A1."), end: positionOf(fixture, "A1.", 2) } },
      { uri, range: { start: positionOf(fixture, "1=HEART"), end: positionOf(fixture, "1=HEART", 1) } },
    ])

    const references = await session.client.sendRequest(ReferencesRequest.type, {
      textDocument,
      position: cell,
      context: { includeDeclaration: false },
    })
    expect(references).toEqual([{ uri, range: { start: cell, end: positionOf(fixture, "CAT1", 4) } }])
  })

  it("renames, and says why when it can't", async () => {
    session = await startSession()
    await session.open(fixture)
    await session.nextDiagnostics()
    const textDocument = { uri }
    const key = positionOf(fixture, "1=HEART")

    expect(await session.client.sendRequest(PrepareRenameRequest.type, { textDocument, position: key })).toEqual({
      range: { start: key, end: positionOf(fixture, "1=HEART", 1) },
      placeholder: "1",
    })
    const rename = await session.client.sendRequest(RenameRequest.type, { textDocument, position: key, newName: "♥" })
    const renamed = applyEdits(fixture, editsIn(rename!))
    expect(renamed).toContain("Rebus: ♥=HEART 9=NINE")
    expect(renamed).toContain("CAT♥")

    await expect(session.client.sendRequest(RenameRequest.type, { textDocument, position: key, newName: "9" })).rejects.toMatchObject({
      code: -32803, // RequestFailed
      message: "'9' is already used",
    })
    await expect(
      session.client.sendRequest(PrepareRenameRequest.type, { textDocument, position: positionOf(fixture, "Feline") })
    ).rejects.toMatchObject({ code: -32803 })
  })

  it("offers quick fixes as workspace edits", async () => {
    session = await startSession()
    await session.open(fixture)
    const { diagnostics } = await session.nextDiagnostics()
    const orphan = diagnostics.find((d) => d.code === "orphan-clue-metadata")!

    const actions = await session.client.sendRequest(CodeActionRequest.type, {
      textDocument: { uri },
      range: orphan.range,
      context: { diagnostics: [orphan] },
    })
    expect(actions).toHaveLength(1)
    const [action] = actions as { title: string; kind: string; edit: WorkspaceEdit; diagnostics: Diagnostic[] }[]
    expect(action).toMatchObject({ title: "Remove this line", kind: "quickfix", diagnostics: [{ code: "orphan-clue-metadata", source: "xd" }] })
    expect(applyEdits(fixture, editsIn(action.edit))).not.toContain("D4 ^hint: Orphan")

    // A client which only wants source actions gets none here
    const sourceOnly = await session.client.sendRequest(CodeActionRequest.type, {
      textDocument: { uri },
      range: orphan.range,
      context: { diagnostics: [orphan], only: [CodeActionKind.Source] },
    })
    expect(sourceOnly).toEqual([])
  })

  it("migrates a pre-v4 file with a source action", async () => {
    session = await startSession()
    const preV4 = fixture.replace("O { decoration: circle }", "O { background: circle }")
    await session.open(preV4)
    const { diagnostics } = await session.nextDiagnostics()
    const deprecation = diagnostics.find((d) => d.code === "deprecated-syntax")!
    expect(deprecation).toBeDefined()

    const actions = await session.client.sendRequest(CodeActionRequest.type, {
      textDocument: { uri },
      range: deprecation.range,
      context: { diagnostics: [deprecation], only: [CodeActionKind.Source] },
    })
    expect(actions?.map((a) => ("kind" in a ? `${a.kind}: ${a.title}` : a.title))).toEqual(["source: Migrate this file to xd v4"])
  })

  it("outlines the file", async () => {
    session = await startSession()
    const noAnswer = fixture.replace("A4. Exist ~ ARE", "A4. Exist")
    await session.open(noAnswer)
    await session.nextDiagnostics()
    const textDocument = { uri }

    const symbols = await session.client.sendRequest(DocumentSymbolRequest.type, { textDocument })
    expect(symbols?.map((s) => s.name)).toEqual(["Metadata", "Grid", "Clues", "Design", "Media"])

    const folds = await session.client.sendRequest(FoldingRangeRequest.type, { textDocument })
    expect(folds?.[0]).toEqual({ startLine: 0, endLine: 4 })

    const hints = await session.client.sendRequest(InlayHintRequest.type, {
      textDocument,
      range: { start: { line: 0, character: 0 }, end: { line: 40, character: 0 } },
    })
    expect(hints).toEqual([{ position: positionOf(noAnswer, "A4. Exist", 9), label: " ~ ARE", tooltip: "A4 in the grid" }])

    const lenses = await session.client.sendRequest(CodeLensRequest.type, { textDocument })
    expect(lenses?.map((l) => l.command)).toEqual([
      { title: "4×4 · 6 entries · 4 blocks · not symmetric", command: "" },
      { title: "3 across · 3 down · 1 entry without a clue", command: "" },
    ])
  })

  it("answers requests for a file it doesn't have with nothing", async () => {
    session = await startSession()
    const textDocument = { uri: "file:///elsewhere.xd" }
    const position = { line: 0, character: 0 }
    expect(await session.client.sendRequest(HoverRequest.type, { textDocument, position })).toBeNull()
    expect(await session.client.sendRequest(DocumentSymbolRequest.type, { textDocument })).toEqual([])
  })
})

describe("readSettings", () => {
  it("keeps only the severities it knows", () => {
    expect(readSettings(undefined)).toEqual({})
    expect(readSettings({ severities: "loud" })).toEqual({})
    expect(readSettings({ severities: { a: "off", b: "warning", c: 3 } })).toEqual({ severities: { a: "off", b: "warning" } })
  })
})

describe("wantsKind", () => {
  it("matches the kinds a client asked for, and the ones under them", () => {
    expect(wantsKind("quickfix", undefined)).toBe(true)
    expect(wantsKind("quickfix", ["quickfix"])).toBe(true)
    expect(wantsKind("source.fixAll", ["source"])).toBe(true)
    expect(wantsKind("source", ["source.fixAll"])).toBe(false)
    expect(wantsKind("sourcery", ["source"])).toBe(false)
  })
})

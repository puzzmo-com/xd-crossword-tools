import { readFileSync, readdirSync } from "fs"
import { join } from "path"
import { describe, expect, it } from "vitest"
import { xdToJSON } from "xd-crossword-tools-parser"
import { createLanguageService } from "./service"
import type { Diagnostic, Position, TextEdit } from "./types"

const fixture = (name: string) => readFileSync(join(__dirname, "fixtures", name), "utf8")
const v4Fixtures = join(__dirname, "../../xd-crossword-tools/tests/v4")
const service = createLanguageService()

/** The file, with each diagnostic under the line it starts on */
function annotate(text: string, diagnostics: Diagnostic[]) {
  return text
    .split("\n")
    .flatMap((line, i) => [
      line,
      ...diagnostics
        .filter((d) => d.range.start.line === i)
        .map((d) => {
          const start = d.range.start.character
          const end = d.range.end.line === i ? d.range.end.character : line.length
          return `${" ".repeat(start)}${"^".repeat(Math.max(1, end - start))} ${d.severity} ${d.code}: ${d.message}`
        }),
    ])
    .join("\n")
}

function applyEdits(text: string, edits: TextEdit[]) {
  const lines = text.split("\n")
  const offset = (p: Position) => lines.slice(0, p.line).reduce((n, l) => n + l.length + 1, 0) + p.character
  return [...edits]
    .sort((a, b) => offset(b.range.start) - offset(a.range.start))
    .reduce((result, edit) => result.slice(0, offset(edit.range.start)) + edit.newText + result.slice(offset(edit.range.end)), text)
}

/** Where the `nth` copy of `needle` is, moved along by `offset` characters */
function positionOf(text: string, needle: string, offset = 0, nth = 0): Position {
  let index = -1
  for (let i = 0; i <= nth; i++) index = text.indexOf(needle, index + 1)
  if (index === -1) throw new Error(`Couldn't find '${needle}'`)
  const before = text.slice(0, index + offset).split("\n")
  return { line: before.length - 1, character: before[before.length - 1].length }
}

const codes = (text: string) => service.getDiagnostics(text).map((d) => d.code)

describe("diagnostics", () => {
  it("finds the problems in problems.xd", async () => {
    const text = fixture("problems.xd")
    await expect(annotate(text, service.getDiagnostics(text))).toMatchFileSnapshot("__snapshots__/problems.xd.txt")
  })

  it.each(readdirSync(v4Fixtures).filter((f) => f.endsWith(".xd")))("has few complaints about the v4 fixture %s", async (name) => {
    const text = readFileSync(join(v4Fixtures, name), "utf8")
    await expect(annotate(text, service.getDiagnostics(text))).toMatchFileSnapshot(`__snapshots__/v4/${name}.txt`)
  })

  it("can change a diagnostic's severity, or turn it off", () => {
    const text = fixture("problems.xd")
    const quiet = createLanguageService({ severities: { "answer-mismatch": "off", "design-value": "error", "unused-media": "hint" } })
    const diagnostics = quiet.getDiagnostics(text)
    expect(diagnostics.some((d) => d.code === "answer-mismatch")).toBe(false)
    expect(diagnostics.find((d) => d.code === "design-value")?.severity).toBe("error")
    expect(diagnostics.find((d) => d.code === "unused-media")?.severity).toBe("hint")
  })

  it("says a file without section headings needs them", () => {
    const text = readFileSync(join(__dirname, "../../xd-crossword-tools-parser/src/parser/inputs/alpha-bits.xd"), "utf8")
    expect(codes(text)).toEqual(["implicit-sections"])
  })
})

describe("quick fixes", () => {
  /** Applies each fix for a diagnostic, and checks that the diagnostic is gone and no errors were added */
  const fixes = (text: string, code: string) => {
    const diagnostic = service.getDiagnostics(text).find((d) => d.code === code)
    if (!diagnostic) throw new Error(`No ${code} diagnostic`)
    return service.getCodeActions(text, diagnostic.range).filter((a) => a.diagnostics?.some((d) => d.code === code))
  }
  const errorsIn = (text: string) =>
    service
      .getDiagnostics(text)
      .filter((d) => d.severity === "error")
      .map((d) => d.message)

  it("fixes each problem in problems.xd without adding errors", () => {
    const text = fixture("problems.xd")
    const before = service.getDiagnostics(text)
    const results: string[] = []

    for (const diagnostic of before) {
      const fixesThis = (d: Diagnostic | undefined) => d?.code === diagnostic.code && d.message === diagnostic.message
      for (const action of service.getCodeActions(text, diagnostic.range).filter((a) => fixesThis(a.diagnostics?.[0]))) {
        const fixed = applyEdits(text, action.edits)
        const after = service.getDiagnostics(fixed)
        expect(
          after.some((d) => d.code === diagnostic.code && d.message === diagnostic.message),
          `${action.title} fixes '${diagnostic.message}'`,
        ).toBe(false)
        const newErrors = errorsIn(fixed).filter((e) => !errorsIn(text).includes(e))
        expect(newErrors, action.title).toEqual([])
        results.push(`${diagnostic.code}: ${action.title}`)
      }
    }

    expect(results).toMatchInlineSnapshot(`
      [
        "invalid-clue: Add a '.' after 'D3'",
        "orphan-clue-metadata: Remove this line",
        "undeclared-rebus-key: Change 'x' in the grid to 'X'",
        "clue-not-in-grid: Remove this clue",
        "answer-mismatch: Change the answer to 'CATHEART', as in the grid",
        "answer-mismatch: Change the answer to 'CABx', as in the grid",
        "answer-mismatch: Change D1 in the grid to 'CABX'",
        "entry-without-clue: Add a clue for D3",
        "unused-rebus-key: Remove the rebus rule '9=NINE'",
        "unused-media: Remove 'whale' from the Media section",
      ]
    `)
  })

  it("changes the answer, or the grid, to fix an answer which doesn't fit", () => {
    const text =
      "## Metadata\n\ntitle: T\nauthor: A\n\n## Grid\n\nCAT\nA.O\nBOW\n\n## Clues\n\nA1. Pet ~ COT\nA3. Bend ~ BOW\n\nD1. Taxi ~ CAB\nD2. Pull ~ TOW\n"
    const [toGrid, toAnswer] = [fixes(text, "answer-mismatch")[0], fixes(text, "answer-mismatch")[1]]
    expect(toGrid.title).toBe("Change the answer to 'CAT', as in the grid")
    expect(applyEdits(text, toGrid.edits)).toContain("A1. Pet ~ CAT\n")
    expect(toAnswer.title).toBe("Change A1 in the grid to 'COT'")
    const changedGrid = applyEdits(text, toAnswer.edits)
    expect(changedGrid).toContain("\nCOT\nA.O\n")
    // The middle column has no down entry, so changing it doesn't make another mismatch
    expect(codes(changedGrid)).not.toContain("answer-mismatch")
  })

  it("adds clue lines in order, for one entry or all of them", () => {
    const text = "## Metadata\n\ntitle: T\nauthor: A\n\n## Grid\n\nCAT\nA.O\nBOW\n\n## Clues\n\nA3. Bend ~ BOW\n\nD2. Pull ~ TOW\n"
    const [one, all] = fixes(text, "entry-without-clue")
    expect(one.title).toBe("Add a clue for A1")
    expect(all.title).toBe("Add clues for all 2 entries without one")
    const added = applyEdits(text, all.edits)
    expect(added.split("## Clues")[1]).toMatchInlineSnapshot(`
      "

      A1. ~ CAT
      A3. Bend ~ BOW

      D1. ~ CAB
      D2. Pull ~ TOW
      "
    `)
    expect(codes(added)).not.toContain("entry-without-clue")
  })

  it("adds a Clues section when there isn't one, before the Media section", () => {
    const text = "## Metadata\n\ntitle: T\nauthor: A\n\n## Grid\n\nAB\nCD\n\n## Media\n\nwhale: https://example.com/whale.png\n"
    const all = fixes(text, "entry-without-clue").find((a) => a.title.startsWith("Add clues for all"))!
    const added = applyEdits(text, all.edits)
    expect(added).toMatchInlineSnapshot(`
      "## Metadata

      title: T
      author: A

      ## Grid

      AB
      CD

      ## Clues

      A1. ~ AB
      A3. ~ CD

      D1. ~ AC
      D2. ~ BD

      ## Media

      whale: https://example.com/whale.png
      "
    `)
    expect(xdToJSON(added, true).report.errors).toEqual([])
  })

  it("declares a rebus key", () => {
    const text = "## Metadata\n\ntitle: T\nauthor: A\n\n## Grid\n\nA1\nCD\n\n## Clues\n\nA1. ~ A1\nA3. ~ CD\n\nD1. ~ AC\nD2. ~ 1D\n"
    const [declare] = fixes(text, "undeclared-rebus-key")
    expect(declare.title).toBe("Add 'Rebus: 1=1' to the metadata")
    const declared = applyEdits(text, declare.edits)
    expect(declared).toContain("author: A\nRebus: 1=1\n")
    expect(codes(declared)).not.toContain("undeclared-rebus-key")

    const another = declared.replace("\nCD\n", "\nC2\n")
    expect(applyEdits(another, fixes(another, "undeclared-rebus-key")[0].edits)).toContain("Rebus: 1=1 2=2\n")
  })

  it("adds a '^Refs:' line for a clue which mentions another", () => {
    const text =
      "## Metadata\n\ntitle: T\nauthor: A\n\n## Grid\n\nAB\nCD\n\n## Clues\n\nA1. With 3-Across, a start ~ AB\nA1 ^Hint: Letters\nA3. More letters ~ CD\nA3 ^Refs: A1\n\nD1. ~ AC\nD2. ~ BD\n"
    const [add] = fixes(text, "missing-refs")
    expect(add.title).toBe("Add 'A1 ^Refs: A3'")
    expect(applyEdits(text, add.edits)).toContain("A1 ^Hint: Letters\nA1 ^Refs: A3\nA3.")
  })

  it("migrates a pre-v4 file", () => {
    const text =
      "## Metadata\n\ntitle: T\nauthor: A\n\n## Grid\n\nAB\nCD\n\n## Clues\n\nA1. {@See|https://example.com@} ~ AB\nA3. Letters ~ CD\n\nD1. ~ AC\nD2. ~ BD\n"
    const [migrate] = fixes(text, "deprecated-syntax")
    expect(migrate.title).toBe("Migrate this file to xd v4")
    const migrated = applyEdits(text, migrate.edits)
    expect(migrated).toContain("{@See | href: https://example.com@}")
    expect(codes(migrated)).not.toContain("deprecated-syntax")

    // And from anywhere in the file, as a source action
    const elsewhere = { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }
    const source = service.getCodeActions(text, elsewhere).filter((a) => a.kind === "source")
    expect(source.map((a) => a.title)).toEqual(["Migrate this file to xd v4"])
    expect(source[0].edits).toEqual(migrate.edits)
  })

  it("adds headings to a file without them", () => {
    const text = readFileSync(join(__dirname, "../../xd-crossword-tools-parser/src/parser/inputs/alpha-bits.xd"), "utf8")
    const [headings] = fixes(text, "implicit-sections")
    const fixed = applyEdits(text, headings.edits)
    expect(fixed).toContain("## Grid")
    expect(codes(fixed)).not.toContain("implicit-sections")
  })

  it("doesn't offer headings until there's a section for each", () => {
    const all = { start: { line: 0, character: 0 }, end: { line: 99, character: 0 } }
    for (const text of ["\n\n", "title: Tiny\n", "title: Tiny\n\n\nAB\nCD\n"]) {
      expect(codes(text)).toContain("implicit-sections")
      expect(service.getCodeActions(text, all)).toEqual([])
    }
  })
})

describe("hovers", () => {
  const text = fixture("problems.xd")
  const hover = (needle: string, offset = 0, nth = 0) => service.getHover(text, positionOf(text, needle, offset, nth))?.contents

  it("describes a grid cell, with its entries", () => {
    expect(hover("CAT1")).toMatchInlineSnapshot(`
      "The letter \`C\` · Row 1, column 1

      **A1** \`CAT(HEART)\` Feline friend

      **D1** \`CABx\` Taxi

      Style \`O\`: \`decoration: circle\`"
    `)
    expect(hover("CAT1", 3)).toContain("The rebus `1`, which holds `HEART`")
  })

  it("describes a clue's entry", () => {
    expect(hover("A4.")).toMatchInlineSnapshot(`
      "**A4** \`ARE\` · 3 squares

      Crosses D1, D2, D3"
    `)
  })

  it("describes rebus keys, metadata fields and media", () => {
    expect(hover("9=NINE")).toContain("In 0 cells")
    expect(hover("Author")).toContain("Who made the puzzle")
    expect(hover("whale")).toContain("![whale](https://example.com/whale.png)")
    expect(hover("decoration")).toContain("draws a circle")
    const grid = readFileSync(join(v4Fixtures, "design-grid.xd"), "utf8")
    expect(service.getHover(grid, positionOf(grid, "Grid {"))?.contents).toContain("The whole grid's properties")
    expect(service.getHover(grid, positionOf(grid, "block-color"))?.contents).toContain("The fill of every block")
  })

  it("describes a mention of another clue", () => {
    expect(hover("99-Across")).toBe("There's no 99-Across in the grid")
  })
})

describe("completions", () => {
  const labels = (text: string, needle: string, offset: number) =>
    service.getCompletions(text, positionOf(text, needle, offset)).map((c) => c.label)

  it("completes an answer from the grid", () => {
    const text = fixture("problems.xd").replace("A4. Exist ~ ARE", "A4. Exist ~ ")
    expect(labels(text, "A4. Exist ~ ", 12)).toEqual(["ARE"])
  })

  it("completes each fill of a Schrödinger entry", () => {
    const text = readFileSync(join(v4Fixtures, "rebus-rules.xd"), "utf8").replace("CARD ~ CORD", "")
    expect(labels(text, "thin rope ~ ", 12)).toEqual(["CARD", "CORD"])
  })

  it("completes the clues which are missing", () => {
    const text = fixture("problems.xd").replace("D9. Nowhere ~ NOPE", "D")
    expect(labels(text, "\nD\n", 2)).toEqual(["D3"])
  })

  it("completes sections, metadata fields and design properties", () => {
    const text = fixture("problems.xd")
    expect(labels(text.replace("## Media", "## "), "## \n", 3)).toContain("## Media")
    expect(labels(text.replace("## Media", "## "), "## \n", 3)).not.toContain("## Grid")
    expect(labels(text.replace("Author: Orta", "Ti"), "\nTi\n", 3)).toContain("Title")
    expect(labels(text.replace("{ decoration", "{ dec"), "{ dec", 5)).toContain("decoration")
    expect(labels(text.replace("decoration: circle", "decoration: "), "decoration: ", 12)).toEqual(["circle", "none"])
  })

  it("completes the whole grid's properties in Grid, and a cell's elsewhere", () => {
    const text = readFileSync(join(v4Fixtures, "design-grid.xd"), "utf8")
    const inGrid = labels(text.replace("{ line-color: #F5E6A3;", "{ "), "Grid { ", 7)
    expect(inGrid).toEqual(["line-color", "outline-color", "block-color"])
    const inCell = labels(text.replace("O { decoration", "O { "), "O { ", 4)
    expect(inCell).toContain("decoration")
    expect(inCell).not.toContain("line-color")
  })

  it("completes media keys in a ref", () => {
    const text = fixture("problems.xd").replace("Feline friend", "Feline {!a cat | ref: w!}")
    expect(labels(text, "ref: w", 6)).toEqual(["whale"])
  })
})

describe("navigation", () => {
  const text = fixture("problems.xd")
  const lineOf = (needle: string) => positionOf(text, needle).line

  it("lights up a cell's entries and their clues", () => {
    const highlights = service.getDocumentHighlights(text, positionOf(text, "ARE."))
    const lines = new Set(highlights.map((h) => h.range.start.line))
    expect(lines).toEqual(
      new Set([lineOf("CAT1"), lineOf("ARE."), lineOf("BET."), lineOf("x..?"), lineOf("A4. Exist"), lineOf("D1. Taxi")]),
    )
  })

  it("lights up a clue's cells", () => {
    const highlights = service.getDocumentHighlights(text, positionOf(text, "A5. Wager"))
    expect(highlights.filter((h) => h.kind === "read").map((h) => h.range.start)).toEqual(
      [0, 1, 2].map((character) => ({ line: lineOf("BET."), character })),
    )
  })

  it("goes from a cell to its clues, and from a clue to its cells", () => {
    expect(service.getDefinition(text, positionOf(text, "ARE.")).map((r) => r.start.line)).toEqual([
      lineOf("A4. Exist"),
      lineOf("D1. Taxi"),
    ])
    expect(service.getDefinition(text, positionOf(text, "D2. ARE"))[0].start).toEqual({ line: lineOf("CAT1"), character: 1 })
  })

  it("renames a rebus key in the Rebus field, the grid and Start", () => {
    const withStart = text.replace("## Design", "## Start\n\n...1\n....\n....\n....\n\n## Design")
    const rename = service.getRenameEdits(withStart, positionOf(withStart, "1=HEART"), "♥")
    if ("error" in rename) throw new Error(rename.error)
    const renamed = applyEdits(withStart, rename.edits)
    expect(renamed).toContain("Rebus: ♥=HEART 9=NINE")
    expect(renamed).toContain("CAT♥")
    expect(renamed).toContain("...♥")
    expect(service.getRenameEdits(withStart, positionOf(withStart, "1=HEART"), "A")).toEqual({
      error: expect.stringContaining("can't be a rebus key"),
    })
    expect(service.getRenameEdits(withStart, positionOf(withStart, "1=HEART"), "9")).toEqual({ error: "'9' is already used" })
  })

  it("renames a media key and its refs", () => {
    const withRef = text.replace("Feline friend", "Feline {!a whale | ref: whale!}")
    const rename = service.getRenameEdits(withRef, positionOf(withRef, "whale:"), "orca")
    if ("error" in rename) throw new Error(rename.error)
    const renamed = applyEdits(withRef, rename.edits)
    expect(renamed).toContain("ref: orca!}")
    expect(renamed).toContain("\norca: https://")
  })
})

describe("outline", () => {
  const text = readFileSync(join(v4Fixtures, "clues.xd"), "utf8")

  it("has the sections and what's in them", () => {
    const symbols = service.getDocumentSymbols(text)
    expect(symbols.map((s) => [s.name, s.detail, s.children?.map((c) => c.name).join(" ")])).toMatchInlineSnapshot(`
      [
        [
          "Metadata",
          undefined,
          "title author date editor",
        ],
        [
          "Grid",
          "3×3",
          undefined,
        ],
        [
          "Clues",
          undefined,
          "A1 A4 A5 D1 D2 D3 1 1-2 Bonus",
        ],
      ]
    `)
    expect(service.getFoldingRanges(text).length).toBe(3)
  })

  it("shows what the grid has for a clue without an answer", () => {
    expect(service.getInlayHints(text).map((h) => h.label)).toEqual([" ~ ARE"])
  })

  it("sums up the grid and the clues", () => {
    expect(service.getCodeLenses(text).map((l) => l.title)).toEqual(["3×3 · 6 entries · 0 blocks · symmetric", "3 across · 3 down"])
  })
})

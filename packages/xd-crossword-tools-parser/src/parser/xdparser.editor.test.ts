import { xdToJSON } from "./xdToJSON"
import type { EditorInfo, SourceRange } from "../types"
import { readFileSync } from "fs"

it("does not work on implicit files", () => {
  const xd = readFileSync("packages/xd-crossword-tools-parser/src/parser/inputs/alpha-bits.xd", "utf8")

  let failed = false
  try {
    xdToJSON(xd, false, true)
  } catch (error) {
    failed = true
  }
  expect(failed).toBeTruthy()
})

it("shows info", () => {
  const xd = readFileSync("./packages/xd-crossword-tools/tests/puz/alpha-bits.xd", "utf8")
  const json = xdToJSON(xd, false, true)

  expect(json.editorInfo!.lines.length).toBeGreaterThan(1)
  expect({ lines: ["..."], sections: json.editorInfo!.sections }).toMatchInlineSnapshot(`
    {
      "lines": [
        "...",
      ],
      "sections": [
        {
          "endLine": 8,
          "startLine": 0,
          "type": "metadata",
        },
        {
          "endLine": 26,
          "startLine": 9,
          "type": "grid",
        },
        {
          "endLine": 118,
          "startLine": 27,
          "type": "clues",
        },
      ],
    }
  `)
})

it("shows info for more", () => {
  const xd = readFileSync("./packages/xd-crossword-tools/tests/puz/alpha-bits.xd", "utf8")
  const json = xdToJSON(xd, false, true)

  expect(json.editorInfo!.lines.length).toBeGreaterThan(1)
  expect({ lines: ["..."], sections: json.editorInfo!.sections }).toMatchInlineSnapshot(`
    {
      "lines": [
        "...",
      ],
      "sections": [
        {
          "endLine": 8,
          "startLine": 0,
          "type": "metadata",
        },
        {
          "endLine": 26,
          "startLine": 9,
          "type": "grid",
        },
        {
          "endLine": 118,
          "startLine": 27,
          "type": "clues",
        },
      ],
    }
  `)
})

describe("source ranges", () => {
  const xd = `## Metadata

Title: Ranges
  Author :  Orta
Rebus: 1=HEART 23=AB|CD 4=X|Y 🐋=WHALE

## Grid

1BC
D2E
3G🐋

## Clues

  A1. Love {/symbol/}  ~ HEARTBC ~ HEARTBC2 // HEART|BC
A1 ^Hint:  A shape
D1. Mime ~
1. Uniclue ~ ANS
A99. Nowhere ~ NOPE

## Design

O, P { decoration: circle;
  background: #FF0000 }
O { color: #00FF00 }

O.P
.O.
...

## Design: dark

O { background: #000000 }

## Start

1..
...
...

## Bars

...
..|
...

## Media

whale :  https://example.com/whale.png
`
  const json = xdToJSON(xd, true, true)
  const info = json.editorInfo as EditorInfo
  const lines = xd.split("\n")
  const text = (range: SourceRange) => lines[range.line].slice(range.start, range.end)

  it("has the metadata keys and values", () => {
    expect(info.metadata.map((m) => [m.key, text(m.range), text(m.value)])).toEqual([
      ["title", "Title", "Ranges"],
      ["author", "Author", "Orta"],
      ["rebus", "Rebus", "1=HEART 23=AB|CD 4=X|Y 🐋=WHALE"],
    ])
  })

  it("has the parts of each clue line", () => {
    expect(
      info.clues.map((c) =>
        c.type === "clue"
          ? [c.reference, c.direction, c.number, text(c.referenceRange), text(c.body), c.answers.map(text), c.annotation.map(text)]
          : [c.reference, c.key, text(c.referenceRange), text(c.keyRange), text(c.value)],
      ),
    ).toEqual([
      ["A1", "across", 1, "A1", "Love {/symbol/}", ["HEARTBC", "HEARTBC2"], ["HEART|BC"]],
      ["A1", "hint", "A1", "Hint", "A shape"],
      ["D1", "down", 1, "D1", "Mime", [""], []],
      ["1", undefined, 1, "1", "Uniclue", ["ANS"], []],
      ["A99", "across", 99, "A99", "Nowhere", ["NOPE"], []],
    ])
    // An empty answer is at the end of the line
    const mime = info.clues[2] as Extract<EditorInfo["clues"][number], { type: "clue" }>
    expect(mime.answers[0]).toEqual({ line: mime.line, start: lines[mime.line].length, end: lines[mime.line].length })
  })

  it("has each cell of the Grid, Start, Design and Bars", () => {
    const rows = (cells: EditorInfo["cells"]["grid"]) => cells.map((row) => row.cells.map(text))
    expect(rows(info.cells.grid)).toEqual([
      ["1", "B", "C"],
      ["D", "2", "E"],
      ["3", "G", "🐋"],
    ])
    // The whale is two UTF-16 code units
    expect(info.cells.grid[2].cells[2]).toEqual({ line: info.cells.grid[2].line, start: 2, end: 4 })
    expect(rows(info.cells.start)).toEqual([
      ["1", ".", "."],
      [".", ".", "."],
      [".", ".", "."],
    ])
    expect(rows(info.cells.design)).toEqual([
      ["O", ".", "P"],
      [".", "O", "."],
      [".", ".", "."],
    ])
    expect(rows(info.cells.bars)).toEqual([
      [".", ".", "."],
      [".", ".", "|"],
      [".", ".", "."],
    ])
  })

  it("has each rebus key, and the rule it's in", () => {
    expect(info.rebusKeys.map((k) => [k.key, text(k.range), text(k.rule)])).toEqual([
      ["1", "1", "1=HEART"],
      ["2", "2", "23=AB|CD"],
      ["3", "3", "23=AB|CD"],
      ["4", "4", "4=X|Y"],
      ["🐋", "🐋", "🐋=WHALE"],
    ])
  })

  it("has each style rule's selectors and declarations, with the variant's modes", () => {
    expect(
      info.designRules.map((r) => ({
        modes: r.modes,
        selectors: r.selectors.map((s) => [s.char, text(s.range)]),
        declarations: r.declarations.map((d) => [d.property, d.value, text(d.range), text(d.propertyRange), text(d.valueRange)]),
      })),
    ).toEqual([
      {
        modes: undefined,
        selectors: [
          ["O", "O"],
          ["P", "P"],
        ],
        declarations: [
          ["decoration", "circle", "decoration: circle", "decoration", "circle"],
          ["background", "#FF0000", "background: #FF0000", "background", "#FF0000"],
        ],
      },
      { modes: undefined, selectors: [["O", "O"]], declarations: [["color", "#00FF00", "color: #00FF00", "color", "#00FF00"]] },
      {
        modes: ["dark"],
        selectors: [["O", "O"]],
        declarations: [["background", "#000000", "background: #000000", "background", "#000000"]],
      },
    ])
  })

  it("has each Media key and URI", () => {
    expect(info.media.map((m) => [m.key, text(m.range), text(m.value)])).toEqual([["whale", "whale", "https://example.com/whale.png"]])
  })

  it("gives reports a code, and points at what they're about", () => {
    const report = (code: string) => json.report.errors.find((e) => e.code === code)!
    const reportText = (r: { position: { index: number; col: number }; length: number }) =>
      lines[r.position.index].slice(r.position.col, r.position.col + r.length)

    expect(report("clue-not-in-grid").message).toBe("There's no square numbered 99 in the grid, so the clue 'A99.' has no entry")
    expect(reportText(report("clue-not-in-grid"))).toBe("A99")

    const changed = xd.replace("background: #FF0000", "background: red").replace("// HEART|BC", "// HE|ART")
    const changedJSON = xdToJSON(changed, true)
    const changedLines = changed.split("\n")
    const at = (r: { position: { index: number; col: number }; length: number }) =>
      changedLines[r.position.index].slice(r.position.col, r.position.col + r.length)
    const value = changedJSON.report.warnings.find((w) => w.code === "design-value")!
    expect(at(value)).toBe("background: red")
    const annotation = changedJSON.report.errors.find((e) => e.code === "annotation-mismatch")!
    expect(at(annotation)).toBe("HE|ART")
  })

  it("only collects ranges for an editor", () => {
    expect(xdToJSON(xd, true).editorInfo).toBeUndefined()
  })
})

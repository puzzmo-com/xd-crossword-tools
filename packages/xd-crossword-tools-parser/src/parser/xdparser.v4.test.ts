import { describe, it, expect } from "vitest"
import { xdToJSON } from "./xdToJSON"

const puzzle = (clues: string, extra = "") => `## Metadata

Title: v4
${extra}
## Grid

TILE
APEX
C1NE
ODDS

## Clues

${clues}
`

describe("xd v4 clue lines", () => {
  it("ends the body at the first ' ~ ', and reads every answer after it", () => {
    const json = xdToJSON(puzzle(`A6. Sugar ____ ~ CONE ~ CANE`, "Rebus: 1=O|A"))
    const a6 = json.clues.across.find((c) => c.number === 6)!
    expect(a6.body).toBe("Sugar ____")
    expect(a6.answer).toBe("CONE")
    expect(a6.answers).toEqual([{ answer: "CONE" }, { answer: "CANE" }])
  })

  it("only uses the first word of an answer", () => {
    const json = xdToJSON(puzzle(`A1. Mosaic piece ~ TILE (4 letters)`))
    expect(json.clues.across[0].answer).toBe("TILE")
  })

  it("reads a ' ~ ' written as a literal as part of the body", () => {
    const json = xdToJSON(puzzle(`A1. What {\\~\\} means ~ TILE`))
    expect(json.clues.across[0].body).toBe("What {\\~\\} means")
    expect(json.clues.across[0].plain).toBe("What ~ means")
  })

  it("treats clue metadata keys as case-insensitive", () => {
    const json = xdToJSON(puzzle(`A1. Mosaic piece ~ TILE\nA1 ^REFS: A5 D1\nA1 ^Hint: A {/flat/} thing`))
    expect(json.clues.across[0].metadata).toMatchObject({ refs: "A5 D1", hint: "A {/flat/} thing", "hint:plain": "A flat thing" })
  })

  it("reads a ' ~' which ends the line as an empty answer, listed last", () => {
    const json = xdToJSON(
      puzzle(`A1. Mosaic piece ~ TILE ~\nA5. What's uttered by a mime ~   \nA6. Sugar ____ ~ CONE ~ CANE // CO|NE ~`, "Rebus: 1=O|A"),
    )
    expect(json.report.errors).toEqual([])
    const [a1, a5, a6] = json.clues.across
    expect(a1).toMatchObject({ body: "Mosaic piece", answer: "TILE", answers: [{ answer: "TILE" }, { answer: "" }] })
    expect(a5).toMatchObject({ body: "What's uttered by a mime", answer: "", answers: [{ answer: "" }] })
    expect(a6).toMatchObject({ answers: [{ answer: "CONE", splits: [1] }, { answer: "CANE" }, { answer: "" }] })
  })

  it("reads a clue line without a ' ~ ' as a clue with no answer", () => {
    const json = xdToJSON(puzzle(`A1. Mosaic piece\nA5. Peak`))
    expect(json.report.errors).toEqual([])
    expect(json.clues.across.map((c) => [c.body, c.answer, c.answers])).toEqual([
      ["Mosaic piece", "", []],
      ["Peak", "", []],
    ])
  })

  it("reads a number alone as a uniclue, and keeps other references without placing them", () => {
    const json = xdToJSON(
      puzzle(`A1. Mosaic piece ~ TILE

1. Tile and tack ~ TILETACK
1 ^Hint: {/Both/} ways
1-2. A barber's implement ~ RAZOR
Bonus. Spot the theme ~ TILES`),
    )
    expect(json.report.errors).toEqual([])
    expect(json.clues.across.map((c) => c.number)).toEqual([1])
    expect(json.clues.down).toEqual([])
    expect(json.clues.other).toEqual([
      {
        reference: "1",
        number: 1,
        position: { col: 0, index: 0 },
        body: "Tile and tack",
        display: [["text", "Tile and tack"]],
        plain: "Tile and tack",
        answer: "TILETACK",
        answers: [{ answer: "TILETACK" }],
        metadata: {
          hint: "{/Both/} ways",
          "hint:display": [
            ["italics", "Both", [["text", "Both"]]],
            ["text", " ways"],
          ],
          "hint:plain": "Both ways",
        },
      },
      {
        reference: "1-2",
        body: "A barber's implement",
        display: [["text", "A barber's implement"]],
        plain: "A barber's implement",
        answer: "RAZOR",
        answers: [{ answer: "RAZOR" }],
      },
      {
        reference: "Bonus",
        body: "Spot the theme",
        display: [["text", "Spot the theme"]],
        plain: "Spot the theme",
        answer: "TILES",
        answers: [{ answer: "TILES" }],
      },
    ])
  })

  it("errors for a uniclue whose number isn't in the grid", () => {
    const json = xdToJSON(puzzle(`A1. Mosaic piece ~ TILE\n\n40. Nowhere ~ GONE`))
    expect(json.report.errors.map((e) => e.message)).toEqual(["There's no square numbered 40 for the uniclue '40.'"])
    expect(json.clues.other?.[0]).toMatchObject({ reference: "40", number: 40, answer: "GONE" })
  })

  it("only has 'clues.other' when the puzzle has a clue which isn't across or down", () => {
    expect(xdToJSON(puzzle(`A1. Mosaic piece ~ TILE`)).clues).not.toHaveProperty("other")
  })
})

describe("xd v4 metadata", () => {
  it("treats keys as case-insensitive", () => {
    const json = xdToJSON(`## Metadata\n\nTITLE: Upper\nauThor: Mixed\n\n## Grid\n\nAB\n\n## Clues\n\nA1. Hi ~ AB`)
    expect(json.meta.title).toBe("Upper")
    expect(json.meta.author).toBe("Mixed")
  })

  it("errors on a repeated key in strict mode", () => {
    const json = xdToJSON(`## Metadata\n\nTitle: One\ntitle: Two\n\n## Grid\n\nAB\n\n## Clues\n\nA1. Hi ~ AB`, true)
    expect(json.report.errors.map((e) => e.message)).toContain(
      "The metadata field 'title' has already been set, a key can only be used once",
    )
  })
})

describe("xd v4 grids", () => {
  it("reads one codepoint per cell, so emoji can be rebus keys", () => {
    const json = xdToJSON(`## Metadata\n\nRebus: 🐱=CAT\n\n## Grid\n\n🐱S\n\n## Clues\n\nA1. Felines ~ CATS`)
    expect(json.tiles[0]).toEqual([
      { type: "rebus", symbol: "🐱", word: "CAT" },
      { type: "letter", letter: "S" },
    ])
    expect(json.report.errors).toEqual([])
  })

  it("reads '_' as a spacer", () => {
    const json = xdToJSON(`## Metadata\n\nTitle: Spacer\n\n## Grid\n\n_AB\nCD_\n\n## Clues\n\nA1. Hi ~ AB\nA2. Hi ~ CD\n\nD1. Hi ~ AD`)
    expect(json.report.errors).toEqual([])
    expect(json.tiles[0][0]).toEqual({ type: "blank", spacer: true })
    expect(json.clues.across.map((c) => c.answer)).toEqual(["AB", "CD"])
  })

  it("reads v3 'Special' lowercase cells as lowercase letters, with a deprecation", () => {
    const json = xdToJSON(
      `## Metadata\n\nSpecial: circle\n\n## Grid\n\naB\nCd\n\n## Clues\n\nA1. Hi ~ AB\nA3. Hi ~ CD\n\nD1. Hi ~ AC\nD2. Hi ~ BD`,
    )
    expect(json.tiles[0][0]).toMatchObject({ type: "letter", letter: "a" })
    expect(json.design).toBeUndefined()
    expect(json.report.errors).toEqual([])
    expect(json.report.warnings.map((w) => w.message)).toEqual([
      "'Special: circle' with lowercase grid letters is xd v3 syntax, xd v4 reads those as lowercase letters and puts circles and shading in a '## Design' section. xd-crossword-migrator can convert this file.",
    ])
  })
})

describe("split characters", () => {
  const xd = (clue: string, meta = "SplitCharacter: |") => `## Metadata

${meta}

## Grid

OKGO

## Clues

${clue}
`

  it("reads splits from an end-of-line '// ANS|WER' annotation", () => {
    const json = xdToJSON(xd(`A1. Band ~ OKGO // OK|GO`))
    expect(json.report.errors).toEqual([])
    expect(json.report.warnings).toEqual([])
    expect(json.clues.across[0]).toMatchObject({ answer: "OKGO", splits: [1], answers: [{ answer: "OKGO", splits: [1] }] })
  })

  it("uses '|' when the annotation is used without declaring a split character", () => {
    const json = xdToJSON(xd(`A1. Band ~ OKGO // OK|GO`, "Title: No split character"))
    expect(json.clues.across[0]).toMatchObject({ answer: "OKGO", splits: [1] })
  })

  it("errors when the annotation does not spell the answer", () => {
    const json = xdToJSON(xd(`A1. Band ~ OKGO // OK|NO`))
    expect(json.report.errors.map((e) => e.message)).toEqual([
      "'OK|NO' after the '//' does not spell any of the answers (OKGO) once its split characters are removed",
    ])
  })

  it("reads split characters inside a pre-v4 answer as part of the answer, with a deprecation", () => {
    const json = xdToJSON(xd(`A1. Band ~ OK|GO`))
    expect(json.clues.across[0].answer).toBe("OK|GO")
    expect(json.clues.across[0].splits).toBeUndefined()
    expect(json.report.warnings.map((w) => w.message)).toEqual([
      "Split characters inside an answer are pre-v4 Puzzmo xd, in xd v4 they go in an annotation at the end of the line: '~ OKGO // OK|GO'. xd-crossword-migrator can convert this file.",
    ])
  })

  it("applies the annotation to every answer on the line, in any order", () => {
    const json = xdToJSON(xd(`A1. Band ~ OKGO ~ OKAY ~ OOGO // OK|AY OK|GO`, "SplitCharacter: |\nRebus: 1=K|O 2=G|A 3=O|Y"))
    expect(json.clues.across[0].answers).toEqual([{ answer: "OKGO", splits: [1] }, { answer: "OKAY", splits: [1] }, { answer: "OOGO" }])
    expect(json.clues.across[0].splits).toEqual([1])
  })

  it("requires the annotation to come after every answer", () => {
    const json = xdToJSON(xd(`A1. Band ~ OKGO // OK|GO ~ OKAY`))
    expect(json.report.errors.map((e) => e.message)).toEqual([
      "The ' // ' annotation goes at the end of the line, after all of the answers",
    ])
  })

  describe("in squares holding more than one letter", () => {
    const xd = (rebus: string, grid: string, clue: string) => `## Metadata

SplitCharacter: |
Rebus: ${rebus}

## Grid

${grid}

## Clues

${clue}
`

    it("reads a split inside a rebus square as an internal split", () => {
      const json = xdToJSON(xd("1=CEO", "NI1NE", "A1. Well done! ~ NICEONE // NICE|ONE"))
      expect(json.report.errors).toEqual([])
      expect(json.report.warnings).toEqual([])
      expect(json.clues.across[0].splits).toBeUndefined()
      expect(json.clues.across[0]).toMatchObject({
        answer: "NICEONE",
        rebusInternalSplits: { 2: [1] },
        answers: [{ answer: "NICEONE", rebusInternalSplits: { 2: [1] } }],
      })
    })

    it("reads a split inside a Schrödinger square as an internal split, for each of its fills", () => {
      const json = xdToJSON(xd("1=KA|KE", "O1Y", "A1. Fine, or its folksier cousin ~ OKAY ~ OKEY // OK|AY OK|EY"))
      expect(json.report.errors).toEqual([])
      expect(json.clues.across[0].answers).toEqual([
        { answer: "OKAY", rebusInternalSplits: { 1: [0] } },
        { answer: "OKEY", rebusInternalSplits: { 1: [0] } },
      ])
    })

    it("counts every letter of a Schrödinger square when placing a split after it", () => {
      const json = xdToJSON(xd("1=COO|CFO", "1LCAT", "A1. Hip person ~ COOLCAT ~ CFOLCAT // COOL|CAT CFOL|CAT"))
      expect(json.report.errors).toEqual([])
      expect(json.clues.across[0].answers).toEqual([
        { answer: "COOLCAT", splits: [1] },
        { answer: "CFOLCAT", splits: [1] },
      ])
    })

    it("keeps reading an answer written with the square's symbol a character at a time", () => {
      const json = xdToJSON(xd("1=KA|KE", "O1Y", "A1. Fine ~ O1Y ~ OKAY // O|1Y"))
      expect(json.clues.across[0]).toMatchObject({ answer: "O1Y", splits: [0] })
    })
  })
})

describe("editor info for answers", () => {
  it("keeps 'answer:unprocessed' as the first answer with its splits, and the whole text in 'answers:unprocessed'", () => {
    const xd = `## Metadata\n\nSplitCharacter: |\n\n## Grid\n\nOKGO\n\n## Clues\n\nA1. Band ~ OKGO ~ OKAY // OK|GO OK|AY\n`
    const json = xdToJSON(xd, false, true)
    expect(json.clues.across[0].metadata).toMatchObject({
      "answer:unprocessed": "OK|GO",
      "answers:unprocessed": "OKGO ~ OKAY // OK|GO OK|AY",
    })
  })
})

describe("deprecations", () => {
  it("are reported as warnings with their own type", () => {
    const json = xdToJSON(`## Metadata\n\nSplitCharacter: |\n\n## Grid\n\nOKGO\n\n## Clues\n\nA1. Band ~ OK|GO\n`)
    expect(json.report.warnings.map((w) => w.type)).toEqual(["deprecation"])
    expect(json.report.success).toBe(true)
  })
})

describe("design positions", () => {
  it("have a row for every grid row, even when the design grid is shorter", () => {
    const json = xdToJSON(`## Grid\n\nAB\nCD\nEF\n\n## Design\n\nO { decoration: circle }\n\nO.\n`)
    expect(json.design?.positions).toEqual([["O"], [], []])
  })
})

describe("unfilled cells", () => {
  const xd = `## Metadata\n\ntitle: Draft\n\n## Grid\n\nC?NE\n\n## Clues\n\nA1. Sugar ___ ~ C?NE\n`

  it("reads '?' as a letter tile with no letter yet", () => {
    const json = xdToJSON(xd)
    expect(json.report.errors).toEqual([])
    expect(json.report.warnings).toEqual([])
    expect(json.tiles[0][1]).toEqual({ type: "letter", letter: "", unfilled: true })
    // It is still part of the word
    expect(json.clues.across[0]).toMatchObject({ answer: "C?NE", position: { col: 0, index: 0 } })
    expect(json.clues.across[0].tiles).toHaveLength(4)
  })

  it("keeps '?' as an unfilled cell when an older file declared it as a rebus key, with a deprecation", () => {
    const json = xdToJSON(xd.replace("title: Draft", "title: Draft\nRebus: ?=O").replace("~ C?NE", "~ CONE"))
    expect(json.tiles[0][1]).toEqual({ type: "letter", letter: "", unfilled: true })
    expect(json.rebuses).toEqual({})
    expect(json.report.warnings.map((w) => w.type)).toEqual(["deprecation"])
  })
})

describe("characters which can't be rebus keys", () => {
  it("reads an uppercase letter, a block and a spacer as the grid has them, with a deprecation for each", () => {
    const xd = `## Metadata\n\ntitle: Old\nRebus: X=TEN #=O _=E Q=O|E 1=A\n\n## Grid\n\nAX#\nQ_1\n\n## Clues\n\nA1. One ~ AX\n`
    const json = xdToJSON(xd)
    expect(json.tiles[0].map((t) => t.type)).toEqual(["letter", "letter", "blank"])
    expect(json.tiles[1][1]).toEqual({ type: "blank", spacer: true })
    expect(json.tiles[1][2]).toMatchObject({ type: "rebus", word: "A" })
    expect(json.report.warnings.map((w) => w.message)).toEqual([
      "'X' can't be a rebus key in xd v4, where the grid reads it as the letter X. xd-crossword-migrator can move the key to another character.",
      "'#' can't be a rebus key in xd v4, where the grid reads it as a block. xd-crossword-migrator can move the key to another character.",
      "'_' can't be a rebus key in xd v4, where the grid reads it as a spacer. xd-crossword-migrator can move the key to another character.",
      "'Q' can't be a rebus key in xd v4, where the grid reads it as the letter Q. xd-crossword-migrator can move the key to another character.",
    ])
    expect(json.report.warnings.every((w) => w.type === "deprecation")).toBe(true)
  })

  it("is fine with a lowercase letter", () => {
    const json = xdToJSON(`## Metadata\n\ntitle: New\nRebus: x=TEN\n\n## Grid\n\nAx\n\n## Clues\n\nA1. One ~ ATEN\n`)
    expect(json.report.warnings).toEqual([])
    expect(json.tiles[0][1]).toMatchObject({ type: "rebus", word: "TEN" })
  })
})

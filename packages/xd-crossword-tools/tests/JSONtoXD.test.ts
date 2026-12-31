import { readFileSync } from "fs"
import { addSplits, JSONToXD, resolveFullClueAnswer } from "../src/JSONtoXD"
import { designStylesFor, xdToJSON } from "xd-crossword-tools-parser"
import type { Clue, SchrodingerTile } from "xd-crossword-tools-parser"

/*
 * Utilities
 ******************************************************************************/
describe("resolveFullClueAnswer", () => {
  it("Returns the answer for basic clue", () => {
    const clue = {
      body: "to",
      answer: "AT",
      number: 1,
      position: { col: 0, index: 0 },
      tiles: [
        { type: "letter", letter: "A" },
        { type: "letter", letter: "T" },
      ],
      metadata: undefined,
    } as Clue
    expect(resolveFullClueAnswer(clue, "")).toEqual(clue.answer)
  })

  it("Returns answer for rebus clue", () => {
    const clue = {
      body: "to",
      answer: "CAT",
      number: 1,
      position: { col: 0, index: 0 },
      tiles: [
        { type: "letter", letter: "C" },
        { type: "rebus", symbol: "❶", word: "AT" },
      ],
      metadata: undefined,
    } as Clue
    expect(resolveFullClueAnswer(clue, "")).toEqual(clue.answer)
  })

  it("Returns answer for clue with pipes", () => {
    const clue = {
      body: "Band with two words.",
      answer: "OKGO",
      number: 1,
      position: { col: 0, index: 0 },
      tiles: [
        { type: "letter", letter: "O" },
        { type: "letter", letter: "K" },
        { type: "letter", letter: "G" },
        { type: "letter", letter: "O" },
      ],
      metadata: undefined,
      splits: [1],
    } as Clue
    expect(resolveFullClueAnswer(clue, "|")).toEqual("OK|GO")
  })

  it("Returns answer for rebus clue with pipes", () => {
    const clue = {
      body: "Example",
      answer: "TWITCHDOTTV",
      number: 1,
      position: { col: 0, index: 0 },
      tiles: [
        { type: "letter", letter: "T" },
        { type: "letter", letter: "W" },
        { type: "letter", letter: "I" },
        { type: "letter", letter: "T" },
        { type: "letter", letter: "C" },
        { type: "letter", letter: "H" },
        { type: "rebus", symbol: "❶", word: "DOT" },
        { type: "letter", letter: "T" },
        { type: "letter", letter: "V" },
      ],
      metadata: undefined,
      splits: [5, 6, 7],
    } as Clue
    expect(resolveFullClueAnswer(clue, "|")).toEqual("TWITCH|DOT|T|V")
  })

  it("Demonstrates correct pipe position handling with rebus squares", () => {
    // This test demonstrates the correct handling of pipes within rebus squares
    const clue = {
      body: "Not too much!",
      answer: "JUSTASKOSH",
      answers: [{ answer: "JUSTASKOSH" }],
      number: 14,
      position: { col: 0, index: 0 },
      tiles: [
        { type: "letter", letter: "J" },
        { type: "letter", letter: "U" },
        { type: "letter", letter: "S" },
        { type: "rebus", symbol: "❶", word: "TASK" },
        { type: "letter", letter: "O" },
        { type: "letter", letter: "S" },
        { type: "letter", letter: "H" },
      ],
      metadata: undefined,
      display: [["text", "Not too much!"]],
      plain: "Not too much!",
      direction: "across" as const,
      // Internal splits within the rebus at tile position 3
      rebusInternalSplits: { 3: [0, 1] }, // T|A|SK
    } as Clue

    // Should produce JUST|A|SKOSH (perfect internal rebus splits)
    expect(resolveFullClueAnswer(clue, "|")).toEqual("JUST|A|SKOSH")
  })

  it("Returns answer for clue with Schrödinger square", () => {
    const schrodingerTile: SchrodingerTile = { type: "schrodinger", validLetters: ["O", "A"], validRebuses: [] }
    const clue = {
      body: "Sugar ____",
      answer: "CONE",
      answers: [{ answer: "CONE" }],
      number: 6,
      position: { col: 0, index: 8 },
      tiles: [{ type: "letter", letter: "C" }, schrodingerTile, { type: "letter", letter: "N" }, { type: "letter", letter: "E" }],
      direction: "across" as const,
      display: [["text", "Sugar ____"]],
      plain: "Sugar ____",
      metadata: { alt: "CANE" },
    } as Clue
    expect(resolveFullClueAnswer(clue, "")).toEqual("CONE")
  })
})

describe("addSplits", () => {
  it("Returns answer without splits", () => {
    expect(addSplits("SEDIMENT", "|")).toEqual("SEDIMENT")
  })
  it("Returns answer with a split", () => {
    expect(addSplits("OKGO", "|", [1])).toEqual("OK|GO")
  })
  it("Returns answer with multiple splits", () => {
    expect(addSplits("HOHOHO", "|", [1, 3])).toEqual("HO|HO|HO")
  })
})

/*
 * Main
 ******************************************************************************/
describe("JSONtoXD", () => {
  const xd = `
## Metadata\n\n
Title: Square
Author: Orta
Editor: Orta Therox
Date: 2021-03-16
SplitCharacter: |

## Grid\n\n
OKGO
H##B
O##J
H##E
O##C
H##T

## Clues\n\n
A1. Band with two words. ~ OK|GO

D1. Reverse santa. ~ OH|OH|OH
D2. A thing. ~ OBJECT
`

  it("parses splitCharacter correctly", () => {
    const json = xdToJSON(xd)
    const newXD = JSONToXD(json)
    expect(newXD).toMatchInlineSnapshot(`
      "## Metadata

      title: Square
      author: Orta
      date: 2021-03-16
      editor: Orta Therox
      splitcharacter: |

      ## Grid

      OKGO
      H..B
      O..J
      H..E
      O..C
      H..T

      ## Clues

      A1. Band with two words. ~ OKGO // OK|GO

      D1. Reverse santa. ~ OHOHOH // OH|OH|OH
      D2. A thing. ~ OBJECT"
    `)
  })

  it("handles clue meta lines well", () => {
    const xd = `
## Metadata

Title: Square
Author: Orta
Editor: Orta Therox
Date: 2021-03-16


## Grid

BULB
OK#O
L##O
DESK


## Clues

A1. Gardener's concern. ~ BULB
A1 ^hint: Turned on with a flick.

A4. A reasonable statement. ~ OK
A4 ^hint: All __.

A5. The office centerpiece. ~ DESK
A5 ^hint: Fried.

D1. To _ly go. ~ BOLD
D1 ^hint: When you want to make some text stronger.

D2. Bigger than britain. ~ UK
D2 ^hint: A union which left europe.

D3. A conscious tree. ~ BOOK
D3 ^hint: Registering with a restaurant. `

    const json = xdToJSON(xd)
    const newXD = JSONToXD(json)
    expect(newXD).toMatchInlineSnapshot(`
      "## Metadata

      title: Square
      author: Orta
      date: 2021-03-16
      editor: Orta Therox

      ## Grid

      BULB
      OK.O
      L..O
      DESK

      ## Clues

      A1. Gardener's concern. ~ BULB
      A1 ^hint: Turned on with a flick.

      A4. A reasonable statement. ~ OK
      A4 ^hint: All __.

      A5. The office centerpiece. ~ DESK
      A5 ^hint: Fried.


      D1. To _ly go. ~ BOLD
      D1 ^hint: When you want to make some text stronger.

      D2. Bigger than britain. ~ UK
      D2 ^hint: A union which left europe.

      D3. A conscious tree. ~ BOOK
      D3 ^hint: Registering with a restaurant.
      "
    `)
  })

  it("handles design section with more than one element", () => {
    const json = xdToJSON(xd)
    json.design = {
      styles: {
        A: {
          decoration: "circle",
        },
        B: {
          background: "dot",
        },
      },
      positions: [],
    }
    const newXD = JSONToXD(json)
    expect(newXD.split("## Design")[1].trim()).toMatchInlineSnapshot(`
      "A { decoration: circle }
      B { background: dot }

      ....
      .##.
      .##.
      .##.
      .##.
      .##."
    `)
  })

  it("recreates clues for puzzle with rebus", () => {
    const puzzle = `## Metadata

title: Rebus Example
author: Penelope Rudow
date: 2024-01-01
editor: Steve The Cat
rebus: ❶=AT

## Grid

AT
R❶

## Clues

A1. to ~ AT
A3. rodent ~ RAT

D1. the letter r ~ AR
D2. skin ink ~ TAT`

    const json = xdToJSON(puzzle)
    const newXD = JSONToXD(json)
    expect(newXD).toEqual(puzzle)
  })

  it("recreates clues for puzzle with multiple rebuses", () => {
    const puzzle = `## Metadata

title: Rebus Example
author: Penelope Rudow
date: 2024-01-01
editor: Steve The Cat
rebus: ❶=AT ❷=AP

## Grid

AT.CO
R❶.❷E

## Clues

A1. to ~ AT
A3. company ~ CO
A5. rodent ~ RAT
A6. human ~ APE

D1. the letter r ~ AR
D2. skin ink ~ TAT
D3. hat ~ CAP
D4. two vowels ~ OE`

    const json = xdToJSON(puzzle)
    const newXD = JSONToXD(json)
    expect(newXD).toEqual(puzzle)
  })

  it("handles Schrödinger squares correctly", () => {
    const puzzle = `## Metadata

title: Test Schrödinger
author: Test Author
date: 2025-01-01
editor: Test

## Grid

TILE
APEX
C*NE
ODDS

## Clues

A1. Mosaic piece ~ TILE
A5. Pinnacle ~ APEX
A6. Sugar ____ ~ CONE
A6 ^alt: CANE

A7. Chances, in gambling ~ ODDS

D1. Tuesday treat ~ TACO
D2. Apple tech ~ IPOD
D2 ^alt: IPAD

D3. Complement to borrow ~ LEND
D4. Former intimates ~ EXES`

    const json = xdToJSON(puzzle)
    const newXD = JSONToXD(json)

    // Check that the grid contains the * character
    expect(newXD).toContain("C*NE")

    // Check that alt metadata is preserved
    expect(newXD).toContain("A6 ^alt: CANE")
    expect(newXD).toContain("D2 ^alt: IPAD")

    // The output should be equivalent to the input
    expect(newXD).toEqual(puzzle)
  })

  it("round-trips rebus-based Schrödinger with single letters", () => {
    const puzzle = `## Metadata

title: Test Rebus Schrödinger
author: Test Author
date: 2025-01-01
editor: Test
rebus: 1=O|A

## Grid

TILE
APEX
C1NE
ODDS

## Clues

A1. Mosaic piece ~ TILE
A5. Pinnacle ~ APEX
A6. Sugar ____ ~ CONE
A7. Chances, in gambling ~ ODDS

D1. Tuesday treat ~ TACO
D2. Apple tech ~ IPOD
D3. Complement to borrow ~ LEND
D4. Former intimates ~ EXES`

    const json = xdToJSON(puzzle)
    const newXD = JSONToXD(json)

    expect(newXD).toContain("C1NE")
    expect(newXD).not.toContain("C*NE")
    expect(newXD).toEqual(puzzle)
  })

  it("round-trips rebus-based Schrödinger with multi-letter values", () => {
    const puzzle = `## Metadata

title: Multi-letter Schrödinger
author: Test
date: 2025-01-01
editor: Test
rebus: 1=OR|AR

## Grid

TILE
APEX
C1NE
ODDS

## Clues

A1. Mosaic piece ~ TILE
A5. Pinnacle ~ APEX
A6. Sugar ____ ~ CORNE
A7. Chances, in gambling ~ ODDS

D1. Tuesday treat ~ TACO
D2. Apple tech ~ IPORD
D3. Complement to borrow ~ LEND
D4. Former intimates ~ EXES`

    const json = xdToJSON(puzzle)
    const newXD = JSONToXD(json)

    expect(newXD).toContain("C1NE")
    expect(newXD).toEqual(puzzle)
  })

  it("round-trips mixed regular rebuses and Schrödinger rebuses", () => {
    const puzzle = `## Metadata

title: Mixed Rebuses
author: Test
date: 2025-01-01
editor: Test
rebus: 1=O|A 2=XY

## Grid

TILE
APEX
C1N2
ODDS

## Clues

A1. Mosaic piece ~ TILE
A5. Pinnacle ~ APEX
A6. Clue ~ CONXY
A7. Chances, in gambling ~ ODDS

D1. Tuesday treat ~ TACO
D2. Apple tech ~ IPOD
D3. Complement to borrow ~ LEND
D4. Former intimates ~ EXXYS`

    const json = xdToJSON(puzzle)
    const newXD = JSONToXD(json)

    expect(newXD).toContain("C1N2")
    expect(newXD).toContain("rebus: 1=O|A 2=XY")
    expect(newXD).toEqual(puzzle)
  })

  it("Perfect round-trip with pipes within rebus squares", () => {
    // This demonstrates perfect round-trip conversion with internal rebus splits
    const puzzle = `## Metadata

title: Pipe Bug Test
author: Test
date: 2025-01-01
editor: Penelope Rudow
rebus: ❶=TASK
splitcharacter: |

## Grid

JUS❶OSH

## Clues

A1. Not too much! ~ JUSTASKOSH // JUST|A|SKOSH\n\n`

    const json = xdToJSON(puzzle)
    const newXD = JSONToXD(json)

    // Perfect round-trip: internal rebus splits are preserved
    expect(newXD).toEqual(puzzle)
  })

  it("Handles mixed regular and internal rebus splits", () => {
    // Test case with both regular splits and internal rebus splits
    const clue = {
      body: "Mixed example",
      answer: "TWITCHDOTTV",
      answers: [{ answer: "TWITCHDOTTV" }],
      number: 1,
      position: { col: 0, index: 0 },
      tiles: [
        { type: "letter", letter: "T" },
        { type: "letter", letter: "W" },
        { type: "letter", letter: "I" },
        { type: "letter", letter: "T" },
        { type: "letter", letter: "C" },
        { type: "letter", letter: "H" },
        { type: "rebus", symbol: "❶", word: "DOT" },
        { type: "letter", letter: "T" },
        { type: "letter", letter: "V" },
      ],
      metadata: undefined,
      display: [["text", "Mixed example"]],
      plain: "Mixed example",
      direction: "across" as const,
      splits: [5, 6, 7], // Split after TWITCH, after rebus, and after T
      rebusInternalSplits: { 6: [0] }, // D|OT within rebus
    } as Clue

    // Should produce TWITCH|D|OT|T|V
    expect(resolveFullClueAnswer(clue, "|")).toEqual("TWITCH|D|OT|T|V")
  })

  it("round-trips a meta's fields, and a pre-v4 Metapuzzle section as it was written", () => {
    const xd = readFileSync(__dirname + "/v4/design-properties.xd", "utf8").replace(
      "editor: Not set\n",
      "editor: Not set\nmeta: How are the words sorted?\nmeta-answer: In reverse, alphabetically\n",
    )
    const metapuzzle = "## Metapuzzle\n\nHow are the\nwords sorted?\n\n> Alphabetic"
    const json = xdToJSON(`${xd.trimEnd()}\n\n${metapuzzle}\n`, true)
    expect(json.report.errors).toEqual([])

    const roundTripped = JSONToXD(json)
    expect(roundTripped).toContain("meta: How are the words sorted?\nmeta-answer: In reverse, alphabetically\n")
    expect(roundTripped).toContain(metapuzzle)
    expect(JSONToXD(xdToJSON(roundTripped))).toEqual(roundTripped)
  })

  it("unknown section content does not grow through repeated round-trips", () => {
    const puzzle = `## Metadata

title: Round Trip Test
author: Test
date: 2025-01-01
editor: Test

## Grid

BULB
OK.O
L..O
DESK

## Clues

A1. Gardener's concern. ~ BULB
A1 ^hint: Turned on with a flick.

A4. A reasonable statement. ~ OK
A4 ^hint: All __.

A5. The office centerpiece. ~ DESK
A5 ^hint: Fried.


D1. To _ly go. ~ BOLD
D1 ^hint: When you want to make some text stronger.

D2. Bigger than britain. ~ UK
D2 ^hint: A union which left europe.

D3. A conscious tree. ~ BOOK
D3 ^hint: Registering with a restaurant.

## Line Breaks

A1. nbsp:4
D1. wbr:3`

    let xdString = puzzle
    for (let i = 0; i < 10; i++) {
      const json = xdToJSON(xdString)
      // Simulate a clue edit like the studio does
      json.clues.across[0].body = `Gardener's concern (edit ${i}).`
      xdString = JSONToXD(json)
    }

    const finalJSON = xdToJSON(xdString)
    expect(finalJSON.unknownSections["line-breaks"].content).toBe("A1. nbsp:4\nD1. wbr:3")
  })

  it("Handles multiple internal splits in same rebus", () => {
    // Test case with multiple internal splits in the same rebus
    const clue = {
      body: "All internal splits",
      answer: "JUSTASKOSH",
      answers: [{ answer: "JUSTASKOSH" }],
      number: 1,
      position: { col: 0, index: 0 },
      tiles: [
        { type: "letter", letter: "J" },
        { type: "letter", letter: "U" },
        { type: "letter", letter: "S" },
        { type: "rebus", symbol: "❶", word: "TASK" },
        { type: "letter", letter: "O" },
        { type: "letter", letter: "S" },
        { type: "letter", letter: "H" },
      ],
      metadata: undefined,
      display: [["text", "All internal splits"]],
      plain: "All internal splits",
      direction: "across" as const,
      rebusInternalSplits: { 3: [0, 1] },
    } as Clue

    // Should produce JUST|A|SKOSH
    expect(resolveFullClueAnswer(clue, "|")).toEqual("JUST|A|SKOSH")
  })
})

describe("plain", () => {
  const markupXD = `## Metadata

title: Markup
author: Orta
date: 2021-03-16
editor: Not set

## Grid

BULB
OK.O
L..O
DESK

## Clues

A1. Gardener's {*concern*}. ~ BULB
A1 ^hint: Turned on with a {/flick/}.

A4. A {@reasonable | href: https://example.com@} statement. ~ OK
A5. The {!an office desk | src: https://example.com/desk.png!} centerpiece. ~ DESK

D1. To {_ly_} go. ~ BOLD
D2. Bigger than {! | src: https://example.com/flag.png!}. ~ UK
D3. A {#conscious | light: #0f0; dark: #0a0#} tree. ~ BOOK`

  it("flattens markup for consumers which cannot render it", () => {
    const json = xdToJSON(markupXD)

    expect(json.clues.across.map((c) => c.plain)).toEqual([
      "Gardener's concern.",
      "A [reasonable](https://example.com) statement.",
      "The [an office desk] centerpiece.",
    ])
    expect(json.clues.down.map((c) => c.plain)).toEqual(["To ly go.", "Bigger than [image].", "A conscious tree."])
    expect(json.clues.across[0].metadata!["hint:plain"]).toBe("Turned on with a flick.")
  })

  it("does not affect the xd → JSON → xd roundtrip", () => {
    const json = xdToJSON(markupXD)
    expect(JSONToXD(json)).toEqual(markupXD)
  })
})

describe("xd v4", () => {
  it("round-trips a v4 file through JSON and back", () => {
    const xd = readFileSync(__dirname + "/v4/round-trip.xd", "utf8")
    const json = xdToJSON(xd, true)
    expect(json.report.errors).toEqual([])
    expect(json.report.warnings).toEqual([])
    expect(JSONToXD(json)).toEqual(xd.trimEnd() + "\n")
  })

  it("round-trips a Media section, its refs and clips", () => {
    const xd = readFileSync(__dirname + "/v4/media.xd", "utf8")
    const json = xdToJSON(xd, true)
    expect(json.report.errors).toEqual([])
    expect(json.report.warnings).toEqual([])
    expect(JSONToXD(json)).toEqual(xd)
  })

  it("round-trips empty answers, clues without answers, uniclues and other references", () => {
    const xd = readFileSync(__dirname + "/v4/clues.xd", "utf8")
    const json = xdToJSON(xd, true)
    expect(json.report.errors).toEqual([])
    expect(json.report.warnings).toEqual([])
    expect(json.clues.across.map((c) => c.answers.map((a) => a.answer))).toEqual([["CAT", ""], [], [""]])
    expect(json.clues.other?.map((c) => c.reference)).toEqual(["1", "1-2", "Bonus"])
    expect(JSONToXD(json).trimEnd()).toEqual(xd.trimEnd())
  })

  it("round-trips colors, a styled block and design variants", () => {
    const xd = readFileSync(__dirname + "/v4/design-variants.xd", "utf8")
    const json = xdToJSON(xd, true)
    expect(json.report.errors).toEqual([])
    expect(json.report.warnings).toEqual([])
    expect(json.design?.variants?.map((v) => v.modes.join(" "))).toEqual(["dark", "solved", "dark solved"])
    expect(JSONToXD(json)).toEqual(xd)
  })

  it("round-trips a Grid definition, which a variant can change", () => {
    const xd = readFileSync(__dirname + "/v4/design-grid.xd", "utf8")
    const json = xdToJSON(xd, true)
    expect(json.report.errors).toEqual([])
    expect(json.report.warnings).toEqual([])
    expect(designStylesFor(json.design!, { dark: true }).Grid).toEqual({ "line-color": "#5C5030", "outline-color": "#1F4E9C" })
    expect(JSONToXD(json)).toEqual(xd)
  })

  it("round-trips the rest of the design properties, and escaped quotes", () => {
    const xd = readFileSync(__dirname + "/v4/design-properties.xd", "utf8")
    const json = xdToJSON(xd, true)
    expect(json.report.errors).toEqual([])
    expect(json.report.warnings).toEqual([])
    expect(json.clues.across[0].display[1]).toEqual(["img", "https://example.com/who's;asleep.png", "the cat who's asleep", false, "20"])
    expect(JSONToXD(json)).toEqual(xd)
  })

  it("round-trips clue metadata, which is xdown unless it's refs or a cite", () => {
    const xd = readFileSync(__dirname + "/v4/clue-metadata.xd", "utf8")
    const json = xdToJSON(xd, true)
    expect(json.report.errors).toEqual([])
    expect(json.report.warnings).toEqual([])

    const cat = json.clues.across[0].metadata!
    const taxi = json.clues.down[0].metadata!
    expect(cat["hint:plain"]).toEqual("It purrs")
    expect(cat["revealer:display"]).toEqual([
      ["text", "C(A)T, "],
      ["bold", "literally", [["text", "literally"]]],
    ])
    expect(taxi["credit:display"][1]).toEqual(["link", "Orta", "https://example.com/it's-orta", [["text", "Orta"]]])
    expect(taxi["credit:plain"]).toEqual("From [Orta](https://example.com/it's-orta), * and all")
    expect(taxi["year:plain"]).toEqual("1984")
    expect(cat).toMatchObject({ refs: "A3 D1", cite: "https://example.com/{*cats*}" })
    expect(Object.keys(cat).filter((k) => /^(refs|cite):/.test(k))).toEqual([])

    expect(JSONToXD(json).trimEnd()).toEqual(xd.trimEnd())
  })

  it("writes Media after every other section", () => {
    const xd = readFileSync(__dirname + "/v4/media.xd", "utf8").replace("## Notes", "## Credits\n\nThanks\n\n## Notes")
    const headers = JSONToXD(xdToJSON(xd)).match(/^## .*/gm)!
    expect(headers).toContain("## Credits")
    expect(headers[headers.length - 1]).toBe("## Media")
  })

  it("round-trips splits which fall inside a rebus or Schrödinger square", () => {
    const xd = readFileSync(__dirname + "/v4/splits-in-squares.xd", "utf8")
    const json = xdToJSON(xd, true)
    expect(json.report.errors).toEqual([])
    expect(json.report.warnings).toEqual([])

    // The pipes land inside a square, so they describe where a word ends rather than a tile boundary
    expect(json.clues.across[0]).toMatchObject({ answer: "NICEONE", rebusInternalSplits: { 2: [1] } })
    expect(json.clues.across[1].answers).toEqual([
      { answer: "OKAY", rebusInternalSplits: { 1: [0] } },
      { answer: "OKEY", rebusInternalSplits: { 1: [0] } },
    ])

    const roundTripped = JSONToXD(json)
    expect(roundTripped.trimEnd()).toEqual(xd.trimEnd())
    expect(xdToJSON(roundTripped, true).clues).toEqual(json.clues)
  })
})

import { readFileSync } from "fs"
import { createRequire } from "module"
import { join } from "path"
import { describe, it, expect } from "vitest"
// The parser is only a dev dependency, it checks that the migrated files read as v4
import { designStylesFor, xdToJSON, type CrosswordJSON } from "xd-crossword-tools-parser"
import { migrateXDToV4 } from "./migrateXDToV4"

/** 14.2.0, the last parser which only read pre-v4 xd */
const v14: { xdToJSON: (xd: string) => any } = createRequire(import.meta.url)("xd-crossword-tools-parser-v14")

const fixture = (name: string) => readFileSync(join(__dirname, "fixtures", name), "utf8")

/** The parts of a parse which describe the puzzle, rather than how the file was written */
const puzzle = (json: CrosswordJSON) => ({
  tiles: json.tiles.map((row) =>
    row.map((t) => (t.type === "schrodinger" ? { type: t.type, validOptions: [...(t.validOptions || [])].sort() } : t.type === "rebus" ? { type: "rebus", word: t.word } : t)),
  ),
  clues: [...json.clues.across, ...json.clues.down].map((c) => ({
    direction: c.direction,
    number: c.number,
    answers: c.answers.map((a) => a.answer).sort(),
    display: c.display,
    hint: c.metadata?.["hint:display"],
  })),
  design: json.design && Object.fromEntries(
    json.design.positions.flatMap((row, y) => row.map((char, x) => [`${y},${x}`, char && json.design!.styles[char]])).filter(([_, s]) => s),
  ),
  notes: json.notes,
})

describe("migrateXDToV4", () => {
  const legacy = fixture("inputs/pre-v4-puzzmo.xd")

  it("converts a pre-v4 Puzzmo file to v4", async () => {
    await expect(migrateXDToV4(legacy)).toMatchFileSnapshot("./fixtures/outputs/pre-v4-puzzmo-migrated.xd")
  })

  it("leaves a v4 file's Media section, refs and clips alone", () => {
    const media = fixture("v4/media.xd")
    expect(migrateXDToV4(media)).toEqual(media)

    // A pre-v4 link in the same clue means its markup is written out again
    const mixed = media.replace("Name this kind of poem: ", "Name {@this|https://example.com@} ").replace("Pictured: ", "{@Pictured|https://example.com@} ")
    const migrated = migrateXDToV4(mixed)
    expect(migrated).toContain("{%{/Listen/} closely | ref: poem; type: audio%}")
    expect(migrated).toContain("{!A small winged mammal | ref: bat; width: 20; display: block!}")
  })

  it("escapes '{%' which was text before v4", () => {
    const migrated = migrateXDToV4(fixture("v4/media.xd").replace("Ship's front", "About {%5%} of a ship"))
    const json = xdToJSON(migrated, true)
    expect(json.report.errors).toEqual([])
    expect(json.clues.down[0].plain).toBe("About {%5%} of a ship")
  })

  it("escapes a span type xd doesn't define, which was text before v4 but which v4 shows as its content", () => {
    const xd = fixture("v4/media.xd")
    const migrated = migrateXDToV4(xd.replace("Ship's front", "About {$5$} of a {#ship#}"))
    expect(migrated).toContain("About {\\{\\}$5$} of a {\\{\\}#ship#}")
    expect(xdToJSON(migrated, true).clues.down[0].plain).toBe("About {$5$} of a {#ship#}")

    // One with attributes is from v4, so it's left alone
    const v4 = xd.replace("Ship's front", "About {$5 | currency: usd$} of a ship")
    expect(migrateXDToV4(v4)).toEqual(v4)
  })

  it("removes comments", () => {
    expect(legacy).toContain("<!--")
    expect(migrateXDToV4(legacy)).not.toContain("<!--")
  })

  it("produces a file which parses without any deprecation warnings", () => {
    expect(xdToJSON(legacy).report.warnings.length).toBeGreaterThan(0)

    const json = xdToJSON(migrateXDToV4(legacy), true)
    expect(json.report.errors).toEqual([])
    expect(json.report.warnings).toEqual([])
  })


  it("leaves a v4 file unchanged", () => {
    // This one uses titlecase keys, by default they are written in lowercase
    const v4 = fixture("outputs/explicit-alpha-bits.xd")
    expect(migrateXDToV4(v4, { keyCase: "titlecase" })).toEqual(v4)
    expect(migrateXDToV4(v4)).toEqual(v4.replace(/^(Title|Author|Copyright|Description):/gm, (k) => k.toLowerCase()))

    const migrated = migrateXDToV4(legacy)
    expect(migrateXDToV4(migrated)).toEqual(migrated)
  })

  it("adds headers to a file with implicit sections", () => {
    expect(migrateXDToV4(fixture("inputs/alpha-bits.xd"), { keyCase: "titlecase" })).toEqual(fixture("outputs/explicit-alpha-bits.xd"))
  })

  it("writes metadata keys in lowercase, or titlecase when asked", () => {
    const xd = (lines: string[], hint: string) =>
      `## Metadata\n\n${lines.join("\n")}\nO { background: circle }\n\n## Grid\n\nAB\n\n## Clues\n\nA1. Pair ~ AB\nA1 ${hint}\nA1 ^refS: D1\n`
    const original = xd(["Title: Keys", "AUTHOR: Orta", "splitcharacter: |", "hintEditor: Someone", "META-ANSWER: ON THE NOSE"], "^Hint: Two letters")

    // A line in the metadata which isn't a field, like a design rule, is left as it is
    const lower = xd(["title: Keys", "author: Orta", "splitcharacter: |", "hinteditor: Someone", "meta-answer: ON THE NOSE"], "^hint: Two letters").replace("^refS:", "^refs:")
    expect(migrateXDToV4(original)).toEqual(lower)
    expect(migrateXDToV4(lower)).toEqual(lower)

    const title = xd(["Title: Keys", "Author: Orta", "SplitCharacter: |", "HintEditor: Someone", "Meta-Answer: ON THE NOSE"], "^Hint: Two letters").replace("^refS:", "^Refs:")
    expect(migrateXDToV4(original, { keyCase: "titlecase" })).toEqual(title)
    expect(migrateXDToV4(title, { keyCase: "titlecase" })).toEqual(title)
    expect(migrateXDToV4(lower, { keyCase: "titlecase" })).toEqual(title)
  })

  it("turns repeated rebus keys into '|' options", () => {
    const xd = `## Metadata

title: Rebus Schrödinger
rebus: 1=O 1=A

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
D4. Former intimates ~ EXES
`
    const migrated = migrateXDToV4(xd)
    expect(migrated).toEqual(xd.replace("rebus: 1=O 1=A", "rebus: 1=O|A"))
    expect(xdToJSON(xd).report.warnings.map((w) => w.type)).toEqual(["deprecation"])
    expect(xdToJSON(migrated).report.warnings).toEqual([])
    expect(xdToJSON(migrated).tiles[2][1]).toMatchObject({ type: "schrodinger", validOptions: ["O", "A"] })
  })

  it("splits up rebus rules joined with ',', and escapes values v4 would read differently", () => {
    const xd = (rebus: string) => `## Metadata\n\nrebus: ${rebus}\n\n## Grid\n\n12\n3.\n\n## Clues\n\nA1. Mix ~ OILWATER\n`
    const migrated = migrateXDToV4(xd("1=OIL,2=WATER 3=|"))
    expect(migrated).toEqual(xd("1=OIL 2=WATER 3=\\|"))

    const json = xdToJSON(migrated)
    expect(json.report.errors).toEqual([])
    expect(json.report.warnings).toEqual([])
    expect(json.rebuses).toEqual({ 1: "OIL", 2: "WATER", 3: "|" })
  })

  it("turns an empty rebus value into '()', which is how 14.x read it", () => {
    const xd = (rebus: string) => `## Metadata\n\nrebus: ${rebus}\n\n## Grid\n\nEGO2\n\n## Clues\n\nA1. Selves, or a self ~ EGOS\n`
    const migrated = migrateXDToV4(xd("2=S 2="))
    expect(migrated).toEqual(xd("2=S|()"))
    expect(xdToJSON(migrated).report.warnings).toEqual([])
    expect(xdToJSON(migrated).tiles[0][3]).toMatchObject({ type: "schrodinger", validOptions: ["S", ""] })
    expect(xdToJSON(migrateXDToV4(xd("2="))).tiles[0][3]).toEqual({ type: "rebus", symbol: "2", word: "" })
  })

  it("leaves a rebus field it can't read as written, rather than lose a rule", () => {
    const xd = `## Metadata\n\nrebus: 1=O 1=A 23=XY|Z\n\n## Grid\n\nC1NE\n\n## Clues\n\nA1. Sugar ____ ~ CONE ~ CANE\n`
    expect(migrateXDToV4(xd)).toEqual(xd)
  })

  it("gives pre-v4 Puzzmo '*' squares a rebus key, and moves '^alt' answers onto the clue line", () => {
    const migrated = migrateXDToV4(legacy)
    expect(migrated).toContain("rebus: ❶=O|A\n")
    expect(migrated).toContain("C❶NE\n")
    expect(migrated).toContain("A6. Sugar ____ ~ CONE ~ CANE\n")
    expect(migrated).toContain("D2. Apple tech ~ IPOD ~ IPAD\n")
    expect(migrated).not.toContain("^alt")
  })

  it("spells out rebuses which an answer wrote with their key", () => {
    const xd = `## Metadata\n\ntitle: Rebus inside\nrebus: 1=AR 2=OR\n\n## Grid\n\nTILE\nAPEX\nC*NE\nODDS\n\n## Clues\n\nA6. Sugar ____ ~ C1NE\nA6 ^alt: C2NE\n`
    const migrated = migrateXDToV4(xd)
    expect(migrated).toContain("rebus: 1=AR 2=OR ❶=AR|OR\n")
    expect(migrated).toContain("C❶NE\n")
    expect(migrated).toContain("A6. Sugar ____ ~ CARNE ~ CORNE\n")
  })

  describe("with linkSchrodingerSquares", () => {
    // GOLD or BLUE across, and each down has the letter of one of them
    const goldBlue = `## Metadata

title: Gold or blue

## Grid

****
AREA
SEAL
HAYS

## Clues

A1. Medal colour ~ GOLD
A1 ^alt: BLUE
A5. Region ~ AREA
A6. Arctic swimmer ~ SEAL
A7. Barn bales ~ HAYS

D1. Cut ~ GASH
D1 ^alt: BASH
D2. Second down ~ OREA
D2 ^alt: LREA
D3. Third down ~ LEAY
D3 ^alt: UEAY
D4. Fourth down ~ DALS
D4 ^alt: EALS
`

    it("links the '*' squares of a word, which Puzzmo's player matches up by position", () => {
      expect(migrateXDToV4(goldBlue)).toContain("rebus: ❶=G|B ❷=O|L ❸=L|U ❹=D|E\n")

      const migrated = migrateXDToV4(goldBlue, { linkSchrodingerSquares: true })
      expect(migrated).toContain("rebus: ❶❷❸❹=GOLD|BLUE\n")
      expect(migrated).toContain("\n❶❷❸❹\n")
      expect(migrated).toContain("A1. Medal colour ~ GOLD ~ BLUE\n")
      expect(migrated).toContain("D1. Cut ~ GASH ~ BASH\n")

      const json = xdToJSON(migrated)
      expect(json.report.errors).toEqual([])
      expect(json.tiles[0].map((t) => t.type === "schrodinger" && [t.validOptions, t.linked])).toEqual([
        [["G", "B"], "❶❷❸❹"],
        [["O", "L"], "❶❷❸❹"],
        [["L", "U"], "❶❷❸❹"],
        [["D", "E"], "❶❷❸❹"],
      ])
    })

    it("links squares joined through a crossing word", () => {
      // Each across word has one '*' square, and the down word goes through both
      const xd = `## Metadata\n\ntitle: Crossing\n\n## Grid\n\nC*T\nAXA\nB*B\n\n## Clues\n\nA1. Pet ~ CAT\nA1 ^alt: COT\nA4. Middle ~ AXA\nA5. Bottom ~ BIB\nA5 ^alt: BOB\n\nD1. Taxi ~ CAB\nD2. Middle ~ AXI\nD2 ^alt: OXO\nD3. Bill ~ TAB\n`
      const migrated = migrateXDToV4(xd, { linkSchrodingerSquares: true })
      expect(migrated).toContain("rebus: ❶❷=AI|OO\n")
      expect(migrated).toContain("\nC❶T\nAXA\nB❷B\n")
      expect(xdToJSON(migrated).report.errors).toEqual([])
    })

    it("leaves squares with different numbers of options with a key each", () => {
      const xd = `## Metadata\n\ntitle: Uneven\n\n## Grid\n\n**\nAB\n\n## Clues\n\nA1. Top ~ OX\nA1 ^alt: AY\nA1 ^alt2: UY\nA3. Bottom ~ AB\n\nD1. Left ~ OA\nD2. Right ~ XB\n`
      expect(migrateXDToV4(xd, { linkSchrodingerSquares: true })).toContain("rebus: ❶=O|A|U ❷=X|Y\n")
    })

    it("leaves a '*' square on its own with its own key", () => {
      expect(migrateXDToV4(legacy, { linkSchrodingerSquares: true })).toEqual(migrateXDToV4(legacy))
    })
  })

  it("copies sections it doesn't know about as they are", () => {
    const unknown = `## Metapuzzle\n\n> What connects them?\n  {weird} ~ formatting\n\n## Puzzmo Extras\n\nsome: thing\nA1. Not a clue ~ NOPE\n`
    expect(migrateXDToV4(legacy + "\n" + unknown)).toEqual(migrateXDToV4(legacy) + "\n" + unknown)
  })

  it("reads a v4 clue line with many answers as answers, not as a pre-v4 body", () => {
    const xd = `## Metadata

rebus: 1=O|A

## Grid

C1NE

## Clues

A1. Sugar ____ ~ CONE ~ CANE
`
    expect(migrateXDToV4(xd)).toEqual(xd)
  })

  it("escapes a '~' at either end of a clue body, which v4 would read as the answer separator", () => {
    const xd = `## Metadata

title: Tildes

## Grid

TILDE
.....
ESC..
.....
ESC..

## Clues

A1. ~ ~ TILDE
A2. ~ neighbor ~ ESC
A3. Key above ~ ~ ESC
`
    const migrated = migrateXDToV4(xd)
    expect(migrated).toContain("A1. {\\~\\} ~ TILDE\nA2. {\\~\\} neighbor ~ ESC\nA3. Key above {\\~\\} ~ ESC\n")

    // 14.x, which these files were written for, reads the same clues as v4 does now
    const clues = (json: any) => json.clues.across.map((c: any) => ({ display: c.display, answer: c.answer }))
    expect(clues(xdToJSON(migrated))).toEqual(clues(v14.xdToJSON(xd)))
    expect(migrateXDToV4(migrated)).toEqual(migrated)
  })

  it("converts an image written without square brackets, which is how the pre-v4 docs had it", () => {
    const xd = `## Metadata

Title: Images

## Grid

OKGO

## Clues

A1. {!https://cdn.puzzmo.com/game-assets/california-bear.svg|a bear!} Band ~ OKGO
`
    const migrated = migrateXDToV4(xd)
    expect(migrated).toContain("A1. {!a bear | src: https://cdn.puzzmo.com/game-assets/california-bear.svg!} Band ~ OKGO\n")
    expect(xdToJSON(migrated).report.warnings).toEqual([])
    expect(xdToJSON(migrated).clues.across[0].display[0]).toEqual([
      "img",
      "https://cdn.puzzmo.com/game-assets/california-bear.svg",
      "a bear",
      false,
    ])
  })

  it("quotes an image's src when an apostrophe in it would hide the attributes after it", () => {
    const src = "https://example.com/who's-asleep.png"
    const xd = `## Metadata

Title: Images

## Grid

OKGO

## Clues

A1. {![${src}|asleep|20]!} Band ~ OKGO
`
    const migrated = migrateXDToV4(xd)
    expect(migrated).toContain(`A1. {!asleep | src: "${src}"; width: 20!} Band ~ OKGO`)
    expect(xdToJSON(migrated).clues.across[0].display[0]).toEqual(v14.xdToJSON(xd).clues.across[0].display[0])
    expect(migrateXDToV4(migrated)).toEqual(migrated)
  })

  it("migrates the markup in any clue metadata, apart from refs, cites and alt answers", () => {
    const xd = `## Metadata

Title: Clue metadata

## Grid

OKGO

## Clues

A1. Band ~ OKGO
A1 ^Hint: {@Treadmills|https://example.com@}
A1 ^Credit: {@Orta|https://example.com@}
A1 ^Cite: {@Orta|https://example.com@}
A1 ^Refs: A1
`
    const migrated = migrateXDToV4(xd)
    expect(migrated).toContain(`A1 ^hint: {@Treadmills | href: https://example.com@}
A1 ^credit: {@Orta | href: https://example.com@}
A1 ^cite: {@Orta|https://example.com@}
A1 ^refs: A1
`)
    expect(xdToJSON(migrated).report.warnings).toEqual([])
    expect(migrateXDToV4(migrated)).toEqual(migrated)
  })

  it("moves split characters out of the answer and into an annotation", () => {
    const xd = `## Metadata

SplitCharacter: |

## Grid

OKGO

## Clues

A1. Band ~ OK|GO
`
    const migrated = migrateXDToV4(xd)
    expect(migrated).toContain("A1. Band ~ OKGO // OK|GO\n")
    expect(migrateXDToV4(xd.replace("~ OK|GO", "~ OK|GO ~ OK|AY (alt)"))).toContain("A1. Band ~ OKGO ~ OKAY (alt) // OK|GO OK|AY\n")
    expect(xdToJSON(migrated).report.warnings).toEqual([])
    expect(xdToJSON(migrated).clues.across[0].splits).toEqual([1])
  })

  it("creates a design section for v3 Special cells when there isn't one", () => {
    const xd = `## Metadata

Title: Shaded
Special: shaded

## Grid

aB
Cd

## Clues

A1. First ~ AB
A3. Second ~ CD

D1. Third ~ AC
D2. Fourth ~ BD
`
    const migrated = migrateXDToV4(xd)
    expect(migrated).toMatchInlineSnapshot(`
      "## Metadata

      title: Shaded

      ## Grid

      AB
      CD

      ## Clues

      A1. First ~ AB
      A3. Second ~ CD

      D1. Third ~ AC
      D2. Fourth ~ BD

      ## Design

      S { background: shaded }

      S.
      .S
      "
    `)
    const json = xdToJSON(migrated)
    expect(json.report.warnings).toEqual([])
    expect(json.design?.positions).toEqual([["S"], [undefined, "S"]])
  })

  it("moves pre-v4 Puzzmo design properties to v4, with a dark variant for dark colors", () => {
    const xd = `## Metadata

title: Colors

## Grid

AB
CD

## Clues

A1. First ~ AB
A3. Second ~ CD

D1. Third ~ AC
D2. Fourth ~ BD

## Design

O { background: circle }
R { background-light: #FF69B4; background-dark: #C71585 }
G { background-light: #00FF00 }
S { background: shade }

OR
GS
`
    const migrated = migrateXDToV4(xd)
    expect(migrated.slice(migrated.indexOf("## Design"))).toMatchInlineSnapshot(`
      "## Design

      O { decoration: circle }
      R { background: #FF69B4 }
      G { background: #00FF00 }
      S { background: shaded }

      OR
      GS

      ## Design: dark

      R { background: #C71585 }
      G { background: none }
      "
    `)

    const json = xdToJSON(migrated)
    expect(json.report.errors).toEqual([])
    expect(json.report.warnings).toEqual([])
    expect(designStylesFor(json.design!, { dark: true })).toEqual({ O: { decoration: "circle" }, R: { background: "#C71585" }, G: {}, S: { background: "shaded" } })
    expect(migrateXDToV4(migrated)).toEqual(migrated)
  })

  it("leaves a v4 design with variants alone", () => {
    const v4 = fixture("v4/design-variants.xd")
    expect(migrateXDToV4(v4)).toEqual(v4)
  })

  it("leaves empty answers, clues without answers, uniclues and other references alone", () => {
    const v4 = fixture("v4/clues.xd")
    expect(migrateXDToV4(v4)).toEqual(v4)
  })
})

describe("migrateXDToV4 with Windows line endings", () => {
  it("keeps '\\r\\n' on every line, including the ones it rewrites", () => {
    const legacy = fixture("inputs/pre-v4-puzzmo.xd").replace(/\n/g, "\r\n")
    const migrated = migrateXDToV4(legacy)
    expect(migrated.replace(/\r\n/g, "")).not.toContain("\n")
    expect(migrated).toEqual(migrateXDToV4(fixture("inputs/pre-v4-puzzmo.xd")).replace(/\n/g, "\r\n"))
    expect(migrateXDToV4(migrated)).toEqual(migrated)
  })
})

describe("migrateXDToV4 and '?'", () => {
  it("leaves unfilled cells alone", () => {
    const xd = `## Metadata\n\ntitle: Draft\n\n## Grid\n\nC?NE\n\n## Clues\n\nA1. Sugar ___ ~ C?NE\n`
    expect(migrateXDToV4(xd)).toEqual(xd)
  })

  it("moves a '?' rebus key to an unused character, as '?' is reserved for unfilled cells", () => {
    const xd = `## Metadata\n\ntitle: Old\nrebus: ?=HEART 2=X?Y\n\n## Grid\n\n?S2\n\n## Clues\n\nA1. Lonely ~ HEARTSX?Y\n`
    const migrated = migrateXDToV4(xd)
    expect(migrated).toContain("rebus: ❶=HEART 2=X?Y\n")
    expect(migrated).toContain("\n❶S2\n")
    expect(xdToJSON(migrated).report.warnings).toEqual([])
    expect(xdToJSON(migrated).tiles[0][0]).toEqual({ type: "rebus", symbol: "❶", word: "HEART" })
  })
})

describe("migrateXDToV4 and comments", () => {
  it("are removed, as xd has no comments", () => {
    const original = `Title: Square
Author: Orta
Editor: Orta Therox
Date: 2021-03-16


BULB
OK#O
L##O
DESK


A1. Gardener's concern. ~ BULB
A4. A reasonable statement. ~ OK
A5. The office centerpiece. ~ DESK

D1. To _ly go. ~ BOLD
D2. Bigger than britain. ~ UK
D3. A conscious tree. ~ BOOK`

    const comments = `Title: Square
Author: Orta
Editor: Orta Therox
Date: 2021-03-16


<!-- A comment -->
BULB
OK#O
L##O
DESK


A1. Gardener's concern. ~ BULB
A4. A reasonable statement. ~ OK
A5. The office centerpiece. ~ DESK

<!-- A multiline comment
A1. Gardener's concern. ~ BULB
A4. A reasonable statement. ~ OK
A5. The office centerpiece. ~ DESK
-->
D1. To _ly go. ~ BOLD
D2. Bigger than britain. ~ UK
D3. A conscious tree. ~ BOOK
`

    expect(xdToJSON(migrateXDToV4(comments)).clues).toEqual(xdToJSON(original).clues)
    expect(migrateXDToV4(comments)).not.toContain("<!--")
  })
})

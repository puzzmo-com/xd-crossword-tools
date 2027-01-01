import { xdToJSON } from "./xdToJSON"
import { readFileSync } from "fs"

it("lints for words being included in the answer", () => {
  const xd = readFileSync("./packages/xd-crossword-tools/tests/puz/alpha-bits.xd", "utf8")
  const originalClue = "A1. Captain of the Pequod ~ AHAB"
  const newMDClue = "A1. ahab of the Pequod ~ AHAB"

  const json = xdToJSON(xd.replace(originalClue, newMDClue), true, true)

  expect(json.report.success).toBeTruthy()
  expect(json.report.warnings).toMatchInlineSnapshot(`[]`)
})

it("lints to note that you should have a colon in the hint for multi-word answers", () => {
  const xd = readFileSync("./packages/xd-crossword-tools/tests/puz/alpha-bits.xd", "utf8")

  const originalClue = "A1. Captain of the Pequod ~ AHAB"
  const newMDClue = "A1. Captain of the Pequod ~ AH|AB\nA1 ^Hint: Turned on to illuminate a room."

  const originalMeta = "Description: N/A"
  const newMeta = "Description: N/A\nsplitcharacter: |"

  const json = xdToJSON(xd.replace(originalClue, newMDClue).replace(originalMeta, newMeta), true, true)

  expect(json.report.success).toBeTruthy()
  expect(json.report.warnings).toMatchInlineSnapshot(`[]`)
})

describe("emoji in cells", () => {
  const emojiXD = (grid: string, start = "....", rebus = "") => `## Metadata

title: Emoji
author: Steve
${rebus}

## Grid

${grid}

## Clues

A1. Light ~ BULB

## Start

${start}
`

  const errorsFor = (xd: string) => xdToJSON(xd, true).report.errors.map(({ message, position, length }) => ({ message, position, length }))

  it("errors on a multi-code-point emoji typed straight into the Grid", () => {
    expect(errorsFor(emojiXD("B🏖️LB"))).toMatchInlineSnapshot(`
      [
        {
          "length": 3,
          "message": "'🏖️' is made of more than one character, so the Grid would split it across cells. Declare it as a rebus instead, e.g. 'rebus: 1=🏖️', and use '1' in the Grid and Start",
          "position": {
            "col": 1,
            "index": 8,
          },
        },
      ]
    `)
  })

  it("errors on a multi-code-point emoji typed straight into Start", () => {
    expect(errorsFor(emojiXD("B1LB", ".🏖️..", "rebus: 1=🏖️"))).toMatchInlineSnapshot(`
      [
        {
          "length": 3,
          "message": "'🏖️' is made of more than one character, so the Start would split it across cells. Declare it as a rebus instead, e.g. 'rebus: 1=🏖️', and use '1' in the Grid and Start",
          "position": {
            "col": 1,
            "index": 16,
          },
        },
      ]
    `)
  })

  it("flags skin tones, ZWJ sequences, flags and keycaps", () => {
    const messages = errorsFor(emojiXD("👍🏽👨‍👩‍👧🇺🇸1️⃣")).map((e) => e.message.split("'")[1])
    expect(messages).toEqual(["👍🏽", "👨‍👩‍👧", "🇺🇸", "1️⃣"])
  })

  it("allows a single-code-point emoji as a rebus key, and an emoji declared as a rebus", () => {
    expect(errorsFor(emojiXD("B🔑LB", "....", "rebus: 🔑=U"))).toEqual([])
    expect(errorsFor(emojiXD("B1LB", ".1..", "rebus: 1=🏖️"))).toEqual([])
  })

  it("only lints in strict mode", () => {
    expect(xdToJSON(emojiXD("B🏖️LB")).report.errors).toEqual([])
  })
})

describe("Start matching the solution", () => {
  const startXD = (grid: string, start: string, rebus = "") => `## Metadata

title: Start
author: Steve
${rebus}

## Grid

${grid}

## Clues

A1. Light ~ BULB

## Start

${start}
`

  const warningsFor = (xd: string) =>
    xdToJSON(xd, true)
      .report.warnings.filter((w) => w.type === "syntax")
      .map(({ message, position, length }) => ({ message, position, length }))

  it("allows Start letters, rebus symbols and rebus words that match the solution", () => {
    expect(warningsFor(startXD("BULB", ".U.b"))).toEqual([])
    expect(warningsFor(startXD("B1LB", ".1..", "rebus: 1=🏖️"))).toEqual([])
    expect(warningsFor(startXD("B1LB", ".🔑..", "rebus: 1=🔑"))).toEqual([])
  })

  it("warns when Start doesn't match the solution", () => {
    expect(warningsFor(startXD("B1L#", ".XAZK", "rebus: 1=🏖️"))).toMatchInlineSnapshot(`
      [
        {
          "length": 1,
          "message": "Start has 'X' where the Grid has the rebus '1' (🏖️)",
          "position": {
            "col": 1,
            "index": 16,
          },
        },
        {
          "length": 1,
          "message": "Start has 'A' where the Grid has 'L'",
          "position": {
            "col": 2,
            "index": 16,
          },
        },
        {
          "length": 1,
          "message": "Start has 'Z' on a black square",
          "position": {
            "col": 3,
            "index": 16,
          },
        },
        {
          "length": 1,
          "message": "Start has 'K' outside the Grid",
          "position": {
            "col": 4,
            "index": 16,
          },
        },
      ]
    `)
  })

  it("leaves a Start row with a split emoji to its error", () => {
    expect(warningsFor(startXD("B1LB", ".🏖️..", "rebus: 1=🏖️"))).toEqual([])
  })

  it("only warns in strict mode", () => {
    expect(xdToJSON(startXD("BULB", ".X..")).report.warnings).toEqual([])
  })
})

describe("undeclared rebus keys", () => {
  // Only A-Z are letters in an xd v4 grid, every other character is a rebus key which the Rebus field declares
  const xd = (topRow: string, meta = "") => `## Metadata

title: Keys
${meta}

## Grid

${topRow}
TEE

## Clues

A1. Bashful ~ SHY
A4. Golf pegs ~ TEE
`
  const errorsFor = (input: string) =>
    xdToJSON(input, true).report.errors.map(({ message, position, length }) => ({ message, position, length }))

  it("errors for a key the Rebus field doesn't declare, pointing at its first cell", () => {
    expect(errorsFor(xd("S/Y"))).toEqual([
      {
        message:
          "The grid has '/', which is a rebus key as only A-Z are letters, but the Rebus field doesn't declare it. Declare it, like 'Rebus: /=/', or use a letter",
        position: { col: 1, index: 7 },
        length: 1,
      },
    ])
    expect(errorsFor(xd("S/Y", "rebus: /=H"))).toEqual([])
  })

  it("reports each character once, with how many cells have it", () => {
    const errors = errorsFor(xd("  ÑÑ1"))
    expect(errors.map((e) => [e.message.split(",")[0], e.position])).toEqual([
      ["The grid has 'Ñ' (in 2 cells)", { col: 2, index: 7 }],
      ["The grid has '1'", { col: 4, index: 7 }],
    ])
  })

  it("explains lowercase letters and spaces", () => {
    expect(errorsFor(xd("SxY")).map((e) => e.message)).toEqual([
      "The grid has 'x', which is a rebus key in xd v4 as only A-Z are letters, and the Rebus field doesn't declare it. Use 'X', and a '## Design' section for a circled or shaded square",
    ])
    expect(errorsFor(xd("S Y")).map((e) => e.message)).toEqual([
      "The grid has a space, which isn't a cell: use '#' or '.' for a block, or '_' for a square which doesn't exist",
    ])
  })

  it("allows blocks, spacers and unfilled cells", () => {
    const gridErrors = (input: string) => errorsFor(input).filter((e) => e.message.startsWith("The grid has"))
    for (const char of ["#", ".", "_", "?"]) expect(gridErrors(xd(`S${char}Y`))).toEqual([])
  })

  it("leaves pre-v4 '*' squares and 'Special' lowercase cells to their deprecation warnings", () => {
    expect(errorsFor(xd("S*Y"))).toEqual([])
    expect(errorsFor(xd("ShY", "special: circle"))).toEqual([])
  })

  it("only errors in strict mode, so published puzzles keep parsing", () => {
    expect(xdToJSON(xd("S/Y")).report.errors).toEqual([])
  })
})

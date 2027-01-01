import { xdToJSON } from "./xdToJSON"
import { designStylesFor, parseDesignRules, serializeDesignRules } from "./design"

describe("design rules", () => {
  it("Multiline works", () => {
    const xd = wrapStyle(`
O { decoration: circle }
`)

    const { design } = xdToJSON(xd, false)
    expect(design?.styles).toMatchInlineSnapshot(`
    {
      "O": {
        "decoration": "circle",
      },
    }
  `)
    expect(design?.positions.length).toBeGreaterThan(0)
  })

  it("Single line works", () => {
    const xd = wrapStyle(`
  O { decoration: circle }  `)

    const { design } = xdToJSON(xd, false)
    expect(design?.styles).toMatchInlineSnapshot(`
    {
      "O": {
        "decoration": "circle",
      },
    }
  `)
    expect(design?.positions.length).toBeGreaterThan(0)
  })

  it("handles multiple rules", () => {
    const xd = wrapStyle(`
    O { decoration: circle; foreground: hello }    `)

    const { design } = xdToJSON(xd, false)
    expect(design?.styles).toMatchInlineSnapshot(`
    {
      "O": {
        "decoration": "circle",
        "foreground": "hello",
      },
    }
  `)
    expect(design?.positions.length).toBeGreaterThan(0)
  })

  it("handles same line rules but different style", () => {
    const xd = wrapStyle(`
      O { decoration: circle; foreground: hello }
            `)

    const { design } = xdToJSON(xd, false)
    expect(design?.styles).toMatchInlineSnapshot(`
    {
      "O": {
        "decoration": "circle",
        "foreground": "hello",
      },
    }
  `)
    expect(design?.positions.length).toBeGreaterThan(0)
  })

  it("handles same line rules but different style", () => {
    const xd = wrapStyle(`
        O { decoration: circle; foreground: hello }
        V { decoration: circle; foreground: hello }
                `)

    const { design } = xdToJSON(xd, false)
    expect(design?.styles).toMatchInlineSnapshot(`
    {
      "O": {
        "decoration": "circle",
        "foreground": "hello",
      },
      "V": {
        "decoration": "circle",
        "foreground": "hello",
      },
    }
  `)
    expect(design?.positions.length).toBeGreaterThan(0)
  })

  it("handles dashes fine", () => {
    const xd = wrapStyle(`
          O { border-right: circle; border-left: dot; }          `)

    const { design } = xdToJSON(xd, false)
    expect(design?.styles).toMatchInlineSnapshot(`
{
  "O": {
    "border-left": "dot",
    "border-right": "circle",
  },
}
`)
    expect(design?.positions.length).toBeGreaterThan(0)
  })

  it("warns that the <style> tag is pre-v4, and reads it by the v4 rules", () => {
    const { report, design } = xdToJSON(wrapStyle(`<style>O { decoration: circle }</style>`), false)
    expect(report.warnings.map((w) => w.message)).toContainEqual(expect.stringContaining("'<style>' is from pre-v4 Puzzmo xd"))
    // The tag becomes part of the selector, so there's no 'O' style
    expect(design?.styles.O).toBeUndefined()
  })
})

it("errors when there are no style definitions", () => {
  const { report } = xdToJSON(wrapStyle(``), false)
  expect(report.errors.map((e) => e.message)).toEqual([
    "This design section has no style definitions, it should start with rules like 'O { decoration: circle }'",
  ])
})

describe("Grid", () => {
  const xd = (rules: string, grid = "O.\n..") =>
    `## Metadata\n\ntitle: Grid\n\n## Grid\n\nAB\nCD\n\n## Clues\n\nA1. One ~ AB\nA3. Two ~ CD\n\nD1. Three ~ AC\nD2. Four ~ BD\n\n## Design\n\n${rules}\n\n${grid}\n`

  it("is the whole grid's definition, which marks no cells", () => {
    const json = xdToJSON(xd("Grid { line-color: #F5E6A3; outline-color: #1F4E9C }\nO { decoration: circle }"), true)
    expect(json.report.errors).toEqual([])
    expect(json.report.warnings).toEqual([])
    expect(json.design?.styles.Grid).toEqual({ "line-color": "#F5E6A3", "outline-color": "#1F4E9C" })
    expect(json.design?.positions).toEqual([["O"], []])
  })

  it("keeps a 'line-color: none', which is a grid with no lines", () => {
    const json = xdToJSON(xd("Grid { line-color: none; block-color: #000080 }") + "\n## Design: dark\n\nGrid { block-color: none }\n")
    expect(designStylesFor(json.design!, { dark: true }).Grid).toEqual({ "line-color": "none" })
  })

  it("can be the only definition", () => {
    expect(xdToJSON(xd("Grid { block-color: #000080 }", "..\n.."), true).report.errors).toEqual([])
  })

  it("warns about a property which belongs to the other", () => {
    const json = xdToJSON(xd("Grid { decoration: circle; line-color: none }\nO { block-color: #000000 }"), true)
    expect(json.report.warnings.map((w) => [w.code, w.message])).toEqual([
      [
        "design-property",
        "'decoration' is a property of a cell, so it does nothing on Grid. Grid has 'line-color', 'outline-color', 'block-color'",
      ],
      ["design-property", "'block-color' is a property of the whole grid, it goes in a 'Grid { block-color: #000000 }' definition"],
    ])
  })

  it("checks its colors", () => {
    const json = xdToJSON(xd("Grid { line-color: blue }"), true)
    expect(json.report.warnings.map((w) => w.message)).toEqual([
      "The Grid's 'line-color: blue' isn't a color xd reads, which is '#' and six or eight hex digits, like '#FF69B4'",
    ])
  })
})

describe("the design grid", () => {
  const xd = (grid: string) =>
    `## Grid\n\nAB\nCD\n\n## Clues\n\nA1. One ~ AB\nA3. Two ~ CD\n\nD1. Three ~ AC\nD2. Four ~ BD\n\n## Design\n\nO { decoration: circle }\n${grid}`
  const shape = "The Design section's grid should be the same size as the puzzle's grid, with a character for every cell"

  it("is the same shape as the puzzle's", () => {
    expect(xdToJSON(xd("\nO.\n..\n")).report.errors).toEqual([])
    for (const grid of ["\nO.\n", "\nO..\n...\n", "\nO.\n..\n..\n"])
      expect(
        xdToJSON(xd(grid)).report.errors.map((e) => e.message),
        grid,
      ).toEqual([shape])
    expect(xdToJSON(xd("")).report.errors.map((e) => e.code)).toEqual(["design-grid-shape"])
  })
})

it("ignores a selector which xd doesn't define, and warns about it in strict mode", () => {
  const xd = wrapStyle(`OO { decoration: circle }`)
  expect(xdToJSON(xd, false).report.errors).toEqual([])
  expect(xdToJSON(xd, true).report.warnings.map((w) => [w.code, w.message])).toContainEqual([
    "design-selector",
    "'OO' isn't a selector xd defines, so a reader ignores its definition. A style is one character, and 'Grid' is for the whole grid",
  ])
})

describe("xd v4 design sections", () => {
  it("reads rules without a <style> tag, and the grid starts after the last rule", () => {
    const { design, report } = xdToJSON(
      wrapStyle(`O { decoration: circle }
S { background: shaded }`),
      false,
    )
    expect(report.errors).toEqual([])
    expect(report.warnings).toEqual([])
    expect(design?.styles).toEqual({ O: { decoration: "circle" }, S: { background: "shaded" } })
    expect(design?.positions[5][11]).toBe("O")
    expect(design?.positions.length).toBe(15)
  })

  it("does not need a blank line between the rules and the grid", () => {
    const xd = `## Grid

AB
CD

## Design

O { decoration: circle }
O.
.O
`
    const { design } = xdToJSON(xd, false)
    expect(design?.positions).toEqual([["O"], [undefined, "O"]])
  })

  it("reads rules over many lines", () => {
    const { styles, errors } = parseDesignRules(`A {
  decoration: circle;
  border-top: true;
}`)
    expect(errors).toEqual([])
    expect(styles).toEqual({ A: { decoration: "circle", "border-top": "true" } })
  })

  it("merges re-opened selectors", () => {
    expect(parseDesignRules(`A { decoration: circle }\nA { border-top: true }`).styles).toEqual({
      A: { decoration: "circle", "border-top": "true" },
    })
  })

  it("re-opens one selector from a comma rule without changing the others", () => {
    const { styles, errors } = parseDesignRules(`A, B { background: shaded }\nA { background: #FF69B4; border-top: true }`)
    expect(errors).toEqual([])
    expect(styles).toEqual({
      A: { background: "#FF69B4", "border-top": "true" },
      B: { background: "shaded" },
    })
  })

  it("opens many selectors with a comma", () => {
    expect(parseDesignRules(`A, B { decoration: circle }`).styles).toEqual({ A: { decoration: "circle" }, B: { decoration: "circle" } })
  })

  it("allows an optional trailing semicolon", () => {
    expect(parseDesignRules(`A { decoration: circle; }`).styles).toEqual({ A: { decoration: "circle" } })
  })

  it("keeps whitespace within a value", () => {
    expect(parseDesignRules(`B { background-size: 2 2 }`).styles).toEqual({ B: { "background-size": "2 2" } })
  })

  it("does not split on delimiters inside quoted values", () => {
    const { styles, errors } = parseDesignRules(
      `A { background-image: url('data:image/png;base64,iVBORw0KGgo='); background-size: 2 2 }\nB { background-image: url('https://example.com/petal.png') }`,
    )
    expect(errors).toEqual([])
    expect(styles).toEqual({
      A: { "background-image": "url('data:image/png;base64,iVBORw0KGgo=')", "background-size": "2 2" },
      B: { "background-image": "url('https://example.com/petal.png')" },
    })
  })

  it("rejects a comma inside a rule body", () => {
    expect(parseDesignRules(`B { background-size: 2, 2 }`).errors).toEqual([
      "Commas are not allowed inside style rules, use semicolons (;) to separate properties: 'background-size: 2, 2'",
    ])
  })

  it("treats selectors as case-sensitive", () => {
    expect(parseDesignRules(`a { decoration: circle }\nA { background: shaded }`).styles).toEqual({
      a: { decoration: "circle" },
      A: { background: "shaded" },
    })
  })
})

describe("design variants", () => {
  const withVariants = (
    variants: string,
    design = `R { decoration: circle; background: #FF69B4 }\nW { background: #000000; color: #FFFFFF }`,
  ) => `## Grid

CAT
A.A
BET

## Clues

A1. Feline ~ CAT
A3. Wager ~ BET

D1. Taxi ~ CAB
D2. Tit for ___ ~ TAT

## Design

${design}

R.R
.W.
.C.

${variants}`

  it("reads '## Design: dark' sections as variants, leaving the design's grid alone", () => {
    const { design, report } = xdToJSON(
      withVariants(`## Design: dark\n\nR { background: #C71585 }\n\n## Design: Solved  DARK\n\nC { decoration: circle }\n`),
    )
    expect(report.errors).toEqual([])
    expect(report.warnings).toEqual([])
    expect(design?.positions).toEqual([
      ["R", undefined, "R"],
      [undefined, "W"],
      [undefined, "C"],
    ])
    expect(design?.variants).toEqual([
      { modes: ["dark"], styles: { R: { background: "#C71585" } } },
      { modes: ["solved", "dark"], styles: { C: { decoration: "circle" } } },
    ])
  })

  it("gives the styles for a reader's modes, applying dark, then solved, then dark solved", () => {
    const { design } = xdToJSON(
      withVariants(`## Design: dark solved

C { background: #444444 }
W { color: #EEEEEE }

## Design: solved

C { decoration: circle; background: #CCCCCC }
W { color: #999999 }

## Design: dark

R { background: #C71585 }
W { background: none; color: none }
`),
    )
    expect(designStylesFor(design!)).toEqual({
      R: { decoration: "circle", background: "#FF69B4" },
      W: { background: "#000000", color: "#FFFFFF" },
    })
    expect(designStylesFor(design!, { dark: true })).toEqual({ R: { decoration: "circle", background: "#C71585" }, W: {} })
    expect(designStylesFor(design!, { solved: true })).toEqual({
      R: { decoration: "circle", background: "#FF69B4" },
      W: { background: "#000000", color: "#999999" },
      C: { decoration: "circle", background: "#CCCCCC" },
    })
    expect(designStylesFor(design!, { dark: true, solved: true })).toEqual({
      R: { decoration: "circle", background: "#C71585" },
      W: { color: "#EEEEEE" },
      C: { decoration: "circle", background: "#444444" },
    })
    // The design itself isn't changed
    expect(design!.styles.W).toEqual({ background: "#000000", color: "#FFFFFF" })
  })

  it("skips a variant with a mode it doesn't know", () => {
    const { design, report } = xdToJSON(withVariants(`## Design: dark print\n\nR { background: #C71585 }\n`))
    expect(report.errors).toEqual([])
    expect(design?.variants).toEqual([{ modes: ["dark", "print"], styles: { R: { background: "#C71585" } } }])
    expect(designStylesFor(design!, { dark: true }).R).toEqual({ decoration: "circle", background: "#FF69B4" })
  })

  it("errors for a variant which marks cells, has no modes, or has no Design section", () => {
    const marks = xdToJSON(withVariants(`## Design: dark\n\nR { background: #C71585 }\n\nR..\n`))
    expect(marks.report.errors.map((e) => e.message)).toEqual([
      "A design variant only changes styles, it can't mark cells: the Design section's grid says which cells have a style",
    ])
    // The Design section's grid is unchanged
    expect(marks.design?.positions[0]).toEqual(["R", undefined, "R"])

    const noModes = xdToJSON(withVariants(`## Design:\n\nR { background: #C71585 }\n`))
    expect(noModes.report.errors.map((e) => e.message)).toEqual([
      "A design variant's heading needs its modes after the ':', like '## Design: dark'",
    ])

    const noDesign = xdToJSON(`## Grid\n\nAB\n\n## Clues\n\nA1. Hi ~ AB\n\n## Design: dark\n\nA { background: #000000 }\n`)
    expect(noDesign.report.errors.map((e) => e.message)).toEqual([
      "A '## Design: dark' section changes the styles of the Design section, which this file doesn't have",
    ])
  })

  it("warns in strict mode about values xd doesn't read, in the design and its variants", () => {
    const xd = withVariants(
      `## Design: dark\n\nR { background: red; color: none }\n`,
      `R { decoration: square; background: #F69 }\nW { color: #ABCDEF; background: shaded; border-top: true }`,
    )
    expect(xdToJSON(xd).report.warnings).toEqual([])
    expect(xdToJSON(xd, true).report.warnings.map((w) => w.message)).toEqual([
      "The 'R' style's 'decoration: square' isn't one xd reads, which is 'circle' or 'none'",
      "The 'R' style's 'background: #F69' isn't a color xd reads, which is '#' and six or eight hex digits, like '#FF69B4', or 'shaded'",
      "The 'R' style's 'background: red' isn't a color xd reads, which is '#' and six or eight hex digits, like '#FF69B4', or 'shaded'",
    ])
  })

  it("reads colors with alpha, and a color for circles and borders", () => {
    const xd = withVariants(
      "",
      `R { decoration: circle; decoration-color: #FF69B480; border-top: #C71585 }\nW { background: #00000080; color: #FFFFFFFF; border-left: true }`,
    )
    expect(xdToJSON(xd, true).report.warnings).toEqual([])

    const wrong = withVariants("", `R { decoration-color: pink; border-top: #C7158 }\nW { border-left: thick }`)
    expect(xdToJSON(wrong, true).report.warnings.map((w) => w.message)).toEqual([
      "The 'R' style's 'decoration-color: pink' isn't a color xd reads, which is '#' and six or eight hex digits, like '#FF69B4'",
      "The 'R' style's 'border-top: #C7158' isn't a color xd reads, which is '#' and six or eight hex digits, like '#FF69B4', or 'true'",
      "The 'W' style's 'border-left: thick' isn't a color xd reads, which is '#' and six or eight hex digits, like '#FF69B4', or 'true'",
    ])
  })

  it("warns about pre-v4 Puzzmo properties", () => {
    const { report } = xdToJSON(withVariants("", `R { background: circle }\nW { background-light: #000000; background-dark: #FFFFFF }`))
    expect(report.warnings.map((w) => w.message)).toEqual([
      "'background: circle' is from pre-v4 Puzzmo xd, xd v4 circles a cell with 'decoration: circle'. xd-crossword-migrator can convert this file.",
      "'background-light' and 'background-dark' are from pre-v4 Puzzmo xd, xd v4 colors a cell with 'background: #RRGGBB', and a '## Design: dark' section gives the color for a dark theme. xd-crossword-migrator can convert this file.",
    ])
  })
})

const wrapStyle = (style: string) => `
## Metadata
## Grid
## Design

${style}

....###...#....
....##....#....
....#.....#....
............###
...#....##....#
......#....O...
##...#....#O...
..O....#...O...
..O.#....#.O.##
..O.....#..O...
#.OO.##....#O..
###O........O..
...O#.....#.O..
...O#....##.O..
...O#...###.O..
`

const throwsWithError = (xd: string, strict = true) => {
  try {
    xdToJSON(xd, strict)
  } catch (error) {
    return JSON.parse(JSON.stringify(error))
  }
  expect("This should have failed")
}

describe("serializeDesignRules", () => {
  it("groups properties shared by the same selectors, keeping the selector characters", () => {
    const styles = {
      A: { decoration: "circle", "border-top": "true" },
      B: { decoration: "circle" },
      C: { decoration: "circle", "border-top": "true" },
      Z: { background: "#FF0000", color: "#990000" },
    }
    const css = serializeDesignRules(styles)
    expect(css).toBe(`A, B, C { decoration: circle }
A, C { border-top: true }
Z { background: #FF0000; color: #990000 }`)
    expect(parseDesignRules(css).styles).toEqual(styles)
  })

  it("writes the same rules for the same styles, whichever way they were written", () => {
    const grouped = parseDesignRules(`A, B { decoration: circle }\nA { border-top: true }`).styles
    const separate = parseDesignRules(`A { decoration: circle; border-top: true }\nB { decoration: circle }`).styles
    expect(serializeDesignRules(grouped)).toBe(serializeDesignRules(separate))
  })

  it("keeps selectors with no properties", () => {
    expect(serializeDesignRules({ A: { decoration: "circle" }, X: {} })).toBe(`A { decoration: circle }\nX {}`)
    expect(parseDesignRules(`A { decoration: circle }\nX {}`).styles).toEqual({ A: { decoration: "circle" }, X: {} })
  })

  it("quotes values which need it", () => {
    const styles = { P: { "background-image": "url('data:image/png;base64,abc=')", "background-size": "2 2" } }
    expect(parseDesignRules(serializeDesignRules(styles)).styles).toEqual(styles)
  })
})

describe("large design sections", () => {
  it("parses many data URI images quickly", () => {
    const uri = "data:image/png;base64," + "A".repeat(50_000)
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
    const rules = [...letters].map((c) => `${c} {\n  background-image: url('${uri}');\n  background-size: 1 1\n}`).join("\n")
    const xd = `## Grid\n\nAB\n\n## Design\n\n${rules}\n\nAB\n`

    const start = performance.now()
    const json = xdToJSON(xd)
    expect(performance.now() - start).toBeLessThan(500)
    expect(Object.keys(json.design!.styles)).toHaveLength(52)
    expect(json.design!.positions).toEqual([["A", "B"]])
  })

  it("reads escaped quotes and backslashes in a quoted value", () => {
    const rules = String.raw`A { background-image: url('https://a.b/it\'s}.png'); label: 'it\'s; "it"' }
B { label: "a\\"; decoration: circle }`
    const { styles, errors } = parseDesignRules(rules)
    expect(errors).toEqual([])
    expect(styles).toEqual({
      A: { "background-image": String.raw`url('https://a.b/it\'s}.png')`, label: `it's; "it"` },
      B: { label: "a\\", decoration: "circle" },
    })
    expect(parseDesignRules(serializeDesignRules(styles)).styles).toEqual(styles)
  })

  it("quotes values which a rule couldn't have as they are", () => {
    const styles = { A: { label: "it's" }, B: { label: "a, b" }, C: { label: `it's "a\\"` } }
    const rules = serializeDesignRules(styles)
    expect(rules.split("\n")).toEqual([`A { label: "it's" }`, `B { label: 'a, b' }`, String.raw`C { label: 'it\'s "a\\"' }`])
    expect(parseDesignRules(rules)).toEqual({ styles, errors: [], unknownSelectors: [] })
  })

  it("does not end a rule at a '}' inside a quoted value", () => {
    const json = xdToJSON(`## Grid\n\nAB\n\n## Design\n\nA {\n  background-image: url('data:x;y}z');\n  bar-top: true\n}\n\nA.\n`)
    expect(json.design?.styles).toEqual({ A: { "background-image": "url('data:x;y}z')", "bar-top": "true" } })
    expect(json.design?.positions).toEqual([["A"]])
  })
})

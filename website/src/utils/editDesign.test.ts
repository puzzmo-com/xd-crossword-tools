import { readFileSync, readdirSync } from "fs"
import { join } from "path"
import { describe, expect, it } from "vitest"
import { designStylesFor, JSONToXD, xdToJSON } from "xd-crossword-tools"
import {
  addDesign,
  addImage,
  changeSquares,
  paint,
  removeStyle,
  renameStyle,
  resetProperties,
  setGridProperties,
  setImage,
  setLook,
  setProperties,
  styleChars,
  type Square,
} from "./editDesign"

const fixtures = join(__dirname, "../../../packages/xd-crossword-tools/tests/v4")
const fixture = (name: string) => readFileSync(join(fixtures, name), "utf8")
const properties = fixture("design-properties.xd")
const variants = fixture("design-variants.xd")

/** The lines which an edit took out and put in */
const changes = (before: string, after: string) => {
  const [a, b] = [before.split("\n"), after.split("\n")]
  let start = 0
  while (start < a.length && a[start] === b[start]) start++
  let end = 0
  while (end < Math.min(a.length, b.length) - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  return [...a.slice(start, a.length - end).map((l) => `- ${l}`), ...b.slice(start, b.length - end).map((l) => `+ ${l}`)]
}

const errors = (xd: string) => xdToJSON(xd, true, true).report.errors.map((e) => e.message)

describe("setting properties", () => {
  it("only changes that style's rule", () => {
    const xd = setProperties(variants, "R", { background: "#00FF00" })
    expect(changes(variants, xd)).toEqual([
      "- R { decoration: circle; background: #FF69B4 }",
      "+ R { decoration: circle; background: #00FF00 }",
    ])
    expect(setProperties(xd, "R", { background: "#FF69B4" })).toBe(variants)
  })

  it("removes one which is turned off", () => {
    expect(changes(variants, setProperties(variants, "R", { decoration: undefined }))).toEqual([
      "- R { decoration: circle; background: #FF69B4 }",
      "+ R { background: #FF69B4 }",
    ])
  })

  it("leaves the styles which shared its rule as they were", () => {
    const xd = variants.replace(
      "R { decoration: circle; background: #FF69B4 }",
      "R, Q { decoration: circle }\nQ,R {\n  background: #FF69B4;\n}",
    )
    expect(changes(xd, setProperties(xd, "R", { color: "#FFFFFF" }))).toEqual([
      "- R, Q { decoration: circle }",
      "- Q,R {",
      "+ Q { decoration: circle }",
      "+ R { decoration: circle; background: #FF69B4; color: #FFFFFF }",
      "+ Q {",
    ])
  })

  it("isn't confused by a quoted URL", () => {
    const xd = setProperties(properties, "Q", { "background-size": "2 1" })
    expect(changes(properties, xd)).toEqual([
      `- Q { background-image: url("https://example.com/\\"quoted\\".png") }`,
      `+ Q { background-image: url("https://example.com/\\"quoted\\".png"); background-size: 2 1 }`,
    ])
    expect(setProperties(properties, "F", { "foreground-size": "2 2" })).toBe(properties)
  })

  it("adds a rule for a new style after the others", () => {
    expect(changes(variants, setProperties(variants, "A", { background: "shaded" }))).toEqual(["+ A { background: shaded }"])
  })
})

describe("variants", () => {
  it("sets a property for one, and unsets it when it's the same as the design's", () => {
    const xd = setProperties(variants, "R", { background: "#111111" }, ["dark"])
    expect(changes(variants, xd)).toEqual(["- R { background: #C71585 }", "+ R { background: #111111 }"])
    expect(changes(variants, setProperties(variants, "R", { background: "#FF69B4" }, ["dark"]))).toEqual(["- R { background: #C71585 }"])
  })

  it("turns off a property which the design has with none", () => {
    const xd = setProperties(variants, "R", { decoration: undefined }, ["solved"])
    expect(changes(variants, xd)).toEqual(["+ R { decoration: none }"])
    expect(designStylesFor(xdToJSON(xd).design!, { solved: true }).R).toEqual({ background: "#FF69B4" })
  })

  it("inherits from each of the modes for a variant with both", () => {
    // C is only circled once it's solved
    expect(changes(variants, setProperties(variants, "C", { decoration: undefined }, ["dark", "solved"]))).toEqual([
      "- C { background: #444444 }",
      "+ C { background: #444444; decoration: none }",
    ])
  })

  it("adds the section, and removes it once it's empty", () => {
    const xd = setProperties(properties, "O", { decoration: undefined }, ["solved"])
    expect(changes(properties, xd)).toEqual(["+ ## Design: solved", "+ ", "+ O { decoration: none }", "+ "])
    expect(setProperties(xd, "O", { decoration: "circle" }, ["solved"])).toBe(properties)
  })
})

describe("painting", () => {
  it("only changes the rows it paints", () => {
    const xd = paint(variants, [[0, 1], [2, 0]], "W") // prettier-ignore
    expect(changes(variants, xd)).toEqual(["- R.R", "- .W.", "- .C.", "+ RWR", "+ .W.", "+ WC."])
    expect(paint(xd, [[0, 1], [2, 0]], undefined)).toBe(variants) // prettier-ignore
  })

  it("puts a block back how the file has them", () => {
    expect(paint(paint(properties, [[1, 1]], "B"), [[1, 1]], undefined)).toBe(properties)
    const [puzzle, design] = addDesign(fixture("barred-rebus.xd"), "O", {}).split("## Design")
    const dots = `${puzzle}## Design${design.replace(/#/g, ".")}`
    expect(paint(paint(dots, [[0, 0]], "O"), [[0, 0]], undefined)).toBe(dots)
  })

  it("fills out a grid which is too small", () => {
    const short = properties.replace("O.B\n.#.\nFQ.", "O.B\n.#")
    expect(changes(short, paint(short, [[1, 2]], "O"))).toEqual(["- .#", "+ .#O", "+ ..."])
    const none = properties.replace("\n\nO.B\n.#.\nFQ.\n", "\n")
    expect(changes(none, paint(none, [[1, 2]], "O"))).toEqual(["+ ...", "+ .#O", "+ ...", "+ "])
  })
})

describe("styles", () => {
  it("starts a design in a file without one, and removes it again", () => {
    for (const name of readdirSync(fixtures).filter((f) => !xdToJSON(fixture(f)).design)) {
      const before = fixture(name)
      const xd = addDesign(before, "O", { decoration: "circle" })
      expect(errors(xd), name).toEqual(errors(before))
      expect(xdToJSON(xd).design?.styles, name).toEqual({ O: { decoration: "circle" } })
      expect(addDesign(xd, "O", {}), name).toBe(xd)
      expect(xdToJSON(paint(xd, [[0, 0]], "O")).design?.positions[0][0], name).toBe("O")
      expect(xdToJSON(removeStyle(paint(xd, [[0, 0]], "O"), "O")), name).toEqual(xdToJSON(before))
    }
  })

  it("adds headings when the file has none", () => {
    const xd = addDesign("title: Tiny\nauthor: Me\n\n\nAB\nCD\n\n\nA1. One ~ AB\nA3. Two ~ CD\n\nD1. Three ~ AC\nD2. Four ~ BD\n", "O", {
      decoration: "circle",
    })
    expect(xd).toContain("## Design\n\nO { decoration: circle }\n\n..\n..\n")
    expect(errors(xd)).toEqual([])
  })

  it("removes a style everywhere", () => {
    const xd = removeStyle(variants, "C")
    expect(xd).not.toMatch(/^C \{|^\.C\.|solved/m)
    expect(styleChars(xdToJSON(xd).design!)).toEqual(["R", "W"])
    expect(errors(xd)).toEqual([])
    // C only has rules in the variants, which still need a style in the design
    expect(xdToJSON(removeStyle(removeStyle(variants, "R"), "W")).design?.styles).toEqual({ C: {} })
  })

  it("renames a style everywhere", () => {
    const xd = renameStyle(variants, "R", "é")
    expect(changes(variants, xd).filter((l) => /R|é/.test(l))).toEqual([
      "- R { decoration: circle; background: #FF69B4 }",
      "- R.R",
      "- R { background: #C71585 }",
      "+ é { decoration: circle; background: #FF69B4 }",
      "+ é.é",
      "+ é { background: #C71585 }",
    ])
    expect(renameStyle(xd, "é", "R")).toBe(variants)
  })
})

describe("the whole grid", () => {
  const grid = fixture("design-grid.xd")

  it("starts a design for it in a file without one, and removes it again", () => {
    for (const name of readdirSync(fixtures).filter((f) => !xdToJSON(fixture(f)).design)) {
      const before = fixture(name)
      const xd = setGridProperties(before, { "block-color": "#1F4E9C" })
      expect(errors(xd), name).toEqual(errors(before))
      expect(xdToJSON(xd).design?.styles, name).toEqual({ Grid: { "block-color": "#1F4E9C" } })
      expect(xdToJSON(setGridProperties(xd, { "block-color": undefined })), name).toEqual(xdToJSON(before))
    }
  })

  it("only changes its rule", () => {
    expect(changes(grid, setGridProperties(grid, { "line-color": "none" }))).toEqual([
      "- Grid { line-color: #F5E6A3; outline-color: #1F4E9C; block-color: #1F4E9C }",
      "+ Grid { line-color: none; outline-color: #1F4E9C; block-color: #1F4E9C }",
    ])
    expect(changes(grid, setGridProperties(grid, { "line-color": "#F5E6A3" }, ["dark"]))).toEqual([
      "- Grid { line-color: #5C5030; block-color: none }",
      "+ Grid { block-color: none }",
    ])
  })

  it("drops its rule when it has nothing left, but not a variant's", () => {
    const off = { "line-color": undefined, "outline-color": undefined, "block-color": undefined }
    const xd = setGridProperties(grid, off)
    expect(xd).not.toMatch(/^Grid \{.*#1F4E9C/m)
    expect(xdToJSON(xd).design?.variants?.[0].styles.Grid).toEqual({ "line-color": "#5C5030", "block-color": "none" })
    expect(errors(xd)).toEqual([])
    expect(xdToJSON(setGridProperties(xd, off, ["dark"])).design?.styles).toEqual({
      O: { decoration: "circle" },
      B: { background: "#FFD75F" },
    })
  })

  it("isn't one of the styles, and stays when they've gone", () => {
    expect(styleChars(xdToJSON(grid).design!)).toEqual(["O", "B"])
    const xd = removeStyle(removeStyle(grid, "O"), "B")
    expect(xdToJSON(xd).design?.styles).toEqual({ Grid: { "line-color": "#F5E6A3", "outline-color": "#1F4E9C", "block-color": "#1F4E9C" } })
    expect(errors(xd)).toEqual([])
  })
})

describe("images", () => {
  const uri = "data:image/png;base64,iVBORw0KGgo="

  it("keeps an image in the Media section for as long as it's used", () => {
    const added = addImage(variants, "My Petal (1).png", uri)
    expect(added.key).toBe("my-petal-1")
    expect(added.xd.endsWith(`\n\n## Media\n\nmy-petal-1: ${uri}\n`)).toBe(true)
    expect(addImage(added.xd, "other.png", uri)).toEqual(added)

    const xd = setImage(added.xd, "R", "background-image", `ref(${added.key})`)
    expect(errors(xd)).toEqual([])
    const both = setImage(xd, "W", "foreground-image", `ref(${added.key})`)
    expect(setImage(both, "W", "foreground-image", undefined)).toBe(xd)
    expect(setImage(xd, "R", "background-image", undefined)).toBe(variants)
  })

  it("doesn't use a key which is taken", () => {
    const { xd } = addImage(variants, "petal.png", uri)
    const second = addImage(xd, "Petal.gif", "data:image/gif;base64,R0lGODlh")
    expect(second.key).toBe("petal-2")
    expect(changes(xd, second.xd)).toEqual(["+ petal-2: data:image/gif;base64,R0lGODlh"])
  })

  it("removes an image's size with it", () => {
    expect(setImage(properties, "F", "foreground-image", undefined)).toContain("\nF {}\n")
  })
})

describe("changing squares", () => {
  const readers = [{}, { dark: true }, { solved: true }, { dark: true, solved: true }]
  type Modes = Parameters<typeof setProperties>[3]
  const set = (xd: string, squares: Square[], properties: Record<string, string | undefined>, modes?: Modes) =>
    changeSquares(xd, squares, (text, char) => setProperties(text, char, properties, modes))

  /** How each square looks to each reader, whichever styles that's made from */
  const looks = (xd: string) => {
    const { design, tiles } = xdToJSON(xd)
    return readers.map((reader) => {
      const styles = design ? designStylesFor(design, reader) : {}
      return tiles.map((row, y) => row.map((_, x) => styles[design?.positions[y]?.[x] ?? ""] ?? {}))
    })
  }

  it("changes a style in place when all of its squares are changed", () => {
    const xd = set(variants, [[0, 0], [0, 2]], { background: "#00FF00" }) // prettier-ignore
    expect(changes(variants, xd)).toEqual([
      "- R { decoration: circle; background: #FF69B4 }",
      "+ R { decoration: circle; background: #00FF00 }",
    ])
  })

  it("splits a style which is on other squares too, along with its variants", () => {
    const xd = set(variants, [[0, 0]], { background: "#00FF00" })
    const { design } = xdToJSON(xd)
    expect(design?.styles.O).toEqual({ decoration: "circle", background: "#00FF00" })
    expect(design?.variants?.[0].styles.O).toEqual({ background: "#C71585" })
    expect(xd).toContain("\nO.R\n")
    expect(set(xd, [[0, 0]], { background: "#FF69B4" })).toBe(variants)
  })

  it("starts a design with the characters which xd files usually have, and leaves nothing behind", () => {
    for (const name of readdirSync(fixtures).filter((f) => !xdToJSON(fixture(f)).design)) {
      const before = fixture(name)
      const circled = set(before, [[0, 0]], { decoration: "circle" })
      expect(circled, name).toMatch(/## Design\n\nO \{ decoration: circle \}\n\nO/)
      const both = set(circled, [[0, 1]], { background: "shaded" })
      expect(both, name).toMatch(/\nS \{ background: shaded \}\n\nOS/)
      expect(set(both, [[0, 1]], { background: undefined }), name).toBe(circled)
      expect(xdToJSON(setLook(both, [[0, 0], [0, 1]], undefined)), name).toEqual(xdToJSON(before)) // prettier-ignore
      expect(set(before, [[0, 0]], { decoration: undefined }), name).toBe(before)
    }
  })

  it("uses a look which is already there", () => {
    const xd = set(variants, [[1, 0]], { background: "#000000", color: "#FFFFFF" })
    expect(Object.keys(xdToJSON(xd).design!.styles)).toEqual(expect.arrayContaining(["R", "W"]))
    expect(setLook(variants, [[0, 0]], "W")).toContain("\nW.R\n")
    expect(styleChars(xdToJSON(setLook(variants, [[0, 0], [0, 2]], "W")).design!)).not.toContain("R") // prettier-ignore
  })

  it("resets what a variant changes", () => {
    const xd = changeSquares(variants, [[0, 0], [0, 2]], (text, char) => resetProperties(text, char, ["background"], ["dark"])) // prettier-ignore
    expect(changes(variants, xd)).toEqual(["- R { background: #C71585 }"])
  })

  it("drops an embedded image with the last square it was on", () => {
    const added = addImage(variants, "petal.png", "data:image/png;base64,iVBORw0KGgo=")
    const xd = changeSquares(added.xd, [[1, 0], [1, 2]], (text, char) => setImage(text, char, "background-image", `ref(${added.key})`)) // prettier-ignore
    expect(errors(xd)).toEqual([])
    expect(setLook(xd, [[1, 0]], undefined)).toContain("## Media")
    expect(setLook(xd, [[1, 0], [1, 2]], undefined)).toBe(variants) // prettier-ignore
  })

  it("only ever changes how those squares look", () => {
    const values = [
      { background: "shaded" }, { background: "#FF69B4" }, { background: undefined }, { decoration: "circle" }, { decoration: undefined },
      { decoration: "circle", "decoration-color": "#112233" }, { color: "#FFFFFF" }, { "border-top": "true" }, { "border-top": undefined },
    ] // prettier-ignore
    const modes: Modes[] = [[], ["dark"], ["solved"], ["dark", "solved"]]
    // Not random, so that it fails the same way each time
    let seed = 7
    const pick = (max: number) => (seed = (seed * 48271) % 2147483647) % max

    for (const start of [variants, properties, fixture("barred-rebus.xd")]) {
      let xd = start
      for (let i = 0; i < 60; i++) {
        const { tiles, design } = xdToJSON(xd)
        const all = tiles.flatMap((row, y) => row.map((_, x): Square => [y, x]))
        const squares = all.filter(() => pick(4) === 0)
        const mode = modes[pick(4)]!
        const properties: Record<string, string | undefined> = values[pick(values.length)]
        const next = set(xd, squares, properties, mode)
        const message = `${JSON.stringify({ squares, properties, mode })}\n${xd.split("## Design").slice(1).join("## Design")}`

        const expected = looks(xd)
        const reader = readers.findIndex((r) => Object.keys(r).join() === mode.join())
        const after = looks(next)
        for (const [y, x] of squares) {
          expected[reader][y][x] = JSON.parse(JSON.stringify({ ...expected[reader][y][x], ...properties }))
          // A design's other readers can see the change too, which is up to its variants
          readers.forEach((_, i) => i !== reader && (expected[i][y][x] = after[i][y][x]))
        }
        expect(after, message).toEqual(expected)

        // Every style is used and looks different, other than any which the file came with
        const after2 = xdToJSON(next).design
        const unused = after2
          ? styleChars(after2).filter((c) => !after2.positions.flat().includes(c) && !(design && styleChars(design).includes(c)))
          : []
        expect(unused, message).toEqual([])
        expect(errors(next), message).toEqual(errors(start))
        xd = next
      }
    }
    // It's a lot of edits for a slow CI machine
  }, 20_000)
})

it("writes a design which JSONToXD has the same reading of", () => {
  let xd = setProperties(properties, "O", { background: "shaded" })
  xd = setProperties(xd, "Z", { "border-left": "#112233" }, ["dark"])
  xd = paint(xd, [[1, 0], [0, 1]], "Z") // prettier-ignore
  const { design } = xdToJSON(xd)
  expect(errors(xd)).toEqual([])
  expect(xdToJSON(JSONToXD(xdToJSON(xd))).design).toEqual(design)
})

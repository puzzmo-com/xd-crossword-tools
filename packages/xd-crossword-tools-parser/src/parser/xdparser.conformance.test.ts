import { readdirSync, readFileSync } from "fs"
import { join } from "path"
import { describe, expect, it } from "vitest"

import type { Tile, XDownComponent } from "../types"
import { getCluePositionsForBoard } from "../utils"
import { addHeadersToImplicitSections, hasImplicitSections } from "./implicitSections"
import { parseRebusField, isGridSolved } from "./rebus"
import { xdToJSON } from "./xdToJSON"

// The xd v4 conformance examples from century-arcade/xdformat, see conformance/README.md for where they come from and
// that repo's README for what each check means. A check which a case doesn't have isn't made.

const folder = join(__dirname, "conformance")
const cases = readdirSync(folder)
  .filter((file) => file.endsWith(".xd"))
  .map((file) => file.replace(/\.xd$/, ""))

type Fill = (string | null)[][]
interface Expected {
  description: string
  error?: true
  metadata?: Record<string, string>
  grid?: string[]
  entries?: { ref: string; row: number; col: number; length: number }[]
  rebus?: { keys: string[]; options: string[][] }[]
  solve?: { accept?: Fill[]; reject?: Fill[] }
  clues?: {
    ref: string
    body: string
    answers: string[]
    metadata?: Record<string, string>
    plain?: string
    spans?: { type: string; attrs: Record<string, string> }[]
  }[]
  notes?: string
  design?: {
    styles: Record<string, Record<string, string>>
    grid: string[]
    variants: Record<string, Record<string, Record<string, string>>>
  }
  media?: Record<string, string>
}

describe("xd v4 conformance", () => {
  it.each(cases)("%s", (name) => {
    const xd = readFileSync(join(folder, `${name}.xd`), "utf8")
    const expected: Expected = JSON.parse(readFileSync(join(folder, `${name}.json`), "utf8"))
    // The editor info can't be made for a file without headings
    const json = xdToJSON(xd, true, !hasImplicitSections(xd))

    // Pre-v4 syntax which v4 makes an error, like a ',' between rebus rules, is reported as a deprecation
    const problems = [...json.report.errors, ...json.report.warnings.filter((w) => w.type === "deprecation")].map((r) => r.message)
    if (expected.error) return expect(problems, expected.description).not.toEqual([])
    expect(problems, expected.description).toEqual([])

    for (const [key, value] of Object.entries(expected.metadata ?? {})) expect(json.meta[key], key).toBe(value)

    if (expected.grid)
      expect(json.tiles.map((row) => row.map(cellChar).join(""))).toEqual(expected.grid.map((row) => [...row].map(normalCell).join("")))

    if (expected.entries) {
      const entries = getCluePositionsForBoard(json.tiles).flatMap((square, number) =>
        (["across", "down"] as const).flatMap((direction) => {
          const tiles = square?.tiles[direction]
          if (!tiles) return []
          return [
            {
              ref: `${direction === "across" ? "A" : "D"}${number}`,
              row: square.position.index,
              col: square.position.col,
              length: tiles.length,
            },
          ]
        }),
      )
      expect([...entries.filter((e) => e.ref[0] === "A"), ...entries.filter((e) => e.ref[0] === "D")]).toEqual(expected.entries)
    }

    if (expected.rebus) {
      const inGrid = new Set(xd.split(/^## grid\s*$/im)[1]?.split(/^## /m)[0] ?? "")
      const rules = parseRebusField(json.meta.rebus ?? "").rules.filter((rule) => rule.keys.some((key) => inGrid.has(key)))
      expect(rules.map(({ keys, options }) => ({ keys, options }))).toEqual(expected.rebus)
    }

    const fill = (rows: Fill) => rows.map((row) => row.map((cell) => cell ?? ""))
    for (const rows of expected.solve?.accept ?? []) expect(isGridSolved(json.tiles, fill(rows)), JSON.stringify(rows)).toBe(true)
    for (const rows of expected.solve?.reject ?? []) expect(isGridSolved(json.tiles, fill(rows)), JSON.stringify(rows)).toBe(false)

    if (expected.clues) {
      // In file order, as the editor info has them, which needs headings. A slot can be clued more than once
      const editor = hasImplicitSections(xd) ? xdToJSON(addHeadersToImplicitSections(xd), true, true) : json
      const lines = editor.editorInfo!.clues.flatMap((line) => (line.type === "clue" ? [line] : []))
      const seen = new Map<string, number>()
      const clues = lines.map((line) => {
        const nth = seen.get(line.reference) ?? 0
        seen.set(line.reference, nth + 1)
        const clue = line.direction
          ? json.clues[line.direction].filter((c) => c.number === line.number)[nth]
          : json.clues.other?.filter((c) => c.reference === line.reference)[nth]
        return { ref: line.reference, clue }
      })

      expect(clues.map((c) => c.ref)).toEqual(expected.clues.map((c) => c.ref))
      clues.forEach(({ clue }, index) => {
        const want = expected.clues![index]
        expect(clue, want.ref).toBeDefined()
        expect(clue!.body.trim(), want.ref).toBe(want.body)
        expect(
          clue!.answers.map((a) => a.answer),
          want.ref,
        ).toEqual(want.answers)
        for (const [key, value] of Object.entries(want.metadata ?? {})) expect(clue!.metadata?.[key], `${want.ref} ^${key}`).toBe(value)
        if (want.plain !== undefined) expect(plain(clue!.display), want.ref).toBe(want.plain)
        if (want.spans) expect(spans(clue!.display), want.ref).toEqual(want.spans)
      })
    }

    if (expected.notes !== undefined) expect(json.notes).toBe(expected.notes)

    if (expected.design) {
      const design = json.design!
      // The style characters, so not Grid, with any properties the case doesn't list
      const styles = Object.fromEntries(Object.entries(design.styles).filter(([char]) => [...char].length === 1))
      expect(Object.keys(styles).sort()).toEqual(Object.keys(expected.design.styles).sort())
      expect(styles).toMatchObject(expected.design.styles)
      const width = json.tiles[0].length
      const grid = json.tiles.map((_, y) => Array.from({ length: width }, (_, x) => design.positions[y]?.[x] ?? ".").join(""))
      expect(grid).toEqual(expected.design.grid.map((row) => row.replace(/#/g, ".")))

      // Only the variants a reader applies, by their modes
      const known = new Set(["dark", "solved"])
      const variants: Record<string, Record<string, Record<string, string>>> = {}
      for (const variant of design.variants ?? []) {
        if (!variant.modes.every((mode) => known.has(mode))) continue
        const key = [...new Set(variant.modes)].sort().join(" ")
        for (const [char, style] of Object.entries(variant.styles))
          variants[key] = { ...variants[key], [char]: { ...variants[key]?.[char], ...style } }
      }
      expect(variants).toEqual(expected.design.variants)
    }

    if (expected.media) expect(json.media).toEqual(expected.media)
  })
})

/** A cell as the conformance grid has it, '#' and '.' both being a block */
const cellChar = (tile: Tile) => {
  if (tile.type === "blank") return tile.spacer ? "_" : "#"
  if (tile.type === "letter") return tile.unfilled ? "?" : tile.letter
  return tile.symbol ?? "?"
}
const normalCell = (char: string) => (char === "." ? "#" : char)

/** The conformance README's plain text: a span is its content, and links and images have no brackets or URLs */
const plain = (components: XDownComponent[]): string =>
  components
    .map((c) => {
      switch (c[0]) {
        case "text":
          return c[1]
        case "linebreak":
          return "\n"
        case "img":
          return c[2]
        case "link":
          return plain(c[3])
        case "clip":
        case "color":
          return plain(c[4])
        case "unknown":
          return plain(c[3])
        default:
          return plain(c[2])
      }
    })
    .join("")

/** Links, images and clips in the order they open, with their attributes */
const spans = (components: XDownComponent[]): { type: string; attrs: Record<string, string> }[] =>
  components.flatMap((c) => {
    const defined = (attrs: Record<string, string | undefined>) =>
      Object.fromEntries(Object.entries(attrs).filter(([, v]) => v)) as Record<string, string>
    switch (c[0]) {
      case "link":
        return [{ type: "@", attrs: defined({ href: c[2] }) }, ...spans(c[3])]
      case "img": {
        const [, url, , block, width, height, ref] = c
        return [{ type: "!", attrs: defined({ ...(ref ? { ref } : { src: url }), display: block ? "block" : undefined, width, height }) }]
      }
      case "clip": {
        const [, , url, media, children, ref] = c
        return [{ type: "%", attrs: defined({ ...(ref ? { ref } : { src: url }), type: media }) }, ...spans(children)]
      }
      case "text":
      case "linebreak":
        return []
      case "unknown":
        return spans(c[3])
      case "color":
        return spans(c[4])
      default:
        return spans(c[2])
    }
  })

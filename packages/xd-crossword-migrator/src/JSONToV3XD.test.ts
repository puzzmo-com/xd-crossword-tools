import { readdirSync, readFileSync } from "fs"
import { createRequire } from "module"
import { join } from "path"
import { describe, it, expect } from "vitest"
// The parser is only a dev dependency: 15 reads the v4 fixtures, and 14.2.0 (the last which only read pre-v4 xd)
// checks that the v3 files read as the same puzzle
import { xdToJSON, type CrosswordJSON } from "xd-crossword-tools-parser"
import { JSONToV3XD, type V3Loss } from "./JSONToV3XD"
import { migrateXDToV4 } from "./migrateXDToV4"
import { cellStyles, preV4StyleAsV4 } from "./testDesignStyles"

const v14: { xdToJSON: (xd: string) => any; xdMarkupProcessor: (s: string) => any[] } = createRequire(import.meta.url)("xd-crossword-tools-parser-v14")

/**
 * The fixtures are v4 files:
 *
 * - `fixtures/v4`: files which use what's new in v4 (copied from xd-crossword-tools/tests/v4), and lose some of it
 * - `fixtures/pre-v4/migrated` and `fixtures/puzzmo/migrated`: what the pre-v4 fixtures migrate to, which came from
 *   pre-v4 xd so they should go back to it with nothing lost
 */
const fixtureDirs = ["v4", "pre-v4/migrated", "puzzmo/migrated"].map((d) => join(__dirname, "fixtures", d))
const fixtures = fixtureDirs.flatMap((dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".xd"))
    .map((name) => ({ dir, name, toString: () => `${dir.split("/fixtures/").pop()}/${name}` })),
)

/** Migrated fixtures which can't go back to pre-v4 without losing something, and what */
const expectedLosses: Record<string, V3Loss["kind"][]> = {
  // A second clue for a slot, with its own answer, which the migrator kept as a clue
  "xdparser--handles-automatically-converting-double-clues-to-hint-syntax-when-not-.xd": ["extra-clue", "extra-clue"],
  // '^alt' answers through a Schrödinger square with a rebus value, which 14.x read as more values for the square
  "xdparser.schrodinger--handles-schr-dinger-squares-with-rebuses-inside-them.xd": ["extra-answer", "extra-answer"],
}

/** Migrated fixtures whose bars don't match their clues (see preV4Fixtures.test.ts), 14.x can't place their entries */
const inconsistentBars = [
  "crossCompilerXMLToXD--emits-a-design-section-with-bar-left-and-bar-top-styles.xd",
  "xdparser.barred--supports-comma-separated-selectors-in-the-design-section.xd",
]

/** xdown, or 14.x markup, as what it shows: neighbouring text joined, line breaks as spaces, the raw text of spans dropped */
const markup = (components: any[] | undefined): unknown[] | undefined => {
  if (!components) return undefined
  const out: any[] = []
  for (const c of components) {
    const node =
      c[0] === "text" || c[0] === "linebreak"
        ? ["text", c[0] === "text" ? c[1] : " "]
        : c[0] === "link"
          ? ["link", c[2], markup(c[3])]
          : c[0] === "color"
            ? ["color", c[2], c[3], markup(c[4])]
            : c[0] === "img"
              ? ["img", c[1], c[2], !!c[3], c[4] || "", c[5] || ""]
              : c[0] === "clip"
                ? ["clip", c[2], c[3], markup(c[4])]
                : [c[0], markup(c[2])]
    const last = out[out.length - 1]
    if (node[0] === "text" && last?.[0] === "text") last[1] += node[1]
    else out.push(node)
  }
  return out.filter((c) => !(c[0] === "text" && c[1] === ""))
}

type Version = "v4" | "v14"

/** The parts of a parse which describe the puzzle, comparable between a v4 parse and a 14.x one */
function puzzle(json: any, version: Version) {
  const tile = (t: any): string => {
    if (t.type === "blank") return "#"
    if (t.type === "letter") return t.unfilled ? "?" : t.letter
    if (t.type === "rebus") return [...t.word].length === 1 ? t.word : `[${t.word}]`
    // A square of a linked rule can repeat a value ('34=AR|OR' gives 4 'R|R'), which 14.x keeps but the migrator doesn't
    const options = [...new Set<string>(t.validOptions || [])]
    return options.length === 1 ? tile({ type: "rebus", word: options[0] }) : `{${options.join("|")}}`
  }
  const symbols: Record<string, string> = {}
  json.tiles.flat().forEach((t: any) => t.symbol && (symbols[t.symbol] = tile(t)))

  const splitChar = json.meta.splitcharacter
  const clues: Record<string, any> = {}
  for (const dir of ["across", "down"] as const) {
    for (const c of json.clues[dir]) {
      const ref = `${dir === "across" ? "A" : "D"}${c.number}`
      // 14.x has the answers after the first as '^alt' metadata
      const answers: string[] =
        version === "v4"
          ? c.answers.map((a: any) => a.answer)
          : [c.answer, ...Object.entries(c.metadata || {}).filter(([k]) => /^alt\d*$/.test(k)).map(([_, v]) => (splitChar ? String(v).split(splitChar).join("") : v))]

      // A v4 slot can have more than one clue, 14.x keeps the first and the answers of the others
      if (clues[ref]) {
        clues[ref].answers = [...new Set([...clues[ref].answers, ...answers])]
        continue
      }
      // 14.x only reads the markup in hints and revealers, so the others are read here
      const metadata = Object.fromEntries(
        Object.entries(c.metadata || {})
          .filter(([k, v]) => !k.includes(":") && !/^alt\d*$/.test(k) && String(v).trim())
          .map(([k, v]) => [k, /^(refs|cite)$/.test(k) ? v : markup(c.metadata[`${k}:display`] || (version === "v14" && v14.xdMarkupProcessor(v as string)))]),
      )
      clues[ref] = {
        position: c.position,
        length: c.tiles.length,
        answers: [...new Set(answers)],
        splits: c.splits?.length ? c.splits : undefined,
        rebusInternalSplits: Object.keys(c.rebusInternalSplits || {}).length ? c.rebusInternalSplits : undefined,
        display: markup(c.display),
        metadata,
      }
    }
  }

  // 14.x has the pre-v4 properties, which are compared in v4 terms
  const styles: Record<string, Record<string, string>> | undefined =
    json.design && (version === "v4" ? cellStyles(json.design) : Object.fromEntries(Object.entries(json.design.styles).map(([k, s]: [string, any]) => [k, preV4StyleAsV4(s)])))
  const design: Record<string, string> = {}
  const bars: Record<string, string> = {}
  json.tiles.forEach((row: any[], y: number) =>
    row.forEach((t, x) => {
      const style = styles?.[json.design.positions[y]?.[x]]
      const { "bar-left": _l, "bar-top": _t, ...rest } = style || {}
      if (Object.keys(rest).length) design[`${y},${x}`] = JSON.stringify(Object.entries(rest).sort())
      if (t.design?.length) bars[`${y},${x}`] = [...t.design].sort().join(" ")
    }),
  )

  // 14.x reads 'key:' (an empty value) as the key 'key:', and the rebus, split character and form are how the file is written
  const meta = Object.fromEntries(
    Object.entries(json.meta as Record<string, string>)
      .map(([k, v]) => [v === "" ? k.replace(/:$/, "") : k, v] as const)
      .filter(([k]) => !k.includes(":") && !["rebus", "splitcharacter", "form"].includes(k))
      // A field the file didn't have, like a 'Not set' title, has no display
      .map(([k, v]) => [k, markup(version === "v4" ? json.metaDisplay[k] || [["text", v]] : v14.xdMarkupProcessor(v))]),
  )

  return {
    meta,
    tiles: json.tiles.map((row: any[]) => row.map(tile).join(" ")),
    bars,
    clues,
    design,
    start: json.start?.map((row: string[]) => json.tiles[0].map((_: unknown, x: number) => (row[x] ? (symbols[row[x]] ?? row[x]) : ".")).join(" ")),
    notes: json.notes,
    unknownSections: Object.values(json.unknownSections).filter((s: any) => s.title !== "Media"),
    // Uniclues and other references, which 14.x doesn't have
    other: json.clues.other?.map((c: any) => `${c.reference}. ${c.body} ~ ${c.answers.map((a: any) => a.answer).join(" ~ ")}`),
    // 14.x has the Media section as text, in a section it doesn't know
    media: version === "v4" ? json.media && Object.entries(json.media).map(([k, v]) => `${k}: ${v}`).join("\n") : json.unknownSections.media?.content,
  }
}

/** Leaves out of a puzzle what the export said it couldn't write */
function withoutLost(shape: ReturnType<typeof puzzle>, lost: V3Loss[], original: CrosswordJSON) {
  const copy = JSON.parse(JSON.stringify(shape))
  for (const loss of lost) {
    for (const ref of loss.clues || []) {
      const clue = copy.clues[ref]
      if (loss.kind === "splits") clue.splits = clue.rebusInternalSplits = undefined
      if (loss.kind === "extra-answer") clue.answers = clue.answers.slice(0, 1)
      if (loss.kind === "xdown") clue.display = clue.metadata = "lost"
      // An empty answer isn't written, and a clue without an answer gets what its squares spell
      if (loss.kind === "answer") clue.answers = "lost"
    }
    if (loss.kind === "xdown" && loss.metadata) copy.meta[loss.metadata] = "lost"
    if (loss.kind === "start") for (const p of loss.positions || []) delete copy.start[p.index]
    // Cells with a style which lost a property
    if (loss.kind === "design" && loss.style) {
      original.design!.positions.forEach((row, y) => row.forEach((char, x) => char === loss.style && delete copy.design[`${y},${x}`]))
    }
    // Comment-like lines are skipped by 14.x
    if (loss.kind === "section") copy.notes = copy.unknownSections = "lost"
    if (loss.kind === "other-clue") copy.other = undefined
  }
  return copy
}

describe("JSONToV3XD", () => {
  it.each(fixtures)("%s", async ({ dir, name }) => {
    const original = xdToJSON(readFileSync(join(dir, name), "utf8"))
    const { xd, lost } = JSONToV3XD(original)
    const isV4Fixture = dir.endsWith("/v4")

    // The fixtures which use v4 features show what they become
    if (isV4Fixture) {
      await expect(xd).toMatchFileSnapshot(join(dir, "v3", name))
      expect(lost).toMatchSnapshot()
    } else {
      expect(lost.map((l) => l.kind)).toEqual(expectedLosses[name] || [])
    }

    // 14.x reads it as the same puzzle, apart from what was lost
    const old = v14.xdToJSON(xd)
    if (!inconsistentBars.includes(name)) {
      expect(old.report.errors.map((e: any) => e.message)).toEqual([])
      expect(withoutLost(puzzle(old, "v14"), lost, original)).toEqual(withoutLost(puzzle(original, "v4"), lost, original))
    }

    // And migrating it back gives v4 which reads as the same puzzle, apart from what was lost
    const migrated = xdToJSON(migrateXDToV4(xd))
    expect(migrated.report.warnings.filter((w) => w.type === "deprecation").map((w) => w.message)).toEqual([])
    if (!inconsistentBars.includes(name)) expect(migrated.report.errors.map((e) => e.message)).toEqual([])
    expect(withoutLost(puzzle(migrated, "v4"), lost, original)).toEqual(withoutLost(puzzle(original, "v4"), lost, original))

    // Going back to pre-v4 again writes the same file, so a tool which keeps saving as pre-v4 doesn't change it each time
    expect(JSONToV3XD(migrated).xd).toEqual(xd)
  })

  it("says 14.x won't read a barred grid with a rebus", () => {
    // The T of ATON becomes a rebus square
    const barred = readFileSync(join(__dirname, "fixtures/v4/barred.xd"), "utf8").replace("splitcharacter: |", "rebus: 1=T").replace("ATON", "A1ON")
    const { xd, lost } = JSONToV3XD(xdToJSON(barred))
    expect(lost.map((l) => l.kind)).toContain("barred-rebus")
    expect(v14.xdToJSON(xd).report.errors[0].message).toContain("Barred crosswords do not support rebuses")
  })

  it("gives rebus keys and style characters outside the BMP a new character, as 14.x splits grid rows by UTF-16 code unit", () => {
    const { xd } = JSONToV3XD(xdToJSON(readFileSync(join(__dirname, "fixtures/v4/v4-only.xd"), "utf8")))
    expect(xd).not.toMatch(/[\u{10000}-\u{10FFFF}]/u)
  })
})

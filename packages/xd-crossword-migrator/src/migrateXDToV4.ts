import { addHeadersToImplicitSections, hasImplicitSections } from "./legacyParser/implicitSections"
import { parseXDown, serializeXDown } from "./legacyParser/xdown"
import { type DesignStyles, parseDesignRules, serializeDesignRules } from "./legacyParser/design"
import { parseRebusField, serializeRebusField, type RebusRule } from "./legacyParser/rebus"
import { REBUS_KEY_CANDIDATES } from "./rebusKeys"
import { isXDownClueMetadata } from "./clueMetadata"
import {
  type Cell,
  type LegacyPuzzle,
  type LegacyTile,
  type Section,
  joinSections,
  readLegacyXD,
  splitIntoSections,
  UNFILLED_CELL,
} from "./legacyParser/readLegacyXD"

export interface MigrateOptions {
  /**
   * How metadata field names (`title:`) and clue metadata keys (`A1 ^hint:`) are written. Keys are case-insensitive
   * in xd, the default is lowercase which is what Puzzmo's puzzles and xd-crossword-tools use. The spec suggests
   * writers use titlecase (`Title:`, `A1 ^Hint:`).
   */
  keyCase?: "lowercase" | "titlecase"
  /**
   * How pre-v4 Puzzmo `*` squares are written. By default each square gets a rebus key with its own options,
   * `❶=C|D ❷=A|O ❸=T|G` for CAT and DOG. In v4 those options are independent, so CAG reads as a fill too, and only a
   * player which matches up the options' positions in a word (as Puzzmo's does) keeps to CAT and DOG.
   *
   * With `true`, `*` squares which share a word, or are joined through crossing words, become one linked rule
   * which says that in v4: `❶❷❸=CAT|DOG`. Squares with different numbers of options can't be lined up, so
   * they keep a key each. Only `*` squares are linked, a Rebus field's repeated keys (`1=O 1=A`) keep their rule.
   */
  linkSchrodingerSquares?: boolean
}

/** Keys with more than one word, so titlecase knows where the words start */
const TITLECASE_KEYS = Object.fromEntries(
  [
    "SplitCharacter",
    "OriginalTitle",
    "PublishDate",
    "HintEditor",
    "HintLabel",
    "RevealLabel",
    "MaxHintsUntilDelay",
    "BlackSquares",
    "WhiteSpaces",
    "AcrossClues",
    "DownClues",
    "Refs",
    // From the spec's community conventions
    "Meta-Answer",
  ].map((k) => [k.toLowerCase(), k]),
)

/** Writes a metadata field name or clue metadata key in the chosen case */
function formatKey(key: string, keyCase: "lowercase" | "titlecase") {
  // Only change what looks like a field name, not something like a design rule which ended up in the metadata
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(key)) return key
  if (keyCase === "lowercase") return key.toLowerCase()

  const known = TITLECASE_KEYS[key.toLowerCase()]
  if (known) return known
  // A key written in camel case keeps its capitals ('amuseID' → 'AmuseID'), otherwise only its first letter is one
  const camel = key.slice(1) !== key.slice(1).toLowerCase() && key !== key.toUpperCase()
  return key[0].toUpperCase() + (camel ? key.slice(1) : key.slice(1).toLowerCase())
}

/**
 * Converts an xd file written for earlier versions of the spec (or with pre-v4 Puzzmo extensions)
 * into xd v4 syntax: https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md
 *
 * This works on the text, so section order, unknown sections and formatting are kept. It can be run on any file, as
 * fileToXD does: where text means different things in the two versions it takes the pre-v4 meaning, so a v4 file
 * loses lines starting with '<!--' and a second clue with the same answer becomes a hint. Otherwise a v4 file reads
 * as the same puzzle, with lowercased keys and '#' on black squares in its design grid. It handles:
 *
 * - Implicit (header-less) sections get `## Headings`, and `## Meta` becomes `## Metadata`
 * - `<!-- -->` comment lines are removed, xd doesn't support comments
 * - Pre-v4 xdown: `{@text|url@}` links, `{![url|alt]!}` images and `{#text|light|dark#}` colors become
 *   attribute based, and text which v4 would read as markup (`{$`, ` ~ ` in a clue body) is escaped
 * - A clue body which contained ' ~ ', or starts or ends with '~', gets it escaped (pre-v4 bodies ran to the last ' ~ ')
 * - Split characters move out of answers into an end-of-line annotation: `~ OK|GO ~ OK|AY` becomes `~ OKGO ~ OKAY // OK|GO OK|AY`
 * - A duplicated clue line which repeats the answer, which pre-v4 Puzzmo used as a hint, becomes `^hint:` metadata
 * - The v3 `Special: circle|shaded` field and lowercase grid cells become a `## Design` section
 * - Pre-v4 Puzzmo design properties: `background: circle` becomes `decoration: circle`, `background: shade`
 *   becomes `shaded`, and `background-light` becomes `background`, with a `## Design: dark` section for a
 *   different `background-dark`
 * - `## Design` sections lose their `<style>` wrapper, and use '.' for an unstyled cell and '#' for a black square
 * - Barred grids: the design's `bar-left` and `bar-top` move to a `## Bars` section, and `form: barred` goes
 * - The `Rebus` field: repeated keys (`1=O 1=A`) become '|' options (`1=O|A`), rules joined with ',' are split
 *   up, values v4 can't read are escaped, and a key which the v4 grid reads as something else (`?`, an uppercase
 *   letter, `#`, `.` or `_`) moves to an unused character
 * - Pre-v4 Puzzmo `*` squares get a rebus key whose options come from the answers through them, and `^alt:`
 *   answers move onto the clue line: `C*NE` with `A6 ^alt: CANE` becomes `C❶NE`, `❶=O|A` and `~ CONE ~ CANE`.
 *   With `{ linkSchrodingerSquares: true }` the squares of a word share a linked rule: `❶❷❸=CAT|DOG`
 * - New rebus keys are circled numbers (❶, ❷…), which can't be mistaken for part of an answer
 * - Answers which spelled a rebus with its key (`~ C1NE`) spell it out
 * - Metadata field names and clue metadata keys are written in lowercase (`title:`, `A1 ^hint:`), or titlecase
 *   with `{ keyCase: "titlecase" }` (`Title:`, `A1 ^Hint:`)
 *
 * v3 `/` rebus values (`1=C/P`) are left as they are, working out what each '/' meant takes knowing the puzzle.
 */
export function migrateXDToV4(xd: string, options: MigrateOptions = {}): string {
  const keyCase = options.keyCase ?? "lowercase"

  // Work with '\n' and put Windows line endings back at the end, so rewritten lines match the rest
  const crlf = xd.includes("\r\n")
  if (crlf) xd = xd.replace(/\r\n/g, "\n")

  if (hasImplicitSections(xd)) xd = addHeadersToImplicitSections(xd)
  xd = removeComments(xd)

  const puzzle = readLegacyXD(xd)
  const sections = splitIntoSections(xd)
  const section = (type: string) => sections.find((s) => s.type === type)
  // Like the parser, a file which uses ' // ' annotations without declaring a split character uses '|'
  const usesAnnotations = (section("clues")?.lines || []).some((l) => /^\s*[AD]\d+\..* ~ .* \/\/ /i.test(l))
  const splitChar = puzzle.meta.splitcharacter || (usesAnnotations ? "|" : undefined)

  const special = migrateSpecialCells(puzzle, sections)
  const keys = new KeyPicker(puzzle)
  // The v4 grid gives A-Z, '#', '.', '_' and '?' meanings of their own, so a file which used one as a rebus key moves it
  const rebusRenames = new Map(
    [...new Set(puzzle.rebus.rules.flatMap((r) => r.keys))].filter(isV4GridChar).map((key) => [key, keys.next()]),
  )

  // Clues are read up-front, '*' squares get their values from every answer which goes through them
  const clueSection = section("clues")
  const clueLines = clueSection ? readClueSection(clueSection.lines, puzzle, splitChar) : new Map<number, ClueLine>()
  const stars = migrateStarSquares(puzzle, clueLines, keys, splitChar, !!options.linkSchrodingerSquares)

  // Metadata
  const metadata = section("metadata")
  if (metadata) {
    if (/^## meta\s*$/i.test(metadata.header || "")) metadata.header = "## Metadata"

    let hasRebusLine = false
    metadata.lines = metadata.lines.flatMap((line) => {
      const match = line.match(/^(\s*)([^:]+):(.*)$/)
      if (!match) return [line]

      const key = match[2].trim().toLowerCase()
      if (key === "special" && special) return []
      // v4 barred grids have a Bars section, which this adds when the design had the bars
      if (key === "form" && match[3].trim().toLowerCase() === "barred") return []
      const value = match[3].trimStart()
      // The key in the chosen case, and a value only gets re-written when it changes
      const keyText = match[2].replace(match[2].trim(), formatKey(match[2].trim(), keyCase))
      const write = (migrated: string) => (migrated === value ? `${match[1]}${keyText}:${match[3]}` : `${match[1]}${keyText}: ${migrated}`)

      if (key === "rebus") {
        hasRebusLine = true
        return [write(migrateRebusField(value, { renames: rebusRenames, extraOptions: stars.extraOptions, newRules: stars.rules }))]
      }
      return [write(migrateXDown(value))]
    })

    if (!hasRebusLine && stars.rules.length) addMetadataField(metadata, formatKey("rebus", keyCase), serializeRebusField(stars.rules))
  }

  // Grid
  const grid = section("grid")
  if (grid) {
    let y = 0
    grid.lines = grid.lines.map((line) => {
      const trimmed = line.trim()
      if (!trimmed) return line
      const row = y++
      const cells = [...trimmed].map((c, x) => {
        if (special && /^[a-z]$/.test(c)) return c.toUpperCase()
        if (rebusRenames.has(c)) return rebusRenames.get(c)!
        return stars.cells.get(`${row},${x}`) ?? c
      })
      const migrated = cells.join("")
      return migrated === trimmed ? line : line.replace(trimmed, migrated)
    })
  }

  // Clues
  if (clueSection) {
    // The answers of each slot's first clue, including '^alt' ones
    const firstAnswers = new Map<string, string[]>()
    const altsMoved = new Set(stars.altLinesMoved)

    clueSection.lines = clueSection.lines.flatMap((line, i) => {
      const entry = clueLines.get(i)
      if (!entry) return [line]
      if (altsMoved.has(i)) return []

      if (entry.kind === "meta") {
        const keyText = entry.rawKey.replace(entry.rawKey.trim(), formatKey(entry.rawKey.trim(), keyCase))
        const migrated = isXDownClueMetadata(entry.key) ? migrateXDown(entry.value) : entry.value
        if (migrated !== entry.value) return [`${entry.indent}${entry.ref} ^${keyText}: ${migrated}`]
        return [line.replace(`^${entry.rawKey}:`, `^${keyText}:`)]
      }

      const body = migrateXDown(entry.body, true)

      // Pre-v4 Puzzmo files used a second clue for a slot, which repeated its answer, as the hint. In v4 a slot can
      // have a clue per fill, so a second clue with answers of its own stays a clue
      const answersOf = (answers: string[]) => answers.map((a) => removeSplits(firstWord(a), splitChar))
      const first = firstAnswers.get(entry.ref)
      if (first && answersOf(entry.answers).every((a) => first.includes(a)))
        return [`${entry.indent}${entry.ref} ^${formatKey("hint", keyCase)}: ${body}`]
      if (!first) firstAnswers.set(entry.ref, answersOf([...entry.answers, ...(stars.altsForRef.get(entry.ref) || [])]))

      const tiles = slotTiles(puzzle, entry.ref)
      const spell = (word: string) => spellOutRebusKeys(word, tiles, puzzle, splitChar)
      const { segments, annotation } = splitOffAnnotation(entry.answers)

      // '^alt' answers join the line, and an answer which is another one once its rebuses are spelled out goes
      const plain = (answer: string) => removeSplits(firstWord(answer), splitChar)
      const answers: string[] = []
      for (const answer of [...segments.map((s) => replaceFirstWord(s, spell)), ...(stars.altsForRef.get(entry.ref) || []).map(spell)]) {
        if (!answers.some((a) => plain(a) === plain(answer))) answers.push(answer)
      }

      const answerText = moveSplitsToAnnotation(answers, annotation.map(spell), splitChar)
      const newLine = `${entry.indent}${entry.dir}${entry.num}.${body ? ` ${body}` : ""} ~ ${answerText}`
      return [newLine === `${entry.indent}${line.trim()}` ? line : newLine]
    })
  }

  // Design
  let design = section("design")
  if (design) migrateDesignSection(design, puzzle)

  if (special) {
    if (!design) {
      design = { type: "design", header: "## Design", lines: [""] }
      // Before the notes, and a Media section has to stay last
      const next = sections.findIndex((s) => s.type === "notes" || s.type === "media")
      if (next === -1) sections.push(design)
      else sections.splice(next, 0, design)
    }
    addSpecialCellsToDesign(design, special, puzzle)
  }

  // Bars: pre-v4 Puzzmo barred grids kept them in the design
  if (!puzzle.hasBarsSection) addBarsSection(sections, puzzle)
  if (design && removeBarsFromDesign(design, puzzle)) sections.splice(sections.indexOf(design), 1)
  else if (design) migrateDesignProperties(design, sections)

  const migrated = joinSections(sections)
  return crlf ? migrated.replace(/\n/g, "\r\n") : migrated
}

/**
 * Re-writes xdown which uses pre-v4 syntax, leaving anything else alone. The xdown reader still
 * understands the old positional links/images/colors, so if it doesn't complain the string is fine.
 */
function migrateXDown(str: string, isClueBody = false) {
  // A clue body sits between 'A1. ' and ' ~ ', so a '~' at either end of it would be read as the separator too
  const needsEscaping = isClueBody && ` ${str} `.includes(" ~ ")
  if (!str.includes("{") && !needsEscaping) return str

  let deprecated = false
  const components = parseXDown(str, { onDeprecated: () => (deprecated = true) })
  if (!deprecated && !needsEscaping) return str

  const migrated = serializeXDown(components)
  return isClueBody ? migrated.replace(/^~(?= |$)/, "{\\~\\}").replace(/(?<= )~$/, "{\\~\\}") : migrated
}

/** Adds a metadata field after the last one, indented like the others */
function addMetadataField(metadata: Section, key: string, value: string) {
  const fields = metadata.lines.map((l, i) => (l.match(/^\s*[^:\s][^:]*:/) ? i : -1)).filter((i) => i !== -1)
  const last = fields[fields.length - 1]
  const indent = last === undefined ? "" : metadata.lines[fields[0]].match(/^\s*/)![0]
  const line = `${indent}${key}: ${value}`
  if (last === undefined) metadata.lines.splice(metadata.lines[0]?.trim() === "" ? 1 : 0, 0, line)
  else metadata.lines.splice(last + 1, 0, line)
}

// Clue lines

type ClueLine =
  | { kind: "clue"; indent: string; ref: string; dir: string; num: number; body: string; answers: string[] }
  | { kind: "meta"; indent: string; ref: string; key: string; rawKey: string; value: string }

/** Reads each clue and clue metadata line, keyed by its index in the section */
function readClueSection(lines: string[], puzzle: LegacyPuzzle, splitChar?: string) {
  const entries = new Map<number, ClueLine>()
  lines.forEach((line, i) => {
    const trimmed = line.trim()
    if (!trimmed) return
    const indent = line.match(/^\s*/)![0]

    const meta = trimmed.match(/^([AD]\d+)\s+\^([^:]*):(.*)$/i)
    if (meta) {
      entries.set(i, {
        kind: "meta",
        indent,
        ref: meta[1].toUpperCase(),
        key: meta[2].trim().toLowerCase(),
        rawKey: meta[2],
        value: meta[3].trimStart(),
      })
      return
    }

    const parts = readClueLine(trimmed, puzzle, splitChar)
    if (parts) entries.set(i, { kind: "clue", indent, ref: `${parts.dir.toUpperCase()}${parts.num}`, ...parts })
  })
  return entries
}

/**
 * Pre-v4 clue bodies ran to the *last* ' ~ ', in v4 they run to the first and each ' ~ ' after
 * that is another answer. When the two read a line differently, use whichever reading fits the grid.
 */
function readClueLine(line: string, puzzle: LegacyPuzzle, splitChar?: string) {
  const ref = line.match(/^([AD])(\d+)\./i)
  if (!ref) return undefined
  const rest = line.slice(ref[0].length)
  const segments = rest.split(" ~ ")
  if (segments.length < 2) return undefined

  const dir = ref[1]
  const num = Number(ref[2])
  const v4 = { dir, num, body: segments[0].replace(/^\s/, ""), answers: segments.slice(1) }

  // 14.x's clue regex: one space after the '.', then a body which can end in a '~' ('D6. ~ ~ TILDE' has the body '~')
  const legacyParts = rest.match(/^\s(.*)\s~\s(.*)$/)
  if (!legacyParts || (legacyParts[1] === v4.body && v4.answers.length === 1)) return v4

  const legacy = { dir, num, body: legacyParts[1], answers: [legacyParts[2]] }
  const tiles = slotTiles(puzzle, `${dir.toUpperCase()}${num}`)
  const fits = (answer: string) => !!tiles && slotFits(tiles, answer, splitChar)
  return !fits(v4.answers[0]) && fits(legacy.answers[0]) ? legacy : v4
}

const slotTiles = (puzzle: LegacyPuzzle, ref: string) => {
  const cells = puzzle.slots[ref[0] === "A" ? "across" : "down"].get(Number(ref.slice(1)))
  return cells?.map(([y, x]) => puzzle.tiles[y][x])
}

/** Whether an answer is one of the ways to fill a slot, a '*' square takes any one character */
function slotFits(tiles: LegacyTile[], answer: string, splitChar?: string) {
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const pattern = tiles
    .map((tile) => {
      if (tile.type === "letter") return escape(tile.letter)
      if (tile.type === "star") return "."
      if (tile.type === "rebus") return `(?:${[...tile.options, tile.key].map(escape).join("|")})`
      return ""
    })
    .join("")
  return new RegExp(`^${pattern}$`, "u").test(removeSplits(firstWord(answer), splitChar))
}

/** Separates the answers from an end-of-line ' // ' annotation, the answers written with split characters */
function splitOffAnnotation(segments: string[]) {
  const text = segments.join(" ~ ")
  const start = text.indexOf(" // ")
  if (start === -1) return { segments, annotation: [] as string[] }
  return {
    segments: text.slice(0, start).split(" ~ "),
    annotation: text
      .slice(start + 4)
      .trim()
      .split(/\s+/)
      .filter(Boolean),
  }
}

/**
 * Split characters move out of the answers and into an end-of-line annotation:
 * '~ OK|GO ~ OK|AY' → '~ OKGO ~ OKAY // OK|GO OK|AY'. A line which already has an annotation keeps it.
 */
function moveSplitsToAnnotation(segments: string[], existing: string[], splitChar?: string) {
  const withAnnotation = (answers: string[], annotation: string[]) =>
    annotation.length ? `${answers.join(" ~ ").trimEnd()} // ${annotation.join(" ")}` : answers.join(" ~ ")
  if (!splitChar || existing.length) return withAnnotation(segments, existing)

  const annotation: string[] = []
  const plainSegments = segments.map((segment) => {
    const word = firstWord(segment)
    if (!word.includes(splitChar)) return segment
    annotation.push(word)
    return replaceFirstWord(segment, (w) => w.split(splitChar).join(""))
  })
  return withAnnotation(plainSegments, annotation)
}

const firstWord = (answer: string) => answer.trim().split(/\s+/)[0]
const removeSplits = (word: string, splitChar?: string) => (splitChar ? word.split(splitChar).join("") : word)

/** Changes the answer at the start of a ' ~ ' segment, leaving any text after it */
function replaceFirstWord(segment: string, fn: (word: string) => string) {
  const word = firstWord(segment)
  if (!word) return segment
  const start = segment.indexOf(word)
  return segment.slice(0, start) + fn(word) + segment.slice(start + word.length)
}

// Rebus keys

/** Characters which v4 grids read as something else: a letter, a block, a spacer or an unfilled cell */
const isV4GridChar = (char: string) => /^[A-Z]$/.test(char) || char === "#" || char === "." || char === "_" || char === UNFILLED_CELL

/** Hands out rebus keys which the file doesn't use yet */
class KeyPicker {
  private used: Set<string>
  constructor(puzzle: LegacyPuzzle) {
    this.used = new Set([
      ...puzzle.grid.flat(),
      ...puzzle.rebus.rules.flatMap((r) => r.keys),
      ...puzzle.rebus.unreadable.map((r) => r.split("=")[0]).flatMap((k) => [...k]),
    ])
  }
  next() {
    const key = REBUS_KEY_CANDIDATES.find((c) => !this.used.has(c))
    if (!key) throw new Error("xd-crossword-migrator: ran out of characters to use as rebus keys")
    this.used.add(key)
    return key
  }
}

/**
 * Re-writes the 'Rebus' field in xd v4 syntax when it has pre-v4 parts: repeated keys ('1=O 1=A') become one
 * rule's options ('1=O|A'), rules joined with ',' are split up, and a value which v4 can't read (like '1=|') is
 * escaped, as pre-v4 values were literal strings. A key which the v4 grid reads as something else moves to its
 * character in `renames`, options from '^alt' answers are added, and the rules for '*' squares go on the end. Anything else is left as written.
 *
 * '/' (as in '1=C/P') has no meaning in v4. The v3 corpus used it for several different things, so working out
 * what each '/' meant takes knowing the puzzle, and those values are left as they are.
 */
function migrateRebusField(
  field: string,
  changes: { renames: Map<string, string>; extraOptions: Map<string, string[]>; newRules: RebusRule[] },
) {
  const { rules, errors, deprecations, unreadable } = parseRebusField(field)
  const renames = rules.some((r) => r.keys.some((k) => changes.renames.has(k)))
  const changed = errors.length || deprecations.length || renames || changes.extraOptions.size || changes.newRules.length
  if (!changed) return field

  // Writing out the rules would lose any which couldn't be read, so leave those for a person to fix
  if (unreadable.length) return changes.newRules.length ? `${field.trim()} ${serializeRebusField(changes.newRules)}` : field

  const migrated = rules.map((rule) => ({
    keys: rule.keys.map((k) => changes.renames.get(k) ?? k),
    options: rule.keys.length === 1 ? [...rule.options, ...(changes.extraOptions.get(rule.keys[0]) || []).map((o) => [o])] : rule.options,
  }))
  return serializeRebusField([...migrated, ...changes.newRules])
}

/** The single value of a rebus key with one option, for answers which spelled a rebus with its key */
const plainRebusWord = (puzzle: LegacyPuzzle, char: string) => {
  const rule = puzzle.rebus.rules.find((r) => r.keys.length === 1 && r.keys[0] === char && r.options.length === 1)
  return rule?.options[0][0]
}

/**
 * Pre-v4 answers could spell a rebus with its key ('C1NE' for CARNE), v4 answers always spell it out.
 * Only a key in a rebus or '*' square's place is spelled out, a key elsewhere is a letter of the answer.
 */
function spellOutRebusKeys(word: string, tiles: LegacyTile[] | undefined, puzzle: LegacyPuzzle, splitChar?: string) {
  if (!tiles || !puzzle.rebus.rules.length) return word

  const chars = [...word]
  let out = ""
  let i = 0
  const take = (count: number) => {
    // Split characters don't belong to a square, so they come along as they are
    for (let taken = 0; i < chars.length && taken < count; i++) {
      out += chars[i]
      if (chars[i] !== splitChar) taken++
    }
  }
  const restWithoutSplits = () => removeSplits(chars.slice(i).join(""), splitChar)

  for (const tile of tiles) {
    while (i < chars.length && chars[i] === splitChar) out += chars[i++]
    if (i >= chars.length) break

    if (tile.type === "rebus" || tile.type === "star") {
      const options = tile.type === "rebus" ? tile.options.filter(Boolean).sort((a, b) => [...b].length - [...a].length) : []
      const spelled = options.find((o) => restWithoutSplits().startsWith(o))
      if (spelled) {
        take([...spelled].length)
        continue
      }
      const char = chars[i]
      const expansion = plainRebusWord(puzzle, char) ?? (tile.type === "rebus" && char === tile.key ? tile.options[0] : undefined)
      if (expansion !== undefined) {
        out += expansion
        i++
        continue
      }
      // A '()' square the answer leaves empty
      if (tile.type === "rebus" && tile.options.includes("")) continue
    }
    take(1)
  }
  return out + chars.slice(i).join("")
}

// Schrödinger squares

/**
 * Pre-v4 Puzzmo files marked a Schrödinger square with '*', and gave its other values with '^alt' answers.
 * Each '*' square becomes a rebus key whose options are the values from the answers through it, in the order
 * they were read: a clue's first answer and its '^alt's, then the rest of its answers. Like the parser did,
 * only a clue with more than one answer adds values. Squares with the same options share a key.
 *
 * With `link`, squares in the same words share a linked rule instead, see `linkStarSquares`.
 *
 * '^alt' answers through a square from the Rebus field add their values to its options too.
 */
function migrateStarSquares(
  puzzle: LegacyPuzzle,
  clueLines: Map<number, ClueLine>,
  keys: KeyPicker,
  splitChar: string | undefined,
  link: boolean,
) {
  const values = new Map<string, string[]>()
  const fallback = new Map<string, string>()
  const extraOptions = new Map<string, string[]>()
  const altsForRef = new Map<string, string[]>()
  const altLinesMoved: number[] = []

  const clueRefs = new Set([...clueLines.values()].filter((e) => e.kind === "clue").map((e) => e.ref))
  for (const [i, entry] of clueLines) {
    if (entry.kind !== "meta" || !/^alt\d*$/.test(entry.key) || !clueRefs.has(entry.ref)) continue
    if (!altsForRef.has(entry.ref)) altsForRef.set(entry.ref, [])
    altsForRef.get(entry.ref)!.push(firstWord(entry.value))
    altLinesMoved.push(i)
  }

  const add = (map: Map<string, string[]>, key: string, value: string) => {
    if (!map.has(key)) map.set(key, [])
    if (!map.get(key)!.includes(value)) map.get(key)!.push(value)
  }

  const seen = new Set<string>()
  for (const entry of clueLines.values()) {
    if (entry.kind !== "clue" || seen.has(entry.ref)) continue
    seen.add(entry.ref)
    const cells = puzzle.slots[entry.ref[0] === "A" ? "across" : "down"].get(entry.num)
    if (!cells) continue
    const tiles = cells.map(([y, x]) => puzzle.tiles[y][x])
    if (!tiles.some((t) => t.type === "star" || (t.type === "rebus" && t.options.length > 1))) continue

    const answers = entry.answers.map((a) => removeSplits(firstWord(a), splitChar))
    const alts = (altsForRef.get(entry.ref) || []).map((a) => removeSplits(a, splitChar))

    const lists: [answers: string[], starsOnly: boolean][] = [
      [[answers[0], ...alts], false],
      [answers, true],
    ]
    for (const [list, starsOnly] of lists) {
      if (list.length < 2) continue
      for (const answer of list) {
        const inSlot = valuesInSlot(answer, tiles, puzzle)
        tiles.forEach((tile, t) => {
          const value = inSlot[t]
          if (value === undefined) return
          if (tile.type === "star") add(values, cellKey(cells[t]), value)
          else if (!starsOnly && tile.type === "rebus" && isOneKeyRule(puzzle, tile.key) && !tile.options.includes(value))
            add(extraOptions, tile.key, value)
        })
      }
    }

    // A '*' square which no clue gives alternatives for still gets the value from its first answer
    const first = valuesInSlot(answers[0], tiles, puzzle)
    tiles.forEach(
      (tile, t) =>
        tile.type === "star" && first[t] !== undefined && !fallback.has(cellKey(cells[t])) && fallback.set(cellKey(cells[t]), first[t]!),
    )
  }

  const optionsOf = (cell: string) => values.get(cell) || (fallback.has(cell) ? [fallback.get(cell)!] : [])
  const linked = new Map<string, LinkedSquares>()
  if (link) for (const group of linkStarSquares(puzzle, optionsOf)) group.cells.forEach((cell) => linked.set(cell, group))

  // Give each set of options a key, a single letter can go straight into the grid
  const cells = new Map<string, string>()
  const rules: RebusRule[] = []
  const keyForOptions = new Map<string, string>()
  puzzle.tiles.forEach((row, y) =>
    row.forEach((tile, x) => {
      if (tile.type !== "star") return

      // A linked rule's keys are handed out together at its first square, which comes first in reading order
      const group = linked.get(cellKey([y, x]))
      if (group) {
        if (cellKey([y, x]) === group.cells[0]) {
          const groupKeys = group.cells.map(() => keys.next())
          group.cells.forEach((cell, i) => cells.set(cell, groupKeys[i]))
          rules.push({ keys: groupKeys, options: group.options })
        }
        return
      }

      const options = optionsOf(cellKey([y, x]))
      if (!options.length) return
      if (options.length === 1 && /^[A-Z]$/.test(options[0])) {
        cells.set(cellKey([y, x]), options[0])
        return
      }
      const id = options.join("\u0000")
      if (!keyForOptions.has(id)) {
        const key = keys.next()
        keyForOptions.set(id, key)
        rules.push({ keys: [key], options: options.map((o) => [o]) })
      }
      cells.set(cellKey([y, x]), keyForOptions.get(id)!)
    }),
  )

  return { cells, rules, extraOptions, altsForRef, altLinesMoved }
}

const cellKey = ([y, x]: Cell) => `${y},${x}`

/** '*' squares (as `cellKey`s) in reading order which share a linked rule, each option has a value for every square */
type LinkedSquares = { cells: string[]; options: string[][] }

/**
 * For `linkSchrodingerSquares`. Puzzmo's player takes a Schrödinger square's options as going with the options in
 * the same position in the other Schrödinger squares of its across and down words, so `❶=G|B ❷=O|L ❸=L|U ❹=D|E`
 * in one word only allows GOLD or BLUE. This finds the '*' squares which that joins together, through the words
 * they share, and gives each group a linked rule with an option per position: `❶❷❸❹=GOLD|BLUE`.
 *
 * A group whose squares have different numbers of options isn't linked, as not every option has a partner in each
 * of the other squares, and a square on its own isn't either. Those squares keep a key each.
 */
function linkStarSquares(puzzle: LegacyPuzzle, optionsOf: (cell: string) => string[]): LinkedSquares[] {
  // Squares sharing a word end up with the same root, '*' squares with one value are letters or a plain rebus
  const parent = new Map<string, string>()
  const root = (cell: string): string => (parent.get(cell) === cell ? cell : root(parent.get(cell)!))
  puzzle.tiles.forEach((row, y) =>
    row.forEach((tile, x) => {
      if (tile.type === "star" && optionsOf(cellKey([y, x])).length > 1) parent.set(cellKey([y, x]), cellKey([y, x]))
    }),
  )
  for (const slot of [...puzzle.slots.across.values(), ...puzzle.slots.down.values()]) {
    const [first, ...others] = slot.map(cellKey).filter((cell) => parent.has(cell))
    for (const cell of others) parent.set(root(cell), root(first))
  }

  const groups = new Map<string, string[]>()
  for (const cell of parent.keys()) groups.set(root(cell), [...(groups.get(root(cell)) || []), cell])

  return [...groups.values()].flatMap((cells) => {
    const count = optionsOf(cells[0]).length
    if (cells.length < 2 || cells.some((cell) => optionsOf(cell).length !== count)) return []
    return [{ cells, options: Array.from({ length: count }, (_, i) => cells.map((cell) => optionsOf(cell)[i])) }]
  })
}

const isOneKeyRule = (puzzle: LegacyPuzzle, key: string) => puzzle.rebus.rules.some((r) => r.keys.length === 1 && r.keys[0] === key)

/** What an answer puts in each square of its slot, a rebus key in a square's place is that rebus */
function valuesInSlot(answer: string, tiles: LegacyTile[], puzzle: LegacyPuzzle) {
  const chars = [...answer]
  const values: (string | undefined)[] = []
  let i = 0
  tiles.forEach((tile, t) => {
    if (i >= chars.length) return
    const rest = chars.slice(i).join("")

    if (tile.type === "rebus" && tile.options.length === 1) {
      const word = tile.options[0]
      i += rest.startsWith(word) ? [...word].length : chars[i] === tile.key ? 1 : [...word].length
      return
    }
    if (tile.type === "rebus") {
      const option = tile.options.filter((o) => o && rest.startsWith(o)).sort((a, b) => [...b].length - [...a].length)[0]
      if (option) {
        values[t] = option
        i += [...option].length
        return
      }
    }

    const char = chars[i++]
    values[t] = plainRebusWord(puzzle, char) ?? char
  })
  return values
}

// Sections

/**
 * Pre-v4 Puzzmo xd allowed HTML style comments: a line starting with '<!--' until a line ending with '-->'.
 * xd has no comments, so those lines are removed.
 */
function removeComments(xd: string) {
  let inComment = false
  return xd
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim()
      if (!inComment && !trimmed.startsWith("<!--")) return true
      inComment = !trimmed.endsWith("-->")
      return false
    })
    .join("\n")
}

const findLastIndex = <T>(arr: T[], fn: (t: T) => boolean) => {
  for (let i = arr.length - 1; i >= 0; i--) if (fn(arr[i])) return i
  return -1
}

// Design

/** An unstyled cell is a '.', except a black square which echoes the grid's shape with a '#' */
const unstyledDesignCell = (tile: LegacyTile | undefined) => (tile?.type === "blank" ? "#" : ".")

function migrateDesignSection(design: Section, puzzle: LegacyPuzzle) {
  const rules = parseDesignRules(
    design.lines
      .join("\n")
      .replace(/<\/?style>/g, "")
      .split("\n")
      .filter((l) => l.includes("{") || l.includes("}") || l.includes(":"))
      .join("\n"),
  ).styles

  let insideRule = false
  let inGrid = false
  let gridRow = 0
  design.lines = design.lines.flatMap((line) => {
    if (!inGrid) {
      if (/<\/?style>/.test(line)) {
        const without = line.replace(/<\/?style>/g, "")
        if (!without.trim()) return []
        line = without.trimEnd()
      }

      const trimmed = line.trim()
      if (insideRule || trimmed.includes("{") || !trimmed) {
        for (const char of trimmed) {
          if (char === "{") insideRule = true
          if (char === "}") insideRule = false
        }
        return [line]
      }
      inGrid = true
    }

    if (!line.trim()) return [line]
    // '.' marks an unstyled cell in v4, pre-v4 files also used '#' and spaces. A black square keeps
    // its '#' (a style character without a rule is legal v4) so the design echoes the grid's shape.
    const tiles = puzzle.tiles[gridRow++] || []
    const indent = line.match(/^\s*/)![0]
    const row = [...line.trim()]
      .map((c, x) => (!rules[c] && (c === "#" || c === " " || c === ".") ? unstyledDesignCell(tiles[x]) : c))
      .join("")
    return [indent + row]
  })

  // Tidy up blank lines left behind by a removed <style> line at the very top
  while (design.lines.length > 1 && !design.lines[0].trim() && !design.lines[1].trim()) design.lines.shift()
}

// Bars

/**
 * Pre-v4 Puzzmo barred grids put their bars in the design, as `bar-left` and `bar-top`. In v4 the bars which end
 * entries go in a `## Bars` section after the grid: '|' on a cell's left edge, '-' on its top edge, '+' on both.
 */
function addBarsSection(sections: Section[], puzzle: LegacyPuzzle) {
  const rows = puzzle.tiles.map((row, y) =>
    row
      .map((tile, x) => {
        if (tile.type === "blank") return "#"
        const { left, top } = puzzle.bars(y, x)
        return left && top ? "+" : left ? "|" : top ? "-" : "."
      })
      .join(""),
  )
  if (!rows.some((row) => /[|+-]/.test(row))) return

  const grid = sections.findIndex((s) => s.type === "grid")
  sections.splice(grid + 1, 0, { type: "bars", header: "## Bars", lines: ["", ...rows, ""] })
}

/**
 * Takes `bar-left` and `bar-top` out of the design's rules, as the bars are in the Bars section now. A cell whose
 * rule only had bars is unstyled. Returns whether nothing is left, so the design section can go.
 */
function removeBarsFromDesign(design: Section, puzzle: LegacyPuzzle) {
  // The rules come first, the grid starts at the first line which isn't part of a rule
  let insideRule = false
  let gridStart = design.lines.length
  for (let i = 0; i < design.lines.length; i++) {
    const trimmed = design.lines[i].trim()
    if (!insideRule && trimmed && !trimmed.includes("{")) {
      gridStart = i
      break
    }
    for (const char of trimmed) {
      if (char === "{") insideRule = true
      if (char === "}") insideRule = false
    }
  }

  const { styles } = parseDesignRules(design.lines.slice(0, gridStart).join("\n"))
  if (!Object.values(styles).some((rule) => "bar-left" in rule || "bar-top" in rule)) return false

  const kept: DesignStyles = {}
  for (const [char, rule] of Object.entries(styles)) {
    const { "bar-left": _left, "bar-top": _top, ...rest } = rule
    if (Object.keys(rest).length) kept[char] = rest
  }
  if (!Object.keys(kept).length) return true

  let row = 0
  const grid = design.lines.slice(gridStart).map((line) => {
    if (!line.trim()) return line
    const tiles = puzzle.tiles[row++] || []
    const indent = line.match(/^\s*/)![0]
    return indent + [...line.trim()].map((c, x) => (styles[c] && !kept[c] ? unstyledDesignCell(tiles[x]) : c)).join("")
  })
  design.lines = ["", ...serializeDesignRules(kept).split("\n"), "", ...grid]
  return false
}

/**
 * Pre-v4 Puzzmo circled a cell with `background: circle`, and colored one with `background-light` and
 * `background-dark`, using each in its own theme. v4 circles a cell with `decoration: circle` and colors it with
 * `background`, and a `## Design: dark` section, after the Design section, changes the color for a dark theme.
 * A light color without a dark one is `background: none` there, as Puzzmo's player showed no color.
 * `background: shade` was how the ipuz importer wrote `shaded`.
 */
function migrateDesignProperties(design: Section, sections: Section[]) {
  const gridStart = designGridStart(design.lines)
  const { styles } = parseDesignRules(design.lines.slice(0, gridStart).join("\n"))
  const background = (value: string | undefined) => value?.trim().toLowerCase()
  const isPreV4 = (rule: Record<string, string>) =>
    background(rule.background) === "circle" ||
    background(rule.background) === "shade" ||
    "background-light" in rule ||
    "background-dark" in rule
  if (!Object.values(styles).some(isPreV4)) return

  const migrated: DesignStyles = {}
  const dark: DesignStyles = {}
  for (const [char, rule] of Object.entries(styles)) {
    const { "background-light": light, "background-dark": darkColor, ...rest } = rule
    const v4 = Object.fromEntries(
      Object.entries(rest).map(([key, value]) => {
        if (key !== "background") return [key, value]
        if (background(value) === "circle") return ["decoration", "circle"]
        // The ipuz importer wrote highlighted cells as 'shade'
        return [key, background(value) === "shade" ? "shaded" : value]
      }),
    )
    if (light !== undefined) v4.background = light
    if (darkColor !== undefined && darkColor !== v4.background) dark[char] = { background: darkColor }
    else if (darkColor === undefined && light !== undefined) dark[char] = { background: "none" }
    migrated[char] = v4
  }

  design.lines = ["", ...serializeDesignRules(migrated).split("\n"), "", ...design.lines.slice(gridStart)]
  if (!Object.keys(dark).length) return

  // The design ends with its grid, so the variant needs a blank line before its heading
  if (design.lines[design.lines.length - 1].trim()) design.lines.push("")
  const variant: Section = { type: "design variant", header: "## Design: dark", lines: ["", ...serializeDesignRules(dark).split("\n"), ""] }
  sections.splice(sections.indexOf(design) + 1, 0, variant)
}

/** Where a design section's grid starts, after the style rules */
function designGridStart(lines: string[]) {
  let insideRule = false
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim()
    if (!insideRule && trimmed && !trimmed.includes("{")) return i
    for (const char of trimmed) {
      if (char === "{") insideRule = true
      if (char === "}") insideRule = false
    }
  }
  return lines.length
}

type SpecialCells = { kind: "circle" | "shaded"; cells: Cell[] }

function migrateSpecialCells(puzzle: LegacyPuzzle, sections: Section[]): SpecialCells | undefined {
  const kind = puzzle.meta.special?.trim().toLowerCase()
  if (kind !== "circle" && kind !== "shaded") return undefined

  const grid = sections.find((s) => s.type === "grid")
  if (!grid) return undefined

  const cells: Cell[] = []
  grid.lines.filter((l) => l.trim()).forEach((line, y) => [...line.trim()].forEach((c, x) => /^[a-z]$/.test(c) && cells.push([y, x])))

  return cells.length ? { kind, cells } : undefined
}

function addSpecialCellsToDesign(design: Section, special: SpecialCells, puzzle: LegacyPuzzle) {
  // The reader has already picked a style character for these cells
  const [y0, x0] = special.cells[0]
  const char = puzzle.design?.positions[y0]?.[x0] || (special.kind === "circle" ? "O" : "S")

  const contentIndexes = design.lines.map((l, i) => (l.trim() ? i : -1)).filter((i) => i !== -1)
  const gridStart = contentIndexes.find(
    (i) => !design.lines[i].includes("{") && !design.lines[i].includes("}") && !design.lines[i].includes(":"),
  )

  const existingRules = parseDesignRules(design.lines.slice(0, gridStart ?? design.lines.length).join("\n")).styles
  const rule = special.kind === "circle" ? `${char} { decoration: circle }` : `${char} { background: shaded }`

  if (gridStart === undefined) {
    // No design grid yet, so make one the size of the puzzle
    const rows: string[][] = puzzle.tiles.map((row) => row.map(unstyledDesignCell))
    for (const [y, x] of special.cells) if (rows[y]) rows[y][x] = char
    const insertAt = contentIndexes.length ? contentIndexes[contentIndexes.length - 1] + 1 : 1
    const newLines = [...(existingRules[char] ? [] : [rule]), "", ...rows.map((r) => r.join(""))]
    if (!contentIndexes.length) design.lines = ["", ...newLines, ""]
    else design.lines.splice(insertAt, 0, ...newLines)
    return
  }

  const gridLineIndexes = contentIndexes.filter((i) => i >= gridStart)
  for (const [y, x] of special.cells) {
    const lineIndex = gridLineIndexes[y]
    if (lineIndex === undefined) continue
    const line = design.lines[lineIndex]
    const indent = line.match(/^\s*/)![0]
    const cells = [...line.trim()]
    // A cell can only have one style, so leave any which already have one
    if (cells[x] === "." || cells[x] === "#" || cells[x] === undefined) {
      while (cells.length < x) cells.push(unstyledDesignCell(puzzle.tiles[y]?.[cells.length]))
      cells[x] = char
    }
    design.lines[lineIndex] = indent + cells.join("")
  }

  if (existingRules[char]) return

  // Put the new rule after the last existing one, or before the grid
  const lastRule = findLastIndex(design.lines.slice(0, gridStart), (l) => l.includes("}"))
  if (lastRule === -1) design.lines.splice(gridStart, 0, rule, "")
  else design.lines.splice(lastRule + 1, 0, rule)
}

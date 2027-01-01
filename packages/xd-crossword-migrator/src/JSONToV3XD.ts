import type { Clue, CrosswordJSON, Position, Tile, XDownComponent } from "xd-crossword-tools-parser"
import { serializeDeclarations } from "./legacyParser/declarations"
import { parseXDown } from "./legacyParser/xdown"
import { REBUS_KEY_CANDIDATES } from "./rebusKeys"
import { isXDownClueMetadata } from "./clueMetadata"

/** The kinds of xd v4 features which pre-v4 xd has no way to write */
export type V3LossKind =
  /** '?' cells, written as '?' which 14.x reads as the letter '?' */
  | "unfilled-cell"
  /** '_' spacers, written as black squares */
  | "spacer"
  /** Rebus rules which link several keys, each key keeps its own options but nothing links them */
  | "linked-rebus"
  /** A slot's second (and later) clues, as pre-v4 xd reads a repeated clue as the first one's hint */
  | "extra-clue"
  /** Uniclues and other clues which aren't across or down, which pre-v4 xd doesn't have */
  | "other-clue"
  /** An empty answer (a ' ~' which ends the line), and a clue with no answer, which is written with the one its squares spell */
  | "answer"
  /** Answers which can't be '^alt' answers, as 14.x would add values from them to the slot's Schrödinger squares */
  | "extra-answer"
  /** Splits which 14.x would put in a different place */
  | "splits"
  /** xdown which 14.x's markup can't say, like line breaks and clips */
  | "xdown"
  /** Design properties which 14.x's style parser can't read */
  | "design"
  /** Barred grids with rebus or Schrödinger squares, which 14.x won't read */
  | "barred-rebus"
  /** Start cells which can't be written */
  | "start"
  /** Section text which 14.x reads differently: comment-like lines, a section it would take for another */
  | "section"

/** Something in the puzzle which the pre-v4 file doesn't have, or has differently */
export interface V3Loss {
  kind: V3LossKind
  message: string
  /** The clues it is about, like `A1` */
  clues?: string[]
  /** The grid cells it is about */
  positions?: Position[]
  /** The metadata field it is about */
  metadata?: string
  /** The design style character it is about */
  style?: string
}

export interface V3XDResult {
  /** The puzzle as pre-v4 Puzzmo xd */
  xd: string
  /** What couldn't be written, an empty list means 14.x reads the same puzzle */
  lost: V3Loss[]
}

/**
 * Writes a puzzle read from xd v4 (a `CrosswordJSON` from xd-crossword-tools-parser 15+) as pre-v4 Puzzmo xd: the xd
 * which xd-crossword-tools-parser 14.x reads, for apps which still use it. This is the opposite of `migrateXDToV4`,
 * which turns the file back into v4 that reads as the same puzzle.
 *
 * - Schrödinger squares get repeated rebus keys (`1=O 1=A`), linked rules become one rule per key, and the answers
 *   after the first move to `^alt:`, `^alt1:` lines when 14.x won't read them as more values for the squares
 * - Split characters go back inside the answer (`~ OK|GO`), and `splitcharacter: |` is added when it isn't set
 * - xdown is written in the pre-v4 markup: `{@text|url@}`, `{![url|alt|width|height]!}`, `{#text|light|dark#}`
 * - Images which name an item in the Media section (`ref: whale`) get its URI. 14.x keeps the section as one it
 *   doesn't know, so what else uses it (the design and notes) still works once the file is migrated back to v4
 * - The design is wrapped in `<style>`, with a rule per character, and a barred grid gets `form: barred` with its
 *   bars as `bar-left` and `bar-top` styles
 * - Rebus keys which 14.x can't read as one grid cell (like emoji) are given another character
 *
 * Anything which 14.x would read differently is listed in `lost`, the xd is still written as well as it can be.
 */
export function JSONToV3XD(json: CrosswordJSON): V3XDResult {
  const lost: V3Loss[] = []
  const barred = json.tiles.some((row) => row.some((tile) => tile.type !== "blank" && !!tile.design?.length))

  const grid = writeGrid(json, lost)
  const splitChar = json.meta.splitcharacter || "|"
  const clues = writeClues(json, grid, barred, splitChar, lost)
  const design = writeDesign(json, barred, lost)

  if (barred && json.tiles.some((row) => row.some((t) => t.type === "rebus" || t.type === "schrodinger"))) {
    lost.push({
      kind: "barred-rebus",
      message: "14.x doesn't read barred grids which have rebus or Schrödinger squares, it reports an error and leaves out the clues",
    })
  }

  const sections: string[] = []
  sections.push(
    section(
      "Metadata",
      writeMetadata(
        json,
        { rebus: grid.rebusField, splitChar: clues.usesSplits && !json.meta.splitcharacter ? splitChar : undefined, barred },
        lost,
      ),
    ),
  )
  sections.push(section("Grid", grid.rows))
  sections.push(section("Clues", [...clues.across, "", ...clues.down]))

  if (design.length) sections.push(section("Design", design))

  if (json.start) sections.push(section("Start", writeStart(json, grid.keys, lost)))

  if (json.notes) sections.push(section("Notes", checkComments(json.notes, "the notes", lost)))

  for (const unknown of Object.values(json.unknownSections)) {
    // v4 doesn't know either of these sections, but 14.x does
    const title = unknown.title.trim().toLowerCase()
    if (title === "meta") {
      lost.push({ kind: "section", message: "14.x reads a '## Meta' section as the metadata, rather than a section it doesn't know" })
    } else if (title.startsWith("metapuzzle")) {
      lost.push({
        kind: "section",
        message: "14.x reads a '## Metapuzzle' section as a question and answer, rather than a section it doesn't know",
      })
    }
    sections.push(section(unknown.title, checkComments(unknown.content, `'## ${unknown.title}'`, lost)))
  }

  const media = Object.entries(json.media || {})
  if (media.length)
    sections.push(
      section(
        "Media",
        media.map(([key, uri]) => `${key}: ${uri}`),
      ),
    )

  return { xd: sections.join("\n\n") + "\n", lost }
}

const section = (title: string, lines: string[]) => [`## ${title}`, "", ...lines].join("\n").trimEnd()

/**
 * 14.x skips a line starting with '<!--' anywhere in a file, and the lines after it up to one ending with '-->', so
 * those lines aren't written: the rest is still read, and the migrator would remove them as comments anyway
 */
function checkComments(text: string, where: string, lost: V3Loss[]) {
  const lines = text.split("\n")
  const kept = lines.filter((line) => !line.trim().startsWith("<!--"))
  if (kept.length !== lines.length) {
    lost.push({ kind: "section", message: `Lines in ${where} which start with '<!--' aren't written, 14.x skips them as comments` })
  }
  return kept
}

// Grid

/** A square as 14.x will read it from the written grid */
type V3Tile =
  | { type: "blank" }
  | { type: "letter"; letter: string }
  | { type: "rebus"; symbol: string; word: string }
  | { type: "schrodinger"; symbol: string; validOptions: string[] }

/** Hands out characters which the file doesn't use yet, falling back to the Private Use Area */
function charPicker(candidates: string[], used: Set<string>) {
  return () => {
    const found = candidates.find((c) => !used.has(c))
    if (found) {
      used.add(found)
      return found
    }
    for (let code = 0xe000; code <= 0xf8ff; code++) {
      const char = String.fromCharCode(code)
      if (!used.has(char)) {
        used.add(char)
        return char
      }
    }
    throw new Error("xd-crossword-migrator: ran out of characters for the pre-v4 grid")
  }
}

/** 14.x reads a grid row by UTF-16 code unit, and gives these characters a meaning, so a rebus key can't be one */
const unusableKey = (char: string) => char.length !== 1 || "#.*=?_ ".includes(char)
/** A letter which 14.x would read as something else needs a rebus key: one outside the BMP, or '*' (a Schrödinger square) */
const unusableLetter = (letter: string) => letter.length !== 1 || letter === "*"

/** A square of a linked rule can repeat an option ('34=AR|OR' gives 4 'R|R'), it's written once as the migrator would keep one */
const optionsOf = (tile: Extract<Tile, { type: "schrodinger" }>) => [
  ...new Set(tile.validOptions?.length ? tile.validOptions : [...tile.validLetters, ...tile.validRebuses.map((r) => r.letters)]),
]

function writeGrid(json: CrosswordJSON, lost: V3Loss[]) {
  // Characters which are written as they are, so new keys don't clash with them
  const used = new Set<string>()
  for (const row of json.tiles) {
    for (const tile of row) {
      if (tile.type === "letter") used.add(tile.unfilled ? "?" : tile.letter)
      if ((tile.type === "rebus" || tile.type === "schrodinger") && tile.symbol) used.add(tile.symbol)
    }
  }
  const nextKey = charPicker(REBUS_KEY_CANDIDATES, used)

  /** The grid character for each v4 symbol, letter or set of options which needs a rebus key */
  const keys = new Map<string, string>()
  const keyFor = (id: string, original?: string) => {
    if (!keys.has(id)) keys.set(id, original && !unusableKey(original) ? original : nextKey())
    return keys.get(id)!
  }

  const rules: { key: string; values: string[] }[] = []
  const addRule = (key: string, values: string[]) => {
    if (!rules.some((r) => r.key === key)) rules.push({ key, values })
  }

  const unfilled: Position[] = []
  const spacers: Position[] = []
  const linked = new Map<string, Position[]>()

  const tiles: V3Tile[][] = json.tiles.map((row, index) =>
    row.map((tile, col): V3Tile => {
      switch (tile.type) {
        case "blank":
          if (tile.spacer) spacers.push({ col, index })
          return { type: "blank" }

        case "letter": {
          if (tile.unfilled) {
            unfilled.push({ col, index })
            return { type: "letter", letter: "?" }
          }
          if (!unusableLetter(tile.letter)) return { type: "letter", letter: tile.letter }
          const key = keyFor(`letter:${tile.letter}`)
          addRule(key, [tile.letter])
          return { type: "rebus", symbol: key, word: tile.letter }
        }

        case "rebus": {
          const key = keyFor(`symbol:${tile.symbol}`, tile.symbol)
          addRule(key, [tile.word])
          return { type: "rebus", symbol: key, word: tile.word }
        }

        case "schrodinger": {
          const options = optionsOf(tile)
          const key = tile.symbol ? keyFor(`symbol:${tile.symbol}`, tile.symbol) : keyFor(`options:${options.join("\u0000")}`)
          if (tile.linked) linked.set(tile.linked, [...(linked.get(tile.linked) || []), { col, index }])
          addRule(key, options)
          // A key with one value is a rebus to 14.x
          if (options.length === 1) return { type: "rebus", symbol: key, word: options[0] }
          return { type: "schrodinger", symbol: key, validOptions: options }
        }
      }
    }),
  )

  const char = (tile: V3Tile) => (tile.type === "blank" ? "." : tile.type === "letter" ? tile.letter : tile.symbol)
  const rows = tiles.map((row) => row.map(char).join(""))

  if (unfilled.length) {
    lost.push({
      kind: "unfilled-cell",
      message: "Unfilled cells are written as '?', which 14.x reads as the letter '?'",
      positions: unfilled,
    })
  }
  if (spacers.length) {
    lost.push({ kind: "spacer", message: "Spacers ('_') are written as black squares", positions: spacers })
  }
  for (const [keys, positions] of linked) {
    lost.push({
      kind: "linked-rebus",
      message: `The squares of the linked rebus rule '${keys}' each keep their options in the same order, but 14.x doesn't know that they are linked`,
      positions,
    })
  }

  // 14.x reads 'Rebus' by splitting on spaces, and a key given more than once is a Schrödinger square
  const rebusField = rules.flatMap((rule) => rule.values.map((value) => `${rule.key}=${value}`)).join(" ")
  /** The grid character for v4 symbols and letters which aren't written as they are */
  const renamed = new Map([...keys].filter(([id]) => !id.startsWith("options:")).map(([id, key]) => [id.slice(id.indexOf(":") + 1), key]))

  return { rows, tiles, rebusField, keys: renamed }
}

// Metadata

function writeMetadata(json: CrosswordJSON, extra: { rebus: string; splitChar?: string; barred: boolean }, lost: V3Loss[]) {
  const lines: string[] = []
  const write = (key: string, value: string) => lines.push(value ? `${key}: ${value}` : `${key}:`)
  let wroteRebus = false
  let wroteForm = false

  for (const [key, value] of Object.entries(json.meta)) {
    // Editor info, like 'title:line'
    if (key.includes(":")) continue
    // The parser's defaults, for fields the file didn't have, which 14.x has too
    if (json.metaDisplay && !(key in json.metaDisplay) && value === "Not set" && ["title", "author", "date", "editor"].includes(key))
      continue

    if (key === "rebus") {
      if (extra.rebus) write(key, extra.rebus)
      wroteRebus = true
      continue
    }

    if (key === "form") {
      const isBarred = value.trim().toLowerCase() === "barred"
      // In v4 'form: barred' doesn't mean anything, in 14.x it makes the grid barred
      if (isBarred && !extra.barred) continue
      if (extra.barred && !isBarred)
        lost.push({
          kind: "section",
          message: `'form: ${value}' is replaced by 'form: barred', which is how 14.x knows the grid is barred`,
          metadata: key,
        })
      if (extra.barred) {
        write(key, "barred")
        wroteForm = true
        continue
      }
    }

    const markup = writeMarkup(value, json.metaDisplay?.[key])
    markup.lost.forEach((message) => lost.push({ kind: "xdown", message: `The '${key}' field: ${message}`, metadata: key }))
    write(key, markup.text)
  }

  if (extra.rebus && !wroteRebus) write("rebus", extra.rebus)
  if (extra.splitChar) write("splitcharacter", extra.splitChar)
  if (extra.barred && !wroteForm) write("form", "barred")
  return lines
}

// Clues

function writeClues(json: CrosswordJSON, grid: ReturnType<typeof writeGrid>, barred: boolean, splitChar: string, lost: V3Loss[]) {
  // 14.x only reads splits when the file has a split character, so one is added when an answer has splits. When there
  // isn't one, it uses '-' to line up '^alt' answers
  // An empty answer ('A5. Mime ~') can't be written, so it's left out
  const answersOf = (c: Clue) =>
    (c.answers?.length
      ? c.answers
      : c.answer
        ? [{ answer: c.answer, splits: c.splits, rebusInternalSplits: c.rebusInternalSplits }]
        : []
    ).filter((a) => a.answer !== "")
  const hasSplits = (a: ReturnType<typeof answersOf>[number]) =>
    !!a.splits?.length || Object.values(a.rebusInternalSplits || {}).some((s) => s.length)
  const usesSplits = !barred && [...json.clues.across, ...json.clues.down].some((c) => answersOf(c).some(hasSplits))
  const legacySplitChar = json.meta.splitcharacter || (usesSplits ? splitChar : "-")
  const barredSplits = new Set<string>()

  /** 14.x's view of the rebus keys with one value */
  const rebuses: Record<string, string> = {}
  for (const row of grid.tiles) for (const tile of row) if (tile.type === "rebus") rebuses[tile.symbol] = tile.word

  const writeDirection = (clues: Clue[], dir: "A" | "D") => {
    const lines: string[] = []
    const seen = new Set<number>()

    for (const clue of clues) {
      if (seen.has(clue.number)) continue
      seen.add(clue.number)
      const ref = `${dir}${clue.number}`

      const tiles = clueTiles(clue, grid.tiles)
      const answers = [...answersOf(clue)]

      // A slot's other clues are its hint to 14.x, so only the first is written. The answers of the others are kept
      const others = clues.filter((c) => c.number === clue.number && c !== clue)
      for (const other of others) {
        lost.push({
          kind: "extra-clue",
          message: `${ref} has another clue, '${other.body}', and pre-v4 xd reads a second clue for a slot as the first one's hint`,
          clues: [ref],
        })
        for (const a of answersOf(other)) if (!answers.some((b) => b.answer === a.answer)) answers.push(a)
      }

      // An answer with its split characters, when 14.x puts them in the same places
      const withSplits = (a: (typeof answers)[number]) => {
        if (!hasSplits(a)) return { text: a.answer, splitsLost: false }
        if (barred) return { text: a.answer, splitsLost: true }
        const text = spellWithSplits(a.answer, clue.tiles, splitChar, a.splits, a.rebusInternalSplits)
        return sameSplits(legacySplits(text, splitChar, tiles), a) ? { text, splitsLost: false } : { text: a.answer, splitsLost: true }
      }
      const splitsLost = (answer: string) => {
        if (barred) barredSplits.add(ref)
        else
          lost.push({
            kind: "splits",
            message: `14.x would put the splits of ${ref}'s answer '${answer}' in different places, so they aren't written`,
            clues: [ref],
          })
      }

      // 14.x has no empty answers, and needs an answer, so a clue without one gets what its squares spell
      const hasEmptyAnswer = clue.answers?.some((a) => a.answer === "")
      if (!answers.length) {
        const spelled = spellTiles(clue.tiles)
        const why = hasEmptyAnswer ? "only has an empty answer" : "has no answer"
        lost.push({
          kind: "answer",
          message: `${ref} ${why}, so it's written with '${spelled}', what its squares spell, as pre-v4 xd needs one`,
          clues: [ref],
        })
        answers.push({ answer: spelled })
      } else if (hasEmptyAnswer) {
        lost.push({ kind: "answer", message: `${ref}'s empty answer isn't written, pre-v4 xd doesn't have empty answers`, clues: [ref] })
      }

      const [primary, ...rest] = answers
      const first = withSplits(primary)
      if (first.splitsLost) splitsLost(primary.answer)

      // Metadata, which 14.x lowercases. A key with ':' is editor info, and 14.x can't read a key without a value
      const metadata: [string, string][] = []
      for (const [key, value] of Object.entries(clue.metadata || {})) {
        if (key.includes(":") || typeof value !== "string" || !value.trim()) continue
        if (isXDownClueMetadata(key)) {
          const markup = writeMarkup(value, clue.metadata?.[`${key}:display`] as unknown as XDownComponent[] | undefined)
          markup.lost.forEach((message) => lost.push({ kind: "xdown", message: `${ref}'s ${key}: ${message}`, clues: [ref] }))
          metadata.push([key, markup.text])
        } else {
          metadata.push([key, value])
        }
      }

      // The other answers are '^alt' answers, which 14.x also reads as values for the slot's Schrödinger squares,
      // so they're only written when they don't add any
      if (rest.length) {
        const existing = metadata.filter(([key]) => key.startsWith("alt"))
        const extra = rest.filter((a) => !existing.some(([_, value]) => value === a.answer))
        const altKeys: string[] = []
        for (let i = 0; altKeys.length < extra.length; i++) {
          const key = i === 0 ? "alt" : `alt${i}`
          if (!metadata.some(([k]) => k === key)) altKeys.push(key)
        }

        const fits = (alts: string[]) =>
          !altsChangeSquares([primary.answer, ...existing.map(([_, v]) => v), ...alts], tiles, rebuses, legacySplitChar)
        const spelled = extra.map(withSplits)
        const plain = extra.map((a) => a.answer)

        if (fits(spelled.map((s) => s.text))) {
          spelled.forEach((s, i) => {
            if (s.splitsLost) splitsLost(extra[i].answer)
            metadata.push([altKeys[i], s.text])
          })
        } else if (fits(plain)) {
          plain.forEach((a, i) => metadata.push([altKeys[i], a]))
          if (extra.some(hasSplits)) {
            if (barred) barredSplits.add(ref)
            else
              lost.push({
                kind: "splits",
                message: `The splits of ${ref}'s other answers aren't written, 14.x would read their split characters as values for its Schrödinger squares`,
                clues: [ref],
              })
          }
        } else {
          lost.push({
            kind: "extra-answer",
            message: `${ref}'s other answers (${plain.join(", ")}) aren't written, 14.x would read '^alt' answers through its Schrödinger squares as more values for them`,
            clues: [ref],
          })
        }
      }

      const body = writeMarkup(clue.body, clue.display)
      body.lost.forEach((message) => lost.push({ kind: "xdown", message: `${ref}'s clue: ${message}`, clues: [ref] }))

      // 14.x needs a space either side of an empty body: 'A1.  ~ ANSWER'
      lines.push(`${ref}. ${body.text} ~ ${first.text}`)
      for (const [key, value] of metadata) lines.push(`${ref} ^${key}: ${value}`)
      if (metadata.length) lines.push("")
    }

    while (lines.length && !lines[lines.length - 1]) lines.pop()
    return lines
  }

  const across = writeDirection(json.clues.across, "A")
  const down = writeDirection(json.clues.down, "D")

  for (const clue of json.clues.other || []) {
    const kind = clue.number !== undefined ? "uniclue" : "clue"
    lost.push({
      kind: "other-clue",
      message: `The ${kind} '${clue.reference}. ${clue.body}' isn't written, pre-v4 xd only has across and down clues`,
    })
  }

  if (barredSplits.size) {
    lost.push({
      kind: "splits",
      message:
        "14.x finds a barred grid's entries by their answers, and reads each part of an answer with split characters as its own entry, so splits aren't written",
      clues: [...barredSplits],
    })
  }

  return { across, down, usesSplits }
}

/** What a clue's squares spell, a Schrödinger square giving its first option */
function spellTiles(tiles: Tile[]) {
  return tiles
    .map((tile) => {
      if (tile.type === "letter") return tile.unfilled ? "?" : tile.letter
      if (tile.type === "rebus") return tile.word
      if (tile.type === "schrodinger") return optionsOf(tile)[0] ?? ""
      return ""
    })
    .join("")
}

/** The squares of a clue, as 14.x will read them */
function clueTiles(clue: Clue, tiles: V3Tile[][]) {
  const { col, index } = clue.position
  return clue.tiles.map(
    (_, i) => (clue.direction === "across" ? tiles[index]?.[col + i] : tiles[index + i]?.[col]) || ({ type: "blank" } as V3Tile),
  )
}

/** How many characters of the answer each v4 square takes up, a Schrödinger square takes the longest value it spells */
function v4TileLengths(tiles: Tile[], answer: string) {
  const chars = [...answer]
  let at = 0
  return tiles.map((tile) => {
    let length = 1
    if (tile.type === "rebus") length = [...tile.word].length
    if (tile.type === "schrodinger") {
      const rest = chars.slice(at).join("")
      const spelled = optionsOf(tile)
        .filter((option) => rest.startsWith(option))
        .sort((a, b) => [...b].length - [...a].length)[0]
      length = spelled !== undefined ? [...spelled].length : 1
    }
    at += length
    return length
  })
}

/** Puts split characters into an answer: after the squares in `splits`, and inside multi-letter squares */
function spellWithSplits(answer: string, tiles: Tile[], splitChar: string, splits: number[] = [], internal: Record<number, number[]> = {}) {
  const chars = [...answer]
  const lengths = v4TileLengths(tiles, answer)
  let out = ""
  let at = 0
  lengths.forEach((length, t) => {
    for (let i = 0; i < length && at < chars.length; i++) {
      out += chars[at++]
      if (i < length - 1 && internal[t]?.includes(i)) out += splitChar
    }
    if (splits.includes(t)) out += splitChar
  })
  return out + chars.slice(at).join("")
}

const sameSplits = (
  a: { splits?: number[]; rebusInternalSplits?: Record<number, number[]> },
  b: { splits?: number[]; rebusInternalSplits?: Record<number, number[]> },
) => {
  const norm = (s: typeof a) =>
    JSON.stringify({
      splits: [...(s.splits || [])].sort((x, y) => x - y),
      internal: Object.entries(s.rebusInternalSplits || {})
        .filter(([_, v]) => v.length)
        .map(([k, v]) => [Number(k), [...v].sort((x, y) => x - y)])
        .sort((x, y) => (x[0] as number) - (y[0] as number)),
    })
  return norm(a) === norm(b)
}

/** Where 14.x puts the splits of an answer written with split characters, it counts a Schrödinger square as one character */
function legacySplits(written: string, splitChar: string, tiles: V3Tile[]) {
  const splitPositions: number[] = []
  let charIndex = 0
  for (const char of written) {
    if (char === splitChar) splitPositions.push(charIndex - 1)
    else charIndex++
  }

  const charToTile = new Map<number, { tile: number; internal: number }>()
  let at = 0
  tiles.forEach((tile, t) => {
    if (tile.type === "rebus") [...tile.word].forEach((_, internal) => charToTile.set(at++, { tile: t, internal }))
    else charToTile.set(at++, { tile: t, internal: 0 })
  })

  const splits = new Set<number>()
  const rebusInternalSplits: Record<number, number[]> = {}
  for (const position of splitPositions) {
    const mapping = charToTile.get(position)
    if (!mapping) continue
    const tile = tiles[mapping.tile]
    if (tile.type === "rebus" && mapping.internal < [...tile.word].length - 1) {
      rebusInternalSplits[mapping.tile] = [...new Set([...(rebusInternalSplits[mapping.tile] || []), mapping.internal])]
      continue
    }
    splits.add(mapping.tile)
  }
  return { splits: [...splits], rebusInternalSplits }
}

/** 14.x's replaceWordWithSymbol, which it uses to line '^alt' answers up with their squares (by UTF-16 code unit) */
function legacyReplaceWordWithSymbol(word: string, tiles: V3Tile[], splitChar: string) {
  let out = ""
  let tileIndex = 0
  let i = 0
  while (i < word.length && tileIndex < tiles.length) {
    const char = word[i]
    const tile = tiles[tileIndex]
    const rebus = tile.type === "rebus" && char !== splitChar
    out += rebus ? tile.symbol : char
    if (char !== splitChar) tileIndex++
    if (rebus) {
      const splitChars = word
        .slice(i, i + tile.word.length)
        .split("")
        .filter((c) => c === splitChar).length
      i += tile.word.length + splitChars
    } else {
      i++
    }
  }
  return out
}

/**
 * When a clue has '^alt' answers, 14.x adds the character each answer has in a Schrödinger square's place to its values.
 * Whether that would add any, which it does when an answer goes through a multi-letter value or has split characters.
 */
function altsChangeSquares(answers: string[], tiles: V3Tile[], rebuses: Record<string, string>, splitChar: string) {
  const lined = answers.map((answer) => legacyReplaceWordWithSymbol(answer, tiles, splitChar))
  return tiles.some(
    (tile, t) =>
      tile.type === "schrodinger" &&
      lined.some((answer) => t < answer.length && !tile.validOptions.includes(rebuses[answer[t]] || answer[t])),
  )
}

// xdown

const STYLE_CHARS: Record<string, string> = {
  italics: "/",
  bold: "*",
  underscore: "_",
  strike: "-",
  subscript: "~",
  superscript: "^",
  smallcaps: "=",
}

/**
 * Writes xdown as the markup 14.x reads, with what it couldn't say. Text without a '{' has no markup in either version.
 * The result is read back with the pre-v4 rules to check that it says the same thing.
 */
function writeMarkup(raw: string, display: XDownComponent[] | undefined): { text: string; lost: string[] } {
  if (!raw.includes("{")) return { text: raw, lost: [] }

  const components = (display || parseXDown(raw)) as XDownComponent[]
  const lost: string[] = []
  let lineBreaks = false
  let clips = false
  const unknownSpans: string[] = []

  const write = (components: XDownComponent[]): string =>
    components
      .map((c) => {
        switch (c[0]) {
          case "text":
            return c[1]
          case "linebreak":
            lineBreaks = true
            return " "
          case "italics":
          case "bold":
          case "underscore":
          case "strike":
          case "subscript":
          case "superscript":
          case "smallcaps": {
            const char = STYLE_CHARS[c[0]]
            return `{${char}${write(c[2])}${char}}`
          }
          case "link":
            return c[2] ? `{@${write(c[3])}|${c[2]}@}` : `{@${write(c[3])}@}`
          case "img": {
            const [, url, alt, block, width, height] = c
            const parts = [url]
            if (alt || width || height) parts.push(alt)
            if (width || height) parts.push(width || "")
            if (height) parts.push(height)
            return `{!${block ? "!" : ""}[${parts.join("|")}]!}`
          }
          case "clip":
            clips = true
            return write(clipAsText(c))
          case "color":
            return `{#${write(c[4])}|${c[2]}|${c[3]}#}`
          case "unknown":
            unknownSpans.push(c[2])
            return write(c[3])
        }
      })
      .join("")

  const text = write(components)
  if (lineBreaks) lost.push("line breaks ('{\\\\}') are written as spaces, pre-v4 markup doesn't have them")
  if (clips) lost.push("sounds and videos ('{%clip%}') are written as their text, pre-v4 markup doesn't have them")
  for (const span of unknownSpans) lost.push(`'${span}' is a span type xd doesn't define yet, so it's written as what it shows`)

  const reads = (written: string) => JSON.stringify(normaliseMarkup(parseXDown(written, { legacy: true }) as XDownComponent[]))
  if (reads(text) === JSON.stringify(normaliseMarkup(components))) return { text, lost }

  // Markup which 14.x would read differently (like a '|' in a link's text) is written as plain text, so 14.x still
  // shows what it says, and a trip back through the migrator doesn't change it further
  const plain = plainText(components)
  if (reads(plain) === JSON.stringify(normaliseMarkup([["text", plain]]))) {
    lost.push(`14.x can't read the markup in '${text}', so it's written without markup: '${plain}'`)
    return { text: plain, lost }
  }
  lost.push(`14.x reads '${text}' as different markup`)
  return { text, lost }
}

/** What markup says without its formatting: line breaks as spaces, as 14.x has none, and an image as its alt text */
const plainText = (components: XDownComponent[]): string =>
  components
    .map((c) => {
      switch (c[0]) {
        case "text":
          return c[1]
        case "linebreak":
          return " "
        case "img":
          return c[2]
        case "link":
          return plainText(c[3])
        case "clip":
          return plainText(clipAsText(c))
        case "color":
          return plainText(c[4])
        case "unknown":
          return plainText(c[3])
        default:
          return plainText(c[2])
      }
    })
    .join("")

/** A clip's text is for when it can't be played, one without any is '[audio]' or '[video]' so the clue still says it's there */
const clipAsText = (c: Extract<XDownComponent, [type: "clip", ...unknown[]]>): XDownComponent[] =>
  plainText(c[4]) ? c[4] : [["text", `[${c[3]}]`]]
const clipsAsText = (c: XDownComponent): XDownComponent[] =>
  c[0] === "clip" ? clipAsText(c).flatMap(clipsAsText) : c[0] === "unknown" ? c[3].flatMap(clipsAsText) : [c]

/**
 * Markup as what it shows: line breaks and clips as the text they're written as, a span type xd doesn't define as its
 * content, neighbouring text joined, the raw text of spans dropped
 */
function normaliseMarkup(components: XDownComponent[]): unknown[] {
  const out: unknown[] = []
  for (const c of components.flatMap(clipsAsText)) {
    const node: unknown =
      c[0] === "text" || c[0] === "linebreak"
        ? ["text", c[0] === "text" ? c[1] : " "]
        : c[0] === "link"
          ? ["link", c[2], normaliseMarkup(c[3])]
          : c[0] === "color"
            ? ["color", c[2], c[3], normaliseMarkup(c[4])]
            : c[0] === "img"
              ? ["img", c[1], c[2], !!c[3], c[4] || "", c[5] || ""]
              : [c[0], normaliseMarkup(c[2] as XDownComponent[])]

    const last = out[out.length - 1] as unknown[] | undefined
    if ((node as unknown[])[0] === "text" && last?.[0] === "text") last[1] = (last[1] as string) + (node as string[])[1]
    else out.push(node)
  }
  return out.filter((c) => !((c as unknown[])[0] === "text" && (c as string[])[1] === ""))
}

// Design

/** Characters 14.x can't use for a style: it splits the design grid by UTF-16 code unit, skips '.', '#' and ' ', and these mean something to its style parser */
const unusableStyleChar = (char: string) => char.length !== 1 || ".# {};:,".includes(char)
/** 14.x's style parser reads each property up to a ':', ';' or '}', and errors on a ',' */
const unreadableDeclaration = (text: string) => /[:;,{}\n]|<\/?style>/.test(text)

const STYLE_CANDIDATES = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"]

/**
 * Pre-v4 Puzzmo circled a cell with `background: circle`, and colored one with `background-light` and
 * `background-dark`, using each in its own theme. v4 has `decoration: circle`, a `background` color, and a
 * `## Design: dark` section with the dark theme's colors. Other variants, and anything else in the dark one,
 * can't be written. The colors go last in a rule, where migrating puts them back, so writing again changes nothing.
 */
function v3DesignStyles(v4Design: CrosswordJSON["design"], lost: V3Loss[]) {
  if (!v4Design) return {}

  // 14.x styles are one character, so it can't have Grid's colors (or a selector which xd doesn't define)
  const isCell = (char: string) => [...char].length === 1
  for (const [char, rule] of [v4Design.styles, ...(v4Design.variants || []).map((v) => v.styles)].flatMap((styles) =>
    Object.entries(styles),
  )) {
    if (isCell(char)) continue
    const why = char === "Grid" ? "14.x has no colors for the whole grid" : "14.x styles are one character"
    lost.push({
      kind: "design",
      message: `'${char} { ${serializeDeclarations(Object.entries(rule), { inRule: true })} }' isn't written, ${why}`,
      style: char,
    })
  }
  const cells = (styles: Record<string, Record<string, string>>) =>
    Object.fromEntries(Object.entries(styles).filter(([char]) => isCell(char)))
  const design = {
    ...v4Design,
    styles: cells(v4Design.styles),
    variants: v4Design.variants?.map((v) => ({ ...v, styles: cells(v.styles) })),
  }

  const dark: Record<string, string> = {}
  for (const variant of design.variants || []) {
    const isDark = [...new Set(variant.modes)].join(" ") === "dark"
    for (const [char, rule] of Object.entries(variant.styles)) {
      for (const [key, value] of Object.entries(rule)) {
        if (isDark && key === "background") dark[char] = value
        else {
          const why = isDark ? "14.x only has a background color for a dark theme" : `14.x has no '${variant.modes.join(" ")}' design`
          lost.push({
            kind: "design",
            message: `The '## Design: ${variant.modes.join(" ")}' section's '${char} { ${key}: ${value} }' isn't written, ${why}`,
            style: char,
          })
        }
      }
    }
  }

  const isColor = (value: string) => value.trim().startsWith("#")
  const styles: Record<string, Record<string, string>> = {}
  for (const char of new Set([...Object.keys(design.styles), ...Object.keys(dark)])) {
    const rule = design.styles[char] || {}
    const circle = rule.decoration?.trim().toLowerCase() === "circle"
    const v3: Record<string, string> = {}
    let light: string | undefined
    for (const [key, value] of Object.entries(rule)) {
      if (key === "decoration" && circle) v3.background = "circle"
      else if (key === "background" && isColor(value)) light = value
      else if (key === "background" && circle)
        lost.push({
          kind: "design",
          message: `The '${char}' style's 'background: ${value}' isn't written, a 14.x style has one background and this one is circled`,
          style: char,
        })
      else v3[key] = value
    }
    const darkColor = char in dark ? (dark[char].trim().toLowerCase() === "none" ? undefined : dark[char]) : light
    if (light !== undefined) v3["background-light"] = light
    if (darkColor !== undefined) v3["background-dark"] = darkColor
    styles[char] = v3
  }
  return styles
}

function writeDesign(json: CrosswordJSON, barred: boolean, lost: V3Loss[]) {
  const styles = v3DesignStyles(json.design, lost)
  const used = new Set(Object.keys(styles))
  const nextChar = charPicker(STYLE_CANDIDATES, used)

  // The rules 14.x can read, with any character it can't use replaced
  const base = new Map<string, Record<string, string>>()
  const charFor = new Map<string, string>()
  for (const [char, rule] of Object.entries(styles)) {
    const kept: Record<string, string> = {}
    for (const [key, value] of Object.entries(rule)) {
      if (barred && (key === "bar-left" || key === "bar-top")) {
        lost.push({
          kind: "design",
          message: `The '${char}' style's '${key}' isn't written, in a barred grid 14.x reads it as a bar which ends entries`,
          style: char,
        })
        continue
      }
      if (unreadableDeclaration(key) || unreadableDeclaration(value)) {
        lost.push({
          kind: "design",
          message: `The '${char}' style's '${key}: ${value}' isn't written, 14.x's style parser can't read it`,
          style: char,
        })
        continue
      }
      kept[key] = value
    }
    // 14.x can't read a rule without properties
    if (!Object.keys(kept).length) continue
    const v3Char = unusableStyleChar(char) ? nextChar() : char
    charFor.set(char, v3Char)
    base.set(v3Char, kept)
  }

  // A barred grid's bars are styles. A style keeps its character for the bars most of its cells have (no bars on a
  // tie), and each other mix of a style and bars gets a new one. Moving every barred cell to a new character could
  // leave the style's own rule unused, the migrator keeps that rule, so each trip back to pre-v4 would add another
  const cells = json.tiles.map((row, y) =>
    row.map((tile, x) => {
      const v4Char = json.design?.positions[y]?.[x]
      const left = tile.type !== "blank" && !!tile.design?.includes("bar-left")
      const top = tile.type !== "blank" && !!tile.design?.includes("bar-top")
      return { tile, char: v4Char ? charFor.get(v4Char) : undefined, bars: (left ? "L" : "") + (top ? "T" : "") }
    }),
  )
  const barCounts = new Map<string, Map<string, number>>()
  for (const { char, bars } of cells.flat()) {
    if (!char) continue
    const counts = barCounts.get(char) ?? new Map<string, number>()
    counts.set(bars, (counts.get(bars) ?? 0) + 1)
    barCounts.set(char, counts)
  }
  // The sort is stable, so other ties go to the bars seen first
  const ownBars = new Map(
    [...barCounts].map(([char, counts]) => [char, [...counts].sort(([a, x], [b, y]) => y - x || +(a !== "") - +(b !== ""))[0][0]]),
  )

  const withBars = (rule: Record<string, string>, bars: string) => ({
    ...rule,
    ...(bars.includes("L") ? { "bar-left": "true" } : {}),
    ...(bars.includes("T") ? { "bar-top": "true" } : {}),
  })
  const rules = new Map([...base].map(([char, rule]) => [char, withBars(rule, ownBars.get(char) || "")]))

  const combos = new Map<string, string>()
  const rows = cells.map((row) =>
    row
      .map(({ tile, char, bars }) => {
        if (char && ownBars.get(char) === bars) return char
        if (!char && !bars) return tile.type === "blank" ? "#" : "."

        const id = `${char || ""}\u0000${bars}`
        if (!combos.has(id)) {
          const combo = nextChar()
          combos.set(id, combo)
          rules.set(combo, withBars(char ? base.get(char)! : {}, bars))
        }
        return combos.get(id)!
      })
      .join(""),
  )

  if (!rules.size) return []
  const ruleLines = [...rules].map(
    ([char, rule]) =>
      `${char} { ${Object.entries(rule)
        .map(([key, value]) => `${key}: ${value}`)
        .join("; ")} }`,
  )
  return ["<style>", ...ruleLines, "</style>", "", ...rows]
}

// Start

function writeStart(json: CrosswordJSON, keys: Map<string, string>, lost: V3Loss[]) {
  const unwritable: Position[] = []
  // Rows are sparse, an empty cell is a '.', or '#' over a black square
  const rows = json.start!.map((row, index) => {
    const width = Math.max(json.tiles[index]?.length || 0, row.length)
    return Array.from({ length: width }, (_, col) => {
      const value = row[col]
      if (!value) return json.tiles[index]?.[col]?.type === "blank" ? "#" : "."
      const char = keys.get(value) ?? value
      if (char.length !== 1) {
        unwritable.push({ col, index })
        return "."
      }
      return char
    }).join("")
  })
  if (unwritable.length)
    lost.push({ kind: "start", message: "Start cells which 14.x can't read as one character aren't written", positions: unwritable })
  return rows
}

import { getCluePositionsForBoard, PositionWithTiles } from "../utils/clueNumbersFromBoard"
import type {
  Tile,
  CrosswordJSON,
  XDownComponent,
  ClueAnswer,
  SchrodingerTile,
  TileDesignFlags,
  OtherClue,
  ReportCode,
  SourceRange,
  EditorCellRow,
  EditorDesignRule,
  EditorMetadataLine,
} from "../types"
import { addHeadersToImplicitSections, hasImplicitSections } from "./implicitSections"
import { parseXDown, xdownToPlainText, type XDownParseOptions } from "./xdown"
import { DESIGN_IMAGE_PROPERTIES, designImageRef, findMedia, isMediaHeader, readMediaSection } from "./media"
import { designRulePositions, designVariantModes, GRID_PROPERTIES, GRID_SELECTOR, parseDesignRules, type DesignStyles } from "./design"
import { closingQuote, isQuote } from "./declarations"
import { parseRebusField } from "./rebus"
import { UNFILLED_CELL } from "../utils/unfilledCells"

// These are all the sections supported by this parser, xd v4 defines metadata, grid, bars, clues, design and
// media, and notes and start are community conventions
const knownHeaders = ["grid", "clues", "notes", "metadata", "start", "design", "bars", "media"] as const
const mustHave = ["grid", "clues", "metadata"] as const

export type ParseMode = (typeof knownHeaders)[number] | "unknown"

// Clue metadata which isn't read as xdown: the spec has these as clue references and URLs
const plainClueMetadata = ["refs", "cite"]

type RawClue = {
  num: number
  question: string
  metadata?: CrosswordJSON["clues"]["across"][number]["metadata"]
  /** The first answer, with split characters (once the '// ANS|WER' annotation has been applied) */
  answer: string
  /** Every answer from the clue line, with split characters once the annotation has been applied */
  answers: string[]
  /** The words after the end-of-line ' // ', the answers written with split characters */
  annotation: string[]
  /** Which of `answers` came from the annotation, and so have split characters */
  annotated?: Set<number>
  /** Everything after the first ' ~ ', as written */
  answersText: string
  dir: "A" | "D"
  display: XDownComponent[]
  line: number
  /** Where the parts of the clue are on its line, see `ClueLineRanges` */
  ranges?: ClueLineRanges
}

/** The values xd v4 gives the Design properties which take a keyword or a color ('#RRGGBB' or '#RRGGBBAA'), 'none' turns one off */
const DESIGN_VALUES: Record<string, string[]> = {
  decoration: ["circle", "none"],
  "decoration-color": ["#RRGGBB", "none"],
  background: ["shaded", "#RRGGBB", "none"],
  color: ["#RRGGBB", "none"],
  "border-top": ["true", "#RRGGBB", "none"],
  "border-left": ["true", "#RRGGBB", "none"],
  "line-color": ["#RRGGBB", "none"],
  "outline-color": ["#RRGGBB", "none"],
  "block-color": ["#RRGGBB", "none"],
}

/** The properties xd v4 gives a cell, which don't do anything on `Grid` */
const CELL_PROPERTIES = new Set([
  "decoration",
  "decoration-color",
  "background",
  "color",
  "border-top",
  "border-left",
  ...DESIGN_IMAGE_PROPERTIES,
  "background-size",
  "foreground-size",
])

/** A clue whose reference isn't an across or down one, like a uniclue ('1. ...') or '1-2. ...' */
type RawOtherClue = Omit<RawClue, "dir" | "num"> & { reference: string; num?: number }

/**
 * Converts an xd file into a JSON representation, the JSON aims to be
 * a bit of an overkill to ensure that less work is needed inside an app.
 *
 * This parses xd v4: https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md
 *
 * Pre-v4 syntax (xd v3, and Puzzmo's xd from before v4) is read by the v4 rules, so it won't mean what it used to,
 * and it adds a `deprecation` warning to `report.warnings`. `migrateXDToV4` from xd-crossword-migrator upgrades a file.
 *
 * @param xd the xd string
 * @param strict whether extra exceptions should be thrown with are useful for editor support
 */
export function xdToJSON(xd: string, strict = false, editorInfo = false): CrosswordJSON {
  let seenSections: string[] = []
  let currentUnknownSectionTitle: string | undefined = undefined

  if (xd && hasImplicitSections(xd)) {
    if (editorInfo) throw new Error("xd-crossword-tools: This file is using implicit sections, you can't use an editor with this file")
    xd = addHeadersToImplicitSections(xd)
  }

  let rawInput: {
    tiles: string[][]
    /** The line each grid row came from */
    tileLines: number[]
    /** In file order, a slot can have more than one clue */
    clues: RawClue[]
    /** Clues which aren't across or down, in file order */
    otherClues: RawOtherClue[]
    /** The '## Bars' section, and the lines its rows came from */
    bars?: { headerLine: number; rows: string[][]; lines: number[] }
  } = {
    tiles: [],
    tileLines: [],
    clues: [],
    otherClues: [],
  }

  // Grid rows which already have an error for an emoji made of several code points
  const gridRowsWithSplitEmoji = new Set<number>()

  // Where each Start row came from, to point warnings at the cell once the grid is known
  const startRows: { line: number; content: string; hasSplitEmoji: boolean }[] = []

  // The design section is style rules, then a grid
  const design = {
    headerLine: -1,
    rules: "",
    /** The line of the file each line of `rules` came from */
    ruleLines: [] as number[],
    /** Where the rule text so far ends: inside a `{ ... }`, and inside a quoted value */
    scan: { insideRule: false, quote: undefined as string | undefined },
    grid: [] as string[],
  }

  /** '## Design: dark' sections, which only have style rules. `variant` is the one being read */
  type VariantInput = {
    modes: string[]
    headerLine: number
    rules: string
    ruleLines: number[]
    scan: typeof design.scan
    gridLine?: number
  }
  const designVariants: VariantInput[] = []
  let variant: VariantInput | undefined

  let lines = xd.split("\n")

  // This object gets filled out by the parser, and is eventually returned
  const json: CrosswordJSON = {
    meta: {
      title: "Not set",
      author: "Not set",
      date: "Not set",
      editor: "Not set",
    },
    metaDisplay: {},
    tiles: [],
    clues: {
      across: [],
      down: [],
    },
    rebuses: {},
    notes: "",
    unknownSections: {},
    report: {
      success: false,
      errors: [],
      warnings: [],
    },
    editorInfo: editorInfo
      ? {
          sections: [],
          lines,
          metadata: [],
          clues: [],
          cells: { grid: [], start: [], design: [], bars: [] },
          rebusKeys: [],
          media: [],
          designRules: [],
        }
      : undefined,
  }

  /** An error on a line, or on part of one */
  const addSyntaxError = (msg: string, where: number | SourceRange, code: ReportCode) => {
    json.report.errors.push({
      type: "syntax",
      ...reportPosition(where),
      message: msg,
      code,
    })
  }

  const addSplitEmojiErrors = (content: string, line: number, section: "Grid" | "Start") => {
    const found = multiCodePointEmoji(content)
    for (const { emoji, col } of found) {
      json.report.errors.push({
        type: "syntax",
        position: { col, index: line },
        length: emoji.length,
        message: `'${emoji}' is made of more than one character, so the ${section} would split it across cells. Declare it as a rebus instead, e.g. 'rebus: 1=${emoji}', and use '1' in the Grid and Start`,
        code: "split-emoji",
      })
    }
    return found.length
  }

  /** Pre-v4 syntax, which xd-crossword-migrator converts */
  const addDeprecation = (msg: string, where: number | SourceRange) => {
    const position = reportPosition(where)
    // One warning per kind of problem per line is plenty
    if (json.report.warnings.some((w) => w.message === msg && w.position.index === position.position.index)) return
    json.report.warnings.push({
      type: "deprecation",
      ...position,
      message: msg,
      code: "deprecated-syntax",
    })
  }

  if (!xd) {
    addSyntaxError("xd is an empty file", 0, "empty-file")
    return json
  }

  // Media is the last section, but the clues and metadata need it for their refs
  const { media, errors: mediaErrors, notLast, entries: mediaEntries } = readMediaSection(lines)
  if (media) json.media = media
  if (json.editorInfo) json.editorInfo.media = mediaEntries
  mediaErrors.forEach((e) => addSyntaxError(e.message, e.line, e.code))
  if (strict) {
    // It reads the same anywhere, the spec prefers it last because its data URIs make it so long
    for (const line of notLast) {
      json.report.warnings.push({
        type: "syntax",
        ...reportPosition(line),
        message: `The Media section should be the last section in the file`,
        code: "media-not-last",
      })
    }
  }

  const xdownOptions = (line: number): XDownParseOptions => ({
    media,
    onDeprecated: (msg) => addDeprecation(msg, line),
    onError: (msg) => addSyntaxError(msg, line, "xdown"),
  })

  const seenMetaKeys = new Set<string>()
  /** Every `Key: value` line of the Metadata section, for pointing at a field */
  const metadataLines: EditorMetadataLine[] = []
  /** The line which sets a metadata field, the last one when it's set twice as that's the value which counts */
  const metadataLine = (key: string) => [...metadataLines].reverse().find((m) => m.key === key)

  let mode: ParseMode = "unknown"
  for (let line = 0; line < lines.length; line++) {
    const content = lines[line]
    const trimmed = content.trim()

    if (content.startsWith("## ")) {
      mode = parseModeForString(content, line)

      // If this is an unknown section, capture the title
      if (mode === "unknown") {
        const sectionTitle = content.split("## ").pop()
        if (sectionTitle) {
          currentUnknownSectionTitle = sectionTitle.trim()
          // Initialize the unknown section with empty content
          const slugifiedTitle = slugify(currentUnknownSectionTitle)
          json.unknownSections[slugifiedTitle] = {
            title: currentUnknownSectionTitle,
            content: "",
          }
        }
      } else {
        currentUnknownSectionTitle = undefined
      }

      const variantModes = mode === "design" ? designVariantModes(content) : undefined
      variant = variantModes
        ? { modes: variantModes, headerLine: line, rules: "", ruleLines: [], scan: { insideRule: false, quote: undefined } }
        : undefined
      if (variant) designVariants.push(variant)
      else if (mode === "design") design.headerLine = line
      if (mode === "bars") rawInput.bars = { headerLine: line, rows: [], lines: [] }

      // Provide enough info for another tool to not need to parse the file
      if (json.editorInfo) {
        const sections = json.editorInfo.sections
        if (sections.length) sections[sections.length - 1].endLine = line - 1

        json.editorInfo.sections.push({
          startLine: line,
          // Start with it as the last index, then refine when we know it is not
          endLine: lines.length,
          type: mode,
        })
      }

      seenSections.push(mode)
      continue
    }

    if (strict && trimmed.startsWith("## "))
      addSyntaxError("This header has spaces before it, this is likely an accidental indentation", line, "indented-header")

    // Allow for prefix whitespaces, mainly to make the tests more readable but it can't hurt the parser
    if (mode === "unknown") {
      // If we're in an unknown section and have a title, collect the content
      if (currentUnknownSectionTitle) {
        const slugifiedTitle = slugify(currentUnknownSectionTitle)
        if (json.unknownSections[slugifiedTitle]) {
          json.unknownSections[slugifiedTitle].content += content + "\n"
        }
      }
      continue
    }

    switch (mode) {
      // NOOP
      case "notes":
        // Keep the line breaks, but skip any blank lines before the notes start
        json.notes = json.notes ? json.notes + "\n" + content : content
        // The notes are xdown, which is read when it's shown, but a 'ref' still has to be in the Media section
        if (content.includes("{")) parseXDown(content, { media, onError: (msg) => addSyntaxError(msg, line, "xdown") })
        continue

      // Store it for later parsing once we have rebuses
      case "grid": {
        if (trimmed === "") continue

        // One unicode codepoint per cell
        rawInput.tiles.push([...trimmed])
        rawInput.tileLines.push(line)
        if (json.editorInfo) json.editorInfo.cells.grid.push(cellRow(content, line))
        if (strict && addSplitEmojiErrors(content, line, "Grid") > 0) gridRowsWithSplitEmoji.add(rawInput.tiles.length - 1)
        continue
      }

      // Same also, because we'll need to do post-processing at the end
      case "clues": {
        if (trimmed === "") continue

        const clue = clueFromLine(trimmed, line, xdownOptions(line))
        if ("errorMessage" in clue) {
          json.report.errors.push({
            type: "clue_msg",
            clueType: clue.dir,
            clueNum: clue.num,
            position: { col: 0, index: line },
            length: -1, // lineText.length,
            message: clue.errorMessage,
            code: "invalid-clue",
          })
          continue
        }

        // The clue was read from the trimmed line, so its ranges start after any indentation
        clue.ranges = shiftClueRanges(clue.ranges, content.length - content.trimStart().length)
        const at = ([start, end]: [number, number]): SourceRange => ({ line, start, end })
        if (json.editorInfo) {
          const place = {
            line,
            reference: clue.reference,
            ...(clue.dir ? { direction: clue.dir === "A" ? ("across" as const) : ("down" as const) } : {}),
            ...(clue.num !== undefined ? { number: clue.num } : {}),
            referenceRange: at(clue.ranges.reference),
          }
          if ("answer" in clue) {
            const { body, answers, annotation } = clue.ranges
            json.editorInfo.clues.push({
              type: "clue",
              ...place,
              body: at(body!),
              answers: answers!.map(at),
              annotation: annotation!.map(at),
            })
          } else {
            json.editorInfo.clues.push({
              type: "metadata",
              ...place,
              key: clue.metaKey,
              keyRange: at(clue.ranges.key!),
              value: at(clue.ranges.value!),
            })
          }
        }

        if ("answer" in clue) {
          // A slot can have more than one clue, each is its own line: 'D1. Took a chair ~ SAT' and 'D1. Had dinner ~ EAT'
          // @ts-ignore This is fine, the next type expects this
          if (editorInfo) clue.metadata = { "body:line": line.toString() }
          if (clue.dir) rawInput.clues.push(clue as RawClue)
          else rawInput.otherClues.push(clue)
        } else {
          // Clue metadata belongs to the closest clue above it with the same reference
          const existing = clue.dir
            ? [...rawInput.clues].reverse().find((c) => c.dir === clue.dir && c.num === clue.num)
            : [...rawInput.otherClues].reverse().find((c) => c.reference === clue.reference)
          if (!existing) {
            addSyntaxError(`Could not find the clue which this hint refers to above in the file`, line, "orphan-clue-metadata")
          } else {
            if (!existing.metadata) existing.metadata = {}
            existing.metadata[clue.metaKey] = clue.metaValue
            if (editorInfo) existing.metadata[clue.metaKey + ":line"] = line.toString()
            if (/^alt\d*$/.test(clue.metaKey)) {
              addDeprecation(
                `'^${clue.metaKey}' answers are from pre-v4 Puzzmo xd, xd v4 lists every answer on the clue line: '${clue.reference}. ... ~ ${existing.answer} ~ ${clue.metaValue}'. xd-crossword-migrator can convert this file.`,
                line,
              )
            }
          }
        }
        continue
      }

      // Trivial key map
      case "metadata": {
        if (trimmed === "") continue
        const colon = trimmed.indexOf(":")
        if (colon === -1) {
          addSyntaxError(`Could not find a ':' separating the meta item's name from its value`, line, "metadata-missing-colon")
          continue
        }

        // Keys are case-insensitive
        const key = trimmed.slice(0, colon).trim().toLowerCase()
        const value = trimmed.slice(colon + 1).trimStart()

        const leading = content.length - content.trimStart().length
        const valueStart = leading + colon + 1 + (trimmed.length - colon - 1 - value.length)
        const metadataLine: EditorMetadataLine = {
          key,
          range: { line, start: leading, end: leading + trimmed.slice(0, colon).trimEnd().length },
          value: { line, start: valueStart, end: leading + trimmed.length },
        }
        metadataLines.push(metadataLine)
        json.editorInfo?.metadata.push(metadataLine)

        if (seenMetaKeys.has(key) && strict) {
          addSyntaxError(
            `The metadata field '${key}' has already been set, a key can only be used once`,
            metadataLine.range,
            "duplicate-metadata-key",
          )
        }
        seenMetaKeys.add(key)

        json.meta[key] = value
        // The Rebus field is plain text, so what looks like markup in it can't be wrong
        json.metaDisplay[key] = parseXDown(value, { ...xdownOptions(line), ...(key === "rebus" ? { onError: undefined } : {}) })
        if (editorInfo) {
          json.meta[key + ":line"] = line.toString()
        }
        continue
      }

      // Create a sparse array of letters to add by default to the crossword
      case "start": {
        if (trimmed === "") continue
        if (!json.start) json.start = []
        const hasSplitEmoji = strict && addSplitEmojiErrors(content, line, "Start") > 0
        startRows.push({ line, content, hasSplitEmoji })
        if (json.editorInfo) json.editorInfo.cells.start.push(cellRow(content, line))
        const newLine: string[] = []
        ;[...trimmed].forEach((f, i) => {
          if (f === " ") return
          if (f === ".") return
          if (f === "#") return
          newLine[i] = f
        })
        json.start.push(newLine)
        continue
      }

      // Already read, see readMediaSection
      case "media":
        continue

      // A grid of '.', '|' (a bar on the cell's left edge), '-' (on its top edge) and '+' (both)
      case "bars": {
        if (trimmed === "") continue
        rawInput.bars!.rows.push([...trimmed])
        rawInput.bars!.lines.push(line)
        if (json.editorInfo) json.editorInfo.cells.bars.push(cellRow(content, line))
        continue
      }

      // Style definitions, then a grid of style characters
      case "design": {
        // A variant only has style definitions, anything else would be marking cells
        if (variant) {
          if (!variant.scan.insideRule && trimmed && !trimmed.includes("{")) {
            variant.gridLine ??= line
            continue
          }
          variant.rules += content + "\n"
          variant.ruleLines.push(line)
          scanDesignRuleText(content + "\n", variant.scan)
          continue
        }

        // Once we have hit the grid, everything else is grid
        if (design.grid.length) {
          if (trimmed) {
            design.grid.push(trimmed)
            if (json.editorInfo) json.editorInfo.cells.design.push(cellRow(content, line))
          }
          continue
        }

        const ruleLine = content
        if (/<\/?style>/.test(ruleLine)) {
          addDeprecation(
            `'<style>' is from pre-v4 Puzzmo xd, xd v4 design sections don't wrap their style rules in a <style> tag. xd-crossword-migrator can convert this file.`,
            line,
          )
        }

        // The design grid starts at the first non-blank line after the last rule's closing '}'
        const ruleTrimmed = ruleLine.trim()
        if (!design.scan.insideRule && ruleTrimmed && !ruleTrimmed.includes("{")) {
          design.grid.push(trimmed)
          if (json.editorInfo) json.editorInfo.cells.design.push(cellRow(content, line))
          continue
        }

        design.rules += ruleLine + "\n"
        design.ruleLines.push(line)
        // Only scan the new line, re-scanning all of the rules each time is slow with large data URIs
        scanDesignRuleText(ruleLine + "\n", design.scan)
        continue
      }
    }
  }

  // Now that we have a mostly fleshed out file parse, do extra work to bring it all together

  /**
   * Errors for a design's image refs which aren't in the Media section, and warnings for pre-v4 Puzzmo properties.
   * Each points at the declaration which sets the value, or the section's header when it can't be found
   */
  const checkDesignStyles = (styles: DesignStyles, headerLine: number, rules: EditorDesignRule[]) => {
    const declaration = (char: string, property: string) => {
      for (const rule of [...rules].reverse()) {
        if (!rule.selectors.some((s) => s.char === char)) continue
        const found = [...rule.declarations].reverse().find((d) => d.property === property)
        if (found) return found.range
      }
      return headerLine
    }

    for (const [char, rule] of Object.entries(styles)) {
      const isGrid = char === GRID_SELECTOR
      const owner = isGrid ? "Grid's" : `'${char}' style's`
      for (const property of DESIGN_IMAGE_PROPERTIES) {
        const ref = designImageRef(rule[property] || "")
        if (ref !== undefined && findMedia(media, ref) === undefined) {
          addSyntaxError(
            `The ${owner} '${property}: ref(${ref})' isn't in the Media section`,
            declaration(char, property),
            "design-ref-not-in-media",
          )
        }
      }
      if (rule.background?.trim().toLowerCase() === "circle") {
        addDeprecation(
          `'background: circle' is from pre-v4 Puzzmo xd, xd v4 circles a cell with 'decoration: circle'. xd-crossword-migrator can convert this file.`,
          declaration(char, "background"),
        )
      }
      if ("background-light" in rule || "background-dark" in rule) {
        addDeprecation(
          `'background-light' and 'background-dark' are from pre-v4 Puzzmo xd, xd v4 colors a cell with 'background: #RRGGBB', and a '## Design: dark' section gives the color for a dark theme. xd-crossword-migrator can convert this file.`,
          declaration(char, "background-light" in rule ? "background-light" : "background-dark"),
        )
      }

      // A reader ignores a value it doesn't understand, so an editor should point it out
      if (strict) {
        for (const [property, value] of Object.entries(rule)) {
          const isGridProperty = (GRID_PROPERTIES as readonly string[]).includes(property)
          if (isGrid ? CELL_PROPERTIES.has(property) : isGridProperty) {
            const message = isGrid
              ? `'${property}' is a property of a cell, so it does nothing on Grid. Grid has ${GRID_PROPERTIES.map((p) => `'${p}'`).join(", ")}`
              : `'${property}' is a property of the whole grid, it goes in a 'Grid { ${property}: ${value.trim()} }' definition`
            json.report.warnings.push({ type: "syntax", ...reportPosition(declaration(char, property)), message, code: "design-property" })
            continue
          }
          const allowed = DESIGN_VALUES[property]
          const v = value.trim().toLowerCase()
          const isColor = allowed?.includes("#RRGGBB") && /^#([0-9a-f]{2}){3,4}$/.test(v)
          if (!allowed || isColor || allowed.includes(v) || (property === "background" && v === "circle")) continue
          const keyword = allowed.find((a) => a !== "#RRGGBB" && a !== "none")
          const message = allowed.includes("#RRGGBB")
            ? `The ${owner} '${property}: ${value}' isn't a color xd reads, which is '#' and six or eight hex digits, like '#FF69B4'${keyword ? `, or '${keyword}'` : ""}`
            : `The ${owner} '${property}: ${value}' isn't one xd reads, which is ${allowed.map((a) => `'${a}'`).join(" or ")}`
          json.report.warnings.push({ type: "syntax", ...reportPosition(declaration(char, property)), message, code: "design-value" })
        }
      }
    }
  }

  /** A reader ignores a definition for a selector which xd doesn't define, which is likely a typo */
  const warnUnknownSelectors = (selectors: string[], rules: EditorDesignRule[], headerLine: number) => {
    if (!strict) return
    for (const selector of selectors) {
      const range = rules.flatMap((r) => r.selectors).find((s) => s.char === selector)?.range ?? headerLine
      const message = `'${selector}' isn't a selector xd defines, so a reader ignores its definition. A style is one character, and 'Grid' is for the whole grid`
      json.report.warnings.push({ type: "syntax", ...reportPosition(range), message, code: "design-selector" })
    }
  }

  const designRules = designRulePositions(design.rules, design.ruleLines)
  if (design.rules.trim() || design.grid.length) {
    const { styles, errors, unknownSelectors } = parseDesignRules(design.rules)
    errors.forEach((e) => addSyntaxError(e, design.headerLine, "design-rule"))
    warnUnknownSelectors(unknownSelectors, designRules, design.headerLine)
    if (!Object.keys(styles).length) {
      addSyntaxError(
        `This design section has no style definitions, it should start with rules like 'O { decoration: circle }'`,
        design.headerLine,
        "design-no-styles",
      )
    }
    checkDesignStyles(styles, design.headerLine, designRules)

    json.design = {
      styles,
      // A sparse array of style characters, '.' and '#' (which echoes a black square) are unstyled cells
      positions: design.grid.map((row) => {
        const newLine: string[] = []
        ;[...row].forEach((f, i) => {
          if (!styles[f] && (f === " " || f === "." || f === "#")) return
          newLine[i] = f
        })
        return newLine
      }),
    }
  }

  // v3 xd used lowercase letters in the grid with a 'Special' field for circled or shaded cells
  const special = json.meta.special?.trim().toLowerCase()
  if ((special === "circle" || special === "shaded") && rawInput.tiles.some((row) => row.some((c) => /^[a-z]$/.test(c)))) {
    addDeprecation(
      `'Special: ${special}' with lowercase grid letters is xd v3 syntax, xd v4 reads those as lowercase letters and puts circles and shading in a '## Design' section. xd-crossword-migrator can convert this file.`,
      metadataLine("special")?.range.line ?? 0,
    )
  }

  // '## Design: dark' and the like override the Design section's styles, and can't mark cells of their own
  if (designVariants.length) {
    if (!json.design) {
      addSyntaxError(
        `A '## Design: ${designVariants[0].modes.join(" ")}' section changes the styles of the Design section, which this file doesn't have`,
        designVariants[0].headerLine,
        "design-variant-without-design",
      )
      json.design = { styles: {}, positions: [] }
    }
    json.design.variants = designVariants.map((v) => {
      const { styles, errors, unknownSelectors } = parseDesignRules(v.rules)
      const rules = designRulePositions(v.rules, v.ruleLines, v.modes)
      designRules.push(...rules)
      errors.forEach((e) => addSyntaxError(e, v.headerLine, "design-rule"))
      warnUnknownSelectors(unknownSelectors, rules, v.headerLine)
      if (!v.modes.length)
        addSyntaxError(
          `A design variant's heading needs its modes after the ':', like '## Design: dark'`,
          v.headerLine,
          "design-variant-no-modes",
        )
      if (v.gridLine !== undefined) {
        addSyntaxError(
          `A design variant only changes styles, it can't mark cells: the Design section's grid says which cells have a style`,
          v.gridLine,
          "design-variant-grid",
        )
      }
      checkDesignStyles(styles, v.headerLine, rules)
      return { modes: v.modes, styles }
    })
  }
  if (json.editorInfo) json.editorInfo.designRules = designRules

  // The design grid is the shape of the puzzle's. A design with no styles, or a puzzle without a grid, has an error already
  if (json.design && Object.keys(json.design.styles).length && rawInput.tiles.length) {
    const sameShape =
      design.grid.length === rawInput.tiles.length && design.grid.every((row, y) => [...row].length === rawInput.tiles[y]?.length)
    if (!sameShape) {
      const message = design.grid.length
        ? `The Design section's grid should be the same size as the puzzle's grid, with a character for every cell`
        : `The Design section needs a grid after its style definitions, the same size as the puzzle's grid, with '.' for each cell without a style`
      addSyntaxError(message, design.headerLine, "design-grid-shape")
    }
  }

  // Every grid row gets a (possibly empty) row of design positions, so 'positions[y][x]' is always safe
  if (json.design) {
    const rows = Math.max(rawInput.tiles.length, json.design.positions.length)
    for (let y = 0; y < rows; y++) if (!json.design.positions[y]) json.design.positions[y] = []
  }

  // We can't reliably set the tiles until we have the rebus info, but we can't guarantee the order
  const { rebuses, schrodingerRebuses, linked, errors: rebusErrors, deprecations: rebusDeprecations } = getRebuses(json.meta.rebus || "")
  json.rebuses = rebuses

  // Rebus problems point at the field's value
  const rebusField = metadataLine("rebus")
  const rebusLine = rebusField?.value ?? 0
  rebusErrors.forEach((msg) => addSyntaxError(msg, rebusLine, "rebus-rule"))
  rebusDeprecations.forEach((msg) => addDeprecation(msg, rebusLine))
  if (json.editorInfo && rebusField)
    json.editorInfo.rebusKeys = rebusKeyRanges(lines[rebusField.range.line], rebusField.value, { ...rebuses, ...schrodingerRebuses })

  // The grid gives these a meaning of their own in v4, so they can't be rebus keys. Pre-v4 files could use them
  for (const key of new Set([...Object.keys(rebuses), ...Object.keys(schrodingerRebuses)])) {
    const meaning = gridMeaning(key)
    if (!meaning) continue
    addDeprecation(
      `'${key}' can't be a rebus key in xd v4, where the grid reads it as ${meaning}. xd-crossword-migrator can move the key to another character.`,
      rebusLine,
    )
    delete rebuses[key]
    delete schrodingerRebuses[key]
  }
  json.tiles = stringGridToTiles(json.rebuses, rawInput.tiles, schrodingerRebuses, linked)

  // Pre-v4 Puzzmo files marked a Schrödinger square with '*', in v4 it is a character like any other
  const starRow = rawInput.tiles.findIndex((row) => row.includes("*"))
  if (starRow !== -1 && !("*" in rebuses) && !("*" in schrodingerRebuses)) {
    addDeprecation(
      `'*' is a pre-v4 Puzzmo Schrödinger square, xd v4 gives the square a rebus key with its options instead: 'Rebus: 1=O|A'. xd-crossword-migrator can convert this file.`,
      rawInput.tileLines[starRow],
    )
  }

  // Every grid character other than A-Z and the block, spacer and unfilled cells is a rebus key, and should be declared
  if (strict) {
    const hasSpecialCells = ["circle", "shaded"].includes(json.meta.special?.trim().toLowerCase() || "")
    const alreadyWarned = (char: string) => (char === "*" && starRow !== -1) || (hasSpecialCells && /^[a-z]$/.test(char))
    for (const { char, y, x, count } of undeclaredGridKeys(rawInput.tiles, { ...rebuses, ...schrodingerRebuses }, gridRowsWithSplitEmoji)) {
      if (alreadyWarned(char)) continue
      const content = lines[rawInput.tileLines[y]] || ""
      const col = content.length - content.trimStart().length + [...content.trim()].slice(0, x).join("").length
      json.report.errors.push({
        type: "syntax",
        position: { col, index: rawInput.tileLines[y] },
        length: char.length,
        message: undeclaredGridKeyMessage(char, count),
        code: "undeclared-rebus-key",
      })
    }
  }

  applyBars()

  // A Start cell should hold what the solution has there. Rows with a split emoji already have an error
  if (strict && json.start) {
    json.start.forEach((row, y) => {
      const { line, content, hasSplitEmoji } = startRows[y]
      if (hasSplitEmoji) return

      row.forEach((value, x) => {
        const message = startMismatch(value, json.tiles[y]?.[x])
        if (!message) return

        const leadingSpace = content.length - content.trimStart().length
        const col = leadingSpace + [...content.trim()].slice(0, x).join("").length
        json.report.warnings.push({ type: "syntax", position: { col, index: line }, length: value.length, message, code: "start-mismatch" })
      })
    })
  }

  json.notes = json.notes.trimEnd()

  // Pre-v4 Puzzmo barred grids said so with 'form: barred', and put their bars in the design section
  if (json.meta.form?.trim().toLowerCase() === "barred" && !rawInput.bars) {
    addDeprecation(
      `'form: barred' is from pre-v4 Puzzmo xd, xd v4 puts the bars of a barred grid in a '## Bars' section. xd-crossword-migrator can convert this file.`,
      metadataLine("form")?.range.line ?? 0,
    )
  }
  const barStyles = Object.entries(json.design?.styles || {}).filter(([_, rule]) => "bar-top" in rule || "bar-left" in rule)
  if (barStyles.length) {
    addDeprecation(
      `'bar-top' and 'bar-left' are from pre-v4 Puzzmo xd, xd v4 puts the bars which end entries in a '## Bars' section (the design's 'border-top' and 'border-left' are only drawn). xd-crossword-migrator can convert this file.`,
      design.headerLine,
    )
  }

  // Split characters go in an end-of-line annotation: 'A1. Clue ~ OKGO ~ OKAY // OK|GO OK|AY', each word in it
  // is the answer it spells written with splits. Pre-v4 files put them in the answer itself.
  // A file using annotations without declaring a split character gets '|'
  const allRawClues = [...rawInput.clues, ...rawInput.otherClues]
  const hasSplitAnnotations = allRawClues.some((c) => c.annotation.length)
  const splitChar = json.meta.splitcharacter || (hasSplitAnnotations ? "|" : undefined)
  const removeSplits = (answer: string) => (splitChar ? answer.split(splitChar).join("") : answer)

  for (const clue of allRawClues) {
    clue.annotated = new Set()
    for (const [wordIndex, word] of clue.annotation.entries()) {
      const index = clue.answers.indexOf(removeSplits(word))
      if (index === -1) {
        const wordRange = clue.ranges?.annotation?.[wordIndex]
        addSyntaxError(
          `'${word}' after the '//' does not spell any of the answers (${clue.answers.join(", ")}) once its split characters are removed`,
          wordRange ? { line: clue.line, start: wordRange[0], end: wordRange[1] } : clue.line,
          "annotation-mismatch",
        )
      } else {
        clue.answers[index] = word
        clue.annotated.add(index)
      }
    }

    // Pre-v4 answers held their split characters, in v4 those are part of the answer
    const inAnswer = clue.annotation.length ? [] : clue.answers.filter((a) => splitChar && a.includes(splitChar))
    if (inAnswer.length) {
      const line = `~ ${clue.answers.map(removeSplits).join(" ~ ")} // ${inAnswer.join(" ")}`
      addDeprecation(
        `Split characters inside an answer are pre-v4 Puzzmo xd, in xd v4 they go in an annotation at the end of the line: '${line}'. xd-crossword-migrator can convert this file.`,
        clue.line,
      )
    }
    clue.answer = clue.answers[0] ?? ""
  }

  // Update the clues with position info and the right metadata, indexed by clue number
  const positionsByClueNumber: PositionWithTiles[] = getCluePositionsForBoard(json.tiles)

  for (const clue of rawInput.clues) {
    const dirKey = clue.dir === "A" ? "across" : "down"
    const arr = json.clues[dirKey]
    const reference = clue.ranges ? { line: clue.line, start: clue.ranges.reference[0], end: clue.ranges.reference[1] } : clue.line
    const bail = (message: string) => addSyntaxError(message, reference, "clue-not-in-grid")

    const positionData = positionsByClueNumber[clue.num]
    if (!positionData) {
      bail(`There's no square numbered ${clue.num} in the grid, so the clue '${clue.dir}${clue.num}.' has no entry`)
      continue
    }

    const tiles = positionData.tiles[dirKey]
    if (!tiles) {
      bail(
        `Square ${clue.num} doesn't start ${dirKey === "across" ? "an across" : "a down"} entry, so the clue '${clue.dir}${clue.num}.' has no entry`,
      )
      continue
    }

    const metadata = clueMetadata(clue)
    const answers = clueAnswers(clue, tiles)
    const primary = answers[0]

    arr.push({
      body: clue.question,
      answer: primary?.answer ?? "",
      answers,
      number: clue.num,
      position: positionData.position,
      tiles,
      metadata,
      display: clue.display,
      plain: xdownToPlainText(clue.display),
      direction: dirKey,
      ...(primary?.splits ? { splits: primary.splits } : {}),
      ...(primary?.rebusInternalSplits ? { rebusInternalSplits: primary.rebusInternalSplits } : {}),
    })
  }

  // Uniclues ('1. ...', for both entries starting at that square) and other references ('1-2. ...') aren't placed
  if (rawInput.otherClues.length) {
    json.clues.other = rawInput.otherClues.map((clue) => {
      const other: OtherClue = {
        reference: clue.reference,
        body: clue.question,
        display: clue.display,
        plain: xdownToPlainText(clue.display),
        answer: "",
        answers: clueAnswers(clue),
      }
      other.answer = other.answers[0]?.answer ?? ""
      if (clue.num !== undefined) {
        other.number = clue.num
        const square = positionsByClueNumber[clue.num]
        if (square) other.position = square.position
        else addSyntaxError(`There's no square numbered ${clue.num} for the uniclue '${clue.reference}.'`, clue.line, "uniclue-not-in-grid")
      }
      const metadata = clueMetadata(clue)
      if (metadata) other.metadata = metadata
      return other
    })
  }

  // Checks that all of the essential data has been set in a useful way
  if (strict) {
    const needed = mustHave.filter((needs) => !seenSections.includes(needs))
    if (xd && needed.length) {
      const seen = seenSections.length === 0 ? "no section" : toTitleSentence(seenSections)
      addSyntaxError(`This crossword has missing sections: '${toTitleSentence(needed)}' - saw ${seen}`, lines.length, "missing-sections")
    }

    if (json.tiles.length === 0) {
      const lineOfGrid = getLine(xd.toLowerCase(), "## grid")
      if (lineOfGrid === false) {
        true // addSyntaxError(`This crossword has a missing grid section`, lines.length)
      } else addSyntaxError(`This crossword does not have a working grid`, lineOfGrid, "empty-grid")
    }
  }

  // Clean up trailing newlines from unknown sections content
  for (const [key, section] of Object.entries(json.unknownSections)) {
    json.unknownSections[key].content = section.content.trim()
  }

  json.report.success = json.report.errors.length === 0
  return json

  /** A clue's metadata, with its values read as xdown, and the answers as written for an editor */
  function clueMetadata(clue: RawClue | RawOtherClue) {
    if (editorInfo && clue.metadata) {
      // The first answer with its split characters (as in 14.x), and everything after the ' ~ ' as written
      clue.metadata["answer:unprocessed"] = clue.answer
      clue.metadata["answers:unprocessed"] = clue.answersText
    }

    const processedMetadata: Record<string, string | XDownComponent[]> = clue.metadata ? { ...clue.metadata } : {}
    if (clue.metadata) {
      for (const key of Object.keys(clue.metadata)) {
        // A key with a ':' is ours, like the 'hint:line' an editor gets
        if (!clue.metadata[key] || key.includes(":") || plainClueMetadata.includes(key)) continue
        const { media, onError } = xdownOptions(Number(clue.metadata[`${key}:line`] ?? clue.line))
        const display = parseXDown(clue.metadata[key], { media, onError })
        processedMetadata[`${key}:display`] = display
        processedMetadata[`${key}:plain`] = xdownToPlainText(display)
      }
    }
    return Object.keys(processedMetadata).length > 0 ? (processedMetadata as RawClue["metadata"]) : undefined
  }

  /**
   * A Schrödinger slot lists each of its fills on the clue line. Only an answer from the annotation has splits, and
   * without tiles (a clue which isn't placed) a split is the index of the letter before it
   */
  function clueAnswers(clue: RawClue | RawOtherClue, tiles?: Tile[]) {
    const answers: ClueAnswer[] = []
    clue.answers.forEach((written, i) => {
      const annotated = clue.annotated?.has(i)
      const answer = annotated ? removeSplits(written) : written
      if (answers.some((a) => a.answer === answer)) return
      const { splits, rebusInternalSplits } = annotated ? parseSplitsFromAnswer(written, splitChar, tiles) : {}
      answers.push({ answer, ...(splits ? { splits } : {}), ...(rebusInternalSplits ? { rebusInternalSplits } : {}) })
    })
    return answers
  }

  /** Puts the '## Bars' section's bars on the tiles, as 'bar-left' and 'bar-top' */
  function applyBars() {
    if (!rawInput.bars) return
    const { rows, lines: barLines, headerLine } = rawInput.bars
    rows.forEach((row, y) => {
      const unknown = row.findIndex((c) => !"|-+.#".includes(c))
      if (unknown !== -1) {
        addSyntaxError(
          `'${row[unknown]}' isn't a bar, a Bars section uses '.' for none, '|' for the left edge, '-' for the top edge and '+' for both`,
          cellRow(lines[barLines[y]], barLines[y]).cells[unknown],
          "bars-unknown-char",
        )
      }

      row.forEach((char, x) => {
        const tile = json.tiles[y]?.[x]
        if (!tile || tile.type === "blank") return
        const flags: TileDesignFlags[] =
          char === "|" ? ["bar-left"] : char === "-" ? ["bar-top"] : char === "+" ? ["bar-left", "bar-top"] : []
        if (!flags.length) return
        tile.design = [...new Set([...(tile.design || []), ...flags])]
      })
    })

    const sameShape = rows.length === json.tiles.length && rows.every((row, y) => row.length === json.tiles[y].length)
    if (!sameShape)
      addSyntaxError(`The Bars section should be the same size as the grid, with a character for every cell`, headerLine, "bars-shape")
  }

  function parseModeForString(lineText: string, num: number): ParseMode {
    const content = lineText.split("## ").pop()
    if (!content) {
      addSyntaxError("This header needs a title", num, "header-needs-title")
      return "unknown"
    }

    const title = content.toLowerCase()
    if (title.startsWith("grid")) {
      return "grid"
    } else if (title.startsWith("clues")) {
      return "clues"
    } else if (title.startsWith("notes")) {
      return "notes"
    } else if (title.startsWith("start")) {
      return "start"
    } else if (title.startsWith("metadata")) {
      return "metadata"
    } else if (title.trim() === "meta") {
      addDeprecation(
        `'## Meta' is from pre-v4 Puzzmo xd, xd v4 calls this section '## Metadata'. xd-crossword-migrator can convert this file.`,
        num,
      )
      return "unknown"
    } else if (isMediaHeader(lineText)) {
      return "media"
    } else if (/^design\s*(:|$)/.test(title.trim())) {
      // '## Design', and its variants like '## Design: dark'
      return "design"
    } else if (title.startsWith("bars")) {
      return "bars"
    }

    return "unknown"
  }
}

/** A barred grid uses bars (from its '## Bars' section) to end its entries, instead of, or as well as, blocks */
export const isBarredGrid = (json: Pick<CrosswordJSON, "tiles">) =>
  json.tiles.some((row) => row.some((tile) => tile.type !== "blank" && !!tile.design?.length))

/** Moves the design rule scanning state along a chunk of text: is it inside a `{ ... }`, and inside quotes */
function scanDesignRuleText(text: string, state: { insideRule: boolean; quote: string | undefined }) {
  for (let i = 0; i < text.length; i++) {
    if (state.quote) {
      i = closingQuote(text, state.quote, i)
      if (i === -1) return
      state.quote = undefined
    } else if (!state.insideRule) {
      if (text[i] === "{") state.insideRule = true
    } else if (isQuote(text[i])) {
      state.quote = text[i]
    } else if (text[i] === "}") {
      state.insideRule = false
    }
  }
}

export function replaceWordWithSymbol(word: string, tiles: Tile[], splitChar: string) {
  let newWord = ""

  let tileIdx = 0
  let i = 0
  while (i < word.length && tileIdx < tiles.length) {
    const cur = word[i]

    const tile = tiles[tileIdx]
    const rebusAndNotSplitChar = tile.type === "rebus" && cur !== splitChar

    if (rebusAndNotSplitChar) {
      newWord += tile.symbol
    } else {
      newWord += cur
    }

    if (cur !== splitChar) {
      tileIdx++
    }

    if (rebusAndNotSplitChar) {
      // adding in the number of split characters to `i` as well because those don't count as tile characters
      // and tile.word.length is a length not including splitChars
      const numSplitChars = word
        .slice(i, i + tile.word.length)
        .split("")
        .filter((c) => c === splitChar).length
      i += tile.word.length + numSplitChars
    } else {
      i++
    }
  }

  return newWord
}

/**
 * How many characters of an answer a tile takes up: one for a letter, the whole word for a rebus,
 * and for a Schrödinger square whichever of its values the answer spells here. Answers which use
 * the square's symbol instead of spelling a value out take up a single character.
 */
const lengthOfTileInAnswer = (tile: Tile, restOfAnswer: string) => {
  if (tile.type === "rebus") return [...tile.word].length
  if (tile.type !== "schrodinger") return 1

  const values = tile.validOptions?.length ? tile.validOptions : [...tile.validRebuses.map((r) => r.letters), ...tile.validLetters]
  // An empty value ('()') always matches, so it is only picked when nothing else does
  const spelled = values.filter((value) => restOfAnswer.startsWith(value)).sort((a, b) => [...b].length - [...a].length)[0]
  return spelled !== undefined ? [...spelled].length : 1
}

/**
 * Given an answer that might contain splits, and a split character, return
 * an array of all the split locations
 *
 * Split location/index starts right after the first letter/character
 * Example:
 *  answerWithSplits: "abc"
 *  The first split index would be between "a" and "b".
 *  The index there would be 0
 *
 * @param answerWithSplits unparsed answer string
 * @param splitCharacter character to split on
 * @returns an array of split locations
 */
function parseSplitsFromAnswer(
  answerWithSplits: string,
  splitCharacter?: string,
  tiles?: Tile[],
): {
  splits?: number[]
  rebusInternalSplits?: Record<number, number[]>
} {
  if (!splitCharacter) return {}

  // Extract split positions from the answer, counting by code points
  const characters = [...answerWithSplits]
  const splitPositions: number[] = []

  let charIndex = 0
  for (let i = 0; i < characters.length; i++) {
    if (characters[i] === splitCharacter) {
      splitPositions.push(charIndex - 1)
    } else {
      charIndex++
    }
  }

  if (splitPositions.length === 0) return {}

  // If no tiles provided, return simple splits (backward compatibility)
  if (!tiles) {
    // Deduplicate and sort in case of repeated split chars
    const dedup = Array.from(new Set(splitPositions)).sort((a, b) => a - b)
    return { splits: dedup }
  }

  // Map code-point character positions to tile positions and internal indices
  const answer = characters.filter((char) => char !== splitCharacter).join("")
  let currentCharIndex = 0
  const charToTileMap = new Map<number, { tileIndex: number; internalIndex: number }>()
  const tileLengths: number[] = []

  for (let tileIndex = 0; tileIndex < tiles.length; tileIndex++) {
    const length = lengthOfTileInAnswer(tiles[tileIndex], answer.slice(currentCharIndex))
    tileLengths.push(length)
    for (let internalIndex = 0; internalIndex < length; internalIndex++) {
      charToTileMap.set(currentCharIndex, { tileIndex, internalIndex })
      currentCharIndex++
    }
  }

  // Categorize splits: tile boundary vs internal rebus splits
  const tileBoundarySplits: number[] = []
  const rebusInternalSplits: Record<number, number[]> = {}

  for (const splitPos of splitPositions) {
    const mapping = charToTileMap.get(splitPos)
    if (!mapping) continue

    const { tileIndex, internalIndex } = mapping
    if (internalIndex < tileLengths[tileIndex] - 1) {
      // A split inside a multi-letter square, e.g. 'NICE|ONE' where [CEO] is one square
      if (!rebusInternalSplits[tileIndex]) rebusInternalSplits[tileIndex] = []
      rebusInternalSplits[tileIndex].push(internalIndex)
      continue
    }
    // Otherwise, a split at a tile boundary
    tileBoundarySplits.push(tileIndex)
  }

  const result: { splits?: number[]; rebusInternalSplits?: Record<number, number[]> } = {}

  if (tileBoundarySplits.length > 0) {
    result.splits = Array.from(new Set(tileBoundarySplits)).sort((a, b) => a - b)
  }

  if (Object.keys(rebusInternalSplits).length > 0) {
    // Dedupe and sort internal splits for each rebus
    for (const tileIndex in rebusInternalSplits) {
      const dedup = Array.from(new Set(rebusInternalSplits[tileIndex]))
      dedup.sort((a, b) => a - b)
      rebusInternalSplits[tileIndex] = dedup
    }
    result.rebusInternalSplits = rebusInternalSplits
  }

  return result
}

function getLine(body: string, substr: string) {
  if (!body) return false
  if (!substr) return false
  const char = typeof substr === "string" ? body.indexOf(substr) : substr
  const subBody = body.substring(0, char)
  if (subBody === "") return false
  const match = subBody.match(/\n/gi)
  if (match) return match.length
  return 1
}

/** A report's position and length for a line (`length: -1` is the whole line), or for part of one */
const reportPosition = (where: number | SourceRange) =>
  typeof where === "number"
    ? { position: { col: 0, index: where }, length: -1 }
    : { position: { col: where.start, index: where.line }, length: where.end - where.start }

/** Where each cell of a row is, for a row which the parser reads as `[...content.trim()]` */
function cellRow(content: string, line: number): EditorCellRow {
  let col = content.length - content.trimStart().length
  const cells = [...content.trim()].map((char) => {
    const range = { line, start: col, end: col + char.length }
    col += char.length
    return range
  })
  return { line, cells }
}

/**
 * Where each key of the Rebus field is: each whitespace separated rule's keys are the characters before its '='.
 * Only keys which the field declares are kept, and a key declared twice (pre-v4) is at its first rule
 */
function rebusKeyRanges(content: string, value: SourceRange, declared: Record<string, unknown>) {
  const keys: { key: string; range: SourceRange; rule: SourceRange }[] = []
  const text = content.slice(value.start, value.end)
  for (const match of text.matchAll(/[^ \t]+/g)) {
    const ruleStart = value.start + match.index!
    const rule = { line: value.line, start: ruleStart, end: ruleStart + match[0].length }
    const equals = match[0].indexOf("=")
    if (equals <= 0) continue

    let col = ruleStart
    for (const key of match[0].slice(0, equals)) {
      if (key in declared && !keys.some((k) => k.key === key))
        keys.push({ key, range: { line: value.line, start: col, end: col + key.length }, rule })
      col += key.length
    }
  }
  return keys
}

/** Where the parts of a clue line are, as `[start, end)` columns of the line */
type ClueLineRanges = {
  reference: [number, number]
  /** A clue's body, each answer and each word of its annotation */
  body?: [number, number]
  answers?: [number, number][]
  annotation?: [number, number][]
  /** A clue metadata line's key and value */
  key?: [number, number]
  value?: [number, number]
}

const shiftClueRanges = (ranges: ClueLineRanges, by: number): ClueLineRanges => {
  const shift = ([start, end]: [number, number]): [number, number] => [start + by, end + by]
  return {
    reference: shift(ranges.reference),
    ...(ranges.body ? { body: shift(ranges.body) } : {}),
    ...(ranges.answers ? { answers: ranges.answers.map(shift) } : {}),
    ...(ranges.annotation ? { annotation: ranges.annotation.map(shift) } : {}),
    ...(ranges.key ? { key: shift(ranges.key) } : {}),
    ...(ranges.value ? { value: shift(ranges.value) } : {}),
  }
}

/** Where a clue line belongs: across and down clues have a direction and number, a uniclue only a number */
type ClueReference = { reference: string; dir?: "A" | "D"; num?: number }

type ClueParserResponse =
  | (Omit<RawClue, "metadata" | "dir" | "num" | "ranges"> & ClueReference & { metadata?: RawClue["metadata"]; ranges: ClueLineRanges })
  | (ClueReference & { metaKey: string; metaValue: string; ranges: ClueLineRanges })
  | { dir: "D" | "A" | undefined; num: number | undefined; errorMessage: string }

/**
 * Returns either a clue, a clue metadata line, or an error. In xd v4:
 *
 *     A1. Big name in bricks? ~ LEGO
 *     A1 ^Refs: A2 D4
 *
 * The reference runs to the first '.', the clue body from there to the first ' ~ ', and
 * then each ' ~ ' separated segment is an answer - of which only the first word counts.
 * The rest of a segment is free-form, and an end-of-line ' // ' annotation carries the answers written with
 * split characters: 'A1. Clue ~ OKGO ~ OKAY // OK|GO OK|AY'
 *
 * A ' ~' which ends the line is an empty answer, listed last, and a line with no ' ~ ' has no answer. A reference
 * which isn't across or down is a uniclue when it's a number alone ('1. ...'), or anything else ('1-2. ...').
 */
const clueFromLine = (line: string, lineNumber: number, xdownOptions: XDownParseOptions): ClueParserResponse => {
  // A clue's reference runs to the first '.', and a metadata line's to its ' ^', whichever comes first
  const dot = line.indexOf(".")
  const hat = line.search(/\s\^/)
  const isMeta = hat !== -1 && (dot === -1 || hat < dot)
  if (!isMeta && dot === -1) {
    // Most likely a clue which is missing the '.' after its reference
    const start = line.match(/^([AD])(\d+)\b/i)
    if (start) {
      const ref = `${start[1].toUpperCase()}${start[2]}`
      return {
        dir: ref[0] as "A" | "D",
        num: parseInt(start[2]),
        errorMessage: `This clue needs a '.' after its reference, like '${ref}. [clue] ~ [answer]'`,
      }
    }
    const message = `This line isn't a clue, which is '[reference]. [clue] ~ [answer]' like 'A1. Big name in bricks? ~ LEGO', or a clue's metadata, '[reference] ^[key]: [value]'`
    return { dir: undefined, num: undefined, errorMessage: message }
  }

  const reference = line.slice(0, isMeta ? hat : dot).trim()
  const acrossOrDown = reference.match(/^([AD])(\d+)$/i)
  const dir = acrossOrDown?.[1].toUpperCase() as "A" | "D" | undefined
  const num = acrossOrDown ? parseInt(acrossOrDown[2]) : /^\d+$/.test(reference) ? parseInt(reference) : undefined
  // Across and down references are written in uppercase, other references are kept as written
  const place: ClueReference = dir ? { reference: `${dir}${num}`, dir, num } : { reference, num }
  if (!reference) {
    return {
      dir,
      num,
      errorMessage: isMeta
        ? `This clue metadata needs the clue's reference before the '^', like 'A1 ^Hint: ...'`
        : `This clue needs a reference before the '.', like 'A1.'`,
    }
  }

  // The line is trimmed, so the reference starts it
  const referenceRange: [number, number] = [0, reference.length]

  // Clue metadata: `A1 ^Key: value`, the key is case-insensitive
  if (isMeta) {
    const meta = line
      .slice(hat)
      .trim()
      .match(/^\^([^:]*):(.*)$/)
    if (!meta) return { dir, num, errorMessage: `This clue metadata needs a ':' after its key, like '${reference} ^Hint: ...'` }
    // The '^' is just after the whitespace at `hat`, and the value runs to the end of the line
    const keyStart = hat + 2 + (meta[1].length - meta[1].trimStart().length)
    const value = meta[2].trimStart()
    const ranges: ClueLineRanges = {
      reference: referenceRange,
      key: [keyStart, keyStart + meta[1].trim().length],
      value: [line.length - value.length, line.length],
    }
    return { ...place, metaKey: meta[1].trim().toLowerCase(), metaValue: value, ranges }
  }

  const rest = line.slice(dot + 1)
  // An empty answer is a ' ~' which ends the line (the line is already trimmed)
  const hasEmptyAnswer = rest.endsWith(" ~") || rest === "~"
  const withoutEmptyAnswer = hasEmptyAnswer ? rest.slice(0, -1).trimEnd() : rest
  const answerSeparator = withoutEmptyAnswer.indexOf(" ~ ")

  const questionText = answerSeparator === -1 ? withoutEmptyAnswer : withoutEmptyAnswer.slice(0, answerSeparator)
  const question = questionText.trim()
  const answersRaw = answerSeparator === -1 ? "" : withoutEmptyAnswer.slice(answerSeparator + 3)
  const answersText = answersRaw.trim()
  // For an editor, everything after the first ' ~ ' as written
  const separatorAsWritten = rest.indexOf(" ~ ")
  const answersAsWritten = separatorAsWritten === -1 ? "" : rest.slice(separatorAsWritten + 3).trim()

  // An end-of-line ' // ' annotation comes after all of the answers
  const annotationStart = answersText.indexOf(" // ")
  const answerPart = annotationStart === -1 ? answersText : answersText.slice(0, annotationStart)
  const annotationText = annotationStart === -1 ? "" : answersText.slice(annotationStart + 4).trim()
  if (annotationText.includes(" ~ ") || annotationText.startsWith("~ ")) {
    return { dir, num, errorMessage: `The ' // ' annotation goes at the end of the line, after all of the answers` }
  }

  // Where each answer and annotation word is on the line
  const bodyStart = dot + 1 + (questionText.length - questionText.trimStart().length)
  const answersStart = dot + 1 + answerSeparator + 3 + (answersRaw.length - answersRaw.trimStart().length)
  const answerRanges: [number, number][] = []
  let segmentStart = answersStart
  for (const segment of answerPart.split(" ~ ")) {
    const word = segment.trim().split(/\s+/)[0]
    const start = segmentStart + (segment.length - segment.trimStart().length)
    if (word) answerRanges.push([start, start + word.length])
    segmentStart += segment.length + 3
  }
  const annotationRanges: [number, number][] = []
  if (annotationStart !== -1) {
    const annotationOffset = answersStart + annotationStart + 4
    for (const match of answersText.slice(annotationStart + 4).matchAll(/\S+/g)) {
      annotationRanges.push([annotationOffset + match.index!, annotationOffset + match.index! + match[0].length])
    }
  }

  const answers = answerPart
    .split(" ~ ")
    .map((segment) => segment.trim().split(/\s+/)[0])
    .filter(Boolean)
  const annotation = annotationText ? annotationText.split(/\s+/) : []

  if (answerSeparator !== -1 && !answers.length) {
    return { dir, num, errorMessage: `This clue is missing an answer after the ' ~ '` }
  }
  if (hasEmptyAnswer) {
    answers.push("")
    answerRanges.push([line.length, line.length])
  }

  return {
    ...place,
    question,
    answer: answers[0] ?? "",
    answers,
    annotation,
    answersText: answersAsWritten,
    display: parseXDown(question, xdownOptions),
    line: lineNumber,
    ranges: {
      reference: referenceRange,
      body: [bodyStart, bodyStart + question.length],
      answers: answerRanges,
      annotation: annotationRanges,
    },
  }
}

/** The grid characters which aren't rebus keys: A-Z, blocks, spacers and unfilled cells */
/** What the grid makes of a character which can't be a rebus key for that reason */
const gridMeaning = (char: string) => {
  if (/^[A-Z]$/.test(char)) return `the letter ${char}`
  if (char === "#" || char === ".") return "a block"
  if (char === "_") return "a spacer"
  if (char === UNFILLED_CELL) return "an unfilled cell"
}

const isGridLetterOrMarker = (char: string) =>
  /^[A-Z]$/.test(char) || char === "#" || char === "." || char === "_" || char === UNFILLED_CELL

/** Each grid character which is a rebus key without a declaration, at its first cell, with how many cells have it */
function undeclaredGridKeys(tiles: string[][], declared: Record<string, unknown>, skipRows: Set<number>) {
  const found = new Map<string, { char: string; y: number; x: number; count: number }>()
  tiles.forEach((row, y) => {
    if (skipRows.has(y)) return
    row.forEach((char, x) => {
      if (isGridLetterOrMarker(char) || char in declared) return
      const existing = found.get(char)
      if (existing) existing.count++
      else found.set(char, { char, y, x, count: 1 })
    })
  })
  return [...found.values()]
}

function undeclaredGridKeyMessage(char: string, count: number) {
  const cells = count > 1 ? ` (in ${count} cells)` : ""
  if (char === " " || char === "\t")
    return `The grid has a space${cells}, which isn't a cell: use '#' or '.' for a block, or '_' for a square which doesn't exist`
  if (/^[a-z]$/.test(char)) {
    return `The grid has '${char}'${cells}, which is a rebus key in xd v4 as only A-Z are letters, and the Rebus field doesn't declare it. Use '${char.toUpperCase()}', and a '## Design' section for a circled or shaded square`
  }
  return `The grid has '${char}'${cells}, which is a rebus key as only A-Z are letters, but the Rebus field doesn't declare it. Declare it, like 'Rebus: ${char}=${char}', or use a letter`
}

export const stringGridToTiles = (
  rebuses: CrosswordJSON["rebuses"],
  strArr: string[][],
  schrodingerRebuses: Record<string, string[]> = {},
  /** For keys in a rule which links several keys, the keys of that rule */
  linked: Record<string, string> = {},
): CrosswordJSON["tiles"] => {
  const rebusKeys = Object.keys(rebuses)
  const schrodingerKeys = Object.keys(schrodingerRebuses)
  const tiles: CrosswordJSON["tiles"] = strArr.map((_) => [])
  strArr.forEach((row, rowI) => {
    row.forEach((char) => {
      if (schrodingerKeys.includes(char)) {
        const values = schrodingerRebuses[char]
        const validLetters: string[] = []
        const validRebuses: { letters: string; symbol: string }[] = []
        // A linked square can repeat a value, validOptions keeps those so its positions line up with the rule's options
        for (const value of new Set(values)) {
          if (value === "") continue
          if ([...value].length === 1) {
            validLetters.push(value)
          } else {
            validRebuses.push({ letters: value, symbol: char })
          }
        }
        const tile: SchrodingerTile = { type: "schrodinger", validLetters, validRebuses, validOptions: [...values], symbol: char }
        if (linked[char]) tile.linked = linked[char]
        tiles[rowI].push(tile)
      } else if (rebusKeys.includes(char)) {
        tiles[rowI].push({ type: "rebus", symbol: char, word: rebuses[char] })
      } else {
        tiles[rowI].push(letterToTile(char))
      }
    })
  })

  return tiles
}

export const letterToTile = (letter: string): Tile => {
  if (letter === "#") return { type: "blank" }
  if (letter === ".") return { type: "blank" }
  // A spacer, or a square which does not exist
  if (letter === "_") return { type: "blank", spacer: true }
  // A cell whose letter isn't known yet
  if (letter === UNFILLED_CELL) return { type: "letter", letter: "", unfilled: true }
  return { type: "letter", letter }
}

/**
 * Reads 'Rebus: 1=ONE 2=EIGHT|8 345=CIGAR|PENIS' into the keys with a single value, and the keys with several
 * (Schrödinger squares, and the squares of linked rules). See `parseRebusField` for the syntax.
 */
export const getRebuses = (str: string) => {
  const { rules, errors, deprecations } = parseRebusField(str)

  const rebuses: Record<string, string> = {}
  const schrodingerRebuses: Record<string, string[]> = {}
  /** For each key in a rule with several keys, the keys of that rule */
  const linked: Record<string, string> = {}

  for (const rule of rules) {
    rule.keys.forEach((key, i) => {
      const values = rule.options.map((option) => option[i])
      if (rule.keys.length > 1) {
        schrodingerRebuses[key] = values
        linked[key] = rule.keys.join("")
      } else if (values.length === 1) {
        rebuses[key] = values[0]
      } else {
        schrodingerRebuses[key] = values
      }
    })
  }

  return { rebuses, schrodingerRebuses, linked, rules, errors, deprecations }
}

const toTitleSentence = (strs: string[]) => {
  if (strs.length === 0) throw new Error("Somehow showing an empty sentence")
  if (strs.length == 1) return strs[0][0].toUpperCase() + strs[0].slice(1)

  const capNeeded = strs.map((h) => h[0].toUpperCase() + h.slice(1))
  return capNeeded.slice(0, -1).join(", ") + " & " + capNeeded[capNeeded.length - 1]
}

const slugify = (text: string): string => {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "") // Remove special characters except spaces and hyphens
    .replace(/\s+/g, "-") // Replace spaces with hyphens
    .replace(/-+/g, "-") // Replace multiple hyphens with single hyphen
    .replace(/^-|-$/g, "") // Remove leading/trailing hyphens
}

/** Why a Start value does not match the solution tile under it, or undefined when it does */
function startMismatch(value: string, tile: Tile | undefined) {
  if (!tile) return `Start has '${value}' outside the Grid`
  if (tile.type === "blank") return `Start has '${value}' on a black square`
  if (tile.type === "letter") {
    if (tile.unfilled || value.toUpperCase() === tile.letter.toUpperCase()) return
    return `Start has '${value}' where the Grid has '${tile.letter}'`
  }
  if (tile.type === "rebus") {
    if (value === tile.symbol || value === tile.word) return
    return `Start has '${value}' where the Grid has the rebus '${tile.symbol}' (${tile.word})`
  }
}

/** Emoji in a row made of more than one code point, which a per-code-point split would break across cells */
function multiCodePointEmoji(row: string) {
  return [...row.matchAll(emojiSequence)]
    .filter((match) => [...match[0]].length > 1)
    .map((match) => ({ emoji: match[0], col: match.index! }))
}

const emojiPresentation = String.fromCodePoint(0xfe0f)
const keycap = String.fromCodePoint(0x20e3)
const zeroWidthJoiner = String.fromCodePoint(0x200d)

// Flags, keycaps, or a pictograph with its presentation selector or skin tone, joined into ZWJ sequences
const emojiElement = String.raw`(?:\p{Regional_Indicator}{2}|[#*0-9]${emojiPresentation}?${keycap}|\p{Extended_Pictographic}[${emojiPresentation}\p{Emoji_Modifier}]*)`
const emojiSequence = new RegExp(`${emojiElement}(?:${zeroWidthJoiner}${emojiElement})*`, "gu")

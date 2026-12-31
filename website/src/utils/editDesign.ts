import {
  addHeadersToImplicitSections,
  designImageRef,
  designStylesFor,
  designVariantModes,
  findMedia,
  GRID_SELECTOR,
  hasImplicitSections,
  isMediaHeader,
  serializeDesignRules,
  xdToJSON,
  type CrosswordJSON,
  type DesignMode,
} from "xd-crossword-tools"

/**
 * Edits to the design in an xd file. Each takes the text and returns it changed, and only touches the lines it needs to:
 * `JSONToXD` would write the whole file again, which loses how the rest of it was typed.
 */

type Design = NonNullable<CrosswordJSON["design"]>
type Style = Record<string, string>
export type Square = [row: number, col: number]

const nextStyleChar = (used: string[]) =>
  [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"].find((char) => !used.includes(char))

/** Every character with a style, or which marks a square. A variant can be the only one with a rule for it */
export const styleChars = (design: Design) =>
  [
    ...new Set([
      ...Object.keys(design.styles),
      ...(design.variants ?? []).flatMap((v) => Object.keys(v.styles)),
      ...design.positions.flat().filter(Boolean),
    ]),
  ].filter((char) => char !== GRID_SELECTOR)

/** The squares which a style is on */
export const squaresWith = (design: Design, char: string) =>
  design.positions.flatMap((row, y) => row.flatMap((c, x): Square[] => (c === char ? [[y, x]] : [])))

/** What each style looks like to every reader, which is the same for two when nobody could tell them apart. Empty for a plain square */
export const styleLooks = (design: Design): Record<string, string> => {
  const readers = [{}, { dark: true }, { solved: true }, { dark: true, solved: true }].map((reader) => designStylesFor(design, reader))
  const looks = styleChars(design).map((char) => {
    const parts = readers.map((styles) =>
      Object.entries(styles[char] ?? {})
        .map(([property, value]) => `${property}: ${/image/.test(property) ? value.trim() : value.trim().toLowerCase()}`)
        .sort()
        .join("; "),
    )
    return [char, parts.some(Boolean) ? parts.join("\n") : ""]
  })
  return Object.fromEntries(looks)
}

/**
 * Changes how some squares look, by making `change` to the styles which they need. A style is split when it's also on other
 * squares, and one which ends up the same as another is merged into it, so the file has a style for each look and no more.
 */
export const changeSquares = (xd: string, squares: Square[], change: (xd: string, char: string) => string) => {
  const { design } = xdToJSON(xd)
  const groups = new Map<string | undefined, Square[]>()
  for (const [row, col] of squares) {
    const char = design?.positions[row]?.[col] || undefined
    groups.set(char, [...(groups.get(char) ?? []), [row, col]])
  }

  const changed: string[] = []
  for (const [char, group] of groups) {
    if (char !== undefined && squaresWith(design!, char).length === group.length) {
      xd = change(xd, char)
      changed.push(char)
      continue
    }

    const current = xdToJSON(xd).design
    const used = current ? styleChars(current) : []
    const added = nextStyleChar(used)
    if (!added) continue

    let split = addDesign(xd, added, {})
    if (char !== undefined) split = copyStyle(split, char, added)
    split = change(split, added)
    const look = xdToJSON(split).design!
    if (!styleLooks(look)[added]) {
      if (char !== undefined) xd = paint(xd, group, undefined)
      continue
    }

    const name = conventionalChar(look.styles[added], used) ?? added
    xd = paint(renameStyle(split, added, name), group, name)
    changed.push(name)
  }
  return changed.reduce(mergeStyle, xd)
}

/** Gives squares a look which is already in the puzzle, or makes them plain */
export const setLook = (xd: string, squares: Square[], char: string | undefined) => {
  const { design } = xdToJSON(xd)
  if (!design) return xd
  const replaced = new Set(squares.map(([row, col]) => design.positions[row]?.[col]))
  xd = paint(xd, squares, char)

  const painted = xdToJSON(xd).design!
  return [...replaced]
    .filter((c) => c && c !== char && !squaresWith(painted, c).length)
    .reduce<string>((text, c) => removeStyle(text, c!), xd)
}

/** Removes a style which can't be told apart from another, or from a plain square */
const mergeStyle = (xd: string, char: string) => {
  const { design } = xdToJSON(xd)
  const looks = design ? styleLooks(design) : {}
  if (!design || !(char in looks)) return xd
  const look = looks[char]
  const same = look && Object.keys(looks).find((c) => c !== char && looks[c] === look)
  if (same) return removeStyle(paint(xd, squaresWith(design, char), same), char)
  return look ? xd : removeStyle(xd, char)
}

/** What xd files usually call a circle, and a shaded square */
const conventionalChar = (style: Style = {}, used: string[]) => {
  const char = style.decoration === "circle" ? "O" : style.background === "shaded" ? "S" : undefined
  return char && !used.includes(char) ? char : undefined
}

const copyStyle = (xd: string, from: string, to: string) => {
  const { design } = xdToJSON(xd)
  if (!design) return xd
  const variants = designSections(xd.split("\n")).filter((s) => s.modes.length)
  return editSections(xd, (body, section) => {
    const styles = section.modes.length
      ? design.variants?.[variants.findIndex((v) => v.heading === section.heading)]?.styles
      : design.styles
    return styles?.[from] ? setRule(body, to, styles[from]) : body
  })
}

const sameModes = (a: string[], b: string[]) => [...new Set(a)].sort().join(" ") === [...new Set(b)].sort().join(" ")

/**
 * A style's properties for some modes: `own` is what's set for exactly those modes, by the Design section when there are
 * none, and `inherited` is what they'd be otherwise
 */
export const styleLayers = ({ styles, variants = [] }: Design, char: string, modes: DesignMode[]): { own: Style; inherited: Style } => {
  if (!modes.length) return { own: { ...styles[char] }, inherited: {} }

  const isLayer = (variant: { modes: string[] }) => sameModes(variant.modes, modes)
  const state = Object.fromEntries(modes.map((mode) => [mode, true]))
  return {
    own: Object.assign({}, ...variants.filter(isLayer).map((v) => v.styles[char])),
    inherited: designStylesFor({ styles, variants: variants.filter((v) => !isLayer(v)) }, state)[char] ?? {},
  }
}

/** Adds a design section with one style, for a file which doesn't have one */
export const addDesign = (xd: string, char: string, style: Style) => {
  if (hasImplicitSections(xd)) xd = addHeadersToImplicitSections(xd)

  const lines = xd.split("\n")
  const sections = designSections(lines)
  if (sections.some((s) => !s.modes.length)) return xd

  // After the clues, as JSONToXD has it, or ahead of the variants when they're all there is
  const clues = lines.findIndex((line) => /^## +clues/i.test(line))
  const at = sections[0]?.heading ?? nextHeading(lines, clues)
  const grid = xdToJSON(xd).tiles.map((row) => row.map((tile) => (tile.type === "blank" ? "#" : ".")).join(""))
  return insertSection(lines, at, `## Design\n\n${serializeDesignRules({ [char]: style })}\n\n${grid.join("\n")}\n`)
}

/** Sets some of a style's properties, or turns off the ones which are undefined, for a reader in some modes */
export const setProperties = (xd: string, char: string, changes: Record<string, string | undefined>, modes: DesignMode[] = []) => {
  const { design } = xdToJSON(xd)
  if (!design) return xd

  const { own, inherited } = styleLayers(design, char, modes)
  for (const [property, value] of Object.entries(changes)) {
    if (value === inherited[property]) delete own[property]
    else own[property] = value ?? "none"
  }

  if (!modes.length) return editSections(xd, (body, section) => (section.modes.length ? body : setRule(body, char, own)))

  // A design needs a style of its own before it can have variants
  if (!Object.keys(design.styles).length) xd = editSections(xd, (body, section) => (section.modes.length ? body : setRule(body, char, {})))

  const isEmpty = !Object.keys(own).length
  const lines = xd.split("\n")
  const sections = designSections(lines)
  const layers = sections.filter((s) => s.modes.length && sameModes(s.modes, modes))
  if (!layers.length) {
    if (isEmpty) return xd
    return insertSection(
      lines,
      sections[sections.length - 1].end,
      `## Design: ${modes.join(" ")}\n\n${serializeDesignRules({ [char]: own })}\n`,
    )
  }

  // The same modes can have a few sections, where the last one wins
  const last = layers[layers.length - 1].heading
  return editSections(xd, (body, section) => {
    if (!layers.some((l) => l.heading === section.heading)) return body
    return setRule(body, char, section.heading === last && !isEmpty ? own : undefined)
  })
}

/**
 * Sets some of the whole grid's properties, which are in its `Grid` definition. That goes once it has none of its own, and so
 * does the design when it was all there was
 */
export const setGridProperties = (xd: string, changes: Record<string, string | undefined>, modes: DesignMode[] = []) => {
  if (!xdToJSON(xd).design) {
    if (Object.values(changes).every((value) => value === undefined)) return xd
    xd = addDesign(xd, GRID_SELECTOR, {})
  }

  xd = setProperties(xd, GRID_SELECTOR, changes, modes)
  const design = xdToJSON(xd).design!
  if (Object.keys(design.styles[GRID_SELECTOR] ?? {}).length) return xd
  if (!design.variants?.some(({ styles }) => GRID_SELECTOR in styles)) return removeStyle(xd, GRID_SELECTOR)

  // A variant's rule is enough, unless the design would have none of its own
  if (Object.keys(design.styles).length === 1) return xd
  return editSections(xd, (body, section) => (section.modes.length ? body : setRule(body, GRID_SELECTOR, undefined)))
}

/** Goes back to what some of a variant's properties are without it */
export const resetProperties = (xd: string, char: string, properties: string[], modes: DesignMode[]) => {
  const { design } = xdToJSON(xd)
  if (!design) return xd
  const { own, inherited } = styleLayers(design, char, modes)
  const changed = setProperties(xd, char, Object.fromEntries(properties.map((p) => [p, inherited[p]])), modes)
  return removeUnusedImages(changed, properties.map((p) => own[p])) // prettier-ignore
}

/** Marks squares with a style, or with none */
export const paint = (xd: string, squares: Square[], char: string | undefined) => {
  const { tiles, design } = xdToJSON(xd)
  if (!design) return xd

  return editSections(xd, (body, section) => {
    if (section.modes.length) return body

    // The grid is what's after the last rule, blank lines aside
    const rulesEnd = readRules(body).pop()?.end ?? 0
    const lines = body.slice(rulesEnd).split("\n")
    const rowLines = lines.flatMap((line, index) => (line.trim() && !(rulesEnd && index === 0) ? [index] : []))
    const rows = tiles.map((_, row) => [...(lines[rowLines[row]]?.trim() ?? "")])

    // A block is usually written as '#', so that the design has the shape of the puzzle
    const blocksAreDots = "#" in design.styles || tiles.some((row, y) => row.some((tile, x) => tile.type === "blank" && rows[y][x] === "."))
    const unstyled = (row: number, col: number) => (tiles[row][col].type === "blank" && !blocksAreDots ? "#" : ".")

    let lastLine = rowLines[rowLines.length - 1] ?? 1
    let isFirstRow = !rowLines.length
    rows.forEach((cells, row) => {
      const painted = squares.filter(([r]) => r === row)
      const isMissing = rowLines[row] === undefined
      if (!painted.length && !isMissing) return

      for (let col = cells.length; col < tiles[row].length; col++) cells[col] = unstyled(row, col)
      for (const [, col] of painted) cells[col] = char ?? unstyled(row, col)

      if (!isMissing) lines[rowLines[row]] = cells.join("")
      else {
        if (isFirstRow) lines.splice(1, 0, "")
        lines.splice(++lastLine, 0, cells.join(""))
        isFirstRow = false
      }
    })
    return body.slice(0, rulesEnd) + lines.join("\n")
  })
}

/** Removes a style, and clears its squares. The design goes too, when that was all of it */
export const removeStyle = (xd: string, char: string) => {
  const { design } = xdToJSON(xd)
  if (!design) return xd

  xd = editSections(paint(xd, squaresWith(design, char), undefined), (body) => setRule(body, char, undefined))
  xd = removeUnusedImages(
    xd,
    [design, ...(design.variants ?? [])].flatMap(({ styles }) => Object.values(styles[char] ?? {})),
  )

  const left = xdToJSON(xd).design
  if (left && Object.keys(left.styles).length) return xd
  // A variant's rule needs the design to be there
  const inVariants = left?.variants?.some((v) => GRID_SELECTOR in v.styles)
  const other = left && (styleChars(left)[0] ?? (inVariants ? GRID_SELECTOR : undefined))
  return editSections(xd, (body, section) => (section.modes.length ? body : other ? setRule(body, other, {}) : undefined))
}

/** Changes the character for a style, in its rules and the grid */
export const renameStyle = (xd: string, from: string, to: string) =>
  editSections(xd, (body) => {
    const rules = readRules(body)
    let renamed = ""
    let at = 0
    for (const rule of rules) {
      renamed += body.slice(at, rule.start) + rule.selectors.map((s) => (s === from ? to : s)).join(", ") + " "
      at = rule.open
    }
    const end = rules[rules.length - 1]?.end ?? 0
    return renamed + body.slice(at, end) + [...body.slice(end)].map((c) => (c === from ? to : c)).join("")
  })

/** Sets or removes a style's image, and drops the old one from the Media section if that was the last use of it */
export const setImage = (
  xd: string,
  char: string,
  property: "background-image" | "foreground-image",
  value: string | undefined,
  modes: DesignMode[] = [],
) => {
  const { design } = xdToJSON(xd)
  if (!design) return xd

  const old = styleLayers(design, char, modes).own[property]
  const size = property.replace("image", "size")
  const changed = setProperties(xd, char, { [property]: value, ...(value === undefined && { [size]: undefined }) }, modes)
  return removeUnusedImages(changed, [old])
}

/** Puts an image in the Media section, which keeps a long data URI out of the way at the end of the file */
export const addImage = (xd: string, filename: string, uri: string) => {
  if (hasImplicitSections(xd)) xd = addHeadersToImplicitSections(xd)
  const { media = {} } = xdToJSON(xd)
  const existing = Object.keys(media).find((key) => media[key] === uri)
  if (existing) return { xd, key: existing }

  const name =
    filename
      .replace(/\.[^.]*$/, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_]+/gu, "-")
      .replace(/^-|-$/g, "") || "image"
  let key = name
  for (let i = 2; findMedia(media, key) !== undefined; i++) key = `${name}-${i}`

  const lines = xd.split("\n")
  const heading = lines.findIndex(isMediaHeader)
  if (heading === -1) return { xd: insertSection(lines, lines.length, `## Media\n\n${key}: ${uri}\n`), key }

  let last = nextHeading(lines, heading) - 1
  while (last > heading && !lines[last].trim()) last--
  lines.splice(last + 1, 0, ...(last === heading ? [""] : []), `${key}: ${uri}`)
  return { xd: lines.join("\n"), key }
}

/** Drops the images which some properties had, for the ones that nothing has now */
const removeUnusedImages = (xd: string, values: (string | undefined)[]) =>
  values.reduce<string>((text, value) => {
    const key = value && designImageRef(value)
    return key ? removeUnusedImage(text, key) : text
  }, xd)

const removeUnusedImage = (xd: string, key: string) => {
  // A link could be in there for some other reason, but an embedded image nothing uses only makes the file bigger
  if (!findMedia(xdToJSON(xd).media, key)?.startsWith("data:")) return xd
  if (new RegExp(`\\bref(\\(|:)\\s*${key}(?![\\p{L}\\p{N}_-])`, "iu").test(xd)) return xd

  const lines = xd.split("\n")
  const heading = lines.findIndex(isMediaHeader)
  const end = nextHeading(lines, heading)
  const line = lines.findIndex((l, i) => i > heading && l.slice(0, l.indexOf(":")).trim().toLowerCase() === key.toLowerCase())
  if (line === -1 || line >= end) return xd

  lines.splice(line, 1)
  if (lines.slice(heading + 1, end - 1).some((l) => l.trim())) return lines.join("\n")
  lines.splice(heading, end - 1 - heading)
  return lines.join("\n").trimEnd() + "\n"
}

// The text of a section

interface Section {
  /** The line its heading is on */
  heading: number
  /** The line after its last one */
  end: number
  /** None for the Design section itself */
  modes: string[]
}

const nextHeading = (lines: string[], after: number) => {
  const next = lines.findIndex((line, index) => index > after && line.startsWith("## "))
  return next === -1 ? lines.length : next
}

const designSections = (lines: string[]) =>
  lines.flatMap((line, heading): Section[] => {
    const modes = /^## +design\s*$/i.test(line) ? [] : line.startsWith("## ") ? designVariantModes(line) : undefined
    return modes ? [{ heading, end: nextHeading(lines, heading), modes }] : []
  })

/** Changes what's under each design heading, and removes a section when that's undefined, or a variant with no rules left */
const editSections = (xd: string, edit: (body: string, section: Section) => string | undefined) => {
  const lines = xd.split("\n")
  // From the end, so that the line numbers above stay right
  for (const section of designSections(lines).reverse()) {
    const body = lines.slice(section.heading + 1, section.end).join("\n")
    const edited = edit(body, section)
    if (edited === body) continue
    const isRemoved = edited === undefined || (section.modes.length > 0 && !readRules(edited).length)
    lines.splice(section.heading, section.end - section.heading, ...(isRemoved ? [] : [lines[section.heading], ...edited!.split("\n")]))
    if (isRemoved && section.heading === lines.length)
      while (lines.length > 1 && !lines[lines.length - 1].trim() && !lines[lines.length - 2].trim()) lines.pop()
  }
  return lines.join("\n")
}

const insertSection = (lines: string[], at: number, section: string) => {
  const after = lines.slice(at).join("\n")
  return `${lines.slice(0, at).join("\n").trimEnd()}\n\n${section}${after.trim() ? `\n${after}` : ""}`
}

/** Where each rule is in a section's text */
const readRules = (body: string) => {
  const rules: { start: number; open: number; end: number; selectors: string[] }[] = []
  let from = 0
  for (;;) {
    const open = body.indexOf("{", from)
    const close = open === -1 ? -1 : closingBrace(body, open + 1)
    if (close === -1) return rules

    const start = from + body.slice(from).search(/\S/)
    const selectors = body.slice(start, open).split(",")
    rules.push({ start, open, end: close + 1, selectors: selectors.map((s) => s.trim()).filter(Boolean) })
    from = close + 1
  }
}

/** The '}' which ends a rule, and not one in a quoted URL */
const closingBrace = (text: string, from: number) => {
  let quote = ""
  for (let i = from; i < text.length; i++) {
    if (quote && text[i] === "\\") i++
    else if (quote) quote = text[i] === quote ? "" : quote
    else if (text[i] === "'" || text[i] === '"') quote = text[i]
    else if (text[i] === "}") return i
  }
  return -1
}

/** Gives a style one rule of its own, where its first one was, and leaves the other styles it shared rules with as they were */
const setRule = (body: string, char: string, style: Style | undefined) => {
  const rules = readRules(body)
  let rule = style && serializeDesignRules({ [char]: style })
  if (rule && !rules.some((r) => r.selectors.includes(char))) {
    const last = rules[rules.length - 1]?.end
    return last === undefined ? `\n${rule}\n${body}` : `${body.slice(0, last)}\n${rule}${body.slice(last)}`
  }

  let edited = ""
  let at = 0
  for (const { start, open, end, selectors } of rules) {
    if (!selectors.includes(char)) continue
    const others = selectors.filter((s) => s !== char)
    const replacement = [others.length && `${others.join(", ")} ${body.slice(open, end)}`, rule].filter(Boolean).join("\n")
    rule = undefined
    edited += body.slice(at, start) + replacement
    // A rule which has gone takes its line with it
    at = end + (replacement ? 0 : (body.slice(end).match(/^[ \t]*\r?\n/)?.[0].length ?? 0))
  }
  return edited + body.slice(at)
}

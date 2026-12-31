/**
 * What the xd v4 spec, and its community conventions, say about each section, field and property: for hovers and
 * completions. https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md
 */

export interface SpecItem {
  name: string
  /** Markdown */
  doc: string
}

export const SECTIONS: SpecItem[] = [
  {
    name: "Metadata",
    doc: "`Key: value` fields about the puzzle, one per line. Keys are case-insensitive, and values can have xdown markup.",
  },
  {
    name: "Grid",
    doc: "The solution, a row per line. `A`-`Z` are letters, `#` or `.` a block, `_` a square which doesn't exist, `?` a cell whose letter isn't known yet, and any other character is a rebus key from the `Rebus` field.",
  },
  {
    name: "Clues",
    doc: "A clue per line, `A1. Big name in bricks? ~ LEGO`. The reference runs to the first `.`, the clue to the first ` ~ `, and each ` ~ ` after that is another answer. `A1 ^Hint: ...` adds metadata to the clue above it.",
  },
  {
    name: "Bars",
    doc: "The bars of a barred grid, a character per cell: `.` for none, `|` on the cell's left edge, `-` on its top edge, and `+` for both.",
  },
  {
    name: "Design",
    doc: "Style rules like `O { decoration: circle }`, then a grid the size of the puzzle which puts a rule's character in each cell it styles. `.` and `#` are unstyled cells.",
  },
  {
    name: "Design: dark",
    doc: "Style rules which change the Design section's for a dark theme. It only has rules, the Design section's grid says which cells have a style.",
  },
  { name: "Design: solved", doc: "Style rules which change the Design section's once the puzzle is solved." },
  {
    name: "Notes",
    doc: "Notes about the puzzle, which a reader may show before the solve. Free text with xdown, a blank line starts a new paragraph.",
  },
  { name: "End Message", doc: "Text to show once the puzzle is solved. Free text with xdown." },
  {
    name: "Start",
    doc: "Letters printed in the grid for the solver to start from: a grid the same shape as the puzzle, with `.` or `#` in every other cell.",
  },
  {
    name: "Media",
    doc: "The puzzle's images, sounds and videos as `key: URI` lines, for `ref: key` in xdown and `ref(key)` in a design. It's the last section in the file.",
  },
]

export const METADATA_FIELDS: SpecItem[] = [
  { name: "Title", doc: "The puzzle's title." },
  { name: "Author", doc: "Who made the puzzle." },
  { name: "Editor", doc: "Who edited the puzzle." },
  { name: "Copyright", doc: "The puzzle's copyright notice." },
  { name: "Date", doc: "When the puzzle was first published, as `YYYY-MM-DD` in plain text." },
  {
    name: "Rebus",
    doc: "Declares the grid's rebus keys, as rules separated by spaces: `1=HEART 2=EIGHT|8 3=()|H 12=(SC)(EG)|SE|CG`. A key's options are separated by `|`, `()` is a cell which is correct when left empty, and a rule with several keys links their cells.",
  },
  { name: "Byline", doc: "The credit exactly as published, when it says more than Author and Editor." },
  { name: "Meta", doc: "The prompt for a meta." },
  { name: "Meta-Answer", doc: "The answer to the meta, which runs to the end of the line." },
  { name: "Notes", doc: "A short note about the puzzle, on one line. A longer one goes in a `## Notes` section." },
  {
    name: "SplitCharacter",
    doc: "A Puzzmo extension: the character which splits an answer into words in a clue's end-of-line annotation, `A1. Clue ~ OKGO // OK|GO`. `|` when not set.",
  },
]

export const CLUE_METADATA_KEYS: SpecItem[] = [
  { name: "Hint", doc: "An easier clue for the same answer, which a solving app may show when the solver asks for help." },
  { name: "Refs", doc: "The other clues this one refers to, separated by spaces: `A1 ^Refs: A2 D4`." },
  {
    name: "Explanation",
    doc: "How the clue leads to its answer, which a solving app may show after the solve, or when the solver asks. Unlike a hint, it may give the answer away.",
  },
  { name: "Cite", doc: "Sources for the facts in the clue, as URLs separated by spaces." },
]

export interface DesignProperty extends SpecItem {
  /** Values to complete, `#RRGGBB` for a color */
  values: string[]
  /** For the whole grid, in a `Grid { ... }` definition, rather than for a cell */
  grid?: true
}

export const DESIGN_PROPERTIES: DesignProperty[] = [
  { name: "decoration", doc: "`circle` draws a circle in the cell.", values: ["circle", "none"] },
  { name: "decoration-color", doc: "The color of the cell's circle, `#RRGGBB` or `#RRGGBBAA`.", values: ["#RRGGBB", "none"] },
  {
    name: "background",
    doc: "`shaded` shades the cell in a color the reader picks, or `#RRGGBB` (`#RRGGBBAA` with alpha) gives its background color.",
    values: ["shaded", "#RRGGBB", "none"],
  },
  { name: "color", doc: "The color of the cell's letter, `#RRGGBB` or `#RRGGBBAA`.", values: ["#RRGGBB", "none"] },
  {
    name: "background-image",
    doc: "An image drawn under the cell's letter: `url('...')` (a data URI keeps the file self-contained) or `ref(key)` for one in the Media section.",
    values: ["url('')", "ref()"],
  },
  { name: "foreground-image", doc: "An image drawn over the cell's letter: `url('...')` or `ref(key)`.", values: ["url('')", "ref()"] },
  {
    name: "background-size",
    doc: "How many cells the `background-image` spans, to the right and downward: `2 2`. `1 1` when not set, a bigger image is only marked at its top-left cell.",
    values: ["1 1", "2 2"],
  },
  {
    name: "foreground-size",
    doc: "How many cells the `foreground-image` spans, to the right and downward: `2 2`. `1 1` when not set, a bigger image is only marked at its top-left cell.",
    values: ["1 1", "2 2"],
  },
  {
    name: "border-top",
    doc: "A line drawn on the top edge of the cell, `true` or its color. It's only drawn, a bar which ends entries goes in the `## Bars` section, and a color here colors a bar on the same edge.",
    values: ["true", "#RRGGBB"],
  },
  {
    name: "border-left",
    doc: "A line drawn on the left edge of the cell, `true` or its color. It's only drawn, a bar which ends entries goes in the `## Bars` section, and a color here colors a bar on the same edge.",
    values: ["true", "#RRGGBB"],
  },
  {
    name: "line-color",
    doc: "The color of the lines between cells, and of the outline unless `outline-color` is given. `none` leaves them out.",
    values: ["#RRGGBB", "none"],
    grid: true,
  },
  { name: "outline-color", doc: "The color of the line around the outside of the grid.", values: ["#RRGGBB"], grid: true },
  {
    name: "block-color",
    doc: "The fill of every block. A block's own `background` is drawn in its place.",
    values: ["#RRGGBB"],
    grid: true,
  },
]

/** The definition for the whole grid's properties, which marks no cells */
export const GRID_DEFINITION: SpecItem = {
  name: "Grid",
  doc: "The whole grid's properties: `line-color`, `outline-color` and `block-color`. It marks no cells, and a `## Design: dark` or `solved` section can change it like any other definition.",
}

export const findSpec = (items: SpecItem[], name: string) => items.find((item) => item.name.toLowerCase() === name.trim().toLowerCase())

/** The spec item for a section's heading, `## Design: dark` included */
export function sectionSpec(heading: string) {
  const title = heading.replace(/^#+\s*/, "").trim()
  return findSpec(SECTIONS, title) ?? (/^design\s*:/i.test(title) ? SECTIONS.find((s) => s.name === "Design: dark") : undefined)
}

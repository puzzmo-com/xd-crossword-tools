import type { ParseMode } from "./parser/xdToJSON"

export type CrosswordJSON = {
  /** Info to display about the Crossword, keys are lowercased because they are case-insensitive in xd  */
  meta: {
    title: string
    author: string
    editor: string
    date: string
    splitCharacter?: string
  } & Record<string, string>

  /**
   * Metadata values can contain xdown markup in xd v4, this is each value from `meta` (keyed the
   * same way) parsed into components for rendering. Use `xdownToPlainText` for a markup-free version.
   */
  metaDisplay: Record<string, XDownComponent[]>

  /** 2 dimensional array of tiles */
  tiles: Tile[][]
  /** Derived clue info with positioning for the xword */
  clues: {
    across: Clue[]
    down: Clue[]
    /**
     * Clues whose reference isn't an across or down one, which aren't placed in the grid: a uniclue (`1. ...`, a
     * number alone, one clue for both entries starting at that square) or anything else up to the first '.'
     * (`1-2. ...`). Only set when the puzzle has one
     */
    other?: OtherClue[]
  }
  /** Anything which lives in the notes section */
  notes: string

  /** A sparse array of pre-filled letters */
  start?: string[][]

  /** A Key : Value list of rebus tiles */
  rebuses: Record<string, string>
  /** Aesthetics */
  design?: {
    /**
     * CSS-like rules, keyed by their single character selector, e.g. `{ O: { decoration: "circle" } }`. `Grid` has the
     * properties of the whole grid: `{ Grid: { "line-color": "#F5E6A3" } }`
     */
    styles: Record<string, Record<string, string>>
    /** A sparse array of strings for where the design elements should exist */
    positions: string[][]
    /**
     * `## Design: dark`, `## Design: solved` and so on, in file order: style definitions which override the Design
     * section's for a reader in those modes. Modes are lowercased, in the order the heading has them. Use
     * `designStylesFor` to get the styles for a reader's state.
     */
    variants?: DesignVariant[]
  }

  /**
   * The `## Media` section: the URI of each image, sound and video, keyed by its lowercased name. Images and clips in
   * `display` already have their URI, use `designImageURI` for a design's `background-image: ref(key)`.
   */
  media?: Record<string, string>

  /** Info generated during parse which can be passed when
   *  figuring out what is under the cursor. There is an argument in xdToJSON
   * which will have this info included in the results. */
  editorInfo?: EditorInfo

  /** A summary of the parse  */
  report: {
    /** Did we parse successfully */
    success: boolean
    /** Errors are 'this syntax is wrong' */
    errors: Report[]
    /** Lint warnings which are general 'hey should you be doing this?' */
    warnings: Report[]
  }
  /**
   * If there are any sections which were not known, we slugify
   * the title and use it as the key, then add the text content as the value
   */
  unknownSections: Record<string, { title: string; content: string }>
}

/** A `## Design: dark solved` section */
export interface DesignVariant {
  /** The modes from the heading, lowercased: `["dark", "solved"]` */
  modes: string[]
  /** Only the properties it changes, `none` turns one off */
  styles: Record<string, Record<string, string>>
}

/**
 * What a report from `xdToJSON` is about, the same for every report of that kind so that a tool can act on it (an
 * editor's quick fix, or a setting to turn it off). `xdToJSON` sets one on every report.
 */
export type ReportCode =
  // The file and its sections
  | "empty-file"
  | "missing-sections"
  | "empty-grid"
  | "header-needs-title"
  | "indented-header"
  // Metadata
  | "metadata-missing-colon"
  | "duplicate-metadata-key"
  // Grid, Start and Bars
  | "split-emoji"
  | "undeclared-rebus-key"
  | "start-mismatch"
  | "bars-unknown-char"
  | "bars-shape"
  // Rebus
  | "rebus-rule"
  // Clues
  | "invalid-clue"
  | "orphan-clue-metadata"
  | "clue-not-in-grid"
  | "uniclue-not-in-grid"
  | "annotation-mismatch"
  // xdown
  | "xdown"
  // Design
  | "design-rule"
  | "design-no-styles"
  | "design-value"
  | "design-selector"
  | "design-property"
  | "design-grid-shape"
  | "design-ref-not-in-media"
  | "design-variant-without-design"
  | "design-variant-no-modes"
  | "design-variant-grid"
  // Media
  | "media-line"
  | "media-key"
  | "media-duplicate-key"
  | "media-not-last"
  // Pre-v4 syntax, all of which xd-crossword-migrator converts
  | "deprecated-syntax"

export type Report =
  | { type: "syntax"; position: Position; length: number; message: string; code?: ReportCode }
  /** Pre-v4 syntax, which is read by the v4 rules and so doesn't mean what it used to. `migrateXDToV4` from xd-crossword-migrator can update the file */
  | { type: "deprecation"; position: Position; length: number; message: string; code?: ReportCode }
  | {
      type: "clue_msg"
      position: Position
      length: number
      clueNum: number | unknown
      clueType: CursorDirection | unknown
      message: string
      code?: ReportCode
    }
  | {
      type: "clue_grid_mismatch"
      position: Position
      length: number
      clueNum: number
      message: string
      clueType: CursorDirection | unknown
      expectedAnswer: string
      actualAnswer: string
      code?: ReportCode
    }

/**
 * Part of a single line of the file: the line (from 0), and the columns where it starts and ends (`end` is
 * exclusive). Columns count UTF-16 code units, as JavaScript strings and editors do, so an emoji can take two.
 */
export interface SourceRange {
  line: number
  start: number
  end: number
}

export type EditorInfo = {
  /** Positioning for the blocks of xd content */
  sections: Array<{ startLine: number; endLine: number; type: ParseMode }>
  /** The original lines which were separated by '/n' so you can work directly
   * against the input instead of keeping a potentially outdated reference to the text */
  lines: string[]
  /** Each line of the Metadata section which has a `Key: value` */
  metadata: EditorMetadataLine[]
  /** Each clue line and clue metadata line in the Clues section which could be read, in file order */
  clues: EditorClueLine[]
  /**
   * Where each cell of the Grid, Start, Design grid and Bars sections is written: `grid[y][x]` is the cell `tiles[y][x]`.
   * A row's cells are its characters, as the parser reads them
   */
  cells: {
    grid: EditorCellRow[]
    start: EditorCellRow[]
    design: EditorCellRow[]
    bars: EditorCellRow[]
  }
  /** Each key in the Rebus field, with the rule which declares it */
  rebusKeys: Array<{ key: string; range: SourceRange; rule: SourceRange }>
  /** Each `key: URI` line in the Media section */
  media: Array<{ key: string; range: SourceRange; value: SourceRange }>
  /** The style rules of the Design section and its variants, in file order */
  designRules: EditorDesignRule[]
}

export interface EditorMetadataLine {
  /** Lowercased, as in `meta` */
  key: string
  range: SourceRange
  value: SourceRange
}

/** A row of cells, the line it's on and where each of its cells is */
export interface EditorCellRow {
  line: number
  /** Where each cell's character is on the line, in cell order */
  cells: SourceRange[]
}

/** A clue line, `A1. Big name in bricks? ~ LEGO // LE|GO` */
export interface EditorClueLineClue {
  type: "clue"
  line: number
  /** The reference as `xdToJSON` reads it: `A1` for an across clue, `1` for a uniclue, `1-2` as written for anything else */
  reference: string
  direction?: CursorDirection
  number?: number
  referenceRange: SourceRange
  body: SourceRange
  /**
   * Each answer after a ' ~ ', in the same order as the clue's `answers` before any are merged. An empty answer, a
   * ' ~' which ends the line, is an empty range at the end of the line
   */
  answers: SourceRange[]
  /** Each word of the end-of-line ' // ' annotation */
  annotation: SourceRange[]
}

/** A clue metadata line, `A1 ^Hint: Plastic bricks` */
export interface EditorClueLineMetadata {
  type: "metadata"
  line: number
  reference: string
  direction?: CursorDirection
  number?: number
  referenceRange: SourceRange
  /** Lowercased */
  key: string
  keyRange: SourceRange
  value: SourceRange
}

export type EditorClueLine = EditorClueLineClue | EditorClueLineMetadata

/** A style rule from a Design section, `O, P { decoration: circle; background: shaded }` */
export interface EditorDesignRule {
  /** The modes of the `## Design: dark` section it's in, or undefined for the Design section */
  modes?: string[]
  /** Each selector character, where it is */
  selectors: Array<{ char: string; range: SourceRange }>
  /** Each `property: value` in the rule body. A declaration which runs onto the next line ends at the end of its first line */
  declarations: Array<{ property: string; value: string; range: SourceRange; propertyRange: SourceRange; valueRange: SourceRange }>
}

export type Direction = "UP" | "DOWN" | "LEFT" | "RIGHT"

export type Tile = LetterTile | BlankTile | RebusTile | SchrodingerTile

/** The bars on a cell's edges, from the `## Bars` section: they end entries like a block does */
export type TileDesignFlags = "bar-top" | "bar-left"

export interface LetterTile {
  /** The letter in the solution, an empty string for an unfilled cell */
  letter: string
  type: "letter"
  /**
   * Set for '?' in the grid: a cell which takes a letter, but whose solution isn't known yet - an unsolved
   * puzzle, or a grid still being constructed. In answers, an unfilled cell is written as '?'.
   */
  unfilled?: true
  clues?: {
    across?: number
    down?: number
  }
  design?: TileDesignFlags[]
}

export interface SchrodingerTile {
  type: "schrodinger"
  /** Possible letter tiles */
  validLetters: string[]
  /** Possible rebus tiles */
  validRebuses: { letters: string; symbol: string }[]
  /**
   * Every valid value for this square (single letters and multi-letter rebus values
   * in one ordered list), the first is the solution which is shown when the square is revealed.
   * An empty string is a square which is correct when left empty (`()` in the Rebus field).
   *
   * For squares from the Rebus field (`1=EIGHT|8`) the order is the order of its options. When the
   * square is `linked` (`12345=CIGAR|PENIS`) the position is the option: linked squares are solved
   * when they all hold their value from the same position, so a square in a linked rule can repeat a value.
   */
  validOptions?: string[]
  /** The rebus key, when this Schrödinger tile comes from the Rebus field */
  symbol?: string
  /**
   * The keys of the rule this square comes from, when that rule links several keys (`12345=CIGAR|PENIS` is "12345").
   * Every square with the same `linked` takes its value from the same position in `validOptions`.
   */
  linked?: string
  clues?: {
    across?: number
    down?: number
  }
  design?: TileDesignFlags[]
}

export interface RebusTile {
  type: "rebus"
  /** What goes in the square, an empty string for a square which is correct when left empty (`1=()`) */
  word: string
  symbol: string
  clues?: {
    across?: number
    down?: number
  }
  design?: TileDesignFlags[]
}

export interface BlankTile {
  type: "blank"
  /** Set for '_' in the grid: a spacer or non-existent square (usually on the edges) which should not be drawn */
  spacer?: true
}

export interface Position {
  col: number
  index: number
}

/**
 * Inline xdown elements to handle when rendering clues and metadata values.
 * The `children` field contains parsed inner components and supports nested markup
 * (e.g. {*{/bold italic/}*}). The `text` field retains the raw content string.
 */
export type XDownComponent =
  | [type: "text", text: string]
  | [type: "linebreak"]
  /** With a `ref` (its key in the Media section) the url is the one from there, and an unset width or height is an empty string */
  | [type: "img", url: string, alt: string, block: boolean, width?: string, height?: string, ref?: string]
  /** A sound or a video, the children are what to show when it can't be played. With a `ref` the url is the one from the Media section */
  | [type: "clip", /** @deprecated  */ text: string, url: string, media: "audio" | "video", children: XDownComponent[], ref?: string]
  | [type: "italics", /** @deprecated  */ text: string, children: XDownComponent[]]
  | [type: "bold", /** @deprecated  */ text: string, children: XDownComponent[]]
  | [type: "strike", /** @deprecated  */ text: string, children: XDownComponent[]]
  | [type: "underscore", /** @deprecated  */ text: string, children: XDownComponent[]]
  | [type: "subscript", /** @deprecated  */ text: string, children: XDownComponent[]]
  | [type: "superscript", /** @deprecated  */ text: string, children: XDownComponent[]]
  | [type: "smallcaps", /** @deprecated  */ text: string, children: XDownComponent[]]
  | [type: "link", /** @deprecated  */ text: string, to: string, children: XDownComponent[]]
  | [type: "color", /** @deprecated  */ text: string, lightColor: string, darkColor: string, children: XDownComponent[]]
  /**
   * A span whose type xd doesn't define, like `{$five | currency: usd$}`, which is reserved for a later version. A
   * reader shows its children: the content up to the first '|'. `raw` is the span as written, for writing it back
   */
  | [type: "unknown", /** @deprecated  */ text: string, raw: string, children: XDownComponent[]]

/** @deprecated clue markup is called xdown in xd v4, use XDownComponent */
export type ClueComponentMarkup = XDownComponent

export interface Clue {
  /** The "clue" as a raw string, sans markup processing */
  body: string
  /** The body as a set of inline xdown components, you always want to use this for displaying clues to a user */
  display: XDownComponent[]
  /**
   * The body with all markup flattened into a single string, for consumers which cannot render markup.
   * Images become their alt text in square brackets (`[a sleepy cat]`, or `[image]` when no alt text was
   * given) and links are kept in markdown form (`[you should read](https://github.com)`).
   */
  plain: string
  /** The number, whether it is across or down is handled back at 'clues' */
  number: number
  /**
   * The first answer after the " ~ ", without any split characters. The same as `answers[0].answer`, and an empty
   * string when the clue has no answer
   */
  answer: string
  /**
   * Every valid answer for the clue, the first is `answer`. Most clues have one, a Schrödinger slot lists each of
   * its fills: `A1. Sugar ___ ~ CONE ~ CANE`. Rebuses are expanded. An empty answer, from a ' ~' which ends the line
   * (`A5. What's uttered by a mime ~`), is `""` and always last, and a clue line with no ' ~ ' has no answers.
   */
  answers: ClueAnswer[]
  /** Filled in metadata giving the location of the first char on the grid */
  position: Position
  /** Tiles that the clue is composed of */
  tiles: Tile[]
  /** Somewhat redundant, but also useful reference to whether this clue is was created when looking at acrosses or downs */
  direction: CursorDirection
  /** The splits for the first answer, the same as `answers[0].splits` - see ClueAnswer */
  splits?: number[]
  /** For splits that occur within rebus squares, maps tile index to array of internal split positions */
  rebusInternalSplits?: Record<number, number[]>
  /**
   * Clue metadata lines (e.g. "A23 ^Hint: A shot to the heart") add { "hint": "A shot to the heart" }
   * to the metadata. This works for any key, and keys are lowercased as they are case-insensitive
   *
   * Values can have xdown in them, so each key also gets a "hint:display" with the parsed components, and a
   * "hint:plain" with those flattened into a string. The exceptions are 'refs' and 'cite', which are only ever
   * clue references and URLs.
   *
   * The types only know about the hint's, revealer's and explanation's, and have any other key's "key:display" as a string: typing
   * them all would mean a `Record<string, string>` couldn't be used as a clue's metadata.
   */
  metadata?: Record<string, string> & {
    "hint:display"?: XDownComponent[]
    "revealer:display"?: XDownComponent[]
    "explanation:display"?: XDownComponent[]
    "hint:plain"?: string
    "revealer:plain"?: string
    "explanation:plain"?: string
  }
}

/**
 * A clue whose reference isn't an across or down one, so it isn't placed in the grid:
 *
 *     1. Reposition an icon, maybe ~ DRAGANDDROP
 *     1-2. A barber's implement ~ RAZOR
 */
export interface OtherClue {
  /** Everything before the first '.', as written: `1` for the uniclue above, `1-2` for the other */
  reference: string
  /** When the reference is a number alone, it's a uniclue: one clue for both entries starting at that square */
  number?: number
  /** A uniclue's square, where both of its entries start */
  position?: Position
  /** The "clue" as a raw string, sans markup processing */
  body: string
  /** The body as a set of inline xdown components */
  display: XDownComponent[]
  /** The body with all markup flattened into a single string, see `Clue["plain"]` */
  plain: string
  /** The first answer, or an empty string when the clue has none */
  answer: string
  /** Every answer for the clue, as with `Clue["answers"]`. Without tiles, a split is the index of the letter before it */
  answers: ClueAnswer[]
  /** Clue metadata lines, written with the same reference: `1-2 ^Hint: Sharp` */
  metadata?: Clue["metadata"]
}

export interface ClueAnswer {
  /** The answer without any split characters */
  answer: string
  /**
   * Where the answer splits into words, from the end-of-line annotation 'A1. Clue ~ ANSWER // ANS|WER' (or the
   * deprecated 'A1. Clue ~ ANS|WER'), using the 'SplitCharacter' metadata. Each index is the tile before a split.
   */
  splits?: number[]
  /** For splits that occur within rebus squares, maps tile index to array of internal split positions */
  rebusInternalSplits?: Record<number, number[]>
}

export interface Cursor {
  /** What tile is selected */
  position: Position
  /** The direction they are writing */
  direction: CursorDirection
}

export type CursorDirection = "down" | "across"
export type ClueState = "empty" | "partial" | "incorrect" | "correct"

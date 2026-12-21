# xd-crossword-tools

[xd](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md) is a text-based crossword format which is easy for humans to read and reason about.

This repo provides tools for taking different crossword file formats and converting them to xd. Then has a comprehensive xd to JSON function. Targets the [xd v4 spec](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md), and comes with a few editor-experience extensions for a REPL-like environment. The parser only reads v4: older syntax is read by the v4 rules with a deprecation warning, and `migrateXDToV4` from xd-crossword-migrator will [upgrade those files](./MIGRATING.md). Uses a [vendored](./packages/xd-crossword-tools/src/vendor/) copy of 'puzjs' which was ported to TypeScript.

Runs and tested in production in node, browsers, React Native and edge runtimes.

There are five packages here:

| Package                                                                      | Type                  | What it's for                                                                                                                            |
| ---------------------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| [`xd-crossword-tools-parser`](./packages/xd-crossword-tools-parser/)         | Library               | A parser for the xd format, if you only want to convert an xd file to JSON and have a few helper functions for working with the JSON.    |
| [`xd-crossword-tools`](./packages/xd-crossword-tools/)                       | Library and CLI       | A set of tools for working with the xd format: dev tooling, importing/exporting, diffing, linting etc. Includes the parser and migrator. |
| [`xd-crossword-migrator`](./packages/xd-crossword-migrator/)                 | Library               | [Upgrades pre-v4 xd files to v4](./MIGRATING.md), and [writes v4 puzzles as pre-v4 xd](./MIGRATING.md#writing-pre-v4-xd).                |
| [`xd-crossword-language-service`](./packages/xd-crossword-language-service/) | Library               | [Editor features for xd files](#language-service): diagnostics, hovers, completions, quick fixes etc, with a Monaco adapter.             |
| [`xd-crossword-language-server`](./packages/xd-crossword-language-server/)   | Language server (LSP) | Runs the language service as `xd-language-server`, for editors which support the Language Server Protocol.                               |

The [`website`](./website/) folder has the interactive playground, which isn't published to npm.

### Example

Let's take this free `.puz`: <https://dehodson.github.io/crossword-puzzles/crosswords/alpha-bits/>

Their .puz file turns into this xd:

```xd
## Metadata

title: Alpha-Bits
author: Drew Hodson
copyright: © 2021

## Grid

AHAB..CUD.SERIF
MADAM.ANY.ABODE
PLANE.DIE.NOTON
....TODO.EGO...
GASH.NINJA.KEEL
ARTICLE.ORU.DOE
YEARLY.MISPRINT
..NEI.MAN.SOT..
CALENDAR.RETIES
ICE.TAR.POTHOLE
OTEP.HQTRS.SNIT
...ALL.HEAL....
SPIRO.NET.ATLAS
TARTS.ETA.DOONE
UWAVE.WAX..YUTZ

## Clues

A1. Captain of the Pequod ~ AHAB
A5. Food for second chance chewing ~ CUD
A8. Font feature ~ SERIF
A13. Palindromic address to a female ~ MADAM
A15. ___ Way You Want It ~ ANY
A16. Place often described as humble ~ ABODE
A17. Flat two dimensional surface in geometry ~ PLANE
A18. Grim homophone of 7D ~ DIE
[...]

D1. Pc. of concert gear ~ AMP
D2. AI antagonist of 2001 ~ HAL
D3. Programming pioneer Lovelace ~ ADA
D4. Prohibit ~ BAN
D5. Type of person to routinely carry a club ~ CADDIE
D6. State of the ___ Address ~ UNION
D7. Colorful homophone of 18A ~ DYE
D8. Snitched ~ SANG
[...]

## Design

O { decoration: circle }

O..O..O.O..O..O
...............
...............
...............
O..O..O.O..O..O
...............
...............
......O.O......
[...]
```

Which the parser can then turn into [this JSON](./packages/xd-crossword-tools/tests/output/alpha-bits.json).

## CLI

You can convert crossword files to `.xd` format directly from the command line without installing outside of Node.js:

```sh
# Convert a .puz file
npx xd-crossword-tools puzzle.puz -o ./output

# Convert multiple files at once
npx xd-crossword-tools *.puz *.jpz -o ./xd-files

# Convert a PuzzleMe URL
npx xd-crossword-tools "https://puzzleme.amuselabs.com/pmm/crossword?id=abc123&set=..." -o ./output

# Mix files and URLs
npx xd-crossword-tools puzzle.puz "https://puzzleme.amuselabs.com/pmm/crossword?id=abc123&set=..." -o ./output
```

Supported input formats: `.puz`, `.jpz`, `.ipuz`, `.xml` (UClick or Crossword Compiler), `.json` (Amuse Labs or ipuz), `.txt` (Across text), and URLs which contain PuzzleMe crosswords.

## Import / Export

### .xd to .JSON

This is effectively the only function which matters in `xd-crossword-tools-parser`.

```ts
import { xdToJSON } from "xd-crossword-tools-parser"

const xd = "[...]"
const crossword = xdToJSON(xd)
```

The JSON format is a bit more verbose than you might expect ([here's an example](./packages/xd-crossword-tools/tests/output/alpha-bits.json)), but the goal is to have as much information pre-computed at parse time in order to save lookups later at runtime. You should use `crossword.report` to determine the parsing's success. You can see the type definitions here: [`./packages/xd-crossword-tools-parser/src/types.ts`](./packages/xd-crossword-tools-parser/src/types.ts).

### Any file to .xd (recommended)

If you have a file and don't want to write the "is this a `.jpz` / `.puz` / Crossword Compiler XML / …" detection yourself, hand it to `fileToXD`. It picks the right converter based on the filename and — where the extension is ambiguous or missing — the file's contents, and works with whatever shape is convenient (`string`, `ArrayBuffer`, `Uint8Array`, or a `Blob`/`File`).

```ts
import { fileToXD } from "xd-crossword-tools"

// e.g. a File from a drag-and-drop, or a Blob from fetch
const { xd, format } = await fileToXD(file.name, file)
console.log(`Imported a ${format} file`, xd)
```

It handles `.xd` (migrated to v4 with `migrateXDToV4`, so a pre-v4 file reads correctly), `.jpz`, `.puz`, `.ipuz`, Amuse `.json`, UClick / Crossword Compiler `.xml`, Across Lite `.puz.txt`, and PuzzleMe `.html`. It throws if the format can't be detected or the underlying converter fails (for example a `.json` that isn't an Amuse export). The individual converters below are still exported if you already know the format.

> **Note on PuzzleMe HTML:** `fileToXD` expects the raw HTML of a PuzzleMe / AmuseLabs puzzle page (it reads the embedded `rawc` field). PuzzleMe puzzles are usually behind a URL rather than a file on disk, so in practice you fetch the page first and hand the HTML to `fileToXD` — or use `decodePuzzleMeHTML` directly. The playground imports these via URL for that reason, and its file-drop UI intentionally doesn't list `.html`.

### .puz to .xd

Builds on [puzjs](https://www.npmjs.com/package/puzjs) (ISC license). The puz format is generally what tools and websites will give you as an output format.

```ts
import { puzToXD } from "xd-crossword-tools"

const puzResponse = await fetch(url)
const puzBuffer = await res.arrayBuffer()
const xd = puzToXD(puzBuffer)
```

This API should cover most features in puz and xd.

### UClick .xml to .xd

```ts
import { uclickXMLToXD } from "xd-crossword-tools"

const xmlResponse = await fetch(url)
const xmlString = await res.body()
const xd = uclickXMLToXD(xmlString)
```

### .jpz to .xd

```ts
import { jpzToXD } from "xd-crossword-tools"

const jpz = "[...]"
const xd = jpzToXD(jpz)
```

The jpz format import supports barred crosswords.

### .ipuz to .xd

Supports the [ipuz](https://libipuz.org/spec/ipuz-spec.html) crossword kind, including blocks, null cells, custom `block`/`empty` characters, rebus cells, Schrödinger cells (solutions with multiple candidate values, converted to multi-valued rebus keys), circled/shaded cells, barred grids and pre-filled cells (converted to an xd Start section). Accepts the raw file text (including the optional `ipuz(...)` JSONP wrapper) or an already-parsed JSON object.

```ts
import { ipuzToXD } from "xd-crossword-tools"

const ipuzText = "..."
const xd = ipuzToXD(ipuzText)
```

### Crossword Compiler .xml to .xd

Crossword Compiler exports XML conforming to the [`rectangular-puzzle`](https://crossword.info/xml/rectangular-puzzle.xsd) schema.

```ts
import { crossCompilerXMLToXD } from "xd-crossword-tools"

const xmlResponse = await fetch(url)
const xmlString = await xmlResponse.text()
const xd = crossCompilerXMLToXD(xmlString)
```

### Across Text (.puz.txt) to .xd

This library supports both v1 and v2 formats, including rebus cells and circled cells (MARK flag).

[Format Document](https://www.litsoft.com/across/docs/AcrossTextFormat.pdf)

```ts
import { acrossTextToXD } from "xd-crossword-tools"

const acrossText = "..."
const xd = acrossTextToXD(acrossText)
```

### .xd to .puz

`xdToPuz` writes a .puz file as a `Uint8Array`, which you can write to a file in node or offer as a download on the web. Clues and metadata use their plain text (markup removed), and the original .xd is embedded so `puzToXD` can re-import it losslessly. A .puz has one credit string, which is the `Byline` if the puzzle has one, otherwise `Author / ed. Editor`. A .puz can only circle squares, so a puzzle without circled squares has its shaded or colored ones circled. Use `JSONToPuz(json, { xd })` if you already have a `CrosswordJSON`.

```ts
import { xdToPuz } from "xd-crossword-tools"

const xd = "[...]"
const puz = xdToPuz(xd)
```

### Editor Support

You can opt-in to more information from the parser, and lint warnings, by passing `true` as the third argument to `xdToJSON`.

Triggering this will:

- Turn on the linter for your code editor, which will give you warnings about your crossword based on pretty universally useful rules.
- Add section metadata in the return value's `editorInfo` property
- Add line numbers to the metadata section of the puzzle
- Add line numbers to clues/hints/other in the metadata section of each clue

This library includes `editorInfoAtCursor` which can get some information about what's under the cursor at `{ line, index }`.

```ts
import { xdToJSON, editorInfoAtCursor } from "xd-crossword-tools"

const xd = "[...]"
const editorSupport = true
const crossword = xdToJSON(xd, true, editorSupport)

const info = editorInfoAtCursor(crossword)
const cursorInfo = info(0, 0)
```

Which returns a union of different results, you can check the types + tests to see what's available, but it's something like this:

```tss
export type PositionInfo =
  | { type: "noop" }
  | { type: "grid"; position: Position }
  | { type: "clue"; direction: CursorDirection; number: number }
  | ...etc
```

### Language service

`xd-crossword-language-service` has what an editor needs for xd v4 files:

- Diagnostics: the parser's errors and warnings, plus lint rules such as answers which don't match the grid, entries without a clue, and unused rebus keys and design styles
- Hovers, completions and highlights
- Go to definition, find references and rename
- Quick fixes, symbols, folding, inlay hints and code lenses

Positions are the Language Server Protocol's: lines and characters count from 0.

```ts
import { createLanguageService } from "xd-crossword-language-service"

const service = createLanguageService({ severities: { "unchecked-square": "off" } })
const diagnostics = service.getDiagnostics(xd)
const hover = service.getHover(xd, { line: 8, character: 0 })
```

For Monaco, `registerXDLanguage` sets up the `xd` language: its syntax highlighting, markers on every xd model, and a provider for each feature. The playground uses it.

```ts
import * as monaco from "monaco-editor"
import { registerXDLanguage } from "xd-crossword-language-service/monaco"

const { service, dispose } = registerXDLanguage(monaco)
monaco.editor.create(element, { value: xd, language: "xd" })
```

Other editors can run `xd-language-server --stdio` from `xd-crossword-language-server`. Settings go in the client's `initializationOptions`, or the `xd` section of its settings: `{ "severities": { "duplicate-answer": "error" } }`. `startXDLanguageServer(connection)` runs the server on any `vscode-languageserver` connection, such as one in a web worker.

### xd Diffing

This library includes a diffing function which can take two xd strings and return a list of changes. This is useful for version control, and for building a diffing UI.

```ts
import { diffXD } from "xd-crossword-tools"

const diff = diffXD(xd1, xd2)
```

### Migrating to xd v4

The parser only reads v4, so run older files through `migrateXDToV4` first, or the CLI:

```sh
xd-crossword-tools migrate puzzles/*.xd
```

[MIGRATING.md](./MIGRATING.md) covers how to use it and everything it changes. It also has how to [write v4 puzzles as pre-v4 xd](./MIGRATING.md#writing-pre-v4-xd), for apps which haven't moved to v4 yet.

### Puzzmo extensions

We've added a lot to xd over the years, because the format was built for archiving finished crosswords and we used it for making new ones. Most of that is now a part of [the xd v4 spec](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md): Schrödinger squares, designs, bars, media, links and images in clues. [JSON.md](./JSON.md) covers what all of those look like once they've been parsed.

These are the ones which are still just ours. You can have them in a v4 file, other xd tools will skip what they don't know and still read the puzzle.

#### Split characters

Says where one word ends and the next begins in an answer. Declare a `splitCharacter` in the metadata, then write the answers again with the splits in them after a `//` at the end of the clue:

```
## Metadata

splitCharacter: |

## Clues
…
D25. Father of Spider-Man ~ STANLEE // STAN|LEE
D26. Band ~ OKGO ~ OKAY // OK|GO OK|AY
```

v4 only reads the first word of an answer, so everyone else sees `STANLEE` and ignores the rest. They can be in any order, and you can leave out the answers which don't have a split. If you don't declare a `SplitCharacter` then it's `|`. Something after the `//` which doesn't spell one of the answers is an error.

In the JSON each entry in `clue.answers` gets its `splits`, the index of the tile before each one, and the first answer's are also on `clue.splits`:

```json
{ "answer": "STANLEE", "splits": [3] }
```

It gets trickier when a word ends inside a square which holds more than one letter:

```
## Metadata

SplitCharacter: |
Rebus: 1=KA|KE

## Grid

O1Y

## Clues

A1. Fine, or its folksier cousin ~ OKAY ~ OKEY // OK|AY OK|EY
```

There's no edge between tiles to put that split on, so it goes in `rebusInternalSplits` instead. That's keyed by the square's index in the answer, with the positions inside of that square. So both of these are `{ "1": [0] }`, after the first letter of the second tile.

#### Colours in clues

A colour for some text, with one for light themes and one for dark themes:

<!-- prettier-ignore -->
```
A18. The {#red | light: #c00000; dark: #ff6666#} planet ~ MARS
```

In `clue.display` that's `["color", "red", "#c00000", "#ff6666", [["text", "red"]]]`. A reader which doesn't know about these shows the text without the colour. They were a part of the v4 discussions, but [are parked](https://github.com/century-arcade/xdformat/issues/24) for now. This is only for text, the colour of a cell goes in the [Design section](./JSON.md#design).

## API Reference

### xd-crossword-tools Functions

The main `xd-crossword-tools` package provides comprehensive functionality for format conversion, validation, and development tools:

| Function                       | Description                                     | Parameters                                                                 | Return Type                                            | Notes                                                                        |
| ------------------------------ | ----------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------- |
| `fileToXD`                     | Detects the format of a file and converts to XD | `filename: string`, `content: string \| ArrayBuffer \| Uint8Array \| Blob` | `Promise<{ xd: string; format: CrosswordFileFormat }>` | One entry point for every importer below; detects by extension then contents |
| `puzToXD`                      | Converts .puz file buffer to XD format          | `buffer: ArrayBuffer`                                                      | `string`                                               | Handles rebus symbols, circles, shades, and metadata                         |
| `uclickXMLToXD`                | Converts UClick XML format to XD                | `str: string`                                                              | `string`                                               | Parses XML crossword data and converts to XD format                          |
| `jpzToXD`                      | Converts JPZ (XML) format to XD                 | `xmlString: string`                                                        | `string`                                               | Handles JPZ crossword puzzle format conversion                               |
| `ipuzToXD`                     | Converts ipuz format to XD                      | `source: string \| object`                                                 | `string`                                               | Handles rebuses, circles, bars and pre-filled cells                          |
| `amuseToXD`                    | Converts Amuse JSON format to XD                | `amuseJSON: AmuseTopLevel`                                                 | `string`                                               | Converts Amuse Labs crossword format to XD                                   |
| `acrossTextToXD`               | Converts Across Text format to XD               | `textContent: string`                                                      | `string`                                               | Supports v1 and v2 formats, handles rebus and circles                        |
| `JSONToXD`                     | Converts CrosswordJSON back to XD format string | `json: CrosswordJSON`                                                      | `string`                                               | Main function for converting parsed data back to XD                          |
| `xdToPuz`                     | Converts an XD string to a .puz file            | `xd: string`                                                               | `Uint8Array`                                           | Embeds the .xd so `puzToXD` can re-import it losslessly                      |
| `JSONToPuz`                    | Converts CrosswordJSON to a .puz file           | `json: CrosswordJSON`, `options?: { xd?: string }`                         | `Uint8Array`                                           | Clues use their plain text, pre-filled `## Start` squares are kept           |
| `puzEncode`                    | Encodes puzzle data to .puz binary format       | `puzzle: Puzzle`                                                           | `Uint8Array`                                           | Low-level binary .puz file encoding                                          |
| `puzDecode`                    | Decodes .puz binary format to JSON              | `bytes: ArrayBuffer`                                                       | `Puz2JSONResult`                                       | Low-level binary .puz file decoding                                          |
| `editorInfoAtCursor`           | Gets crossword information at cursor position   | `data: CrosswordJSON`                                                      | `(line: number, index: number) => PositionInfo`        | For editor integrations - requires editorInfo                                |
| `xdDiff`                       | Creates semantic diff between two XD files      | `beforeXD: string`, `afterXD: string`                                      | `DiffResults`                                          | Line-by-line differences with metadata awareness                             |
| `runLinterForClue`             | Runs linting checks on individual clues         | `clue: Clue`, `ordinal: "across" \| "down"`                                | `Report[]`                                             | Checks for common crossword construction issues                              |
| `validateClueAnswersMatchGrid` | Validates clue answers match grid tiles         | `json: CrosswordJSON`                                                      | `Report[]`                                             | Checks consistency between answers and grid                                  |
| `resolveFullClueAnswer`        | Resolves clue answer with rebus and splits      | `clue: Clue`, `splitChar: string`                                          | `string`                                               | Handles rebus substitution and split characters                              |

### xd-crossword-tools-parser Utility Functions

The `xd-crossword-tools-parser` package exports several utility functions for working with crossword data:

| Function                                    | Description                                                          | Parameters                                                                                | Return Type                                            |
| ------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `getTile`                                   | Gets a specific tile from the crossword grid at the given position   | `tiles: Tile[][]`, `position: Position`                                                   | `Tile \| undefined`                                    |
| `clueInfosForPosition`                      | Finds which clues (across/down) exist at a given grid position       | `tiles: Tile[][]`, `clues: Clues`, `position: Position`                                   | `{down?: ClueInfo, across?: ClueInfo}`                 |
| `tilePositionsForClue`                      | Gets all tile positions that belong to a specific clue               | `clue: Clue`, `direction: CursorDirection`                                                | `Position[]`                                           |
| `getWordTilesForCursor`                     | Gets all tile positions that are part of the word at cursor position | `tiles: Tile[][]`, `cursor: Cursor`                                                       | `Position[]`                                           |
| `getSortedTilesForCursor`                   | Gets word tiles for cursor, sorted with boundary info                | `tiles: Tile[][]`, `cursor: Cursor`                                                       | `{first: Position, last: Position, tiles: Position[]}` |
| `getCluePositionsForBoard`                  | Analyzes grid to determine all positions where clues start           | `tiles: Tile[][]`                                                                         | `PositionWithTiles[]`                                  |
| `parseXDown`                                | Parses xdown markup into structured components                       | `input: string`, `options?: XDownParseOptions`                                            | `XDownComponent[]`                                     |
| `serializeXDown`                            | Writes xdown components back out as an xd v4 string                  | `components: XDownComponent[]`                                                            | `string`                                               |
| `xdownToPlainText`                          | Flattens xdown components to a string without markup                 | `components: XDownComponent[]`                                                            | `string`                                               |
| `migrateXDToV4`                             | Rewrites an older xd file in xd v4 syntax                            | `xd: string`                                                                              | `string`                                               |
| `JSONToV3XD`                                | Writes a v4 puzzle as pre-v4 xd, with what that couldn't keep        | `json: CrosswordJSON`                                                                     | `{ xd: string, lost: V3Loss[] }`                       |
| `parseDesignRules`                          | Parses the style rules from a `## Design` section                    | `text: string`                                                                            | `{ styles, errors }`                                   |
| `designImageURI`                            | The URI of a design's `background-image`, from a `url()` or `ref()`  | `value: string`, `media?: Record<string, string>`                                         | `string \| undefined`                                  |
| `isBarredGrid`                              | Whether a crossword uses bars rather than blocks                     | `json: CrosswordJSON`                                                                     | `boolean`                                              |
| `EditorError`                               | Custom error class for XD parsing errors with line numbers           | `message: string`, `line: number`                                                         | `EditorError`                                          |
| `hasImplicitSections`                       | Checks if an xd file uses implicit (header-less) sections            | `xd: string`                                                                              | `boolean`                                              |
| `addHeadersToImplicitSections`              | Adds `## Headings` to an xd file which uses implicit sections        | `xd: string`                                                                              | `string`                                               |
| `letterToTile`                              | Converts a single letter string to a Tile object                     | `letter: string`                                                                          | `Tile`                                                 |
| `stringGridToTiles`                         | Converts a 2D string array to a 2D Tile array                        | `rebuses: Rebuses`, `strArr: string[][]`, `schrodingerRebuses?: Record<string, string[]>` | `Tile[][]`                                             |
| `replaceWordWithSymbol`                     | Replaces a word in tiles with a rebus symbol                         | `word: string`, `tiles: Tile[]`, `splitChar: string`                                      | `void`                                                 |

## Publishing and deployment

### NPM Package Publishing

NPM package publishing happens automatically via GitHub Actions when changes are pushed to the `main` branch. The workflow compares local package versions with published versions on npm and only publishes if versions have been bumped.

#### To Prepare a New Release

1. **Update the changelog** (if applicable) to document changes in this release

2. **Bump package versions** using Yarn workspaces:

   ```sh
   # Bump all workspace packages by the same amount
   yarn workspaces foreach -A version [major|minor|patch]

   # Examples:
   yarn workspaces foreach -A version patch  # 1.0.0 -> 1.0.1
   yarn workspaces foreach -A version minor  # 1.0.0 -> 1.1.0
   yarn workspaces foreach -A version major  # 1.0.0 -> 2.0.0
   ```

3. **Commit and push** the version changes:

   ```sh
   git add .
   git commit -m "v1.2.3"  # Use the new version number
   git push
   ```

4. **Automated CI process** runs on push to `main`:
   - Builds both packages (`xd-crossword-tools-parser` and `xd-crossword-tools`)
   - Runs type checking and tests
   - Compares local versions with npm registry versions
   - Publishes any packages with version mismatches
   - Creates a git tag for the release (e.g., `v1.2.3`)

**Note:** The workflow automatically handles the dependency between packages - it converts `workspace:*` references to actual version numbers before publishing.

### Website Deployment

The interactive playground website deploys automatically to GitHub Pages on every push to `main`.

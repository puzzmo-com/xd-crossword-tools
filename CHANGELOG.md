This isn't a comprehensive doc because to our knowledge there are no OSS consumers of this lib, but for posterities sake here are the breaking changes:

### 15.0.0

Big changes! We're settling in on a v4 of the xd spec which hopefully won't mean upcoming breaking changes as it merges a bunch of puzzmo extensions, the specifics for crossword editors and accounts for large-scale archivals. So, I'm cleaning up the house here and trying to get it fully operating under the v4 spec. - ./orta

The library now targets the [xd v4 spec](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md), and the parser only reads v4. Pre-v4 syntax is read by the v4 rules, so it won't mean what it used to, and adds a warning with the new `type: "deprecation"` to `report.warnings`. `migrateXDToV4` from the new `xd-crossword-migrator` package upgrades a file.

- [BREAKING] The parser no longer reads pre-v4 syntax the old way, each of these now gets a deprecation warning:
  - `*` squares are a letter, and `^alt` answers are plain clue metadata (v4 uses a rebus key with options: `1=O|A`)
  - split characters inside an answer (`~ OK|GO`) are part of the answer (v4 uses an annotation: `~ OKGO // OK|GO`)
  - positional xdown links, images and colours (`{@text|url@}`) have no href, src or colours, and `parseXDown` loses its `legacy` option
  - a design's `<style>` wrapper isn't removed, `Special:` with lowercase grid letters makes no design, and `## Meta` is an unknown section
  - in the `Rebus` field only the first rule for a repeated key counts, rules joined with `,` can't be read, a value v4 can't read is an error rather than a literal, and a key which the grid reads as something else (`?`, an uppercase letter, `#`, `.` or `_`) keeps that meaning
- [BREAKING] Barred grids have a `## Bars` section (`.`, `|` left, `-` top, `+` both). `form: barred` and the design's `bar-left`/`bar-top` no longer make a grid barred (v4's `border-top`/`border-left` are only drawn). Cells are numbered with the bars in place rather than by matching answers, so barred grids can hold rebuses. Bars are on each tile's `design` as before, `JSONToXD` writes them as a Bars section, and the jpz, ipuz, Amuse and CrossCompiler importers write one instead of `form: barred`. `isBarredGrid` takes `{ tiles }`, `getCluePositionsForBoard` only takes the tiles, and `designHasBars` is removed.
- [BREAKING] Removes the `## Metapuzzle` section and `json.metapuzzle`, as v4 has `Meta` and `Meta-Answer` metadata fields for the same thing. A `## Metapuzzle` in an older file is now a section the parser doesn't know, so it's in `json.unknownSections` and `JSONToXD` writes it back as it was. `migrateXDToV4` leaves it as it is.
- [BREAKING] More than one clue line for a slot is more than one clue, as in v4 (`D1. Took a chair ~ SAT` and `D1. Had dinner ~ EAT`), rather than the second being its hint. A `D1 ^key:` line belongs to the closest D1 clue above it.

- Adds `migrateXDToV4(xd)` which rewrites an older xd file in v4 syntax. It is in a new package, `xd-crossword-migrator`, which reads the old syntax itself and doesn't depend on the parser (so the parser can drop pre-v4 reading later). `xd-crossword-tools` re-exports it, `xd-crossword-tools-parser` no longer exports it. Metadata keys come out in lowercase (`title:`, `^hint:`), `{ keyCase: "titlecase" }` writes `Title:`, `^Hint:`. There is also a `xd-crossword-tools migrate <files...> [-o dir] [--check] [--titlecase]` CLI command which runs it over files (in place without `-o`, `--check` lists files which need migrating and exits with 1 if any do). `fileToXD` migrates `.xd` files, and `puzToXD` an xd which an older version embedded in a .puz. It works on the text so layout is kept. Where text means different things in the two versions it takes the pre-v4 meaning, so a v4 file loses `<!--` lines and a second clue with the same answer becomes a hint. See the README for what it converts.
- Adds `JSONToV3XD(json)` to `xd-crossword-migrator` (re-exported by `xd-crossword-tools`), which writes a puzzle parsed from v4 as the pre-v4 Puzzmo xd that `xd-crossword-tools-parser` 14.x reads, returning `{ xd, lost }` where `lost` lists what 14.x won't read the same (unfilled cells, spacers, linked rebus rules, a slot's extra clues, line breaks, and so on). It's a separate module, so it's tree-shaken out of bundles which only use `migrateXDToV4`. The parser is an optional peer dependency of the migrator, for the `CrosswordJSON` type.
- `migrateXDToV4` takes `{ linkSchrodingerSquares: true }` (`--link-schrodinger` in the CLI), which writes the pre-v4 `*` squares of a word as one linked rule, `❶❷❸❹=GOLD|BLUE`, rather than a key each, `❶=G|B ❷=O|L ❸=L|U ❹=D|E`. The options of separate keys are independent in v4, and only a player which matches up their positions (as Puzzmo's does) keeps to GOLD and BLUE.
- `migrateXDToV4` with `keyCase: "titlecase"` writes `Meta-Answer` as the spec's community conventions do.
- The rebus keys which `migrateXDToV4` and `JSONToV3XD` add are circled numbers (`❶`, `❷`…, the symbols Puzzmo's crossword uses) rather than digits and punctuation (`1`, `2`…, `@`).
- `migrateXDToV4` turns an empty pre-v4 rebus value (`1=`, which 14.x read as an empty rebus) into `1=()`, rather than leaving the whole `Rebus` field unmigrated.
- `migrateXDToV4` reads a pre-v4 clue body which starts or ends with `~` as 14.x did, and escapes that `~` so v4 doesn't read it as the answer separator: `D6. ~ ~ TILDE` becomes `D6. {\~\} ~ TILDE`, and `D23. Key above ~ ~ ESC` becomes `D23. Key above {\~\} ~ ESC`. Before, these migrated to v4 whose answer was `~`.
- Clue markup is now called xdown, matching the spec. `xdMarkupProcessor` → `parseXDown`, `xdMarkupToPlainText` → `xdownToPlainText`, `xdMarkupSerializer` → `serializeXDown`, `ClueComponentMarkup` → `XDownComponent`. The old names remain as deprecated aliases.
- xdown links, images and colours use attributes: `{@text | href: url@}`, `{!alt | src: url; width: 10; height: 10; display: block!}`, `{#text | light: #f00; dark: #c00#}`. The AST shapes are unchanged. `migrateXDToV4` converts the old positional forms - for images both the way the docs had them (`{!url|alt|width|height!}`, `{!!url|alt!}`) and with square brackets around the parts (`{![url|alt]!}`). `serializeXDown` writes the v4 forms.
- xdown gains `{\literal\}` spans and `{\\}` line breaks (a new `["linebreak"]` component), and every ASCII punctuation character is reserved as a span type. A span whose type xd doesn't define (like `{$five | currency: usd$}`, or a `{#color#}` without colors) is shown as its content up to the first `|`, from [xdformat#42](https://github.com/century-arcade/xdformat/pull/42): it's a new `["unknown", text, raw, children]` component, renderers should show its children, and `serializeXDown` writes `raw`. Before, it was text, braces and all. `migrateXDToV4` escapes one without v4 attributes, as it was text before v4, and `JSONToV3XD` writes it as its content.
- Adds the `## Media` section, `ref` and `{%clip%}` spans from [xdformat#43](https://github.com/century-arcade/xdformat/pull/43). The section holds images, sounds and videos by key, and is in `json.media`. `{!A whale | ref: whale!}`, `{%Listen | ref: tune; type: audio%}` and a design's `background-image: ref(petal)` (or `foreground-image`) use an item from it, and a `ref` in the notes is checked too. xdown gains a `["clip", text, url, "audio" | "video", children, ref?]` component, and `["img", ...]` a `ref` at the end. `parseXDown` takes `media` and `onError` options, `designImageURI` gets a design image's URI, and `JSONToXD` writes the section last. `migrateXDToV4` leaves all of this as it is, and `JSONToV3XD` writes the URIs into images and a clip as its text.
- Clue metadata values are xdown too: every key gets a `key:display` and `key:plain`, where before only `hint` and `revealer` did. `refs` and `cite` don't, as the spec has them as clue references and URLs. A media `ref` which doesn't exist is an error in any of them. The types only know about the hint's, revealer's and explanation's. `migrateXDToV4` and `JSONToV3XD` convert the markup in the same keys.
- The importers write a clue's explanation as both `^revealer`, which Puzzmo's crossword shows, and `^explanation`, which the spec's community conventions have from [xdformat#63](https://github.com/century-arcade/xdformat/pull/63) (the language service completes and describes it). That's an Amuse clue's `refText`, which was only a `^revealer` before, and an ipuz clue's `explanation`, which wasn't imported.
- Fixes `xdDiff` reading a hint which is a number, like `1984`, as a line number.
- Metadata values are xdown: `CrosswordJSON` gains `metaDisplay`, the parsed form of each `meta` value.
- Clue lines follow v4: the body runs to the _first_ ` ~ ` and each following ` ~ ` segment is another answer (`A1. Sugar ___ ~ CONE ~ CANE`), and every answer is in the new `clue.answers` (`[{ answer, splits?, rebusInternalSplits? }]`, which also includes `^alt:` answers). Only the first word of an answer counts. Before, the body ran to the last ` ~ `.
- Clue lines follow [xdformat#57](https://github.com/century-arcade/xdformat/pull/57): the reference is everything before the first `.`, and one which isn't across or down is in the new `clues.other` (`OtherClue[]`, only set when there is one) rather than an error. A number alone is a uniclue, with its `number` and its square's `position`, and anything else (`1-2. ...`) is kept with its `reference`. A ` ~` which ends a line is an empty answer, `{ answer: "" }` listed last, and a clue line with no ` ~ ` has no answers (`answers: []` and `answer: ""`), rather than an error. `JSONToXD` writes all of these, and `JSONToV3XD` lists them in `lost` (a clue without an answer gets what its squares spell). A clue line which is missing the `.` after its reference has a clearer error.
- Split characters move out of the answers into an end-of-line `//` annotation: `D26. Band ~ OKGO ~ OKAY // OK|GO OK|AY`. Each annotation word is one of the answers written with splits, so each answer in `clue.answers` gets its own `splits`. The answers themselves stay plain words as v4 expects, `|` is used when no `SplitCharacter` is declared, and an annotation word which doesn't spell an answer is an error. Splits inside the answer (`~ STAN|LEE`) get a deprecation warning, and `JSONToXD`/the importers write the new form. In editor mode, clue metadata keeps `answer:unprocessed` as the first answer with its split characters (as in 14.x) and adds `answers:unprocessed` with everything after the ` ~ ` as written.
- Fixes splits which fall inside a Schrödinger square: a square holding a multi-letter value used to count as a single character when working out where a split goes, so a split after one was placed too early and a split inside one was lost on the way back out to xd. They now behave like rebuses, in `clue.rebusInternalSplits` keyed by the square's tile index, and each Schrödinger fill gets its own positions (`~ OKAY ~ OKEY // OK|AY OK|EY`).
- `## Design` sections drop the `<style>` wrapper, and allow comma selectors (`A, B { ... }`), quoted values, `background-image: url('...')` and `background-size: N M`. `parseDesignRules`/`serializeDesignRules` are exported, and `design.positions` now has a (possibly empty) row for every grid row. `serializeDesignRules` (and so `JSONToXD`) writes a canonical, compact form: properties shared by the same characters are grouped into one rule, e.g. `A, B, C { decoration: circle }` then `A, C { border-top: true }`. The style characters are never renamed.
- [BREAKING] Design properties follow [xdformat#35](https://github.com/century-arcade/xdformat/pull/35): a circle is `decoration: circle` (so a cell can be circled and colored), a color is `background: #RRGGBB`, `color: #RRGGBB` colors the letter, and `foreground-image` draws over it. `## Design: dark`, `## Design: solved` and `## Design: dark solved` sections override the design's styles and are in `design.variants` (`[{ modes, styles }]`). `designStylesFor(design, { dark, solved })` gives the styles for a reader, and `none` turns a property off. Before, a `## Design: dark` heading was read as more of the Design section, and its rules went into the design grid. Pre-v4 Puzzmo `background: circle` and `background-light`/`background-dark` get a deprecation warning: `migrateXDToV4` converts them (a different dark color goes into a `## Design: dark` section, and a light color without a dark one gets `background: none` there) along with `background: shade`, and `JSONToV3XD` writes them back. The puz, ipuz, Amuse, CrossCompiler and Across text importers write `decoration: circle`, the ipuz importer writes an ipuz color as `background: #RRGGBB` (and highlighted cells as `shaded` rather than `shade`), Amuse colors are `background`, and `JSONToPuz` reads circles from `decoration`. Strict mode warns about a `decoration`, `background` or `color` value xd doesn't read, like `background: red` or a three-digit `#F69`.
- Quoted values in a design rule or an xdown attribute can use `\'`, `\"` and `\\`, as in the spec (`url('https://example.com/it\'s.png')`). Before, an escaped quote in a design's URL lost the rest of the section, and one in an image's `src` kept its backslash. `JSONToXD` and `migrateXDToV4` escape or quote a value which needs it: a pre-v4 image with an apostrophe in its URL and a width used to migrate to v4 which had lost the width.
- Design colors can have an alpha channel (`#RRGGBBAA`), and strict mode also checks the colors of `decoration-color`, `border-top` and `border-left`. The language service completes and describes these and `foreground-size`.
- Adds the Design section's `Grid` definition from [xdformat#67](https://github.com/century-arcade/xdformat/pull/67), for the colors of the whole grid: `Grid { line-color: #F5E6A3; outline-color: #1F4E9C; block-color: #1F4E9C }`. It marks no cells, and it's in `design.styles.Grid`, so a variant can change it and `designStylesFor` applies it like any other style. `line-color: none` is a grid without lines, so `designStylesFor` keeps that `none` rather than turning the property off. `GRID_SELECTOR` and `GRID_PROPERTIES` are exported. Strict mode warns about a cell's property on `Grid`, or one of `Grid`'s on a cell, and `JSONToV3XD` lists it in `lost`. The language service completes and describes it, and the playground draws it.
- A definition whose selector xd doesn't define, like `Grd { ... }`, is kept in `design.styles` and is a strict mode warning, rather than an error, as the spec now says a reader ignores one. `parseDesignRules` returns them in `unknownSelectors`.
- A Design section whose grid isn't the same size as the puzzle's, or which has style definitions and no grid, is an error.
- The parser passes the spec's conformance examples from [xdformat#69](https://github.com/century-arcade/xdformat/pull/69). They're copied into the parser's tests, which check each one's grid, entries, clues, rebuses, design, media and whether it should be an error.
- A `## Media` section which isn't the last one in the file is a strict mode warning rather than an error, as the spec only says it should be last.
- Grid cells are one unicode codepoint (so a grid can contain emoji rebus keys), and `_` is a spacer square: `{ type: "blank", spacer: true }`.
- `?` in the grid is an unfilled cell, one which takes a letter but whose solution isn't known yet (an unsolved puzzle, or a grid still being constructed), from [xdformat#14](https://github.com/century-arcade/xdformat/pull/14). It parses to `{ type: "letter", letter: "", unfilled: true }`, so it is still part of its words, and answers write it as `?` (`~ C?NE`). `JSONToXD` writes it back as `?`, and `spellLetterTile`/`UNFILLED_CELL` are exported. `?` can no longer be a rebus key, and from [xdformat#71](https://github.com/century-arcade/xdformat/pull/71) nor can an uppercase letter, `#`, `.` or `_`, as the grid reads them as something else: an older file which declared one (`X=TEN`) gets a deprecation warning, and `migrateXDToV4` moves the key to an unused character. A lowercase letter can still be a key.
- Strict mode errors for a grid character the `Rebus` field doesn't declare: xd v4 reads anything other than A-Z, `#`, `.`, `_` and `?` as a rebus key, so a digit, a lowercase letter, an `Ñ` or a single-code-point emoji needs a rule like `Rebus: Ñ=Ñ`. Each character is reported once, at its first cell with a count of the rest, and lowercase letters and spaces get their own advice (the idea from #85). Before, these became letter tiles which no keyboard could fill. Non-strict parses are unchanged, so published puzzles keep loading.
- Safer handling of multi-code-point emoji. Strict mode errors on an emoji made of more than one code point (🏖️, 👍🏽, 🇺🇸) typed straight into the Grid or `## Start`, since each row is split by code point and the emoji would spread across cells. Declare these as a rebus instead (`rebus: 1=🏖️`) and use the key.
- Warnings when a `## Start` cell doesn't match the solution: a different letter or rebus, a black square, or a cell outside the grid.
- `jpzToXD` reads words written as `x`/`y` ranges (`<word id="1" x="1-5" y="1">`) as well as `<cells>` children, according to the jpz schema. Before, every clue which used ranges was dropped from a jpz.
- `jpzToXD` decodes character entities in clues and metadata (`&#8217;` → `’`, `&amp;` → `&`). Previously these entities were copied into the xd verbatim. Since decoded line breaks would break a puzzle, they become a space to keep the clue on one line.
- `crossCompilerXMLToXD` writes a clue's `format` attribute (the enumeration in a cryptic crossword, e.g. `2,4` or `4-3-4`) as `^enumeration` clue metadata, if it is not the answer's full length. Example: `A1 ^enumeration: 2,4`. The `^enumeration` metadata is never written for a clue whose `format` equals the answer's full length (e.g. `format="4"` for the answer `FROG`).
- The v3 `Special: circle|shaded` field with lowercase grid cells is read into a design section.
- Implicit (header-less) sections are separated by two or more blank lines. `shouldConvertToExplicitHeaders`/`convertImplicitOrderedXDToExplicitHeaders` are renamed to `hasImplicitSections`/`addHeadersToImplicitSections`, with deprecated aliases.
- `JSONToXD` and the importers write v4: design sections without `<style>`, `.` for an unstyled cell and `#` for an unstyled black square, which keeps the shape of the grid visible in the design. `migrateXDToV4` writes the same, so a migrated design section matches what the tools would serialize. Metadata and clue metadata keys are still written lowercase (`title:`, `^hint:`), even though v4 suggests writers use titlecase.
- Removes support for `<!-- -->` comments, which aren't part of xd. A comment line is now read like any other line, and `migrateXDToV4` removes them.
- Removes the `yarn docs` script (markdown-magic), the README examples are now plain text.
- Removes `JSONToPuzJSON`, use `JSONToPuz`/`xdToPuz` (added in 14.2.0) which write the .puz file themselves instead of producing input for `@confuzzle/writepuz`.
- Fixes: `acrossTextToXD` no longer adds the circle style rule as a metadata line, `puzToXD` writes `background: shaded` instead of `shade`, and a clue error's `clueNum` is the clue number rather than a line number.
- Parser files are renamed: `xdparser2.ts` → `xdToJSON.ts`, `xdparser2.compat.ts` → `implicitSections.ts`, with xdown in `xdown.ts` and the design rules parser in `design.ts`.

- Adds `xd-crossword-language-service`, a new package with the editor support for xd v4 files: diagnostics (the parser's reports and lint rules), hovers, completions, highlights, go to definition, find references, rename, quick fixes, symbols, folding, inlay hints and code lenses. `xd-crossword-language-service/monaco` has `registerXDLanguage(monaco)`, which sets all of these up in Monaco. The playground's editor now uses it, and its Problems tab shows warnings as well as errors.
- The playground's Design tab is now an editor for the whole design: select squares and set how they look, including images from a file and what changes in a dark theme or once it's solved, and set the colors of the whole grid. It works out the styles in the xd from that, and only changes the lines which it needs to. The playground draws a design in the spec's order, with the grid's lines over backgrounds and images, and colors a bar with the border on its edge.
- The Monaco highlighting from `xd-crossword-language-service/monaco` knows which section a line is in, so a grid row like `###REA##` isn't colored as a heading, and brackets in clues are plain. An answer's splits (`// PONTI|AC`) have their own `splits` token, and references which aren't across or down are `other-clue`.
- Adds `xd-crossword-language-server`, an LSP server over the language service: `xd-language-server --stdio`, or `startXDLanguageServer(connection)`.
- Every parser report has a `code` (the new `ReportCode` type), so an editor can tell reports apart without matching their messages. In editor mode, `editorInfo` gains source ranges for metadata lines, the parts of each clue line, grid, start, design and bars cells, rebus keys, media items and design rules. Reports now point at the part of a line they're about, such as an annotation word, a design declaration or a bar cell. The design's `ref()` errors are on the rule's line, not the section's.
- A clue whose square isn't in the grid gets a clearer error at its reference, such as "There's no square numbered 9 in the grid, so the clue 'D9.' has no entry" or "Square 2 doesn't start a down entry". It used to say "The clue down2 is malformed: Could not find positioning data".
- Fixes the clue linter reversing `clue.splits` in place.
- `JSONToPuz` writes the .puz author as `Author / ed. Editor` when there's an `Editor`, or the `Byline` as is when there's one. Title, author and copyright are plain text (xdown removed), and an unset field is empty rather than the parser's `Not set`. The .puz notes fall back to the one-line `Notes` field when there's no `## Notes` section. A .puz can only circle squares, so when a puzzle has no circles its shaded or colored squares (`background: shaded` or `#RRGGBB`) are circled.

### 14.2.0

- Rewrites the .puz export so the files open in Across Lite and other strict readers, and adds `JSONToPuz`/`xdToPuz` which also export pre-filled `## Start` squares and notes. The original .xd is embedded in a custom `XDOC` section so `puzToXD` can re-import it losslessly, and imported .puz notes now go to a `## Notes` section instead of `description:` metadata.

### 14.1.1

- Drop the clue linter warning which asked multi-word answers (answers with splits) to carry a `:` qualifier in their hint, e.g. `: Abbr.`, `: Hyph.`, `: 2 wds.`

### 14.1.0

- Add support for a "plain" display for clues that strips out any markup from the clue.

### 14.0.1

- puz importer handles more rebus cases

### 14.0.0

- The Amuse importer collapses `<br>`/`<div>` line breaks inside clue text and revealer metadata to spaces - xd clues are one line each, and multi-line clue bodies produced xd which failed to parse.
- The playground's Design tab editor now renders background colors (including on blank squares) and circles, shows color swatches on the style picker, and gains an eraser tool.

- The Amuse importer now converts cell background colors (`cellInfos[].bgColor`) into Design section styles using `background-light`/`background-dark`, including cells which are both circled and colored. Bar and color style letters are allocated from a shared pool so they can no longer collide.
- Adds `ipuzToXD(source)`, a converter for [ipuz](https://libipuz.org/spec/ipuz-spec.html) crossword files. It accepts the raw file text (including the optional `ipuz(...)` JSONP wrapper) or an already-parsed JSON object, and supports blocks, null cells, custom `block`/`empty` characters, rebus cells (multi-letter solutions), Schrödinger cells (solutions with multiple candidate values, emitted as 14.0.0's multi-valued rebus keys), circled/shaded cells, barred grids, pre-filled cells (as an xd Start section) and the common metadata fields. `fileToXD` now routes `.ipuz` files — and `.json` or extension-less files carrying an `ipuz.org` marker — to it automatically.

- Schrödinger squares can now be declared through the rebus metadata by giving a key more than one value, e.g. `rebus: 1=O 1=A` with a `1` in the grid. Values can be single letters, multi-letter (rebus) values, or a mix, and multi-valued keys can sit alongside regular single-valued rebus keys. These tiles get an optional `symbol` field on `SchrodingerTile`, and `JSONToXD` round-trips the syntax.
- The previous way of declaring Schrödinger squares (a `*` in the grid plus `^alt:` clue metadata) is deprecated. It is still parsed, and the two techniques can be combined, but the rebus-based syntax is now the recommended approach.
- `stringGridToTiles` gains an optional third parameter, `schrodingerRebuses` — existing two-argument calls are unaffected.
- `SchrodingerTile` gains `validOptions: string[]`: every valid value for the square (single letters and rebus values in one list) in declaration order, so the array position is a variant index. Squares which resolve to the same index belong to the same solution of the puzzle. The pre-existing `validLetters`/`validRebuses` split can't express this — with `rebus: 1=O 1=AR`, "O" is `validLetters[0]` and "AR" is `validRebuses[0]`, so index comparisons collapse two different solutions onto index 0.

  FWIW this is what a completeness checker should look like, run per square as the player fills one in. A Schrödinger square's value must be one of the tile's options _and_ agree on the variant index with every other filled Schrödinger square in the two words crossing it (e.g. seven squares in one answer reading `CLINTON` or `BOBDOLE`, but never a mix). The board is complete when every square holds a value which passed this check:

  ```ts
  import { getTile, clueInfosForPosition, tilePositionsForClue } from "xd-crossword-tools-parser"

  /** valueAt is your game's user-input state: the string in a square, or undefined when empty */
  function isTileCorrect(data: CrosswordJSON, position: Position, value: string, valueAt: (p: Position) => string | undefined) {
    const tile = getTile(data.tiles, position)
    if (!tile) return false
    switch (tile.type) {
      case "letter":
        return tile.letter === value
      case "rebus":
        return tile.word === value
      case "blank":
        return false
      case "schrodinger": {
        const variant = tile.validOptions?.indexOf(value) ?? -1
        if (variant === -1) return false

        // Both the across and the down word through this square must agree on the variant
        const clueInfos = clueInfosForPosition(data.tiles, data.clues, position)
        for (const direction of ["across", "down"] as const) {
          const clueInfo = clueInfos[direction]
          if (!clueInfo) continue
          for (const pos of tilePositionsForClue(clueInfo.clue, direction)) {
            const otherTile = getTile(data.tiles, pos)
            const otherValue = valueAt(pos)
            if (otherTile?.type !== "schrodinger" || otherValue === undefined) continue
            const otherVariant = otherTile.validOptions?.indexOf(otherValue) ?? -1
            if (otherVariant !== -1 && otherVariant !== variant) return false
          }
        }
        return true
      }
    }
  }
  ```

  You could do a simpler clue-based checker, but you need some way to know that a tile is correct eventually.

  One caveat with checking per square: a value is only compared against the Schrödinger squares filled in _so far_, so if the player later flips an earlier square to the other variant, re-run the check for the other squares in the affected words.

### 13.3.1

- Adds support for cross compiler XML without a root element of `<crossword-compiler>`

### 13.3.0

- Adds `fileToXD(filename, content)`, a single entry point that detects a crossword file's format (from its extension, then its contents) and converts it to xd — so consumers no longer need to hand-roll the "is this a `.jpz` / `.puz` / Crossword Compiler XML / …" checks. Accepts a `string`, `ArrayBuffer`, `Uint8Array`, or `Blob`/`File`, and covers `.xd`, `.jpz`, `.puz`, Amuse `.json`, UClick / Crossword Compiler `.xml`, Across Lite `.puz.txt`, and PuzzleMe `.html`.

### 13.2.0

- Adds support for Crossword Compiler XML files
- Makes some of the Puzzmo-y feeling linters only apply if you have split character on

### 13.1.0

- Switched the xml parsing library from xml-parser to fast-xml-parser. It may claim to be faster, but it can handle more complicated XML setups. This is mostly useful for the jpz -> xd clue parsing which should cover more cases now

### 13.0.0

- All formatting types (bold, italics, strike, underscore, subscript, superscript, link, color) now have a required `children` field containing parsed inner components. This enables nested markup like `{*{/bold italic/}*}` or `{*bold {/and italic/} text*}`.

- The `text` field (index 1) still contains the raw content string for backwards compatibility. It has been marked as deprecated though.

- The markup has switched from some regexes to a real parser.

### 12.3.0

- Adds a CLI, see the README for examples of usage

### 12.2.1

- Roundtrips through xdToJSON and back do not add newlines to custom sections

### 12.2.0

- Adds support for converting Across Text format to XD.

### 12.1.0

- Adds some functions for handling importing from a Puzzleme URL. Built on code found in <https://github.com/thisisparker/xword-dl> and <https://github.com/jpd236/kotwords>

### 12.0.0

- Fix bug with pipe positions inside rebus answers that occurred when converting xd format to JSON and back to xd. This change updates the format of JSON puzzle to include `rebusInternalSplits`, and updates the signature of the resolveFullClueAnswer function to no longer take a rebusMap parameter.

### 11.1.0

Markup changes:

- Changed ~ from strike to subscript
- Added ^ for superscript
- Strike now only uses -

### 11.0.1

- Amuse JSON import improvements

### 11.0.0

Three breaking changes:

Two minor:

- `clue.metadata` not isn't always a `Record<string, string>` - we process both `hint` and `revealer` clue metadata strings, so that you can use template syntax inside the strings. Available as `hint:display` and `revealer:display`.

- `backgroundLight` and `backgroundDark` are now documented as `background-light` and `background-dark` in the design docs.

The second is a pretty drastic change to barred support. Instead of trying to derive all of the bars by an algorithm, we now explicitly require a design section which describes the bars positions.

I prefer the explicit nature of this, but a lot of the reason is that making a perfect algorithm for this is tricky and requires having access to a lot of examples. This way we can make the jpz/json port simpler and makes the xd file describe the problem better.

We support describing both a bar-top and bar-left in the CSS style system. So, for example the below crossword would have a design section like:

```
## Design

<style>
A { bar-top: true }
B { bar-left: true }
C { bar-left: true; bar-top: true }
</style>

........
...A.A.C
.BB..A..
.....CBB
.CBB..A.
..A...BB
.BA.....
A.A.A...
```

### 10.0.0

Adds support for barred Crosswords (in jpz imports, and if you are hand authoring) - a barred xd file requires you to declare that it is barred via

```
form: barred
```

in the metadata, and then during processing we will derive all of the inline bars based on the answers in the clues. Here is an example of a converted jpz to xd which I took [from the internet](https://beneaththesurfacepuzzles.blogspot.com/2023/02/printers-devilry-4-midi.html) (thanks Kyle!):

```
## Metadata

title: Beneath The Surface Printer&#039;s Devilry #4 (Midi)
author: Kyle Dolan
editor:
date:
copyright: © 2023 Kyle Dolan
form: barred

## Grid

SIGNPOST
UNICORNS
NCNARROW
DAUNTUWE
EYPTENOR
RODENTLV
SLEETIDE
COUNTESS

## Clues

A1. For dorm room wall, deer art is a popular choice (8) ~ SIGNPOST
A6. Playing an investment game in Economics class, was lots offered the market? (7) ~ UNICORN
A9. As flight can be used to describe principles of classical mechanics (6) ~ NARROW
A10. The reunion included grandparents, uncle, sans cousins and other extended family (5) ~ DAUNT
A13. The butcher shop was known for its famous sausages, for which they sold special extra-long buns (5) ~ TENOR
A15. The oral surgeon who removed my wisdom teeth was a pal. Insurance covered the whole thing! (6) ~ RODENT
A16. As commander of the flight, in having the most spacious cabin (3,4) ~ LEETIDE
A17. With the term paper due date approaching, the lazy student tried to buy ad--I say!--off the Internet (8) ~ COUNTESS

D1. The old couple knew each other so well that they had formed a Wordle standing between themselves (7) ~ SUNDERS
D2. For puzzle lovers, a good crossword is like brandy (4) ~ INCA
D3. Loon setting up your user name and password to verify your account... (3,2) ~ GINUP
D4. ...if you need tech, super. Your email? (7) ~ PORTENT
D5. Our catcher isn&#039;t playing today--hermit there to be found (4) ~ SNOW
D7. The bouncer didn&#039;t bother. Toss ID--she knew right away it was fake (7) ~ CANTEEN
D8. Question: What items of clothing are typically worn by professional billiards players? Ants (7) ~ SWERVES
D11. A lover offs Will, often use them as conversation starters at parties (5) ~ UNTIE
D12. I&#039;ll have a turkey sandwich with Swiss cheese, mats of bacon, and tomatoes (4) ~ YOLO
D14. A cake like daiginjo pairs well with sushi (4) ~ OLDS

```

Sem-ver major because I removed an exported function which was used inside the jpz to xd converter.

### 9.1.9

Adds a new function `validateClueAnswersMatchGrid` which verifies the tiles and clues answer matches

### 9.1.8

Added `width/height` to:

- Image inline: `{!`<kbd>url</kbd>`|`<kbd>alt text</kbd>`|width|height!}`
- Image block: `{!!`<kbd>url</kbd>`|`<kbd>alt text</kbd>`|width|height!}`

### 9.1.7

Unknown sections of an xd file are now added into the JSON model, so you can use arbitrary sections at will.

### 9.1.6

Clues can contain inline colours on a word:

> Inline colours: `{#`<kbd>text</kbd>`|`<kbd>hex colour light</kbd>|<kbd>hex colour dark</kbd>`#}`

### 9.1.4 - 5

It's now possible to put a rebus inside a schrodinger's square. You reference the rebus via the clue/alt

```
A6. Sugar ____ ~ 1NE
A6 ^alt: 2NE
```

With the rebus as `Rebus: 1=CO 2=BO

### 9.1.3

Exports more types

### 9.1.1

Adds the ability to track and store Schrödinger squares:

```
## Metadata

title: Mini 240918 Schrödinger 1
author: Puzzled in CNY
copyright: Copyright Puzzled in CNY, all rights reserved
description: Not the world's most challenging or entertaining Schrödinger but...baby steps! - Created on crosshare.org

## Grid

TILE
APEX
C*NE
ODDS

## Clues

A1. Mosaic piece ~ TILE
A5. Pinnacle ~ APEX
A6. Sugar ____ ~ CONE
A6 ^alt: CANE
A7. Chances, in gambling ~ ODDS

D1. Tuesday treat ~ TACO
D2. Apple tech ~ IPOD
D2 ^alt: IPAD
D3. Complement to borrow ~ LEND
D4. Former intimates ~ EXES
```

Supports multiples of alts, so:

```
A6. Sugar ____ ~ CONE
A6 ^alt: CANE
A6 ^alt2: BONE
```

Would all be legit.

### 9.1.0

Adds the ability to parse inline and block images in a clue using the following syntax:

- Image inline: `{!`<kbd>url</kbd>`|`<kbd>alt text</kbd>`|width|height!}`
- Image block: `{!!`<kbd>url</kbd>`|`<kbd>alt text</kbd>`|width|height!}`

(Updated in 9.1.8)

### 9.0.0

Split out the parser into it's own package. So, if you're making a crossword game, then you can just depend on `xd-crossword-tools-parser` and not have to depend on the tools.

### 8.1.0

Adds support for parsing jpz files into xd files using the new `jpzToXD` function.

Also adds a function for re-creating the answer metadata on clues (e.g. the `~ ABC` bit) on an existing `CrosswordJSON` object. Needed this for the jpz parser but it's a useful thing to have in general.

### 8.0.1

After 3 separate attempts to figure out markup support in clues, we've settled on the xd spec compliant version of "markdown with a curly brace."

In the process we've dropped `bodyMD` as an optional field on a clue, and switched over to having a "display" field on the clue which should really always be used when presenting a clue for user-facing cases. It is a tuple array indicating how to present chunks of the clue incrementally.

<!-- prettier-ignore -->
```md
A1. {/Captain/}, {*of*}, {_the_}, ship {-pequod-} {@see here|https://mylink.com@} ~ AHAB
```

Turns into:

```json
{
  "answer": "AHAB",
  "body": "{/Captain/}, {*of*}, {_the_}, ship {-pequod-} {@see here|https://mylink.com@}",
  "display": [
    ["italics", "Captain"],
    ["text", ", "],
    ["bold", "of"],
    ["text", ", "],
    ["underscore", "the"],
    ["text", ", ship "],
    ["strike", "pequod"],
    ["text", " "],
    ["link", "see here", "https://mylink.com"]
  ]
}
```

Also adds "direction" on the clue, it's a tiny micro-optimization, but when you are writing tools which interact with clues, you're often keeping track of this separately - might as well move it inline properly.

### 7.x.x

A brief sojourn into using BBCode as the markup language for clues.

### 6.6.0

A chunky re-write of the markdown parser now that it's actually in use at Puzzmo, see the README for an up-to-date look at what we think it should do.

### 6.3.3

Fixes xd -> JSON -> xd process by converting clue answer to an answer that includes the rebus (if there is one), adding back in pipes/splits (if there are any) and then replacing the rebus symbols back to their word mappings.

### 6.3.0

Adds a fn for generating semantic diffs between xd crossword files: `xdDiff`.

### 6.0.0

- The xdparser is now a recoverable parser, what this means is that it will not throw at the first sign of some unexpected input.
  This means you can't rely on `try {}` to determine if you have a successful parse. Thus: a breaking semver change.

- Added a new `report` object on the JSON response from `xdToJSON`. This will contain any errors or warnings that were encountered during parsing and a `success` boolean.

- Added the concept of warnings. These are generalized messages which you probably want to act on, but really shouldn't be blocking builds.

- Added a markdown parser to the clue - we don't make assumptions about the rendering engine and so have a mini-markdown parser in the code base, which gives you a JSON array of the clue's text and formatting. See the README for more.

### 5.1.1

- Clues from .puz files have newlines stripped out of them

### 5.1

- Adds support taking an `.xd` and getting it into a format so it can be used with `@confuzzle/writepuz` to generate a `.puz` file

- Fixes the editor info for the down clues!

### 4 -> 5

- The output for the xd from the app now always uses lowercase keys for the meta section

### 3 -> 4

- Makes the older hint format of:

  ```
  A1. Gardener's concerns with A2 and D4. ~ BULB
  A1. Turned on to illuminate a room. ~ BULB
  ```

  throw an error. The new format is:

  ```
  A1. Gardener's concerns with A2 and D4. ~ BULB
  A1 ^Hint: Turned on to illuminate a room.
  A1 ^Refs: A2 D4
  ```

  Includes an auto-migration to a 'hint' which wll be removed with v5 when not in strict mode.

- Strict mode parsing is also switched to default as 'off' if you don't pass that parameter to `xdToJSON`.

- Converts license from ISC to MIT. ISC is the default for npm projects, but I'm old school and I like MIT.
  Adds a license file to the root of the project, so that automated tooling can get it.

- The text for a crossword's clue's field used to be `hint` and now lives in `body`

### 2 -> 3

Clue formats changed to handle secondary clue parsing

### 1 -> 2

Shifted the type exports in a way which was breaking but made it easier to have a crossword app extend the types.

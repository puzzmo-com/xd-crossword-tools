# Migrating to xd v4

`migrateXDToV4(xd)` rewrites an xd file written for an earlier version of the spec, or with pre-v4 Puzzmo extensions, into v4 syntax. It lives in the `xd-crossword-migrator` package, which has its own reader for the older syntax and doesn't depend on the parser, and `xd-crossword-tools` re-exports it. It works on the text so section order is kept, and sections it doesn't know are copied as they are.

```ts
import { migrateXDToV4, xdToJSON } from "xd-crossword-tools" // or migrateXDToV4 from "xd-crossword-migrator"

xdToJSON(oldXD).report.warnings // includes `type: "deprecation"` warnings for pre-v4 syntax
const v4 = migrateXDToV4(oldXD)
xdToJSON(v4).report.warnings // no deprecation warnings
```

Or from the command line, which updates the files in place (or writes them to `-o <dir>`), and `--check` lists the files which need migrating:

```sh
xd-crossword-tools migrate puzzles/*.xd
xd-crossword-tools migrate puzzles/*.xd --check
xd-crossword-tools migrate puzzles/*.xd --titlecase
xd-crossword-tools migrate puzzles/*.xd --link-schrodinger
```

## What to watch out for

It can be run on any xd file, and `fileToXD` runs it on every `.xd` file it's given. Where text means different things in the two versions it takes the pre-v4 meaning: lines starting with `<!--` are removed, and a slot's second clue becomes a `^hint:` when the answers match. Otherwise a v4 file reads as the same puzzle, though its metadata keys are lowercased and its Design grid marks black squares with `#`. The parser can't tell which version a file was written for, as a pre-v4 hint written as a repeated clue line is also valid v4, so it gets no deprecation warning: load files with `fileToXD` or `migrateXDToV4` rather than handing them straight to `xdToJSON`.

It isn't a complete v3 reader: it handles the pre-v4 syntax in Puzzmo's puzzles and every pre-v4 file in this repo's tests, which live in [its fixtures](./packages/xd-crossword-migrator/src/fixtures/pre-v4/) along with what they migrate to.

## What it changes

- Implicit (header-less) sections get `## Headings`, and `## Meta` becomes `## Metadata`
- `<!-- -->` comment lines are removed, xd doesn't support comments
- Pre-v4 xdown links `{@text|url@}`, images `{!url|alt!}` / `{!![url]!}` (with or without the square brackets) and colours `{#text|light|dark#}` move to the attribute syntax, and text which v4 would read as markup is escaped
- Clue bodies containing ` ~ `, or starting or ending with `~`, get it escaped as `{\~\}` (pre-v4 bodies ran to the _last_ ` ~ `): `D6. ~ ~ TILDE` becomes `D6. {\~\} ~ TILDE`
- Split characters move out of answers into an end-of-line annotation: `~ OK|GO ~ OK|AY` becomes `~ OKGO ~ OKAY // OK|GO OK|AY`
- A duplicated clue line which repeats the answer, which pre-v4 Puzzmo used as a hint, becomes `^hint:` metadata. One with answers of its own stays a clue, as v4 lets a slot have a clue per fill
- Barred grids: the design's `bar-left` and `bar-top` move to a `## Bars` section, and `form: barred` goes
- The v3 `Special: circle|shaded` field with lowercase grid cells becomes a `## Design` section
- `## Design` sections lose their `<style>` wrapper, and use `.` for unstyled cells and `#` for the black squares
- Pre-v4 Puzzmo design properties: `background: circle` becomes `decoration: circle`, `background: shade` becomes `shaded`, and `background-light` becomes `background`. A `background-dark` which differs goes into a `## Design: dark` section, and a light color without a dark one gets `background: none` there, as Puzzmo's player showed no color
- In the `Rebus` field, repeated keys (`1=O 1=A`) become options (`1=O|A`), rules joined with `,` are split up, values v4 can't read are escaped, and a key which the v4 grid reads as something else moves to an unused character: `?` (an unfilled cell), an uppercase letter, `#`, `.` or `_`. A lowercase key is fine
- Pre-v4 Puzzmo `*` squares get a rebus key whose options come from the answers through them, and `^alt:` answers move onto the clue line: `C*NE` with `A6 ^alt: CANE` becomes `C❶NE` with `Rebus: ❶=O|A` and `A6. Sugar ____ ~ CONE ~ CANE`
- A word with several `*` squares gets a key for each, `❶=G|B ❷=O|L ❸=L|U ❹=D|E` for GOLD and BLUE. In v4 those options are independent, so GOLE is a fill too, and only a player which matches up the options' positions in a word, as Puzzmo's does, keeps to GOLD and BLUE. Pass `{ linkSchrodingerSquares: true }` (or `--link-schrodinger` to the CLI) to link the squares of a word, and of the words crossing it, into one rule instead: `❶❷❸❹=GOLD|BLUE`. Squares with different numbers of options can't be lined up, and keep a key each
- New rebus keys are circled numbers, `❶` to `➓`, then `✪` to `❋` and `①` to `⑳`: the symbols Puzzmo's crossword uses, which can't be mistaken for part of an answer. `JSONToV3XD` uses them too
- Answers which spelled a rebus with its key (`~ C1NE`) spell it out
- Metadata field names and clue metadata keys are written in lowercase (`title:`, `A1 ^hint:`), like the rest of these tools write them. Pass `{ keyCase: "titlecase" }` (or `--titlecase` to the CLI) for `Title:` and `A1 ^Hint:`, which the spec suggests

v3 `/` rebus values (`1=C/P`) are left as they are, as the v3 corpus used `/` for several different things.

## Writing pre-v4 xd

`JSONToV3XD(json)` goes the other way: it takes a `CrosswordJSON` from parsing v4 and writes it as pre-v4 Puzzmo xd, the xd which `xd-crossword-tools-parser` 14.x reads, for apps which haven't moved to v4 yet. It also lives in `xd-crossword-migrator` (and is re-exported by `xd-crossword-tools`), and it's separate from `migrateXDToV4`, so a bundle which only uses one of them doesn't include the other.

```ts
import { JSONToV3XD } from "xd-crossword-migrator"
import { xdToJSON } from "xd-crossword-tools-parser"

const { xd, lost } = JSONToV3XD(xdToJSON(v4XD))
lost // what 14.x won't read the same, e.g. [{ kind: "unfilled-cell", message: "...", positions: [{ col: 3, index: 0 }] }]
```

- Schrödinger squares repeat their rebus key (`1=O 1=A`), and the answers after a clue's first become `^alt:`, `^alt1:` lines, unless 14.x would read them as more values for the squares (it lines answers up with squares one character at a time)
- Split characters go back inside the answer (`~ OK|GO`), and `splitcharacter: |` is added when it isn't set
- xdown uses the pre-v4 markup: `{@text|url@}`, `{![url|alt|width|height]!}`, `{#text|light|dark#}`
- Images which use a `ref` get the URI from the `## Media` section. 14.x keeps the section as one it doesn't know, so the design and notes can still use it once the file is migrated back
- The design is wrapped in `<style>` with a rule per character, and a barred grid has `form: barred` with its bars as `bar-left` and `bar-top` styles
- `decoration: circle` is written as `background: circle`, and a `background` color as `background-light`, with a `background-dark` from the `## Design: dark` section (or the same color when there isn't one)
- Rebus keys and style characters which 14.x can't read as one cell, like emoji (it splits rows by UTF-16 code unit), get a new character

When 14.x would read something differently it's listed in `lost`, and the xd is still written as well as it can be: unfilled `?` cells (read as the letter `?`), `_` spacers (written as black squares), linked rebus rules (each square keeps its options, in order), a slot's second clue (pre-v4 reads it as the first one's hint), uniclues and other clues which aren't across or down, empty answers (a clue with no other answer gets the one its squares spell, as 14.x needs one), splits 14.x would place elsewhere, xdown line breaks, sounds and videos (written as their text), markup 14.x would read differently (like a `|` in a link's text, which is written as plain text), design properties 14.x's style parser can't read (like `background-image: url(...)`), design variants other than a dark theme's background (like `## Design: solved`), a non-color background on a circled cell (14.x has one background), a `Grid` definition (14.x has no colors for the whole grid), lines starting with `<!--` (left out, as 14.x skips them as comments), and barred grids with rebuses (14.x won't read those). Running `migrateXDToV4` on the result gives v4 which reads as the same puzzle, apart from what's in `lost`, and writing that as pre-v4 again gives the same file, so a tool which keeps saving pre-v4 doesn't change it each time. The tests check all three against 14.2.0 for every fixture.

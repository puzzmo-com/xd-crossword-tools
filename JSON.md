# xd in JSON

The [xd v4 spec](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md) says how to write an xd file. This is about the other half: what each part of a file looks like in the `CrosswordJSON` which `xdToJSON` gives you, and what `JSONToXD` does when it writes one back out. The things which are only ours are in the README, under [Puzzmo extensions](./README.md#puzzmo-extensions).

## Clue metadata

[In the spec](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md#clue-metadata). Any key works, and they all go in the clue's `metadata`:

```
D3. A conscious tree. ~ BOOK
D3 ^Hint: Registering with a {/restaurant/}.
D3 ^Refs: A2 D4
```

```json
{
  "hint": "Registering with a {/restaurant/}.",
  "hint:display": [
    ["text", "Registering with a "],
    ["italics", "restaurant", [["text", "restaurant"]]],
    ["text", "."]
  ],
  "hint:plain": "Registering with a restaurant.",
  "refs": "A2 D4"
}
```

Keys are case-insensitive in xd and always lowercase in the JSON. `JSONToXD` writes them in lowercase too, for clue metadata and for the fields in `## Metadata`. The spec suggests titlecase (`^Hint:`), but either one reads the same.

A value can have [xdown](#xdown) in it, so every key gets a `:display` and a `:plain` to go with the original. The exceptions are `^Refs` and `^Cite`, which are only ever clue references and URLs.

The names are up to you, but the spec has a list of [community conventions](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md#clue-metadata-keys) so that tools agree on them: `^Hint`, `^Refs`, `^Explanation` and `^Cite`. `^Explanation` is how you get to the answer, for showing after someone has solved it. You really want these in a cryptic:

```
D3. Thrust back into commonplace spotlight above Gotham City (3-6) ~ BATSIGNAL
D3 ^Explanation: BA(T-SIG)NAL ({/gist/} rev.)
```

Puzzmo's crossword shows the same thing from `^Revealer`, so the Amuse and ipuz importers write the text as both.

## Answers

A clue line can have more than one answer, each after a ` ~ `. They're all in `clue.answers`, and `clue.answer` is the first:

```
A6. Sugar ____ ~ CONE ~ CANE
```

```json
{ "answer": "CONE", "answers": [{ "answer": "CONE" }, { "answer": "CANE" }] }
```

A ` ~` at the end of a line is an empty answer, which is `{ "answer": "" }` at the end of `answers`. A clue line without a ` ~ ` has no answers, so `answers` is `[]` and `answer` is `""`:

```
A5. What's uttered by a mime ~
A6. Number that pulled a disappearing act ~ TEN ~
A7. Ten-four
```

## Uniclues and other clues

A clue's reference is everything before the first `.`, and it doesn't have to be across or down. A number alone is a [uniclue](https://www.xwordinfo.com/Uniclue), one clue for both of the entries which start at that square:

```
1. Reposition an icon, maybe ~ DRAGANDDROP
1 ^Hint: Two ways
1-2. A barber's implement ~ RAZOR
```

These go in `clues.other`, which is only set when a puzzle has one. They have a `reference`, and a uniclue also has its `number` and the `position` of its square. `JSONToXD` writes them after the down clues.

## Tiles

`json.tiles` is the grid, a row at a time. A letter is `{ "type": "letter", "letter": "A" }` and a block is `{ "type": "blank" }`, then there are a few more interesting ones.

A `_` is a spacer, a gap in the shape of the grid rather than a block: `{ "type": "blank", "spacer": true }`.

A `?` is a cell which takes a letter, but nobody knows which one yet. You'd see this in an unsolved puzzle, or one which is still being made. It's `{ "type": "letter", "letter": "", "unfilled": true }`, so code which switches on `tile.type` keeps working and shows an empty square. The cell is still a part of its words, and answers write it as a `?` (`~ C?NE`). `spellLetterTile(tile)` gives you a tile's letter the way an answer writes it.

Anything else in the grid which isn't A-Z, `#` or `.` is a key from the [`Rebus` field](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md#rebus). With one value, `Rebus: 1=EIGHT`, it's a rebus:

```json
{ "type": "rebus", "symbol": "1", "word": "EIGHT" }
```

In strict mode, a key which the `Rebus` field doesn't have is an error.

### Schrödinger squares

A key with more than one option, `Rebus: 1=O|A`, is a square with more than one correct answer:

```
## Metadata

Rebus: 1=O|A

## Grid

TILE
APEX
C1NE
ODDS

## Clues

A6. Sugar ____ ~ CONE ~ CANE
D2. Apple tech ~ IPOD ~ IPAD
```

The square's tile has every option, in the order the file has them. The first is the solution:

```json
{ "type": "schrodinger", "symbol": "1", "validOptions": ["O", "A"], "validLetters": ["O", "A"], "validRebuses": [] }
```

`validOptions` is the one to use. An option can be longer than a letter (`1=OR|AR`), and one written as `()` is an empty string, for a square which is right when it's left empty.

A rule with several keys links its squares, so they have to change together. `Rebus: 12345=CIGAR|PENIS` takes CIGAR or PENIS, but never CEGIR. Those tiles have a `linked` with the rule's keys (`"linked": "12345"`), and they're solved when they all hold their option from the same place in `validOptions`. That's fiddly to get right, so `isGridSolved(tiles, entries)` does it for you.

## xdown

[xdown](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md#xdown-formatting) is the markup for clues and metadata. A clue keeps the original in `body`, with the parsed version in `display` and one without markup in `plain`:

<!-- prettier-ignore -->
```
A1. {/Captain/}, {*of*}, {_the_}, ship {-pequod-} {@see here | href: https://mylink.com@} ~ AHAB
```

```json
{
  "body": "{/Captain/}, {*of*}, {_the_}, ship {-pequod-} {@see here | href: https://mylink.com@}",
  "display": [
    ["italics", "Captain", [["text", "Captain"]]],
    ["text", ", "],
    ["bold", "of", [["text", "of"]]],
    ["text", ", "],
    ["underscore", "the", [["text", "the"]]],
    ["text", ", ship "],
    ["strike", "pequod", [["text", "pequod"]]],
    ["text", " "],
    ["link", "see here", "https://mylink.com", [["text", "see here"]]]
  ],
  "plain": "Captain, of, the, ship pequod [see here](https://mylink.com)"
}
```

Metadata fields get the same treatment in `metaDisplay`, like `json.metaDisplay.title`.

These are all of the spans, and what you'd need to handle to render them. Spans can go inside each other, so most have their children at the end:

<!-- prettier-ignore -->
| xdown | In `display` |
| --- | --- |
| `{/words/}` | `["italics", text, children]` |
| `{*words*}` | `["bold", text, children]` |
| `{-words-}` | `["strike", text, children]` |
| `{_words_}` | `["underscore", text, children]` |
| `{~words~}` | `["subscript", text, children]` |
| `{^words^}` | `["superscript", text, children]` |
| `{=words=}` | `["smallcaps", text, children]` |
| `{@words \| href: url@}` | `["link", text, url, children]` |
| `{!alt \| src: url; width: 100; height: 50; display: block!}` | `["img", url, alt, isBlock, width, height, ref]`, the last three are only there when they're needed |
| `{%words \| src: url; type: audio%}` | `["clip", text, url, "audio" or "video", children, ref]`, the words are for when it can't be played |
| `{\words\}` | `["text", text]`, nothing inside is read as markup. `{\~\}` is how a clue has a ` ~ ` in it |
| `{\\}` | `["linebreak"]` |

Quote an attribute which has a `;` in it, like a data URI: `src: 'data:image/png;base64,...'`. Inside the quotes, `\'`, `\"` and `\\` are how you'd write a quote mark or a backslash.

xd reserves the rest of the ASCII punctuation for later. A span it doesn't know yet, like `{$five | currency: usd$}`, is `["unknown", text, raw, children]`. Show the children, and `serializeXDown` will write the `raw` version back.

`parseXDown`, `serializeXDown` and `xdownToPlainText` are exported if you want to use xdown somewhere else.

## Design

[The Design section](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md#design-optional-section) is some rules with CSS-ish properties, then a grid which says where they go:

```
## Design

R { background: #FF69B4 }

.R.
.C.

## Design: dark

R { background: #C71585 }

## Design: solved

C { decoration: circle }
```

That's in `json.design`:

- `styles` is the rules, by their character: `{ "R": { "background": "#FF69B4" } }`
- `positions` is the grid, with a sparse row for each row of the puzzle
- `variants` is the sections for a dark theme or a solved puzzle: `[{ "modes": ["dark"], "styles": { "R": { "background": "#C71585" } } }, ...]`

You probably don't want to work out how the variants combine. `designStylesFor(json.design, { dark, solved })` gives you the styles for whoever is looking at it.

The properties are:

- `decoration: circle`, and `decoration-color` for the colour of the circle
- `background`, a colour or `shaded`, where the renderer picks the colour
- `color` for the letter
- `background-image` goes under the letter and `foreground-image` over it. Either one is a `url('...')`, or a `ref(key)` for something in the [Media section](#media), and `designImageURI(value, json.media)` gives you the URI for both
- `background-size` and `foreground-size` for how many cells an image covers, as in `2 2`. Only its top-left cell is marked
- `border-top` and `border-left`, a colour or `true`. They're only drawn, the bars which end words are in the [Bars section](#bars), but a border's colour is the colour of a bar on the same edge

`Grid` isn't a character, it's for the whole grid: `Grid { line-color: #F5E6A3; outline-color: #1F4E9C; block-color: #1F4E9C }`. It's in `styles.Grid`, so a variant can change it and `designStylesFor` gives you it with the rest. `line-color: none` is a grid without lines. A block with its own `background` uses that rather than `block-color`, and the grid's lines go over every background and background image, but under circles, borders and letters.

A colour is a `#` and six hex digits, or eight if it has an alpha channel. In a variant, `none` turns a property off. Strict mode warns about a value which xd doesn't read.

`JSONToXD` groups the properties which are used by the same characters, like `A, B { decoration: circle }` and `A { border-top: true }`, and puts a `#` in the grid for the black squares so you can see the shape of the puzzle. So a design you wrote by hand can come back laid out differently, but it means the same thing.

## Bars

A barred grid ends some of its words with bars rather than blocks, and they get [their own section](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md#bars-optional-section). `|` is a bar on the left of a cell, `-` is one on the top and `+` is both:

```
## Grid

AHIS
MENO
ATUP
DOHI

## Bars

..|.
..|.
--+-
..|.
```

The bars go on the tiles, so the `U` above is `{ "type": "letter", "letter": "U", "design": ["bar-left", "bar-top"] }`. `JSONToXD` turns them back into a Bars section.

## Media

[The Media section](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md#media-optional-section) gives images, sounds and videos a name, which keeps a long data URI out of the clues and design:

```
## Clues

A17. Pictured: {!A sperm whale | ref: whale!} ~ AHAB
A18. Name this tune: {%Listen | ref: tune; type: audio%} ~ YESTERDAY

## Design

A { background-image: ref(petal) }

A...

## Media

whale: https://example.com/whale.png
tune: data:audio/mpeg;base64,SUQzBAAAAAAA
petal: data:image/png;base64,iVBORw0KGgo=
```

These are in `json.media`, with lowercase keys. The images and clips in `clue.display` and `metaDisplay` already have their URI filled in, with the `ref` after it. A `ref` to something which isn't there is an error.

It should be the last section, and strict mode warns if it isn't. `JSONToXD` always puts it there.

The parser doesn't read the markup in `json.notes`, so pass `{ media: json.media }` to `parseXDown` when you show them.

## Start

`## Start` is another community convention, for a puzzle which begins with some letters already in. This one would start with "GO", "FOR" and "IT":

```
## Start

GO..##FOR#IT...
.....#...#.....
.....#...#.....
```

They're in `json.start`, a sparse row for each row in the section. You get a warning if a letter in it doesn't match the grid.

## Metas

A meta's question and answer are the `Meta` and `Meta-Answer` fields in the metadata. They come out like any other field, so that's `json.meta.meta` and `json.meta["meta-answer"]`.

## Everything else

Sections the parser doesn't know, like the spec's `## End Message`, are in `json.unknownSections` by their heading, and `JSONToXD` writes them back: `{ "end-message": { "title": "End Message", "content": "..." } }`.

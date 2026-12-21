# xd-crossword-tools-parser

Turns an [xd](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md) crossword into JSON. We use it inside the Crossword game on [Puzzmo](https://www.puzzmo.com), so it's focused on what a player needs and has no dependencies.

If you have a `.puz`, a `.jpz` or something else which isn't xd yet, then you want [`xd-crossword-tools`](https://www.npmjs.com/package/xd-crossword-tools) instead. It includes everything in here.

```sh
yarn add xd-crossword-tools-parser
```

## How do I use it?

There's effectively one function which matters, `xdToJSON`:

```ts
import { xdToJSON } from "xd-crossword-tools-parser"

const crossword = xdToJSON(`
## Metadata

title: A small puzzle
author: A. Setter

## Grid

BULB
OK.O
L..O
DESK

## Clues

A1. Gardener's concern ~ BULB
A4. A reasonable statement ~ OK
A5. The office centerpiece ~ DESK

D1. To ___ly go ~ BOLD
D2. Bigger than Britain ~ UK
D3. A conscious tree ~ BOOK
`)

crossword.report.success // true
crossword.tiles[0][0] // { type: "letter", letter: "B" }
crossword.clues.across[0].answer // "BULB"
crossword.clues.across[0].position // { col: 0, index: 0 }
```

The JSON is a bit more verbose than you might expect, but the goal is to have as much as possible pre-computed at parse time to save lookups later at runtime. So a clue already knows which tiles it covers, for example. You can see all of it in [the types](https://github.com/puzzmo-com/xd-crossword-tools/blob/main/packages/xd-crossword-tools-parser/src/types.ts).

Use `crossword.report` to find out if the parse worked, any errors and warnings are in there.

There are also some functions for working with that JSON, which we use in our Crossword. e.g. finding which clues go through a square:

```ts
import { clueInfosForPosition, tilePositionsForClue } from "xd-crossword-tools-parser"

const { across, down } = clueInfosForPosition(crossword.tiles, crossword.clues, { col: 0, index: 0 })
const positions = tilePositionsForClue(crossword.clues.across[0], "across")
```

The rest are listed in [the main README](https://github.com/puzzmo-com/xd-crossword-tools#xd-crossword-tools-parser-utility-functions).

## Older xd files

This only knows v4 of the xd spec. If you give it a file from before that, it will read it by the v4 rules and leave a deprecation warning in `report.warnings`. Run those files through [`xd-crossword-migrator`](https://www.npmjs.com/package/xd-crossword-migrator) first.

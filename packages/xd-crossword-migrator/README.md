# xd-crossword-migrator

Moves old [xd](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md) crosswords to v4 of the spec. It can go back the other way too, if you need that.

## Why would I need this?

Some xd syntax means something different in v4, and [`xd-crossword-tools-parser`](https://www.npmjs.com/package/xd-crossword-tools-parser) only reads v4 from version 15 onwards.

[Puzzmo](https://www.puzzmo.com) has thousands of crosswords from before then, so this is built around the syntax we used. It's not a full v3 reader, but we've had 3,283 of our daily crosswords go through it cleanly.

## Usage

If you have a folder of xd files, the CLI in [`xd-crossword-tools`](https://www.npmjs.com/package/xd-crossword-tools) will do them all. It edits the files in place, so commit them first:

```sh
npx xd-crossword-tools migrate puzzles/*.xd
```

Or in your own code, with no extra dependencies:

```sh
yarn add xd-crossword-migrator
```

```ts
import { migrateXDToV4 } from "xd-crossword-migrator"

const v4 = migrateXDToV4(oldXD)
```

You can run it on a file which is already v4 and get the same puzzle back, though the text gets tidied up a bit. Watch out for syntax which is valid in both versions, it assumes you meant the old one.

There are two options you can pass in:

- `keyCase: "titlecase"` writes `Title:` and `^Hint:`, instead of `title:` and `^hint:`
- `linkSchrodingerSquares: true` ties the Schrödinger squares in a word together, so GOLD / BLUE can't be filled in as GOLE

[MIGRATING.md](https://github.com/puzzmo-com/xd-crossword-tools/blob/main/MIGRATING.md) has every change it makes. It's a long list.

## Going back

If you have an app which is still on version 14 of the parser, `JSONToV3XD` writes xd which it can read:

```ts
import { JSONToV3XD } from "xd-crossword-migrator"
import { xdToJSON } from "xd-crossword-tools-parser"

const { xd, lost } = JSONToV3XD(xdToJSON(v4XD))
```

v4 can do things which the old format can't. You always get some xd, and `lost` is a list of [what version 14 will read differently](https://github.com/puzzmo-com/xd-crossword-tools/blob/main/MIGRATING.md#writing-pre-v4-xd).

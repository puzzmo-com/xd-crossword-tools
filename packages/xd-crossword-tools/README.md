# xd-crossword-tools

Gets crosswords in and out of [xd](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md), a text format which you can read and edit by hand.

People tend to make crosswords in apps like [Crossfire](https://www.beekeeperlabs.com/crossfire/) or [Ingrid](https://ingrid.cx), and what you get out is a `.puz`, or a `.jpz`, or one of a handful of others. At [Puzzmo](https://www.puzzmo.com) we convert them to xd up-front, then the rest of our tools only have one file format to deal with.

## How do I use it?

In a terminal, you don't need to install anything:

```sh
npx xd-crossword-tools puzzle.puz -o ./output
```

It takes `.puz`, `.jpz`, `.ipuz`, `.xml`, `.json` and `.txt` files, or the URL of a PuzzleMe crossword.

In your own code:

```sh
yarn add xd-crossword-tools
```

```ts
import { fileToXD, xdToJSON } from "xd-crossword-tools"

// e.g. a File from a drag-and-drop
const { xd, format } = await fileToXD(file.name, file)
const crossword = xdToJSON(xd)
```

`fileToXD` figures out which format it was given. `xdToJSON` comes from [`xd-crossword-tools-parser`](https://www.npmjs.com/package/xd-crossword-tools-parser), if that's the only part you need then use that package directly, it's a lot smaller.

When you already know the format, there's a function for each:

| Format                    | Function               |
| ------------------------- | ---------------------- |
| `.puz`                    | `puzToXD`              |
| `.puz.txt` (Across Lite)  | `acrossTextToXD`       |
| `.jpz`                    | `jpzToXD`              |
| `.ipuz`                   | `ipuzToXD`             |
| `.xml` UClick             | `uclickXMLToXD`        |
| `.xml` Crossword Compiler | `crossCompilerXMLToXD` |
| `.json` Amuse Labs        | `amuseToXD`            |

## Going the other way

`xdToPuz` makes a `.puz`, and `JSONToXD` writes the JSON back out as xd:

```ts
import { JSONToXD, xdToJSON, xdToPuz } from "xd-crossword-tools"

const puz = xdToPuz(xd) // a Uint8Array
const sameXD = JSONToXD(xdToJSON(xd))
```

The original xd gets embedded in the `.puz`, so things which `.puz` doesn't support can still be there when you bring it back in with `puzToXD`.

## The rest

There's `xdDiff` for comparing two xd files, `migrateXDToV4` for files from before v4 of the spec, and a linter for anyone building an editor. The [main README](https://github.com/puzzmo-com/xd-crossword-tools#readme) goes through them all, and you can try it out in [the playground](https://xd-crossword-tools.com/).

The `.puz` support started as [puzjs](https://github.com/downforacross/puzjs) (ISC license), which we vendored and ported to TypeScript.

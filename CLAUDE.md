# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

xd-crossword-tools is a TypeScript monorepo for working with crossword puzzles, centered around the `.xd` format - a human-readable text format for crosswords. It targets the [xd v4 spec](https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md); the parser only reads v4: pre-v4 syntax is read by the v4 rules with a deprecation warning, and `migrateXDToV4` (in xd-crossword-migrator) upgrades files. The project provides parsing, conversion between formats (.puz, .jpz, UClick XML, Amuse JSON), and an interactive web playground.

## Monorepo Structure

Main packages:

- `packages/xd-crossword-tools-parser/`: Core parser (.xd → JSON), minimal dependencies
- `packages/xd-crossword-migrator/`: `migrateXDToV4`, rewrites pre-v4 xd as v4, and `JSONToV3XD`, writes a v4 `CrosswordJSON` as the pre-v4 xd that parser 14.x reads. No runtime dependencies: `src/legacyParser/` is its own reader for the old syntax (with frozen copies of the xdown, design, rebus and implicit-section code), the parser is only a dev dependency for its tests (and an optional peer, for the `CrosswordJSON` type). The two are separate modules so each tree-shakes out of a bundle which only uses the other. `JSONToV3XD.test.ts` checks every fixture against the real 14.2.0 parser (the `xd-crossword-tools-parser-v14` dev dependency), add a `fixtures/v4/` file for new v4 features
- `packages/xd-crossword-tools/`: Full toolset with format conversions, depends on parser and migrator
- `website/`: React-based interactive playground with Monaco editor

## Common Commands

### Building

```bash
# Build all packages
yarn build

# Build individual packages
cd packages/xd-crossword-tools-parser && yarn build
cd packages/xd-crossword-tools && yarn build
cd website && yarn build

# Development mode with watch
cd packages/xd-crossword-tools-parser && yarn dev
cd packages/xd-crossword-tools && yarn dev
cd website && yarn dev
```

### Testing

```bash
# Run all tests
yarn test

# Run tests for a specific file
yarn test path/to/test.ts

# Update snapshots
yarn test -u
```

### Type Checking

```bash
yarn type-check
```

### Bundle Size

```bash
# Each package's entry points minified and gzipped, compared with its latest beta on npm (build first)
yarn bundle-size
```

The `dangerfile.ts` (run by [risk](https://github.com/danger/risk) in `.github/workflows/danger.yml`) posts the same table on pull requests, and warns when an entry point grows more than 10% since the beta.

### Running the Website

```bash
cd website
yarn dev  # Starts on http://localhost:5173
```

## Architecture Notes

- The parser (`parser/xdToJSON.ts`) returns comprehensive JSON with pre-computed information for runtime efficiency
- Editor support (cursor positions, linting) is opt-in via the `supportCursorPosition` flag
- xdown (inline markup) lives in `parser/xdown.ts`, the Design rule parser in `parser/design.ts` (with `designStylesFor`, which applies the `## Design: dark|solved` variants), and the Rebus field in `parser/rebus.ts`
- The Design section's `Grid { line-color: ...; outline-color: ...; block-color: ... }` colors the whole grid. It's stored in `design.styles.Grid` like a style, so anything which treats `styles` keys as grid characters has to skip it (`GRID_SELECTOR`)
- `parser/conformance/` is a copy of the spec's conformance examples (`tests/conformance` in century-arcade/xdformat), which `xdparser.conformance.test.ts` runs. Copy them again when the spec changes, see its README
- The migrator handles the pre-v4 syntax in Puzzmo's puzzles rather than all of v3. Every pre-v4 test input is in `packages/xd-crossword-migrator/src/fixtures/pre-v4/`, and `fixtures/puzzmo/` has Puzzmo daily crosswords picked to cover every unusual feature in the puzzle DB. Each must migrate to v4 which reads as the same puzzle (`preV4Fixtures.test.ts`), so add a fixture there for new pre-v4 cases
- Format converters are in `packages/xd-crossword-tools/src/` (e.g., importPuz.ts, exportPuz.ts)
- Tests use Vitest with extensive snapshot testing for format conversions
- The project uses tsup for building, outputting both ESM and CJS formats

## XD Format Syntax

Real example from `tests/output/alpha-bits.xd` (trimmed):

```
## Metadata

title: Alpha-Bits
author: Drew Hodson
copyright: © 2021
description: N/A

## Grid

AHAB..CUD.SERIF
MADAM.ANY.ABODE
PLANE.DIE.NOTON
....TODO.EGO...

## Clues

A1. Captain of the Pequod ~ AHAB
A5. Food for second chance chewing ~ CUD
A8. Font feature ~ SERIF
...
D1. Pc. of concert gear ~ AMP
D2. Conceal ~ HIDE
D3. AAA's counterpart across the pond ~ RAC
...

## Notes

## Design

O { decoration: circle }

O..O..O.O..O..O
...............
...
```

Sections are separated by `## Headers`. Grid uses `.` (or `#`) for black squares, letters for fills. Clues use `A`/`D` prefixes, the body runs to the first ` ~ ` and each further ` ~ ` is another answer.

Special features:

- xdown markup: `{/italic/}`, `{*bold*}`, `{@link | href: url@}`, `{!alt | src: url!}`, `{\literal\}` and more
- The v4 `Rebus:` field (`parser/rebus.ts`) gives keys `|`-separated options (`2=EIGHT|8`), `()` for an empty cell, and links cells with multi-key rules (`12345=CIGAR|PENIS`). Barred grids have a `## Bars` section (`|` left, `-` top, `+` both), which the parser puts on tiles as `bar-left`/`bar-top`. A `## Media` section (`parser/media.ts`) can be anywhere in the file (`JSONToXD` writes it last) and holds URIs by key, for `ref: key` in images and `{%clip%}`s and `ref(key)` in the design. Pre-v4 syntax (repeated rebus keys, `*` squares with `^alt:`, design bars, splits inside answers) isn't read, only warned about


## Development Tips

- When modifying the parser, update both the parser logic and the corresponding TypeScript types
- Format conversion tests use snapshot testing - review snapshots carefully when they change
- The website automatically rebuilds when packages change in dev mode
- Check existing test fixtures in `tests/` directories for format examples
- When writing tests prefer using fixtures instead of writing objects yourself which conform to the interface shapes
- **Round-trip fidelity is a hard problem in this project.** The pipeline xd → AST → xd must produce the same document. New features should always include a full pipeline round-trip test to verify the output matches the original input

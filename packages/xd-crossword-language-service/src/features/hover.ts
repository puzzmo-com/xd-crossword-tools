import { findMedia, type Tile } from "xd-crossword-tools-parser"
import {
  cellsWithChar,
  entriesThrough,
  entryFor,
  entryForClueLine,
  entryPattern,
  fillCount,
  spellEntry,
  textOf,
  tileOptions,
  toRange,
  type Entry,
  type XDDocument,
} from "../document"
import { allMediaRefs } from "../mentions"
import { CLUE_METADATA_KEYS, DESIGN_PROPERTIES, GRID_DEFINITION, METADATA_FIELDS, findSpec, sectionSpec } from "../spec"
import { targetAt } from "../targets"
import type { Hover, Position } from "../types"

const code = (text: string) => "`" + text.replace(/`/g, "'") + "`"
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`

/** A line for an entry: its reference, fill and clue */
function entryLine(doc: XDDocument, entry: Entry) {
  const clue = entry.clueLines[0]
  const body = clue ? textOf(doc, clue.body) : ""
  return `**${entry.reference}** ${code(entryPattern(entry.tiles))}${body ? ` ${body}` : clue ? "" : " _no clue yet_"}`
}

/** What a cell of the grid holds */
function describeTile(doc: XDDocument, tile: Tile | undefined) {
  if (!tile) return "Outside the grid"
  if (tile.type === "blank") return tile.spacer ? "A square which doesn't exist" : "A block"
  if (tile.type === "letter") return tile.unfilled ? "An unfilled square, its letter isn't known yet" : `The letter ${code(tile.letter)}`
  if (tile.type === "rebus") return `The rebus ${code(tile.symbol)}, which holds ${code(tile.word || "()")}`
  const options = tileOptions(tile).map((o) => code(o || "()"))
  const linked = tile.linked
    ? `, linked with ${tile.linked
        .split("")
        .filter((k) => k !== tile.symbol)
        .map(code)
        .join(", ")}`
    : ""
  return `The Schrödinger square ${code(tile.symbol ?? "?")}, which holds ${options.join(" or ")}${linked}`
}

function styleOf(doc: XDDocument, char: string) {
  const rule = doc.json?.design?.styles[char]
  if (!rule) return undefined
  return Object.entries(rule)
    .map(([property, value]) => `${property}: ${value}`)
    .join("; ")
}

function mediaHover(doc: XDDocument, key: string) {
  const uri = findMedia(doc.json?.media, key)
  if (uri === undefined) return `${code(key)} isn't in the Media section`
  const uses = allMediaRefs(doc).filter((r) => r.key === key.toLowerCase()).length
  const shown = uri.length > 80 ? uri.slice(0, 77) + "..." : uri
  const isImage = /^data:image\//.test(uri) || /^https?:\/\/.*\.(png|jpe?g|gif|svg|webp)(\?.*)?$/i.test(uri)
  return [`**${key}** ${code(shown)}`, isImage ? `![${key}](${uri})` : "", `Used ${uses === 1 ? "once" : `${uses} times`}`]
    .filter(Boolean)
    .join("\n\n")
}

export function getHover(doc: XDDocument, pos: Position): Hover | undefined {
  const target = targetAt(doc, pos)
  const json = doc.json
  if (!target || !json) return undefined

  const hover = (contents: string): Hover => ({ contents, range: toRange(target.range) })

  switch (target.kind) {
    case "section": {
      const spec = sectionSpec(target.section.title)
      const size =
        target.section.type === "grid" && json.tiles.length
          ? `\n\n${json.tiles[0].length}×${json.tiles.length}, ${plural(doc.entries.length, "entry")}`
          : ""
      return spec ? hover(`**${spec.name}**\n\n${spec.doc}${size}`) : undefined
    }

    case "cell": {
      const { grid, x, y, char } = target.cell
      const tile = json.tiles[y]?.[x]
      const where = `Row ${y + 1}, column ${x + 1}`
      if (grid === "grid") {
        const { across, down } = entriesThrough(doc, { x, y })
        const style = json.design?.positions[y]?.[x]
        const lines = [
          `${describeTile(doc, tile)} · ${where}`,
          ...[across, down].filter((e): e is Entry => !!e).map((e) => entryLine(doc, e)),
        ]
        if (style && styleOf(doc, style)) lines.push(`Style ${code(style)}: ${code(styleOf(doc, style)!)}`)
        return hover(lines.join("\n\n"))
      }
      if (grid === "start") return hover(`Start ${code(char)} · ${where}\n\nThe Grid has: ${describeTile(doc, tile).toLowerCase()}`)
      if (grid === "bars") {
        const bars: Record<string, string> = {
          "|": "A bar on the left edge",
          "-": "A bar on the top edge",
          "+": "Bars on the left and top edges",
        }
        return hover(`${bars[char] ?? "No bars"} · ${where}`)
      }
      const style = styleOf(doc, char)
      return hover(
        style !== undefined ? `Style ${code(char)}: ${code(style || "no properties")} · ${where}` : `${code(char)} isn't styled · ${where}`,
      )
    }

    case "clue": {
      const entry = entryForClueLine(doc, target.clue)
      if (!entry) return undefined
      const fills = Array.from({ length: fillCount(entry.tiles) }, (_, i) => spellEntry(entry.tiles, i))
      const crossing = entry.cells
        .map((cell) => entriesThrough(doc, cell)[entry.direction === "across" ? "down" : "across"]?.reference)
        .filter((r): r is string => !!r)
      const lines = [
        `**${entry.reference}** ${code(entryPattern(entry.tiles))} · ${plural(entry.tiles.length, "square")}`,
        fills.length > 1 ? `Fills: ${fills.map(code).join(", ")}` : "",
        crossing.length ? `Crosses ${crossing.join(", ")}` : "",
      ]
      return hover(lines.filter(Boolean).join("\n\n"))
    }

    case "clue-metadata": {
      if (target.part !== "key") return undefined
      const spec = findSpec(CLUE_METADATA_KEYS, target.clue.key)
      return spec ? hover(`**^${spec.name}**\n\n${spec.doc}`) : undefined
    }

    case "mention": {
      const entry = entryFor(doc, target.mention.direction, target.mention.number)
      return hover(
        entry
          ? entryLine(doc, entry)
          : `There's no ${target.mention.number}-${target.mention.direction === "across" ? "Across" : "Down"} in the grid`,
      )
    }

    case "metadata-key": {
      const spec = findSpec(METADATA_FIELDS, target.field.key)
      return spec ? hover(`**${spec.name}**\n\n${spec.doc}`) : undefined
    }

    case "rebus-key": {
      const tile = json.tiles.flat().find((t) => (t.type === "rebus" || t.type === "schrodinger") && t.symbol === target.key)
      const cells = cellsWithChar(doc, "grid", target.key).length
      const holds = tile ? describeTile(doc, tile) : `The rebus ${code(target.key)}`
      return hover(`${holds}\n\nIn ${plural(cells, "cell")}`)
    }

    case "media-key":
      return hover(mediaHover(doc, target.key))

    case "media-ref":
      return hover(mediaHover(doc, target.ref.key))

    case "design-selector": {
      if (target.char === GRID_DEFINITION.name) return hover(`**Grid**\n\n${GRID_DEFINITION.doc}`)
      const cells = cellsWithChar(doc, "design", target.char).length
      const style = styleOf(doc, target.char)
      return hover(`Style ${code(target.char)}${style ? `: ${code(style)}` : ""}\n\nIn ${plural(cells, "cell")} of the Design grid`)
    }

    case "design-property": {
      const spec = findSpec(DESIGN_PROPERTIES, target.property)
      if (target.part === "value" && /^ref\(/i.test(target.value))
        return hover(mediaHover(doc, target.value.replace(/^ref\(\s*|\s*\)$/gi, "")))
      return spec ? hover(`**${spec.name}**\n\n${spec.doc}`) : undefined
    }
  }
}

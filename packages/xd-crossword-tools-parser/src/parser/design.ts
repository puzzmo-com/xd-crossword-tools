import type { DesignVariant, EditorDesignRule, SourceRange } from "../types"
import { indexOutsideQuotes, parseDeclarations, serializeDeclarations, splitOutsideQuotes } from "./declarations"

export type DesignStyles = Record<string, Record<string, string>>

/** The definition for properties of the whole grid rather than of a cell, `Grid { line-color: #F5E6A3 }`. It marks no cells */
export const GRID_SELECTOR = "Grid"

/** The properties which go on `Grid`: the lines between cells, the line around the grid, and the fill of every block */
export const GRID_PROPERTIES = ["line-color", "outline-color", "block-color"] as const

/** The modes a design variant can have in xd v4, a reader skips a variant with any other mode */
export const DESIGN_MODES = ["dark", "solved"] as const
export type DesignMode = (typeof DESIGN_MODES)[number]

/**
 * The modes of a `## Design: dark solved` heading, lowercased and in the order written, or undefined when it isn't a
 * design variant's heading
 */
export function designVariantModes(heading: string): string[] | undefined {
  const match = heading.replace(/^##\s*/, "").match(/^design\s*:(.*)$/i)
  return match ? match[1].trim().toLowerCase().split(/\s+/).filter(Boolean) : undefined
}

/**
 * The design's styles for a reader in some modes. It starts from the Design section and applies each variant whose
 * modes all hold, in the spec's order: `dark`, then `solved`, then `dark solved`. A variant overrides only the
 * properties it names, and a property set to `none` is turned off, except `line-color`, where `none` means no lines. A
 * variant with a mode the spec doesn't define is skipped.
 *
 *     designStylesFor(json.design, { dark: prefersDark, solved: isComplete })
 */
export function designStylesFor(
  design: { styles: DesignStyles; variants?: DesignVariant[] },
  state: Partial<Record<DesignMode, boolean>> = {},
): DesignStyles {
  const styles: DesignStyles = Object.fromEntries(Object.entries(design.styles).map(([char, rule]) => [char, { ...rule }]))
  const modeSets = [["dark"], ["solved"], ["dark", "solved"]]

  for (const modes of modeSets) {
    if (!modes.every((mode) => state[mode as DesignMode])) continue
    for (const variant of design.variants || []) {
      const variantModes = [...new Set(variant.modes)].sort()
      if (variantModes.join(" ") !== modes.join(" ")) continue
      for (const [char, rule] of Object.entries(variant.styles)) styles[char] = { ...styles[char], ...rule }
    }
  }

  for (const rule of Object.values(styles)) {
    for (const [key, value] of Object.entries(rule)) {
      if (key !== "line-color" && value.trim().toLowerCase() === "none") delete rule[key]
    }
  }
  return styles
}

/**
 * Parses the style definitions at the top of a `## Design` section, e.g.
 *
 *     O { decoration: circle }
 *     A, B {
 *       background-image: url('data:image/png;base64,iVBORw0KGgo=');
 *       background-size: 2 2
 *     }
 *
 * Selectors are single, case-sensitive, characters, or `Grid` for the whole grid. A selector can be re-opened, which
 * merges in the new properties. A reader ignores a definition whose selector it doesn't know, and those are kept in
 * `styles` (so the file can be written back) and listed in `unknownSelectors`. Lots of tests in xdparser.design.test.ts
 */
export function parseDesignRules(text: string): { styles: DesignStyles; errors: string[]; unknownSelectors: string[] } {
  const styles: DesignStyles = {}
  const errors: string[] = []
  const unknownSelectors: string[] = []

  let i = 0
  while (i < text.length) {
    const open = text.indexOf("{", i)
    if (open === -1) {
      const leftover = text.slice(i).trim()
      if (leftover) errors.push(`Expected a style rule like 'O { decoration: circle }' but got '${leftover}'`)
      break
    }

    const close = indexOutsideQuotes(text, "}", open + 1)
    if (close === -1) {
      errors.push(`A style rule above likely does not have a closing '}'`)
      break
    }

    const selectors = text
      .slice(i, open)
      .split(",")
      .map((s) => s.trim())
    const body = parseDeclarations(text.slice(open + 1, close), { rejectCommas: true })
    errors.push(...body.errors)

    for (const selector of selectors) {
      if (!selector) {
        errors.push(`A style rule is missing its selector character`)
        continue
      }
      if ([...selector].length > 1 && selector !== GRID_SELECTOR && !unknownSelectors.includes(selector)) unknownSelectors.push(selector)
      styles[selector] = { ...styles[selector], ...Object.fromEntries(body.declarations) }
    }

    i = close + 1
  }

  return { styles, errors, unknownSelectors }
}

/**
 * Where the selectors and declarations of style rules are, for an editor. It reads the rules the same way as
 * `parseDesignRules`, and `text` is the section's rule lines joined with (and ending in) newlines.
 *
 * @param text the style rules, as given to `parseDesignRules`
 * @param fileLines the line of the file which each line of `text` came from
 * @param modes for a `## Design: dark` section, its modes
 */
export function designRulePositions(text: string, fileLines: number[], modes?: string[]): EditorDesignRule[] {
  const lineStarts = [0]
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") lineStarts.push(i + 1)

  /** The range of `text` from start to end, which is cut off at the end of the line it starts on */
  const at = (start: number, end: number): SourceRange => {
    let index = lineStarts.length - 1
    while (index > 0 && lineStarts[index] > start) index--
    const lineEnd = index + 1 < lineStarts.length ? lineStarts[index + 1] - 1 : text.length
    return {
      line: fileLines[index] ?? fileLines[fileLines.length - 1] ?? 0,
      start: start - lineStarts[index],
      end: Math.min(end, lineEnd) - lineStarts[index],
    }
  }

  const rules: EditorDesignRule[] = []
  let i = 0
  while (i < text.length) {
    const open = text.indexOf("{", i)
    if (open === -1) break
    const close = indexOutsideQuotes(text, "}", open + 1)
    if (close === -1) break

    const selectors: EditorDesignRule["selectors"] = []
    let partStart = i
    for (const part of text.slice(i, open).split(",")) {
      const char = part.trim()
      const start = partStart + (part.length - part.trimStart().length)
      if (char) selectors.push({ char, range: at(start, start + char.length) })
      partStart += part.length + 1
    }

    const declarations: EditorDesignRule["declarations"] = []
    let declarationStart = open + 1
    for (const declaration of splitOutsideQuotes(text.slice(open + 1, close), ";")) {
      const colon = indexOutsideQuotes(declaration, ":")
      const parsed = parseDeclarations(declaration).declarations[0]
      if (colon !== -1 && parsed) {
        const property = declaration.slice(0, colon)
        const value = declaration.slice(colon + 1)
        const propertyStart = declarationStart + (property.length - property.trimStart().length)
        const valueStart = declarationStart + colon + 1 + (value.length - value.trimStart().length)
        const valueEnd = valueStart + value.trim().length
        declarations.push({
          property: parsed[0],
          value: parsed[1],
          range: at(propertyStart, valueEnd),
          propertyRange: at(propertyStart, propertyStart + property.trim().length),
          valueRange: at(valueStart, valueEnd),
        })
      }
      declarationStart += declaration.length + 1
    }

    rules.push({ ...(modes ? { modes } : {}), selectors, declarations })
    i = close + 1
  }

  return rules
}

/**
 * Writes design styles back out as xd v4 rules in a canonical, compact form: properties which are
 * shared by exactly the same selectors are grouped into one rule.
 *
 *     A { decoration: circle; border-top: true }        A, B, C { decoration: circle }
 *     B { decoration: circle }                     →    A, C { border-top: true }
 *     C { decoration: circle; border-top: true }
 *
 * Selectors keep their characters and order. Each selector has one value per property, so splitting
 * a selector across rules can't change what it means.
 */
export function serializeDesignRules(styles: DesignStyles) {
  const selectors = Object.keys(styles)

  // Which selectors have each 'property: value', in the order they first appear
  const owners = new Map<string, { declaration: [string, string]; selectors: string[] }>()
  for (const selector of selectors) {
    for (const [key, value] of Object.entries(styles[selector])) {
      const id = `${key}\u0000${value}`
      if (!owners.has(id)) owners.set(id, { declaration: [key, value], selectors: [] })
      owners.get(id)!.selectors.push(selector)
    }
  }

  // Declarations with the same set of selectors share a rule
  const rules = new Map<string, { selectors: string[]; declarations: [string, string][] }>()
  for (const { declaration, selectors: owned } of owners.values()) {
    const id = owned.join("\u0000")
    if (!rules.has(id)) rules.set(id, { selectors: owned, declarations: [] })
    rules.get(id)!.declarations.push(declaration)
  }

  // A style with no properties still needs to be declared
  const empty = selectors.filter((selector) => Object.keys(styles[selector]).length === 0)

  return [
    ...[...rules.values()].map((rule) => `${rule.selectors.join(", ")} { ${serializeDeclarations(rule.declarations, { inRule: true })} }`),
    ...empty.map((selector) => `${selector} {}`),
  ].join("\n")
}

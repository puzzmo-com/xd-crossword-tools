import type { DesignVariant } from "../types"
import { indexOutsideQuotes, parseDeclarations, serializeDeclarations } from "./declarations"

export type DesignStyles = Record<string, Record<string, string>>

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
 * properties it names, and a property set to `none` is turned off. A variant with a mode the spec doesn't define is
 * skipped.
 *
 *     designStylesFor(json.design, { dark: prefersDark, solved: isComplete })
 */
export function designStylesFor(design: { styles: DesignStyles; variants?: DesignVariant[] }, state: Partial<Record<DesignMode, boolean>> = {}): DesignStyles {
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
    for (const [key, value] of Object.entries(rule)) if (value.trim().toLowerCase() === "none") delete rule[key]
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
 * Selectors are single, case-sensitive, characters. A selector can be re-opened, which merges in
 * the new properties. Lots of tests in xdparser.design.test.ts
 */
export function parseDesignRules(text: string): { styles: DesignStyles; errors: string[] } {
  const styles: DesignStyles = {}
  const errors: string[] = []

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
      if ([...selector].length > 1) {
        errors.push(`Cannot have a style rule which is longer than one character: got '${selector}' - it needs to fit in a grid cell`)
      }
      styles[selector] = { ...styles[selector], ...Object.fromEntries(body.declarations) }
    }

    i = close + 1
  }

  return { styles, errors }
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
    ...[...rules.values()].map((rule) => `${rule.selectors.join(", ")} { ${serializeDeclarations(rule.declarations)} }`),
    ...empty.map((selector) => `${selector} {}`),
  ].join("\n")
}

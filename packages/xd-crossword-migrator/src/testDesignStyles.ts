import { designStylesFor, type CrosswordJSON } from "xd-crossword-tools-parser"

// For the tests: a design read by a v4 parser and one read by a pre-v4 parser, in the same terms so they can be compared

/** Each style for a light theme, with the dark theme's background as 'dark:background' when it's different */
export const cellStyles = (design: NonNullable<CrosswordJSON["design"]>) => {
  const light = designStylesFor(design)
  const dark = designStylesFor(design, { dark: true })
  return Object.fromEntries(
    Object.entries(light).map(([char, style]) => [
      char,
      dark[char]?.background === style.background ? style : { ...style, "dark:background": dark[char]?.background ?? "none" },
    ]),
  )
}

/**
 * A pre-v4 Puzzmo style in v4 terms, like `cellStyles`: `background: circle` was a circle, `shade` meant `shaded`, and `background-light` and
 * `background-dark` the colors for each theme (Puzzmo's player showed no color in a theme without one)
 */
export const preV4StyleAsV4 = (style: Record<string, string>) => {
  const { "background-light": light, "background-dark": dark, ...rest } = style
  const v4 = Object.fromEntries(
    Object.entries(rest).map(([k, v]) => {
      if (k !== "background") return [k, v]
      const value = v.trim().toLowerCase()
      return value === "circle" ? ["decoration", "circle"] : [k, value === "shade" ? "shaded" : v]
    }),
  )
  if (light !== undefined) v4.background = light
  const darkBackground = dark ?? (light !== undefined ? "none" : undefined)
  if (darkBackground !== undefined && darkBackground !== v4.background) v4["dark:background"] = darkBackground
  return v4
}

/** The style of each styled cell, keyed by 'y,x' */
export const designByCell = (positions: string[][], styles: Record<string, Record<string, string>>) =>
  Object.fromEntries(positions.flatMap((row, y) => row.map((char, x) => [`${y},${x}`, char && styles[char]] as const)).filter(([_, s]) => s))

import React from "react"
import { designImageURI, type CrosswordJSON, type Tile } from "xd-crossword-tools"

type Style = Record<string, string>

export interface StyledSquare {
  row: number
  col: number
  isBlock: boolean
  style: Style
}

export interface DesignColors {
  ink: string
  shaded: string
  circle: string
}

export const lightDesign: DesignColors = { ink: "#16191a", shaded: "#d3d7d6", circle: "#5f686a" }

/** For a whole grid */
export const gridThemes = {
  light: { ...lightDesign, square: "#fff", block: "#16191a", line: "#16191a" },
  dark: { ink: "#eef1f0", shaded: "#535c5e", circle: "#a9b3b3", square: "#2c3234", block: "#0c0e0e", line: "#0c0e0e" },
}

export interface GridColors {
  /** None when the grid has no lines */
  lines?: string
  outline?: string
  block: string
}

/** The colors of the grid's lines, outline and blocks, from its `Grid` definition or the theme's */
export const gridColorsFor = (grid: Style | undefined, theme: { line: string; block: string }): GridColors => {
  const isLineless = grid?.["line-color"]?.trim().toLowerCase() === "none"
  const lines = isLineless ? undefined : (hexOf(grid?.["line-color"]) ?? theme.line)
  return { lines, outline: hexOf(grid?.["outline-color"]) ?? lines, block: hexOf(grid?.["block-color"]) ?? theme.block }
}

/** The squares with a style, from `designStylesFor`'s styles */
export const styledSquares = ({ tiles, design }: CrosswordJSON, styles: Record<string, Style>): StyledSquare[] =>
  tiles.flatMap((row, rowIndex) =>
    row.flatMap((tile, col) => {
      const style = styles[design?.positions[rowIndex]?.[col] ?? ""]
      return style ? [{ row: rowIndex, col, isBlock: tile.type === "blank", style }] : []
    }),
  )

/** Where each tile which `which` picks is */
export const squaresWhere = (tiles: Tile[][], which: (tile: Tile) => boolean) =>
  tiles.flatMap((row, y) => row.flatMap((tile, col) => (which(tile) ? [{ row: y, col }] : [])))

/** A color, or the one for the value which leaves it up to us: `shaded` or `true` */
const colorOf = (value: string | undefined, keyword: string, color: string) =>
  value?.trim().toLowerCase() === keyword ? color : hexOf(value)

const hexOf = (value: string | undefined) => {
  const v = value?.trim().toLowerCase()
  return v?.startsWith("#") ? v : undefined
}

interface LayerProps {
  squares: StyledSquare[]
  media?: CrosswordJSON["media"]
  colors: DesignColors
}

// xd draws the grid in layers: each square's background, its background image, the grid's lines and outline, the circle and
// borders, its number and letter, and then its foreground image. These are for an SVG whose squares are 10 wide.

type OverlayProps = LayerProps & {
  /** For when they're on top of the letters after all, which then show through */
  isOverlay?: boolean
}

/**
 * The outline of some squares as one path. Squares drawn on their own leave a seam between them, where their anti-aliased
 * edges let what's under them show through, unless they line up with the screen's pixels
 */
export const squaresPath = (squares: { row: number; col: number }[]) =>
  squares.map(({ row, col }) => `M${col * 10} ${row * 10}h10v10h-10z`).join("")

/** Each square's background, and the image under its letter */
export const DesignBackgrounds = ({ squares, media, colors, isOverlay }: OverlayProps) => {
  // On top of the letters a background is blended with what's under it, so that they show through
  const fills = new Map<string, { fill: string; isBlended: boolean; squares: StyledSquare[] }>()
  for (const square of squares) {
    const fill = colorOf(square.style.background, "shaded", colors.shaded)
    const isBlended = !!isOverlay && !square.isBlock
    if (!fill) continue
    const group = fills.get(`${fill} ${isBlended}`) ?? { fill, isBlended, squares: [] }
    fills.set(`${fill} ${isBlended}`, { ...group, squares: [...group.squares, square] })
  }
  return (
    <>
      {[...fills].map(([key, { fill, isBlended, squares }]) => (
        <path key={key} d={squaresPath(squares)} fill={fill} style={isBlended ? { mixBlendMode: "multiply" } : undefined} />
      ))}
      {squares.map((square) => (
        <DesignImage
          key={`${square.row}-${square.col}`}
          square={square}
          media={media}
          layer="background"
          blend={isOverlay && !square.isBlock}
        />
      ))}
    </>
  )
}

/** The lines between the squares, and the outline around them. A spacer isn't a square, so it has none */
export const GridLines = ({ tiles, lines, outline, width }: { tiles: Tile[][]; lines?: string; outline?: string; width: number }) => {
  const isSquare = (row: number, col: number) => {
    const tile = tiles[row]?.[col]
    return !!tile && !(tile.type === "blank" && tile.spacer)
  }
  // Each edge is a square's top or left, and the edge of the grid is the bottom or right of one past the end
  const [inside, outside]: [string[], string[]] = [[], []]
  for (let row = 0; row <= tiles.length; row++) {
    for (let col = 0; col <= (tiles[0]?.length ?? 0); col++) {
      const here = isSquare(row, col)
      const edges = [
        [isSquare(row - 1, col), `M${col * 10} ${row * 10}h10`],
        [isSquare(row, col - 1), `M${col * 10} ${row * 10}v10`],
      ] as const
      for (const [there, path] of edges) {
        if (here && there) inside.push(path)
        else if (here || there) outside.push(path)
      }
    }
  }
  return (
    <g fill="none" strokeWidth={width}>
      {lines && <path d={inside.join("")} stroke={lines} />}
      {outline && <path d={outside.join("")} stroke={outline} strokeLinecap="square" />}
    </g>
  )
}

/** Circles and borders */
export const DesignMarks = ({ squares, colors }: Omit<LayerProps, "media">) => (
  <>
    {squares.map(({ row, col, style }) => {
      const [x, y] = [col * 10, row * 10]
      const top = colorOf(style["border-top"], "true", colors.ink)
      const left = colorOf(style["border-left"], "true", colors.ink)
      const isCircled = style.decoration?.trim().toLowerCase() === "circle"
      const circle = hexOf(style["decoration-color"])
      return (
        <g key={`${row}-${col}`} fill="none">
          {isCircled && <circle cx={x + 5} cy={y + 5} r={4.5} stroke={circle ?? colors.circle} strokeWidth={circle ? 0.5 : 0.25} />}
          {top && <path d={`M${x} ${y}h10`} stroke={top} strokeWidth={0.8} strokeLinecap="square" />}
          {left && <path d={`M${x} ${y}v10`} stroke={left} strokeWidth={0.8} strokeLinecap="square" />}
        </g>
      )
    })}
  </>
)

/** What goes under a square's letter, for one on its own */
export const DesignUnderLetters = (props: LayerProps) => (
  <>
    <DesignBackgrounds {...props} />
    <DesignMarks {...props} />
  </>
)

export const DesignOverLetters = ({ squares, media }: Omit<LayerProps, "colors">) => (
  <>
    {squares.map((square) => (
      <DesignImage key={`${square.row}-${square.col}`} square={square} media={media} layer="foreground" />
    ))}
  </>
)

interface DesignImageProps {
  square: StyledSquare
  media?: CrosswordJSON["media"]
  layer: "background" | "foreground"
  blend?: boolean
}

const DesignImage = ({ square: { row, col, style }, media, layer, blend }: DesignImageProps) => {
  const uri = designImageURI(style[`${layer}-image`] ?? "", media)
  if (!uri) return null
  const [width, height] = imageSize(style[`${layer}-size`])
  // Stretched to its squares, the same as Puzzmo does
  return (
    <image
      href={uri}
      x={col * 10}
      y={row * 10}
      width={width * 10}
      height={height * 10}
      preserveAspectRatio="none"
      style={blend ? { mixBlendMode: "multiply" } : undefined}
    />
  )
}

/** How many squares wide and high an image is, from `2 2` */
export const imageSize = (size: string | undefined): [width: number, height: number] => {
  const [width, height] = (size ?? "").trim().split(/\s+/).map(Number)
  return [width || 1, height || width || 1]
}

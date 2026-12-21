import React from "react"
import { designImageURI, type CrosswordJSON } from "xd-crossword-tools"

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
  light: { ...lightDesign, square: "#fff", block: "#16191a" },
  dark: { ink: "#eef1f0", shaded: "#535c5e", circle: "#a9b3b3", square: "#2c3234", block: "#0c0e0e" },
}

/** The squares with a style, from `designStylesFor`'s styles */
export const styledSquares = ({ tiles, design }: CrosswordJSON, styles: Record<string, Style>): StyledSquare[] =>
  tiles.flatMap((row, rowIndex) =>
    row.flatMap((tile, col) => {
      const style = styles[design?.positions[rowIndex]?.[col] ?? ""]
      return style ? [{ row: rowIndex, col, isBlock: tile.type === "blank", style }] : []
    }),
  )

/** A color, or the one for the value which leaves it up to us: `shaded` or `true` */
const colorOf = (value: string | undefined, keyword: string, color: string) => {
  const v = value?.trim().toLowerCase()
  return v === keyword ? color : v?.startsWith("#") ? v : undefined
}

interface LayerProps {
  squares: StyledSquare[]
  media?: CrosswordJSON["media"]
  colors: DesignColors
}

// xd says what's drawn in which order: a square's background, its background image, the circle and borders, its number and
// letter, and then its foreground image. These are for an SVG whose squares are 10 wide.

/** `isOverlay` is for when they're on top of the letters after all, which then show through */
export const DesignUnderLetters = ({ squares, media, colors, isOverlay }: LayerProps & { isOverlay?: boolean }) => (
  <>
    {squares.map(({ row, col, isBlock, style }) => {
      const fill = colorOf(style.background, "shaded", colors.shaded)
      if (!fill) return null
      const blend = isOverlay && !isBlock ? ({ mixBlendMode: "multiply" } as const) : undefined
      return <rect key={`${row}-${col}`} x={col * 10 + 0.2} y={row * 10 + 0.2} width={9.6} height={9.6} fill={fill} style={blend} />
    })}
    {squares.map((square) => (
      <DesignImage
        key={`${square.row}-${square.col}`}
        square={square}
        media={media}
        layer="background"
        blend={isOverlay && !square.isBlock}
      />
    ))}
    {squares.map(({ row, col, style }) => {
      const [x, y] = [col * 10, row * 10]
      const top = colorOf(style["border-top"], "true", colors.ink)
      const left = colorOf(style["border-left"], "true", colors.ink)
      const isCircled = style.decoration?.trim().toLowerCase() === "circle"
      const circle = colorOf(style["decoration-color"], "", "")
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

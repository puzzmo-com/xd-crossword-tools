import React, { use, useRef, useState } from "react"
import { designImageRef, designImageURI, GRID_SELECTOR, type CrosswordJSON, type DesignMode } from "xd-crossword-tools"

import { DesignOverLetters, DesignUnderLetters, gridThemes, imageSize } from "../../components/DesignLayers"
import { RootContext } from "../../components/RootContext"
import {
  addImage,
  changeSquares,
  resetProperties,
  setGridProperties,
  setImage,
  setLook,
  setProperties,
  squaresWith,
  styleLayers,
  styleLooks,
  type Square,
} from "../../utils/editDesign"
import { Choice, ColorInput, Field } from "./controls"

type Design = NonNullable<CrosswordJSON["design"]>
type Style = Record<string, string | undefined>
/** Edits one of the styles which the selected squares need */
type Change = (xd: string, char: string) => string

interface StyleInspectorProps {
  selection: Square[]
  design: Design
  styles: Record<string, Record<string, string>>
  media: CrosswordJSON["media"]
  /** The variant which is being changed, or none for the design itself */
  modes: DesignMode[]
  onSelect: (squares: Square[]) => void
  onClear: () => void
}

/** How the selected squares look */
export const StyleInspector = ({ selection, design, styles, media, modes, onSelect, onClear }: StyleInspectorProps) => {
  const { editXD } = use(RootContext)
  const chars = [...new Set(selection.map(([row, col]) => design.positions[row]?.[col] || undefined))]
  const layers = chars.map((char) => (char === undefined ? { own: {}, inherited: {} } : styleLayers(design, char, modes)))
  const looks = chars.map((char): Style => styles[char ?? ""] ?? {})

  const change = (edit: Change, group?: string) => editXD((xd) => changeSquares(xd, selection, edit), group)

  // A color picker changes as it's dragged, which is undone as one change
  const set = (changes: Style) =>
    change((xd, char) => setProperties(xd, char, changes, modes), `${Object.keys(changes)} ${modes} ${JSON.stringify(selection)}`)

  /** In a variant, what it changes can go back to how the design has it */
  const overrides = modes.length ? [...new Set(layers.flatMap(({ own }) => Object.keys(own)))] : []
  const reset = (...properties: string[]) =>
    properties.some((p) => overrides.includes(p)) ? () => change((xd, char) => resetProperties(xd, char, properties, modes)) : undefined

  const matching = chars.length === 1 && chars[0] !== undefined ? squaresWith(design, chars[0]) : []

  /** What's set here isn't what everyone sees when a variant has its own */
  const note = (...properties: string[]) => {
    if (modes.length) return undefined
    const variants = (design.variants ?? []).filter(({ styles }) =>
      chars.some((char) => properties.some((p) => p in (styles[char ?? ""] ?? {}))),
    )
    const names = new Set(variants.map((v) => [...v.modes].sort().join(" and ")))
    return names.size ? `Different when ${[...names].join(", or ")}` : undefined
  }

  const field = { looks, set, reset, note }

  return (
    <div className="inspector">
      <div className="inspector-header">
        <h2>{countOf(selection.length)}</h2>
        {modes.length === 0 && chars.some((char) => char !== undefined) && (
          <button type="button" onClick={onClear}>
            Clear
          </button>
        )}
        {overrides.length > 0 && (
          <button type="button" onClick={reset(...overrides)}>
            Reset all
          </button>
        )}
      </div>

      {matching.length > selection.length && (
        <button type="button" className="inspector-matching" onClick={() => onSelect(matching)}>
          Select all {matching.length} like {selection.length === 1 ? "this" : "these"}
        </button>
      )}

      {modes.length === 0 ? (
        <Looks
          title="Same as"
          design={design}
          styles={styles}
          media={media}
          current={chars.length === 1 ? chars[0] : undefined}
          onPick={(char) => editXD((xd) => setLook(xd, selection, char))}
        />
      ) : (
        <p className="inspector-modes">Changes here only apply {describeModes(modes)}.</p>
      )}

      <CircleField {...field} />
      <ColorField label="Background" property="background" keyword={["shaded", "Shaded"]} color="#FFD75F" {...field} />
      <ColorField label="Letter" property="color" off="Default" color="#0D5526" {...field} />
      <ColorField label="Top line" property="border-top" keyword={["true", "Plain"]} color="#B3261E" {...field} />
      <ColorField label="Left line" property="border-left" keyword={["true", "Plain"]} color="#B3261E" {...field} />
      <ImageField layer="background" {...{ media, modes, change }} {...field} />
      <ImageField layer="foreground" {...{ media, modes, change }} {...field} />
    </div>
  )
}

interface GridFieldsProps {
  design: Design
  styles: Record<string, Record<string, string>>
  modes: DesignMode[]
}

/** The colors of the whole grid, which are on no square */
export const GridFields = ({ design, styles, modes }: GridFieldsProps) => {
  const { editXD } = use(RootContext)
  const { own } = styleLayers(design, GRID_SELECTOR, modes)
  const variants = design.variants ?? []

  const field: FieldProps = {
    looks: [styles[GRID_SELECTOR] ?? {}],
    set: (changes) => editXD((xd) => setGridProperties(xd, changes, modes), `${GRID_SELECTOR} ${Object.keys(changes)} ${modes}`),
    reset: (...properties) =>
      modes.length && properties.some((p) => p in own)
        ? () => editXD((xd) => resetProperties(xd, GRID_SELECTOR, properties, modes))
        : undefined,
    note: (...properties) => {
      if (modes.length) return undefined
      const names = variants.filter((v) => properties.some((p) => p in (v.styles[GRID_SELECTOR] ?? {}))).map((v) => v.modes.join(" and "))
      return names.length ? `Different when ${[...new Set(names)].join(", or ")}` : undefined
    },
  }

  return (
    <section className="inspector-grid" aria-label="The whole grid">
      <h3>The whole grid</h3>
      {modes.length > 0 && <p className="inspector-modes">Changes here only apply {describeModes(modes)}.</p>}
      <ColorField label="Lines" property="line-color" off="Default" keyword={["none", "None"]} color="#5F686A" {...field} />
      <ColorField label="Outline" property="outline-color" off="Same as lines" color="#1F4E9C" {...field} />
      <ColorField label="Blocks" property="block-color" off="Default" color="#1F4E9C" {...field} />
    </section>
  )
}

const countOf = (squares: number) => `${squares} square${squares === 1 ? "" : "s"}`

/** "in a dark theme, once the puzzle is solved" */
const describeModes = (modes: DesignMode[]) =>
  modes.map((mode) => (mode === "dark" ? "in a dark theme" : "once the puzzle is solved")).join(", ")

/** "circled, #FFD75F background", for what's only drawn otherwise */
export const describeStyle = (style: Style) =>
  [
    isCircled(style) && (style["decoration-color"] ? `${style["decoration-color"]} circle` : "circled"),
    style.background && (style.background.startsWith("#") ? `${style.background} background` : style.background),
    style.color && `${style.color} letter`,
    style["border-top"] && "top line",
    style["border-left"] && "left line",
    (style["background-image"] || style["foreground-image"]) && "image",
  ]
    .filter(Boolean)
    .join(", ")

const isCircled = (style: Style) => style.decoration?.trim().toLowerCase() === "circle"

interface LooksProps {
  title: string
  design: Design
  styles: Record<string, Record<string, string>>
  media: CrosswordJSON["media"]
  isDark?: boolean
  /** The one which the squares have now */
  current?: string
  onPick: (char: string, squares: Square[]) => void
}

/** Each of the looks in the puzzle, drawn on a square */
export const Looks = ({ title, design, styles, media, isDark, current, onPick }: LooksProps) => {
  const theme = gridThemes[isDark ? "dark" : "light"]
  const chars = Object.entries(styleLooks(design)).flatMap(([char, look]) => (look && squaresWith(design, char).length ? [char] : []))
  if (!chars.length) return null

  return (
    <div className="looks" role="group" aria-label={title}>
      <span className="muted">{title}</span>
      {chars.map((char) => {
        const style = styles[char] ?? {}
        const squares = [{ row: 0, col: 0, isBlock: false, style }]
        const description = describeStyle(style) || "plain, for now"
        return (
          <button
            key={char}
            type="button"
            aria-pressed={char === current}
            aria-label={description}
            title={description}
            onClick={() => onPick(char, squaresWith(design, char))}
          >
            <svg viewBox="0 0 10 10" aria-hidden>
              <rect width={10} height={10} fill={theme.square} />
              <DesignUnderLetters squares={squares} media={media} colors={theme} />
              <text x={5} y={7.4} fontSize={6.6} textAnchor="middle" fill={style.color ?? theme.ink}>
                A
              </text>
              <DesignOverLetters squares={squares} media={media} />
            </svg>
          </button>
        )
      })}
    </div>
  )
}

interface FieldProps {
  /** Each different look that the squares have, which only have one value to show when they're all the same */
  looks: Style[]
  set: (changes: Style) => void
  reset: (...properties: string[]) => (() => void) | undefined
  note: (...properties: string[]) => string | undefined
}

/** What all of the squares have, or undefined when they aren't the same */
const shared = <T,>(looks: Style[], read: (style: Style) => T) => {
  const [first, ...others] = looks.map(read)
  return others.every((value) => value === first) ? first : undefined
}

const CircleField = ({ looks, set, reset, note }: FieldProps) => {
  const choice = shared(looks, (style) => (!isCircled(style) ? "off" : style["decoration-color"] ? "color" : "plain"))

  return (
    <Field label="Circle" onReset={reset("decoration", "decoration-color")} note={note("decoration", "decoration-color")}>
      <Choice
        label="Circle"
        options={[["off", "None"], ["plain", "Plain"], ["color", "Color"]]} // prettier-ignore
        value={choice}
        onChange={(value) =>
          set({ decoration: value === "off" ? undefined : "circle", "decoration-color": value === "color" ? "#B3261E" : undefined })
        }
      />
      {choice === "color" && (
        <ColorInput
          label="Circle"
          value={shared(looks, (style) => style["decoration-color"])}
          onChange={(color) => set({ "decoration-color": color })}
        />
      )}
    </Field>
  )
}

interface ColorFieldProps extends FieldProps {
  label: string
  property: string
  /** What not having the property is called */
  off?: string
  /** A value which leaves the color up to whoever draws it */
  keyword?: [value: string, name: string]
  /** To start with */
  color: string
}

const ColorField = ({ label, property, off = "None", keyword, color, looks, set, reset, note }: ColorFieldProps) => {
  const choice = shared(looks, (style) => {
    const value = style[property]?.trim().toLowerCase()
    return !value ? "off" : value === keyword?.[0] ? "keyword" : "color"
  })

  return (
    <Field label={label} onReset={reset(property)} note={note(property)}>
      <Choice
        label={label}
        options={[["off", off], ...(keyword ? ([["keyword", keyword[1]]] as const) : []), ["color", "Color"]]}
        value={choice}
        onChange={(picked) => set({ [property]: picked === "off" ? undefined : picked === "keyword" ? keyword?.[0] : color })}
      />
      {choice === "color" && (
        <ColorInput
          label={label}
          value={shared(looks, (style) => style[property]?.trim())}
          onChange={(value) => set({ [property]: value })}
        />
      )}
    </Field>
  )
}

/** Bigger than this and the file would be hard to do anything with */
const LARGEST_IMAGE = 1_000_000

interface ImageFieldProps extends FieldProps {
  layer: "background" | "foreground"
  media: CrosswordJSON["media"]
  modes: DesignMode[]
  change: (edit: Change) => void
}

const ImageField = ({ layer, media, modes, change, looks, set, reset, note }: ImageFieldProps) => {
  const { setImportError } = use(RootContext)
  const file = useRef<HTMLInputElement>(null)
  const property = `${layer}-image` as const
  const value = shared(looks, (style) => style[property])
  const isMixed = value === undefined && looks.some((style) => style[property])
  const ref = value === undefined ? undefined : designImageRef(value)?.toLowerCase()
  const uri = value === undefined ? undefined : designImageURI(value, media)

  // The address is typed here first, as there isn't one to put in the file yet
  const [address, setAddress] = useState<string | null>(null)
  const isAddress = address !== null || (value !== undefined && ref === undefined)

  const setTo = (image: string | undefined) => change((xd, char) => setImage(xd, char, property, image, modes))

  const handleFile = async (picked: File) => {
    if (picked.size > LARGEST_IMAGE) {
      setImportError(
        `${picked.name} is ${(picked.size / 1_000_000).toFixed(1)} MB. The image goes inside the xd file, so it needs to be under 1 MB.`,
      )
      return
    }
    const data = await readDataURI(picked)
    setAddress(null)
    change((xd, char) => {
      const added = addImage(xd, picked.name, data)
      return setImage(added.xd, char, property, `ref(${added.key})`, modes)
    })
  }

  const saveAddress = () => {
    if (address === null) return
    const url = address.trim()
    if (url && url !== uri) setTo(`url('${url.replace(/[\\']/g, "\\$&")}')`)
    setAddress(null)
  }

  const [width, height] = imageSize(shared(looks, (style) => style[`${layer}-size`]))
  const setSize = (w: number, h: number) => set({ [`${layer}-size`]: w === 1 && h === 1 ? undefined : `${w} ${h}` })
  const images = Object.keys(media ?? {}).filter(
    (key) => key === ref || !/^data:(audio|video)|\.(mp3|m4a|wav|ogg|mp4|webm|mov)$/i.test(media![key]),
  )
  const name = layer === "background" ? "Image under the letter" : "Image over the letter"

  return (
    <Field label={name} onReset={reset(property, `${layer}-size`)} note={note(property, `${layer}-size`)}>
      <div className="image-source">
        {uri && <img src={uri} alt="" />}
        <select
          aria-label={name}
          value={isAddress ? "address" : ref !== undefined ? `ref ${ref}` : isMixed ? "mixed" : "off"}
          onChange={(e) => {
            const choice = e.target.value
            setAddress(choice === "address" ? "" : null)
            if (choice === "off") setTo(undefined)
            else if (choice.startsWith("ref ")) setTo(`ref(${choice.slice(4)})`)
          }}
        >
          {isMixed && (
            <option value="mixed" disabled>
              Mixed
            </option>
          )}
          <option value="off">None</option>
          {images.map((key) => (
            <option key={key} value={`ref ${key}`}>
              {key}
            </option>
          ))}
          <option value="address">Web address</option>
        </select>
        <button type="button" onClick={() => file.current?.click()}>
          Choose file
        </button>
        <input
          ref={file}
          type="file"
          hidden
          accept="image/*"
          onChange={(e) => {
            const picked = e.target.files?.[0]
            if (picked) handleFile(picked)
            e.target.value = ""
          }}
        />
      </div>

      {isAddress && (
        <input
          type="text"
          className="image-address"
          aria-label="The image's address"
          placeholder="https://"
          spellCheck={false}
          autoFocus={address === ""}
          value={address ?? uri ?? ""}
          onChange={(e) => setAddress(e.target.value)}
          onBlur={saveAddress}
          onKeyDown={(e) => e.key === "Enter" && saveAddress()}
        />
      )}

      {value !== undefined && (
        <div className="image-size">
          <input
            type="number"
            aria-label="Squares wide"
            min={1}
            max={99}
            value={width}
            onChange={(e) => setSize(Number(e.target.value) || 1, height)}
          />
          by
          <input
            type="number"
            aria-label="Squares high"
            min={1}
            max={99}
            value={height}
            onChange={(e) => setSize(width, Number(e.target.value) || 1)}
          />
          squares
        </div>
      )}
    </Field>
  )
}

const readDataURI = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

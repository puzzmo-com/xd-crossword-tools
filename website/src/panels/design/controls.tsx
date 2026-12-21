import React, { useId, useState } from "react"

interface ChoiceProps<T extends string> {
  label: string
  options: (readonly [value: T, name: string])[]
  /** Undefined when it's for a few things which aren't the same */
  value: T | undefined
  onChange: (value: T) => void
}

/** A few options in a row, one of which is on */
export const Choice = <T extends string>({ label, options, value, onChange }: ChoiceProps<T>) => {
  const name = useId()
  return (
    <div className="choice" role="radiogroup" aria-label={label}>
      {options.map(([option, title]) => (
        <label key={option}>
          <input type="radio" name={name} checked={option === value} onChange={() => onChange(option)} />
          <span>{title}</span>
        </label>
      ))}
    </div>
  )
}

const isColor = (value: string) => /^#([0-9a-f]{2}){3,4}$/i.test(value)

interface ColorInputProps {
  label: string
  /** Undefined when it's for a few things which aren't the same */
  value: string | undefined
  onChange: (color: string) => void
}

/** A color, from the browser's picker or typed. Typing can give it an alpha channel, which the picker then keeps */
export const ColorInput = ({ label, value = "", onChange }: ColorInputProps) => {
  const [text, setText] = useState<string | null>(null)

  return (
    <span className="color-input">
      <input
        type="color"
        aria-label={`${label} color`}
        value={value.slice(0, 7).toLowerCase() || "#ffffff"}
        onChange={(e) => {
          setText(null)
          onChange(e.target.value.toUpperCase() + value.slice(7))
        }}
      />
      <input
        type="text"
        aria-label={`${label} color, as #RRGGBB or #RRGGBBAA`}
        aria-invalid={text !== null && !isColor(text)}
        spellCheck={false}
        maxLength={9}
        placeholder="Mixed"
        value={text ?? value}
        onChange={(e) => {
          setText(e.target.value)
          if (isColor(e.target.value)) onChange(e.target.value.toUpperCase())
        }}
        onBlur={() => setText(null)}
      />
    </span>
  )
}

/** A property's row in the inspector */
export const Field = ({
  label,
  note,
  onReset,
  children,
}: React.PropsWithChildren<{ label: string; note?: string; onReset?: () => void }>) => (
  <div className="field">
    <span className="field-label">
      {label}
      {onReset && (
        <button type="button" onClick={onReset} title="Go back to what it is without this">
          Reset
        </button>
      )}
    </span>
    <div className="field-controls">
      {children}
      {note && <span className="field-note">{note}</span>}
    </div>
  </div>
)

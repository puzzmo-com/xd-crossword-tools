import React from "react"
import { JsonView, defaultStyles } from "react-json-view-lite"
import "react-json-view-lite/dist/index.css"

const style = {
  ...defaultStyles,
  container: "json",
  label: "json-label",
  clickableLabel: "json-label json-clickable",
  stringValue: "json-string",
  numberValue: "json-number",
  booleanValue: "json-number",
  nullValue: "json-muted",
  undefinedValue: "json-muted",
  otherValue: "json-muted",
  punctuation: "json-muted",
}

// These are most of the file, and the first thing you'd want to close
const large = ["tiles", "clues", "editorInfo", "metaDisplay"]
const expandPuzzle = (level: number, _value: unknown, field?: string) => !(level === 1 && large.includes(field ?? ""))

export const JSONPanel = React.memo(({ data, expand = expandPuzzle }: { data: object; expand?: (level: number, value: unknown) => boolean }) => (
  <JsonView data={data} clickToExpandNode shouldExpandNode={expand} style={style} />
))

import { xdownToPlainText, type CrosswordJSON } from "xd-crossword-tools"

/** Metadata values are xdown in xd v4, so flatten them for places which only take plain text */
export const plainMeta = (crosswordJSON: CrosswordJSON, key: string) => {
  const display = crosswordJSON.metaDisplay?.[key]
  return display ? xdownToPlainText(display) : crosswordJSON.meta[key]
}

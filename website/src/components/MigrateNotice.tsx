import React, { use } from "react"
import { migrateXDToV4, type CrosswordJSON } from "xd-crossword-tools"
import { RootContext } from "./RootContext"

export const isPreV4 = (crosswordJSON: CrosswordJSON | null) => !!crosswordJSON?.report.warnings.some((w) => w.type === "deprecation")

/** Offers to rewrite the file as v4, when the parser found older syntax in it */
export const MigrateNotice = () => {
  const { crosswordJSON, editXD } = use(RootContext)
  if (!isPreV4(crosswordJSON)) return null

  return (
    <div className="notice">
      <span>This file has syntax from before xd v4.</span>
      <button type="button" onClick={() => editXD((xd) => migrateXDToV4(xd))}>
        Migrate to v4
      </button>
    </div>
  )
}

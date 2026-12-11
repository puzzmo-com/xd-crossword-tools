import { createContext, useEffect, useMemo, useState } from "react"
import lzstring, { decompressFromEncodedURIComponent } from "lz-string"

import React from "react"

import { CrosswordJSON, editorInfoAtCursor, PositionInfo } from "xd-crossword-tools"
import type { Diagnostic } from "xd-crossword-language-service"
import { xdService } from "../languageService"

import { defaultExampleXD } from "../exampleXDs"
// eslint-disable-next-line no-var
var scopeResult = {}

export const RootContext = createContext<{
  xd: string
  setXD: (str: string) => void

  crosswordJSON: CrosswordJSON | null
  editorInfo: ReturnType<typeof editorInfoAtCursor> | null
  lastFileContext: { content: string | object; filename: string } | null
  setLastFileContext: (file: { content: string | object; filename: string }) => void

  /** Everything the language service finds in the file */
  diagnostics: Diagnostic[]
  cursorInfo: PositionInfo | null
  setCursorInfo: (info: PositionInfo | null) => void
}>({
  xd: "",
  setXD: () => {},

  crosswordJSON: null,
  editorInfo: null,

  lastFileContext: null,
  setLastFileContext: () => {},

  diagnostics: [],
  cursorInfo: null,
  setCursorInfo: () => {},
})

export const getScopeResult = () => scopeResult

export const RootProvider = ({ children }: React.PropsWithChildren<object>) => {
  const [xd, setXD] = useState(() => {
    const fromParams = new URLSearchParams(document.location.search).get("xd")
    const localData = localStorage.getItem("xd")
    return fromParams ? decompressFromEncodedURIComponent(fromParams) : localData || defaultExampleXD.xd
  })

  // The language service reads the file in strict mode with the editor info, the same as the editor needs
  const [crosswordJSON, editorInfo, diagnostics] = useMemo(() => {
    const state = xdService.getDocument(xd).json ?? null
    return [state, state && editorInfoAtCursor(state), xdService.getDiagnostics(xd)] as const
  }, [xd])

  const [lastFileContext, setLastFileContext] = useState<{ content: string | object; filename: string } | null>(null)
  const [cursorInfo, setCursorInfo] = useState<PositionInfo | null>(null)

  useEffect(() => {
    if (xd !== defaultExampleXD.xd) localStorage.setItem("xd", xd)

    const options = new URLSearchParams(document.location.search)
    if (xd !== defaultExampleXD.xd) {
      options.set("xd", lzstring.compressToEncodedURIComponent(xd))
    } else {
      options.delete("xd")
    }

    const queryString = options.toString()
    const newUrl = `${document.location.origin}${document.location.pathname}${queryString ? `?${queryString}` : ""}`
    window.history.replaceState({}, "", newUrl)
  }, [xd])

  return (
    <RootContext.Provider
      value={{
        xd,
        setXD,
        crosswordJSON,
        editorInfo,
        lastFileContext,
        setLastFileContext,
        diagnostics,
        cursorInfo,
        setCursorInfo,
      }}
    >
      {children}
    </RootContext.Provider>
  )
}

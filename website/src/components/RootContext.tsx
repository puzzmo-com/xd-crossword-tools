import React, { createContext, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from "lz-string"
import * as monaco from "monaco-editor/esm/vs/editor/editor.api"

import { CrosswordJSON, editorInfoAtCursor, fileToXD, PositionInfo } from "xd-crossword-tools"
import { decode } from "xd-crossword-tools/src/vendor/puzjs"
import type { Diagnostic } from "xd-crossword-language-service"
import { xdService } from "../languageService"

import { defaultExampleXD } from "../exampleXDs"

/** The file which the xd in the editor was converted from */
interface FileContext {
  content: string | object
  filename: string
}

/** Zero-based, as the language service has it */
interface CursorPosition {
  line: number
  character: number
}

interface RootState {
  xd: string
  setXD: (str: string) => void
  /**
   * Changes the xd as an edit in the editor, so that it can be undone and the cursor stays where it is. Edits with the
   * same group, like each color while one is being picked, are undone together
   */
  editXD: (edit: (xd: string) => string, group?: string) => void
  undo: () => void
  redo: () => void
  /** Converts the first of some crossword files to xd, and puts that in the editor */
  openFiles: (files: File[]) => Promise<void>

  crosswordJSON: CrosswordJSON | null
  editorInfo: ReturnType<typeof editorInfoAtCursor> | null
  lastFileContext: FileContext | null

  /** Everything the language service finds in the file */
  diagnostics: Diagnostic[]
  cursor: CursorPosition
  setCursor: (position: CursorPosition) => void
  /** What the cursor is on */
  cursorInfo: PositionInfo | null

  /** Set by the editor when it mounts, so that other bits of the page can move its cursor */
  editorRef: React.RefObject<monaco.editor.IStandaloneCodeEditor | null>

  importError: string | null
  setImportError: (message: string | null) => void
}

/** Past this the puzzle isn't in the page's link, it'd be too long to share and slow to change on each key press */
const LONGEST_LINK = 100_000

export const RootContext = createContext<RootState>(null as unknown as RootState)

export const RootProvider = ({ children }: React.PropsWithChildren<object>) => {
  const [xd, setXD] = useState(() => {
    const fromParams = new URLSearchParams(document.location.search).get("xd")
    const localData = localStorage.getItem("xd")
    return (fromParams && decompressFromEncodedURIComponent(fromParams)) || localData || defaultExampleXD.xd
  })

  // The language service reads the file in strict mode with the editor info, the same as the editor needs
  const [crosswordJSON, editorInfo, diagnostics] = useMemo(() => {
    const state = xdService.getDocument(xd).json ?? null
    return [state, state && editorInfoAtCursor(state), xdService.getDiagnostics(xd)] as const
  }, [xd])

  const [lastFileContext, setLastFileContext] = useState<FileContext | null>(null)
  const [cursor, setCursor] = useState<CursorPosition>({ line: 0, character: 0 })
  const [importError, setImportError] = useState<string | null>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)

  const cursorInfo = useMemo(() => editorInfo?.(cursor.line, cursor.character) ?? null, [editorInfo, cursor])

  const lastGroup = useRef<string | undefined>(undefined)
  const editXD = useCallback((edit: (xd: string) => string, group?: string) => {
    const editor = editorRef.current
    const model = editor?.getModel()
    if (!editor || !model) return

    // From the editor, not React's state: a drag can make a few edits between renders
    const before = model.getValue()
    let after = before
    try {
      after = edit(before)
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "That edit can't be made to this file")
    }
    if (after === before) return

    // Only what's different, so that the rest of the file keeps its place
    let start = 0
    while (start < before.length && before[start] === after[start]) start++
    let end = 0
    while (end < Math.min(before.length, after.length) - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++
    // An emoji is two of these, which can't be split up
    if (/[\uD800-\uDBFF]/.test(before[start - 1] ?? "")) start--
    if (/[\uDC00-\uDFFF]/.test(before[before.length - end] ?? "")) end--

    const range = monaco.Range.fromPositions(model.getPositionAt(start), model.getPositionAt(before.length - end))
    if (!group || group !== lastGroup.current) editor.pushUndoStop()
    lastGroup.current = group
    editor.executeEdits("site", [{ range, text: after.slice(start, after.length - end) }])
    editor.revealLineInCenterIfOutsideViewport(range.startLineNumber)
  }, [])

  // The editor takes the focus for these, and then the next key would be typed into the file
  const runInEditor = useCallback((command: "undo" | "redo") => {
    const focused = document.activeElement as HTMLElement | null
    editorRef.current?.trigger("site", command, null)
    focused?.focus({ preventScroll: true })
  }, [])
  const undo = useCallback(() => runInEditor("undo"), [runInEditor])
  const redo = useCallback(() => runInEditor("redo"), [runInEditor])

  const openFiles = useCallback(async ([file]: File[]) => {
    try {
      const { xd, format } = await fileToXD(file.name, file)
      setXD(xd)
      setImportError(null)

      // An .xd is already in the editor. A .puz is binary, so show what's decoded from it
      if (format === "xd") setLastFileContext(null)
      else if (format === "puz") setLastFileContext({ content: decode(new Uint8Array(await file.arrayBuffer())), filename: file.name })
      else setLastFileContext({ content: await file.text(), filename: file.name })
    } catch (error) {
      setImportError(`${file.name}: ${error instanceof Error ? error.message : "Couldn't read this file"}`)
    }
  }, [])

  useEffect(() => {
    const isDefault = xd === defaultExampleXD.xd
    // A puzzle with images in it can be bigger than there's space for
    try {
      if (!isDefault) localStorage.setItem("xd", xd)
    } catch {}

    const options = new URLSearchParams(document.location.search)
    options.delete("xd")
    const compressed = isDefault ? "" : compressToEncodedURIComponent(xd)
    if (compressed && compressed.length < LONGEST_LINK) options.set("xd", compressed)

    const queryString = options.toString()
    const { origin, pathname, hash } = document.location
    window.history.replaceState({}, "", `${origin}${pathname}${queryString ? `?${queryString}` : ""}${hash}`)
  }, [xd])

  return (
    <RootContext.Provider
      value={{
        xd,
        setXD,
        editXD,
        undo,
        redo,
        openFiles,
        crosswordJSON,
        editorInfo,
        lastFileContext,
        diagnostics,
        cursor,
        setCursor,
        cursorInfo,
        editorRef,
        importError,
        setImportError,
      }}
    >
      {children}
    </RootContext.Provider>
  )
}

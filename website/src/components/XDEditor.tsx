import React, { use } from "react"

import { useCallback, useRef, useState } from "react"
import MonacoEditor, { EditorDidMount, EditorWillMount, monaco } from "react-monaco-editor"
import { registerXDLanguage } from "xd-crossword-language-service/monaco"
import { defaultMonacoSettings } from "../monacoConstants"
import { xdService } from "../languageService"
import { RootContext } from "./RootContext"

// As monaco is a global, we need to ensure we only set up the language tools once
let didSetupLanguageTools = false

export const XDEditor = (props: {}) => {
  const { xd, setXD, editorInfo, setCursorInfo } = use(RootContext)

  const [height, setHeight] = useState(600)
  const wrapperElement = useRef<HTMLDivElement>(null)
  const setDefaultHeight = useRef(false)
  const editorInfoRef = useRef(editorInfo)
  editorInfoRef.current = editorInfo

  // When the inner content height changes, handle the resize
  const updateHeight = useCallback((e: monaco.editor.IContentSizeChangedEvent) => {
    if (e.contentHeightChanged || !setDefaultHeight.current) {
      setHeight(e.contentHeight)
      setDefaultHeight.current = true
    }
  }, [])

  const editorMounted = useCallback<EditorDidMount>(
    (e) => {
      // Handle width re-sizing
      if (wrapperElement.current) {
        const monacoWatcher = new ResizeObserver(() => e.layout())
        monacoWatcher.observe(wrapperElement.current)
      }

      e.onDidContentSizeChange(updateHeight)

      e.onDidChangeCursorPosition((e) => {
        const info = editorInfoRef.current?.(e.position.lineNumber - 1, e.position.column - 1)
        setCursorInfo(info || null)
      })
    },

    [updateHeight, setCursorInfo]
  )

  const editorWillMount = useCallback<EditorWillMount>(
    (m) => {
      // m is a global, so these can only really get called once
      if (didSetupLanguageTools) return
      didSetupLanguageTools = true

      // Markers, completions, hovers, highlights, quick fixes and the rest come from the language service, which
      // shares its parse of the file with the Valid tab
      registerXDLanguage(m, { service: xdService })

      m.editor.defineTheme("puzzmo", {
        base: "vs",
        inherit: true,
        rules: [
          { token: "header", foreground: "0d5526", fontStyle: "bold" },
          { token: "across-clue", foreground: "0d5526" },
          { token: "down-clue", foreground: "0d5526" },
          { token: "across-meta", foreground: "134d28" },
          { token: "down-meta", foreground: "134d28" },
          { token: "answer", foreground: "1a1f1c" },
          { token: "key", foreground: "134d28" },
          { token: "todo", foreground: "dc2626" },
          { token: "xdown", foreground: "7c3aed" },
          { token: "xdown-attr", foreground: "7c3aed", fontStyle: "italic" },
          { token: "xdown-literal", foreground: "b45309" },
          { token: "design-rule", foreground: "1d4ed8" },
          { token: "deprecated", foreground: "9ca3af", fontStyle: "strikethrough" },
          { token: "keyword.crossword", foreground: "1a1f1c" },
        ],

        colors: {
          "editor.foreground": "#1a1f1c",
          "editor.selectionBackground": "#0d552630",
          "editor.lineHighlightBackground": "#f3f5f4",
          "editorCursor.foreground": "#0d5526",
          "editorLineNumber.foreground": "#6b7c72",
          "editorLineNumber.activeForeground": "#0d5526",
          // The language service highlights a cell's entries and their clues, or a clue's cells
          "editor.wordHighlightBackground": "#0d55261f",
          "editor.wordHighlightStrongBackground": "#0d552640",
          "editor.wordHighlightTextBackground": "#d9770626",
        },
      })
    },

    []
  )

  return (
    <div ref={wrapperElement} className="form-control me-2">
      <MonacoEditor
        width="100%"
        height={`${height}px`}
        language="xd"
        options={{
          // Style
          fontSize: 12,
          suggestFontSize: 16,
          padding: { top: 5, bottom: 0 },
          theme: "puzzmo",
          // Disable scroll capture to allow page scrolling
          scrollBeyondLastLine: false,
          scrollbar: {
            alwaysConsumeMouseWheel: false,
          },
          ...defaultMonacoSettings,
        }}
        onChange={setXD}
        value={xd}
        editorWillMount={editorWillMount}
        editorDidMount={editorMounted}
      />
    </div>
  )
}

import React, { use, useCallback } from "react"
import MonacoEditor, { EditorDidMount, EditorWillMount } from "react-monaco-editor"
import { registerXDLanguage } from "xd-crossword-language-service/monaco"
import { defaultMonacoSettings } from "../monacoConstants"
import { xdService } from "../languageService"
import { RootContext } from "./RootContext"

// As monaco is a global, we need to ensure we only set up the language tools once
let didSetupLanguageTools = false

const options = {
  ...defaultMonacoSettings,
  ariaLabel: "The puzzle, as xd",
  fontFamily: "Menlo, Consolas, 'DejaVu Sans Mono', monospace",
  fontSize: 12,
  lineHeight: 19,
  suggestFontSize: 13,
  padding: { top: 12, bottom: 24 },
}

export const XDEditor = () => {
  const { xd, setXD, setCursor, editorRef } = use(RootContext)

  const editorMounted = useCallback<EditorDidMount>(
    (e) => {
      editorRef.current = e
      e.onDidChangeCursorPosition(({ position }) => setCursor({ line: position.lineNumber - 1, character: position.column - 1 }))
    },
    [editorRef, setCursor]
  )

  const editorWillMount = useCallback<EditorWillMount>(
    (m) => {
      // m is a global, so these can only really get called once
      if (didSetupLanguageTools) return
      didSetupLanguageTools = true

      // Markers, completions, hovers, highlights, quick fixes and the rest come from the language service, which
      // shares its parse of the file with the Problems tab
      registerXDLanguage(m, { service: xdService })

      m.editor.defineTheme("puzzmo", {
        base: "vs",
        inherit: true,
        rules: [
          { token: "keyword", foreground: "0d5526", fontStyle: "bold" },
          { token: "across-clue", foreground: "0d5526" },
          { token: "down-clue", foreground: "0d5526" },
          { token: "other-clue", foreground: "0d5526" },
          { token: "answer", foreground: "16191a" },
          { token: "splits", foreground: "be185d" },
          { token: "key", foreground: "134d28" },
          { token: "todo", foreground: "dc2626" },
          { token: "xdown", foreground: "7c3aed" },
          { token: "xdown-attr", foreground: "7c3aed", fontStyle: "italic" },
          { token: "xdown-literal", foreground: "b45309" },
          { token: "design-rule", foreground: "1d4ed8" },
          { token: "deprecated", foreground: "9ca3af", fontStyle: "strikethrough" },
        ],

        colors: {
          "editor.foreground": "#16191a",
          "editor.selectionBackground": "#0d552630",
          "editorCursor.foreground": "#0d5526",
          "editorCodeLens.foreground": "#5f686a",
          "scrollbar.shadow": "#00000000",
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
    <div className="xd-editor">
      <MonacoEditor
        width="100%"
        height="100%"
        language="xd"
        // As a prop, not an option: without it the component resets the theme to Monaco's own when it mounts
        theme="puzzmo"
        options={options}
        onChange={setXD}
        value={xd}
        editorWillMount={editorWillMount}
        editorDidMount={editorMounted}
      />
    </div>
  )
}

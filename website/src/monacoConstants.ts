import * as monacoEditor from "monaco-editor"

export const defaultMonacoSettings: monacoEditor.editor.IStandaloneEditorConstructionOptions = {
  automaticLayout: true,
  scrollBeyondLastLine: false,
  minimap: { enabled: false },

  lineNumbers: "off",
  showFoldingControls: "never",
  folding: false,
  glyphMargin: false,
  renderLineHighlight: "none",
  lineNumbersMinChars: 0,
  selectionHighlight: false,

  // The editor is a third of the page, and a clue can be long
  wordWrap: "on",
  wrappingIndent: "indent",
  // Not in the middle of an answer's splits
  wordWrapBreakAfterCharacters: " \t",
  wordWrapBreakBeforeCharacters: "",

  overviewRulerBorder: false,
  hideCursorInOverviewRuler: true,
  // Clues are prose: this puts a box around each curly quote
  unicodeHighlight: { ambiguousCharacters: false },
}

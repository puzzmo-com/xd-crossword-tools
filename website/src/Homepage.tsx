import React, { use, useState } from "react"
import { PanelGroup, Panel, PanelResizer } from "@window-splitter/react"
import { readmeHtml } from "virtual:readme"
import type { Diagnostic } from "xd-crossword-language-service"
import "monaco-editor/esm/vs/editor/editor.all.js"

import { EditorPane } from "./components/EditorPane"
import { ErrorNotice } from "./components/ErrorNotice"
import { FileDrop } from "./components/FileDrop"
import { Header } from "./components/Header"
import { RootContext } from "./components/RootContext"
import { TabStrip, type TabItem } from "./components/Tabs"
import { XDSpec } from "./components/xdSpec"
import { CursorPanel } from "./panels/CursorPanel"
import { DesignPanel } from "./panels/design/DesignPanel"
import { ExamplesPanel } from "./panels/ExamplesPanel"
import { JSONPanel } from "./panels/JSONPanel"
import { PreviewPanel } from "./panels/PreviewPanel"
import { PrintPanel } from "./panels/PrintPanel"
import { ProblemsPanel, visibleProblems } from "./panels/ProblemsPanel"
import { useMediaQuery } from "./utils/useMediaQuery"

function Homepage() {
  const { diagnostics, lastFileContext, openFiles, editorRef, importError, setImportError } = use(RootContext)
  const problems = visibleProblems(diagnostics)

  const tabs: TabItem[] = [
    { id: "crossword", title: "Preview" },
    { id: "result", title: "JSON" },
    { id: "validation", title: "Problems", count: problems.length },
    { id: "design", title: "Design" },
    { id: "print", title: "Print" },
    { id: "cursor", title: "Cursor" },
    ...(lastFileContext ? [{ id: "lastFile", title: "Original file" }] : []),
    { id: "examples", title: "Examples", aside: true },
    { id: "readme", title: "README", aside: true },
    { id: "docs", title: "Spec", aside: true },
  ]

  const [savedTab, setSavedTab] = useState(() => localStorage.getItem("activeTab"))
  const activeTab = tabs.find((t) => t.id === savedTab)?.id ?? "crossword"

  // There's no room for two panes on a small screen, so there the editor is one of the tabs
  const isSmall = useMediaQuery("(max-width: 820px)")
  const [isEditorTab, setIsEditorTab] = useState(true)

  const selectTab = (id: string) => {
    setIsEditorTab(id === "editor")
    if (id === "editor") return
    setSavedTab(id)
    localStorage.setItem("activeTab", id)
  }

  const goToProblem = ({ range }: Diagnostic) => {
    setIsEditorTab(true)
    const position = { lineNumber: range.start.line + 1, column: range.start.character + 1 }
    // On a small screen the editor isn't visible, or sized, until after the next render
    requestAnimationFrame(() => {
      editorRef.current?.layout()
      editorRef.current?.setPosition(position)
      editorRef.current?.revealPositionInCenter(position)
      editorRef.current?.focus()
    })
  }

  const editor = <EditorPane onShowProblems={() => selectTab("validation")} />
  const panel = (
    <div className="panel" role="tabpanel" id="tab-panel" aria-labelledby={`tab-${activeTab}`} key={activeTab}>
      <PanelContent tab={activeTab} problems={problems} onGoToProblem={goToProblem} />
    </div>
  )

  return (
    <>
      <Header page="playground" />
      {isSmall ? (
        <main className="workspace small">
          <TabStrip tabs={[{ id: "editor", title: "Editor" }, ...tabs]} active={isEditorTab ? "editor" : activeTab} onSelect={selectTab} />
          <div hidden={!isEditorTab}>{editor}</div>
          <div hidden={isEditorTab}>{panel}</div>
        </main>
      ) : (
        <main className="workspace">
          <PanelGroup orientation="horizontal">
            <Panel default="33.333%" min="300px">
              {editor}
            </Panel>
            <PanelResizer size="1px" className="resizer" />
            <Panel min="440px" className="side">
              <TabStrip tabs={tabs} active={activeTab} onSelect={selectTab} />
              {panel}
            </Panel>
          </PanelGroup>
        </main>
      )}

      <FileDrop onFiles={openFiles} />
      <ErrorNotice title="That didn't work" message={importError} onClose={() => setImportError(null)} />
    </>
  )
}

export default Homepage

// Its lists are mostly grids, with a letter on each line
const expandOriginal = (level: number, value: unknown) => level === 0 || !Array.isArray(value)

const PanelContent = (props: { tab: string; problems: Diagnostic[]; onGoToProblem: (problem: Diagnostic) => void }) => {
  const { xd, setXD, crosswordJSON, lastFileContext } = use(RootContext)

  switch (props.tab) {
    case "validation":
      return <ProblemsPanel problems={props.problems} onGoTo={props.onGoToProblem} />
    case "cursor":
      return <CursorPanel />
    case "examples":
      return <ExamplesPanel xd={xd} onSelect={setXD} />
    case "readme":
      return <div className="prose" dangerouslySetInnerHTML={{ __html: readmeHtml }} />
    case "docs":
      return (
        <div className="prose">
          <XDSpec />
        </div>
      )
    case "lastFile":
      if (!lastFileContext) return null
      return (
        <div className="original-file">
          <h2>{lastFileContext.filename}</h2>
          {typeof lastFileContext.content === "string" ? <pre>{lastFileContext.content}</pre> : <JSONPanel data={lastFileContext.content} expand={expandOriginal} />}
        </div>
      )
  }

  // The rest are about the puzzle
  if (!crosswordJSON) return <p className="empty">The parser couldn't read this file as a puzzle. The Problems tab might say why.</p>
  switch (props.tab) {
    case "result":
      return <JSONPanel data={crosswordJSON} />
    case "design":
      return <DesignPanel crosswordJSON={crosswordJSON} />
    case "print":
      return <PrintPanel xd={xd} crosswordJSON={crosswordJSON} />
    default:
      return <PreviewPanel crosswordJSON={crosswordJSON} />
  }
}

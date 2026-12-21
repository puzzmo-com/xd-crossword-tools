import React from "react"
import type { Diagnostic } from "xd-crossword-language-service"

/** Hints, like unchecked squares, are only shown in the editor */
export const visibleProblems = (diagnostics: Diagnostic[]) => diagnostics.filter((d) => d.severity !== "hint")

/** "2 errors, 1 warning" */
export const countProblems = (problems: Diagnostic[]) =>
  (
    [
      ["error", "error"],
      ["warning", "warning"],
      ["info", "suggestion"],
    ] as const
  )
    .map(([severity, name]) => [problems.filter((p) => p.severity === severity).length, name] as const)
    .filter(([count]) => count > 0)
    .map(([count, name]) => `${count} ${name}${count === 1 ? "" : "s"}`)
    .join(", ")

const severityNames: Record<Diagnostic["severity"], string> = { error: "Error", warning: "Warning", info: "Suggestion", hint: "Hint" }

export const ProblemsPanel = ({ problems, onGoTo }: { problems: Diagnostic[]; onGoTo: (problem: Diagnostic) => void }) => {
  if (problems.length === 0) return <p className="empty">There are no problems in this file.</p>

  return (
    <ol className="problems">
      {problems.map((problem, index) => (
        <li key={index}>
          <button type="button" onClick={() => onGoTo(problem)} title="Show this in the editor">
            <span className={`severity ${problem.severity}`}>{severityNames[problem.severity]}</span>
            <span>{problem.message}</span>
            <span className="problem-line">Line {problem.range.start.line + 1}</span>
          </button>
        </li>
      ))}
    </ol>
  )
}

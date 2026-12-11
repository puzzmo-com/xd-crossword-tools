import type { Report } from "xd-crossword-tools-parser"
import { lineContentRange, toRange, type XDDocument } from "./document"
import { lintRules, type ReadDocument } from "./rules"
import type { Diagnostic, LanguageServiceOptions, Severity } from "./types"

/** The parser's errors and warnings, then what the lint rules find */
export function getDiagnostics(doc: XDDocument, options: LanguageServiceOptions = {}): Diagnostic[] {
  const diagnostics: Diagnostic[] = []
  const add = (diagnostic: Omit<Diagnostic, "severity">, fallback: Severity) => {
    const severity = options.severities?.[diagnostic.code] ?? fallback
    if (severity !== "off") diagnostics.push({ ...diagnostic, severity })
  }

  if (doc.failure || !doc.json) {
    if (doc.failure) add({ range: toRange(lineContentRange(doc, 0)), code: doc.failure.code, message: doc.failure.message }, "error")
    return diagnostics
  }

  for (const report of doc.json.report.errors) add(fromReport(doc, report), "error")
  for (const report of doc.json.report.warnings) add(fromReport(doc, report), "warning")
  for (const rule of lintRules) {
    if (options.severities?.[rule.id] === "off") continue
    for (const found of rule.check(doc as ReadDocument)) add({ ...found, code: rule.id }, rule.severity)
  }
  return diagnostics
}

/** A parser report as a diagnostic: one without a length is about its whole line */
function fromReport(doc: XDDocument, report: Report): Omit<Diagnostic, "severity"> {
  const line = report.position.index
  const range =
    report.length < 0 || line < 0 || line >= doc.lines.length
      ? lineContentRange(doc, line)
      : { line, start: report.position.col, end: report.position.col + report.length }
  return { range: toRange(range), code: report.code ?? report.type, message: report.message }
}

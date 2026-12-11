import { answerFitsEntry, entryPattern, isEntryFilled, spellEntry, textOf, toRange } from "../document"
import { entryStart, metadataFor, splitCharacter, writtenAnswers, type LintRule, type RuleDiagnostic } from "./rule"

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * The text with the attributes of its xdown spans blanked out, from a span's '|' to its end: they aren't shown, so a
 * 'ref: bat' doesn't give away BAT
 */
const withoutAttributes = (text: string) => text.replace(/\|[^{}]*?(?=[!-/:-@[-`{-~]\})/g, (attributes) => " ".repeat(attributes.length))

/** Each answer has to be something its entry in the grid can hold */
export const answerMismatch: LintRule = {
  id: "answer-mismatch",
  description: "A clue's answer which doesn't fit its entry in the grid",
  severity: "error",
  check(doc) {
    const split = splitCharacter(doc)
    const diagnostics: RuleDiagnostic[] = []
    for (const entry of doc.entries) {
      for (const clue of entry.clueLines) {
        for (const { range, text } of writtenAnswers(doc, clue)) {
          // An empty answer is a clue with no answer, like a mime's
          if (!text) continue
          const answer = split ? text.split(split).join("") : text
          if (answerFitsEntry(answer, entry.tiles)) continue
          diagnostics.push({ range: toRange(range), message: `${entry.reference}'s answer '${answer}' doesn't fit the grid, which has '${entryPattern(entry.tiles)}'` })
        }
      }
    }
    return diagnostics
  },
}

/**
 * A word of the answer in its own clue gives it away. Each word of a split answer (`// ALL|IN`) is checked, when it
 * has at least 3 letters, as is the whole answer
 */
export const answerInClue: LintRule = {
  id: "answer-in-clue",
  description: "A clue or hint which has a word of its answer in it",
  severity: "warning",
  check(doc) {
    const split = splitCharacter(doc)
    const diagnostics: RuleDiagnostic[] = []

    for (const entry of doc.entries) {
      for (const clue of entry.clueLines) {
        const annotated = clue.annotation.map((r) => textOf(doc, r))
        const words = new Set<string>()
        for (const { text } of writtenAnswers(doc, clue)) {
          if (!text) continue
          const written = annotated.find((a) => (split ? a.split(split).join("") : a) === text)
          words.add(split ? text.split(split).join("") : text)
          if (written && split) written.split(split).filter((w) => [...w].length >= 3).forEach((w) => words.add(w))
        }

        const places = [{ range: clue.body, where: "clue" }, ...metadataFor(doc, clue).filter((m) => m.key === "hint").map((m) => ({ range: m.value, where: "hint" }))]
        for (const word of words) {
          const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(word)}(?![\\p{L}\\p{N}])`, "giu")
          for (const { range, where } of places) {
            for (const match of withoutAttributes(textOf(doc, range)).matchAll(pattern)) {
              const start = range.start + match.index!
              diagnostics.push({
                range: toRange({ line: range.line, start, end: start + match[0].length }),
                message: `'${match[0]}' in ${entry.reference}'s ${where} gives away its answer, which has '${word}' in it`,
              })
            }
          }
        }
      }
    }
    return diagnostics
  },
}

/** The same answer twice in a grid is usually a mistake */
export const duplicateAnswer: LintRule = {
  id: "duplicate-answer",
  description: "An answer which is in the grid more than once",
  severity: "warning",
  check(doc) {
    const byFill = new Map<string, typeof doc.entries>()
    for (const entry of doc.entries) {
      if (!isEntryFilled(entry.tiles) || entry.tiles.some((t) => t.type === "schrodinger")) continue
      const fill = spellEntry(entry.tiles)
      if (!byFill.has(fill)) byFill.set(fill, [])
      byFill.get(fill)!.push(entry)
    }

    const diagnostics: RuleDiagnostic[] = []
    for (const [fill, entries] of byFill) {
      if (entries.length < 2) continue
      for (const entry of entries) {
        const others = entries.filter((e) => e !== entry).map((e) => e.reference)
        const answer = entry.clueLines[0]?.answers.find((r) => textOf(doc, r))
        diagnostics.push({ range: toRange(answer ?? entryStart(doc, entry)), message: `'${fill}' is in the grid more than once, it's also ${others.join(" and ")}` })
      }
    }
    return diagnostics
  },
}

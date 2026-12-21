import { answerInClue, answerMismatch, duplicateAnswer } from "./answers"
import { clueReference, entryWithoutClue, missingRefs, uncheckedSquare } from "./entries"
import type { LintRule } from "./rule"
import {
  designGridShape,
  metadataDate,
  missingMetadata,
  startGridShape,
  undefinedDesignStyle,
  unusedDesignStyle,
  unusedMedia,
  unusedRebusKey,
} from "./sections"

export type { LintRule, ReadDocument, RuleDiagnostic } from "./rule"

/** The checks the language service makes on top of the parser's errors and warnings */
export const lintRules: LintRule[] = [
  answerMismatch,
  entryWithoutClue,
  clueReference,
  answerInClue,
  duplicateAnswer,
  missingRefs,
  uncheckedSquare,
  unusedRebusKey,
  unusedMedia,
  designGridShape,
  startGridShape,
  undefinedDesignStyle,
  unusedDesignStyle,
  missingMetadata,
  metadataDate,
]

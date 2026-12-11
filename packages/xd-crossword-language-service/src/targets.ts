import type { EditorClueLineClue, EditorClueLineMetadata, EditorMetadataLine, SourceRange } from "xd-crossword-tools-parser"
import { cellAt, clueLineAt, touches, type CellAt, type Section, type XDDocument } from "./document"
import { clueMentions, mediaRefs, refsMentions, type ClueMention, type MediaRef } from "./mentions"
import type { Position } from "./types"

/** The thing under a position, which hovers, highlights, go to definition, references and renames work from */
export type Target =
  | { kind: "section"; section: Section; range: SourceRange }
  | { kind: "cell"; cell: CellAt; range: SourceRange }
  | { kind: "clue"; clue: EditorClueLineClue; part: "reference" | "body" | "answer"; range: SourceRange }
  | { kind: "clue-metadata"; clue: EditorClueLineMetadata; part: "reference" | "key" | "value"; range: SourceRange }
  | { kind: "mention"; mention: ClueMention; range: SourceRange }
  | { kind: "metadata-key"; field: EditorMetadataLine; range: SourceRange }
  | { kind: "rebus-key"; key: string; range: SourceRange }
  | { kind: "media-key"; key: string; range: SourceRange }
  | { kind: "media-ref"; ref: MediaRef; range: SourceRange }
  | { kind: "design-selector"; char: string; range: SourceRange }
  | { kind: "design-property"; property: string; value: string; part: "property" | "value"; range: SourceRange }

export function targetAt(doc: XDDocument, pos: Position): Target | undefined {
  const info = doc.info
  const text = doc.lines[pos.line]
  if (!info || text === undefined) return undefined

  const section = doc.sections.find((s) => s.headerLine === pos.line)
  if (section) return { kind: "section", section, range: { line: pos.line, start: 0, end: text.length } }

  const cell = cellAt(doc, pos)
  if (cell) return { kind: "cell", cell, range: cell.range }

  // A media ref can be in a clue, a hint, a metadata value, the notes or a design
  const ref = mediaRefs(text, pos.line).find((r) => touches(r.range, pos))
  if (ref) return { kind: "media-ref", ref, range: ref.range }

  const clue = clueLineAt(doc, pos.line)
  if (clue?.type === "clue") {
    const mention = clueMentions(text, pos.line, clue.body.start, clue.body.end).find((m) => touches(m.range, pos))
    if (mention) return { kind: "mention", mention, range: mention.range }
    if (touches(clue.referenceRange, pos)) return { kind: "clue", clue, part: "reference", range: clue.referenceRange }
    const answer = clue.answers.find((a) => touches(a, pos))
    if (answer) return { kind: "clue", clue, part: "answer", range: answer }
    if (touches(clue.body, pos)) return { kind: "clue", clue, part: "body", range: clue.body }
  }
  if (clue?.type === "metadata") {
    const mention = clue.key === "refs" ? refsMentions(doc, clue.value).find((m) => touches(m.range, pos)) : undefined
    if (mention) return { kind: "mention", mention, range: mention.range }
    if (touches(clue.referenceRange, pos)) return { kind: "clue-metadata", clue, part: "reference", range: clue.referenceRange }
    if (touches(clue.keyRange, pos)) return { kind: "clue-metadata", clue, part: "key", range: clue.keyRange }
    if (touches(clue.value, pos)) return { kind: "clue-metadata", clue, part: "value", range: clue.value }
  }

  // The keys of a linked rule are next to each other, so a key under the cursor wins over one which ends there
  const rebusKey =
    info.rebusKeys.find((k) => k.range.line === pos.line && k.range.start <= pos.character && pos.character < k.range.end) ??
    info.rebusKeys.find((k) => touches(k.range, pos))
  if (rebusKey) return { kind: "rebus-key", key: rebusKey.key, range: rebusKey.range }

  const field = info.metadata.find((m) => touches(m.range, pos))
  if (field) return { kind: "metadata-key", field, range: field.range }

  const media = info.media.find((m) => touches(m.range, pos))
  if (media) return { kind: "media-key", key: media.key, range: media.range }

  for (const rule of info.designRules) {
    const selector = rule.selectors.find((s) => touches(s.range, pos))
    if (selector) return { kind: "design-selector", char: selector.char, range: selector.range }
    for (const d of rule.declarations) {
      if (touches(d.propertyRange, pos)) return { kind: "design-property", property: d.property, value: d.value, part: "property", range: d.propertyRange }
      if (touches(d.valueRange, pos)) return { kind: "design-property", property: d.property, value: d.value, part: "value", range: d.valueRange }
    }
  }

  return undefined
}

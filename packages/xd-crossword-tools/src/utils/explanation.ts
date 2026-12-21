/**
 * Clue metadata for text which explains how a clue gets to its answer, to be shown after the solve. It's written as
 * both `^revealer`, which Puzzmo's crossword shows, and `^explanation`, which is what the xd spec may call it:
 * https://github.com/century-arcade/xdformat/pull/63
 */
export const explanationMetadata = (xdown: string): Record<string, string> => {
  // Metadata values are single lines
  const text = xdown.replace(/\n/g, " ").trim()
  return text ? { revealer: text, explanation: text } : {}
}

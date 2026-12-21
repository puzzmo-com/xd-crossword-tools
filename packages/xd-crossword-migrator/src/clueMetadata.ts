/**
 * Can a clue metadata value have xdown in it? v4's `^Refs` are clue references and its `^Cite`s are URLs, and a pre-v4
 * `^alt` is an answer. Anything else is text, like a `^Hint`.
 */
export const isXDownClueMetadata = (key: string) => !/^(refs|cite|alt\d*)$/.test(key)

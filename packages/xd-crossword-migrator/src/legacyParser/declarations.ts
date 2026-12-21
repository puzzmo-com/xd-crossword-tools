/**
 * The xd v4 spec uses one CSS-like `key: value; key: value` syntax in two places: the rule bodies
 * of the `## Design` section, and the attributes of xdown links/images (`{@text | href: url@}`).
 * This is the shared reader for both.
 *
 * - Whitespace around keys and values is trimmed, whitespace within a value is kept
 * - Declarations are separated by `;`, a trailing `;` is fine
 * - A key ends at the first `:`, so a value can contain unquoted colons (`href: https://...`)
 * - Quoted values (`'...'` or `"..."`) can contain `;`, `:`, `,` and `}` - a value which is
 *   entirely quoted has its quotes removed, `url('...')` keeps them
 * - Inside quotes `\'`, `\"` and `\\` stand for the character after the backslash, any other backslash is only that
 */
export function parseDeclarations(body: string, opts: { rejectCommas?: boolean } = {}) {
  const declarations: [key: string, value: string][] = []
  const errors: string[] = []

  for (const decl of splitOutsideQuotes(body, ";")) {
    if (!decl.trim()) continue

    const colon = indexOutsideQuotes(decl, ":")
    if (colon === -1) {
      errors.push(`Expected a 'key: value' pair but got '${decl.trim()}'`)
      continue
    }

    const key = decl.slice(0, colon).trim().toLowerCase()
    const rawValue = decl.slice(colon + 1).trim()
    if (opts.rejectCommas && indexOutsideQuotes(rawValue, ",") !== -1) {
      errors.push(`Commas are not allowed inside style rules, use semicolons (;) to separate properties: '${decl.trim()}'`)
    }

    declarations.push([key, unquote(rawValue)])
  }

  return { declarations, errors }
}

/**
 * Writes declarations back out, quoting any value which would not survive being re-read. In a design rule (`inRule`)
 * that includes a comma, and an apostrophe anywhere, as it would open a quote which hides the rule's `}`
 */
export function serializeDeclarations(declarations: [key: string, value: string][], opts: { inRule?: boolean } = {}) {
  return declarations
    .map(([key, value], i) => {
      const hasNext = opts.inRule || i < declarations.length - 1
      const needsQuotes =
        isQuote(value[0]) ||
        value !== value.trim() ||
        [";", "}", ...(opts.inRule ? [","] : [])].some((delimiter) => indexOutsideQuotes(value, delimiter) !== -1) ||
        (hasNext && hasUnclosedQuote(value))
      return `${key}: ${needsQuotes ? quote(value) : value}`
    })
    .join("; ")
}

/** Splits on a character which is not inside a quoted string */
export function splitOutsideQuotes(str: string, char: string) {
  const parts: string[] = []
  let start = 0
  for (let i = indexOutsideQuotes(str, char); i !== -1; i = indexOutsideQuotes(str, char, start)) {
    parts.push(str.slice(start, i))
    start = i + 1
  }
  parts.push(str.slice(start))
  return parts
}

/** indexOf, but ignoring anything inside a quoted string */
export function indexOutsideQuotes(str: string, char: string, from = 0) {
  for (let i = from; i < str.length; i++) {
    if (isQuote(str[i])) {
      const close = closingQuote(str, str[i], i + 1)
      if (close === -1) return -1
      i = close
    } else if (str[i] === char) {
      return i
    }
  }
  return -1
}

/** Where a quoted string ends, looking from just inside of it, or -1 when it doesn't. A `\'` doesn't end one */
export function closingQuote(str: string, quote: string, from: number) {
  for (let i = from; i < str.length; i++) {
    if (str[i] === "\\" && (isQuote(str[i + 1]) || str[i + 1] === "\\")) i++
    else if (str[i] === quote) return i
  }
  return -1
}

export const isQuote = (char: string | undefined) => char === "'" || char === '"'

/** The text of a quoted string, without its escapes */
export const unescapeQuoted = (inner: string) => inner.replace(/\\(['"\\])/g, "$1")

const unquote = (value: string) => {
  // Only when it really is a single quoted string, not `'a' 'b'`
  if (value.length < 2 || !isQuote(value[0]) || closingQuote(value, value[0], 1) !== value.length - 1) return value
  return unescapeQuoted(value.slice(1, -1))
}

const quote = (value: string) => {
  const mark = value.includes("'") && !value.includes('"') ? '"' : "'"
  // A backslash only needs escaping where it would escape something itself
  const escaped = value
    .replace(/\\(?=['"\\]|$)/g, "\\\\")
    .split(mark)
    .join(`\\${mark}`)
  return mark + escaped + mark
}

const hasUnclosedQuote = (value: string) => {
  for (let i = 0; i < value.length; i++) {
    if (!isQuote(value[i])) continue
    i = closingQuote(value, value[i], i + 1)
    if (i === -1) return true
  }
  return false
}

import { readFileSync } from "node:fs"
import { join } from "node:path"
// Monaco's own tokenizer, the whole editor needs a browser
// @ts-expect-error These don't have types
import { compile } from "monaco-editor/esm/vs/editor/standalone/common/monarch/monarchCompile.js"
// @ts-expect-error
import { MonarchTokenizer } from "monaco-editor/esm/vs/editor/standalone/common/monarch/monarchLexer.js"
import { xdLanguageConfiguration, xdMonarchLanguage } from "./monaco"

/** Each line of a file, as `[text, token]` pairs. Text without a token is left as a string */
function tokenize(xd: string) {
  const configuration = { getValue: () => 20000, onDidChangeConfiguration: () => ({ dispose() {} }) }
  const tokenizer = new MonarchTokenizer({}, {}, "xd", compile("xd", xdMonarchLanguage), configuration)
  let state = tokenizer.getInitialState()
  const lines = xd.split("\n").map((line) => {
    const result = tokenizer.tokenize(line, true, state)
    state = result.endState
    const starts: { offset: number; type: string }[] = result.tokens
    return starts.map(({ offset, type }, i) => {
      const text = line.slice(offset, starts[i + 1]?.offset)
      const token = type.replace(/\.xd$/, "")
      return token ? ([text, token] as const) : text
    })
  })
  tokenizer.dispose()
  return lines
}

const tokensFor = (xd: string, start: string) => tokenize(xd)[xd.split("\n").findIndex((l) => l.startsWith(start))]

describe("syntax highlighting", () => {
  const xd = readFileSync(join(__dirname, "fixtures/highlighting.xd"), "utf8")

  it("colors each section by its own rules", async () => {
    const lines = tokenize(xd).map((line) => line.map((t) => (typeof t === "string" ? t : `«${t[1]}:${t[0]}»`)).join(""))
    await expect(lines.join("\n")).toMatchFileSnapshot("./__snapshots__/highlighting.xd.txt")
  })

  it("doesn't read a grid row which starts with blocks as a heading", () => {
    expect(tokensFor(xd, "###REA##")).toEqual(["###REA##FADED###"])
    expect(tokensFor(xd, "#ARIAS#")).toEqual(["#ARIAS#ABUTS##1_"])
  })

  it("gives the split answers their own token", () => {
    expect(tokensFor(xd, "A22. ").slice(-2)).toEqual([
      [" ~ PONTIAC ~ PONTI", "answer"],
      [" // PONTI|AC", "splits"],
    ])
  })

  it("doesn't leave a rule without a '}' open past the next heading", () => {
    expect(tokensFor(xd, "## Bars")).toEqual([["## Bars", "keyword"]])
  })

  it("doesn't color the brackets in clues", () => {
    expect(xdLanguageConfiguration.colorizedBracketPairs).toEqual([])
  })
})

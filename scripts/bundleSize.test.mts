import { readFileSync } from "node:fs"
import { join } from "node:path"
import { compareBetas, entryFiles, grownEntries, sizesTable, workspacePackages, type Comparison } from "./bundleSize.mts"

const manifestOf = (name: string) => JSON.parse(readFileSync(join(__dirname, "../packages", name, "package.json"), "utf8"))

describe("bundle sizes", () => {
  it("picks the latest beta", () => {
    const versions = ["15.0.0-beta.10", "14.3.0-beta.12", "15.0.0-beta.9", "15.1.0-beta.0", "15.0.0-beta.2"]
    expect(versions.sort(compareBetas)).toEqual(["14.3.0-beta.12", "15.0.0-beta.2", "15.0.0-beta.9", "15.0.0-beta.10", "15.1.0-beta.0"])
  })

  it("measures every published package's ESM entry points", () => {
    expect(workspacePackages().map((dir) => dir.split("/").pop())).toEqual([
      "xd-crossword-language-server",
      "xd-crossword-language-service",
      "xd-crossword-migrator",
      "xd-crossword-tools",
      "xd-crossword-tools-parser",
    ])
    expect(entryFiles(manifestOf("xd-crossword-tools-parser"))).toEqual([{ entry: ".", file: "./dist/index.mjs" }])
    expect(entryFiles(manifestOf("xd-crossword-language-service"))).toEqual([
      { entry: ".", file: "./dist/index.mjs" },
      { entry: "./monaco", file: "./dist/monaco.mjs" },
    ])
  })

  const comparisons: Comparison[] = [
    {
      current: { name: "a", version: "2.0.0-beta.2", entries: [{ entry: ".", minified: 30000, gzipped: 12000 }] },
      beta: {
        name: "a",
        version: "2.0.0-beta.1",
        entries: [
          { entry: ".", minified: 25000, gzipped: 10000 },
          { entry: "./old", minified: 900, gzipped: 400 },
        ],
      },
    },
    { current: { name: "b", version: "1.0.0", entries: [{ entry: "./extra", minified: 2000, gzipped: 900 }] } },
    { current: { name: "c", version: "1.0.0", entries: [{ entry: ".", minified: 2000, gzipped: 900 }] }, error: "npm replied 500 for c" },
  ]

  it("tabulates the sizes against the beta", () => {
    expect(sizesTable(comparisons)).toMatchInlineSnapshot(`
      "| Package | Entry | Minified | Gzipped | Latest beta, gzipped | Change, gzipped |
      | --- | --- | --: | --: | --: | --: |
      | a | \`.\` | 30.0 kB | 12.0 kB | 10.0 kB in 2.0.0-beta.1 | +2.0 kB (+20.0%) |
      | a | \`./old\` | | | 400 B in 2.0.0-beta.1 | removed |
      | b | \`./extra\` | 2.0 kB | 900 B | not published | new |
      | c | \`.\` | 2.0 kB | 900 B | unknown |  |

      Couldn't measure the latest beta of c: npm replied 500 for c"
    `)
  })

  it("warns about entries which grew past the threshold", () => {
    expect(grownEntries(comparisons, 0.1)).toEqual(["a is +2.0 kB (+20.0%) gzipped since 2.0.0-beta.1"])
    expect(grownEntries(comparisons, 0.25)).toEqual([])
  })
})

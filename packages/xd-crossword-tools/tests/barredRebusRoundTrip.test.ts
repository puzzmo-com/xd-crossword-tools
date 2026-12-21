import { readFileSync } from "fs"
import { join } from "path"
import { xdToJSON } from "xd-crossword-tools-parser"
import { JSONToXD } from "../src/JSONtoXD"

const xd = readFileSync(join(__dirname, "v4/barred-rebus.xd"), "utf8")

it("round-trips a barred crossword containing rebus tiles", () => {
  const json = xdToJSON(xd)
  expect(json.report.errors).toEqual([])
  expect(json.report.warnings).toEqual([])

  // The bar between the two rebus squares splits PL[ANT] from [MAN]ES
  expect(json.clues.across.slice(-2).map((c) => c.tiles.map((t) => (t.type === "rebus" ? t.word : t.type === "letter" ? t.letter : "")).join(""))).toEqual([
    "PLANT",
    "MANES",
  ])

  // JSONToXD only ends with a newline when the last section is a design
  const roundTripped = JSONToXD(json)
  expect(roundTripped).toEqual(xd.trimEnd())

  // xd -> AST -> xd -> AST should be stable, with the same words in the same places
  const reparsed = xdToJSON(roundTripped)
  expect(reparsed.clues).toEqual(json.clues)
  expect(reparsed.tiles).toEqual(json.tiles)
  expect(reparsed.rebuses).toEqual(json.rebuses)
})

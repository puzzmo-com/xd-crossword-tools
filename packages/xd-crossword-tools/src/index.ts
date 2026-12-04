export * from "xd-crossword-tools-parser"
export { migrateXDToV4, JSONToV3XD, type V3XDResult, type V3Loss, type V3LossKind } from "xd-crossword-migrator"

export { JSONToXD, resolveFullClueAnswer } from "./JSONtoXD"
export { puzToXD } from "./puzToXD"
export { uclickXMLToXD } from "./uclickToXD"
export { editorInfoAtCursor, type PositionInfo } from "./editorInfoAtCursor"
export { JSONToPuz, JSONToPuzInput, xdToPuz } from "./JSONToPuz"
export { xdDiff } from "./xdDiff"
export { jpzToXD } from "./jpzToXD"
export { ipuzToXD } from "./ipuzToXD"
export { crossCompilerXMLToXD } from "./crossCompilerXMLToXD"
export { encode as puzEncode, decode as puzDecode } from "./vendor/puzjs"
export type { Puz2JSONResult, PuzEncodeInput } from "./vendor/puzjs"
export { runLinterForClue } from "./xdLints"
export { amuseToXD } from "./amuseJSONToXD"
export { decodePuzzleMeHTML, decodePuzzleMeRawc, extractPuzzleMeRawc, puzzleMeDataToAmuseTopLevel } from "./puzzleMeDecode"
export { validateClueAnswersMatchGrid } from "./validateClueAnswersMatchGrid"
export { acrossTextToXD } from "./acrossTextToXD"
export { fileToXD, type CrosswordFileFormat, type FileToXDResult, type FileToXDContent } from "./fileToXD"

// Export the package version
import packageJson from "../package.json"
export const version = packageJson.version

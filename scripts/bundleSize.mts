/**
 * Measures what each package in packages/ adds to a bundle, and compares it with the latest beta on npm.
 *
 * Every entry point in a package's `exports` (or its `module`) is bundled with esbuild, minified and gzipped. Its
 * dependencies are left out: the workspace ones are measured as packages of their own, and the rest aren't ours. The
 * beta's tarball gets the same treatment, so the two are measured the same way.
 *
 *   yarn build && yarn bundle-size
 *
 * The dangerfile posts the same table on pull requests.
 */
import { execFileSync } from "node:child_process"
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { gzipSync } from "node:zlib"
import { build } from "esbuild"

const root = fileURLToPath(new URL("..", import.meta.url))

export interface EntrySize {
  /** The export's subpath, like `.` or `./monaco` */
  entry: string
  minified: number
  gzipped: number
}

export interface PackageSizes {
  name: string
  version: string
  entries: EntrySize[]
}

export interface Comparison {
  current: PackageSizes
  /** The latest beta on npm, if the package has been published as one */
  beta?: PackageSizes
  /** Why the beta couldn't be measured */
  error?: string
}

interface Manifest {
  name: string
  version: string
  private?: boolean
  module?: string
  main?: string
  exports?: Record<string, string | Record<string, string | undefined>>
}

const readManifest = (dir: string): Manifest => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"))

/** The file an ESM bundler picks for each of a package's entry points */
export function entryFiles(manifest: Manifest): { entry: string; file: string }[] {
  const isCode = (file: string | undefined): file is string => !!file && /\.[cm]?js$/.test(file)
  if (manifest.exports) {
    return Object.entries(manifest.exports).flatMap(([entry, target]) => {
      const file = typeof target === "string" ? target : (target.import ?? target.default)
      return isCode(file) ? [{ entry, file }] : []
    })
  }
  const file = manifest.module ?? manifest.main
  return isCode(file) ? [{ entry: ".", file }] : []
}

async function measureEntry(dir: string, file: string): Promise<Omit<EntrySize, "entry">> {
  const result = await build({
    entryPoints: [join(dir, file)],
    bundle: true,
    minify: true,
    format: "esm",
    platform: "neutral",
    packages: "external",
    write: false,
    logLevel: "silent",
  })
  const code = result.outputFiles[0].contents
  return { minified: code.byteLength, gzipped: gzipSync(code, { level: 9 }).byteLength }
}

/** Measures the built package in `dir` */
export async function measurePackage(dir: string): Promise<PackageSizes> {
  const manifest = readManifest(dir)
  const entries: EntrySize[] = []
  for (const { entry, file } of entryFiles(manifest)) {
    if (!existsSync(join(dir, file))) throw new Error(`${manifest.name}@${manifest.version} has no ${file}, has it been built?`)
    entries.push({ entry, ...(await measureEntry(dir, file)) })
  }
  return { name: manifest.name, version: manifest.version, entries }
}

/** The packages in packages/ which get published */
export function workspacePackages(): string[] {
  const packages = join(root, "packages")
  return readdirSync(packages)
    .map((name) => join(packages, name))
    .filter((dir) => existsSync(join(dir, "package.json")) && !readManifest(dir).private)
    .sort()
}

const betaVersion = /^(\d+)\.(\d+)\.(\d+)-beta\.(\d+)$/

/** Orders `-beta.N` versions, the betas of a higher version come after */
export function compareBetas(a: string, b: string): number {
  const x = a.match(betaVersion)!.slice(1).map(Number)
  const y = b.match(betaVersion)!.slice(1).map(Number)
  const index = x.findIndex((part, i) => part !== y[i])
  return index === -1 ? 0 : x[index] - y[index]
}

/** The highest `-beta.N` version of a package on npm, betas go out on the `next` tag so it isn't `latest` */
export async function latestBeta(name: string): Promise<{ version: string; tarball: string } | undefined> {
  const response = await fetch(`https://registry.npmjs.org/${name}`, { headers: { accept: "application/vnd.npm.install-v1+json" } })
  if (response.status === 404) return undefined
  if (!response.ok) throw new Error(`npm replied ${response.status} for ${name}`)
  const { versions } = (await response.json()) as { versions: Record<string, { dist: { tarball: string } }> }
  const version = Object.keys(versions)
    .filter((v) => betaVersion.test(v))
    .sort(compareBetas)
    .at(-1)
  return version ? { version, tarball: versions[version].dist.tarball } : undefined
}

/** Downloads and measures the latest beta of a package, in a temporary directory which is removed afterwards */
export async function measureLatestBeta(name: string): Promise<PackageSizes | undefined> {
  const beta = await latestBeta(name)
  if (!beta) return undefined
  const response = await fetch(beta.tarball)
  if (!response.ok) throw new Error(`npm replied ${response.status} for the ${name}@${beta.version} tarball`)

  const dir = mkdtempSync(join(tmpdir(), "xd-bundle-size-"))
  try {
    execFileSync("tar", ["-xzf", "-", "-C", dir], { input: Buffer.from(await response.arrayBuffer()) })
    // npm tarballs keep everything in a package/ folder
    return await measurePackage(join(dir, "package"))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Measures every package, and its latest beta */
export async function compareWithBetas(): Promise<Comparison[]> {
  return Promise.all(
    workspacePackages().map(async (dir): Promise<Comparison> => {
      const current = await measurePackage(dir)
      try {
        return { current, beta: await measureLatestBeta(current.name) }
      } catch (error) {
        return { current, error: error instanceof Error ? error.message : String(error) }
      }
    })
  )
}

const size = (bytes: number) => (bytes < 1000 ? `${bytes} B` : `${(bytes / 1000).toFixed(1)} kB`)

function change(now: number, before: number): string {
  const diff = now - before
  if (diff === 0) return "no change"
  const percent = ((diff / before) * 100).toFixed(1)
  return diff > 0 ? `+${size(diff)} (+${percent}%)` : `-${size(-diff)} (${percent}%)`
}

/** A markdown table of the sizes, with notes for betas which couldn't be measured */
export function sizesTable(comparisons: Comparison[]): string {
  const rows = [
    "| Package | Entry | Minified | Gzipped | Latest beta, gzipped | Change, gzipped |",
    "| --- | --- | --: | --: | --: | --: |",
  ]
  const notes: string[] = []

  for (const { current, beta, error } of comparisons) {
    const before = new Map(beta?.entries.map((e) => [e.entry, e]))
    for (const entry of current.entries) {
      const old = before.get(entry.entry)
      const betaCell = old ? `${size(old.gzipped)} in ${beta!.version}` : beta ? `not in ${beta.version}` : error ? "unknown" : "not published"
      const changeCell = old ? change(entry.gzipped, old.gzipped) : error ? "" : "new"
      rows.push(`| ${current.name} | \`${entry.entry}\` | ${size(entry.minified)} | ${size(entry.gzipped)} | ${betaCell} | ${changeCell} |`)
    }
    for (const old of beta?.entries ?? []) {
      if (current.entries.some((e) => e.entry === old.entry)) continue
      rows.push(`| ${current.name} | \`${old.entry}\` | | | ${size(old.gzipped)} in ${beta!.version} | removed |`)
    }
    if (error) notes.push(`Couldn't measure the latest beta of ${current.name}: ${error}`)
  }

  return [rows.join("\n"), ...notes].join("\n\n")
}

/** A sentence for each entry point whose gzipped size grew by more than `threshold` (0.1 is 10%) since the latest beta */
export function grownEntries(comparisons: Comparison[], threshold: number): string[] {
  return comparisons.flatMap(({ current, beta }) =>
    current.entries.flatMap((entry) => {
      const old = beta?.entries.find((e) => e.entry === entry.entry)
      if (!old || entry.gzipped <= old.gzipped * (1 + threshold)) return []
      const name = entry.entry === "." ? current.name : `${current.name}/${entry.entry.replace(/^\.\//, "")}`
      return [`${name} is ${change(entry.gzipped, old.gzipped)} gzipped since ${beta!.version}`]
    })
  )
}

// `yarn bundle-size` prints the table
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(sizesTable(await compareWithBetas()))
}

// npm publish doesn't know yarn's 'workspace:' ranges, so before publishing a package this rewrites them in its
// package.json as ranges on the versions in this repo: 'workspace:*' and 'workspace:^' become '^<version>', and
// 'workspace:~' becomes '~<version>'.
//
// Usage: node scripts/resolve-workspace-ranges.mjs packages/xd-crossword-tools
import { existsSync, readdirSync, readFileSync, writeFileSync } from "fs"
import { join, resolve } from "path"
import { fileURLToPath } from "url"

const root = fileURLToPath(new URL("..", import.meta.url))
const readJSON = (file) => JSON.parse(readFileSync(file, "utf8"))

const versions = {}
for (const dir of readdirSync(join(root, "packages"))) {
  const file = join(root, "packages", dir, "package.json")
  if (!existsSync(file)) continue
  const { name, version } = readJSON(file)
  versions[name] = version
}

if (!process.argv[2]) throw new Error("Pass the folder of the package to publish")
const file = join(resolve(process.argv[2]), "package.json")
const pkg = readJSON(file)

for (const field of ["dependencies", "peerDependencies", "optionalDependencies", "devDependencies"]) {
  for (const [name, range] of Object.entries(pkg[field] || {})) {
    if (!range.startsWith("workspace:")) continue
    const version = versions[name]
    if (!version) throw new Error(`${pkg.name}'s ${field} has ${name}@${range}, which isn't a package in packages/`)

    const spec = range.slice("workspace:".length)
    const resolved = spec === "*" || spec === "^" ? `^${version}` : spec === "~" ? `~${version}` : spec
    pkg[field][name] = resolved
    console.log(`${pkg.name}: ${field} ${name} ${range} -> ${resolved}`)
  }
}

writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n")

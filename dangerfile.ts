import { markdown, warn } from "risk"
import { compareWithBetas, grownEntries, sizesTable } from "./scripts/bundleSize.mts"

/** How much an entry point's gzipped size can grow since the latest beta before Danger warns about it */
const growthWarning = 0.1

// Run by `yarn danger ci` in .github/workflows/danger.yml, after the packages are built
export default async () => {
  const comparisons = await compareWithBetas()

  markdown(
    [
      "### Bundle sizes",
      "Each entry point minified and gzipped, without its dependencies, compared with the latest beta on npm.",
      sizesTable(comparisons),
    ].join("\n\n")
  )

  for (const growth of grownEntries(comparisons, growthWarning)) warn(growth)
}

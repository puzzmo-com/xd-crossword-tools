import React from "react"
import { version } from "xd-crossword-tools"

const REPO = "https://github.com/puzzmo-com/xd-crossword-tools"

export const Header = ({ page }: { page: "playground" | "mass-import" }) => (
  <header className="site-header">
    <a className="brand" href="#/" aria-label="XD Crossword Tools">
      <span className="brand-cells" aria-hidden>
        <span>X</span>
        <span>D</span>
      </span>
      Crossword Tools
    </a>
    <a
      className="site-version"
      href={`${REPO}/blob/main/CHANGELOG.md`}
      target="_blank"
      rel="noopener noreferrer"
      title="Read the changelog"
    >
      {version}
    </a>
    <nav>
      <a href="#/" aria-current={page === "playground" ? "page" : undefined}>
        Playground
      </a>
      <a href="#/mass-import" aria-current={page === "mass-import" ? "page" : undefined}>
        Mass import
      </a>
      <a href={REPO} target="_blank" rel="noopener noreferrer">
        GitHub
      </a>
    </nav>
  </header>
)

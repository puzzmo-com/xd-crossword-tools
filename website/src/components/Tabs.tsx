import React, { useEffect, useRef } from "react"

export interface TabItem {
  id: string
  title: string
  /** Shown next to the title when there are some */
  count?: number
  /** Sits at the far end of the strip, for tabs which aren't about the open file */
  aside?: boolean
}

export const TabStrip = ({ tabs, active, onSelect }: { tabs: TabItem[]; active: string; onSelect: (id: string) => void }) => {
  const strip = useRef<HTMLDivElement>(null)

  // On a small screen the strip scrolls, so keep the open tab in it
  useEffect(() => {
    strip.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [active])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const index = tabs.findIndex((t) => t.id === active)
    const next = tabs[(index + step + tabs.length) % tabs.length]
    onSelect(next.id)
    document.getElementById(`tab-${next.id}`)?.focus()
  }

  const firstAside = tabs.find((t) => t.aside)?.id

  return (
    <div className="tab-strip" role="tablist" ref={strip} onKeyDown={handleKeyDown}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          id={`tab-${tab.id}`}
          type="button"
          role="tab"
          className={tab.id === firstAside ? "first-aside" : undefined}
          aria-selected={tab.id === active}
          aria-controls="tab-panel"
          tabIndex={tab.id === active ? 0 : -1}
          onClick={() => onSelect(tab.id)}
        >
          {tab.title}
          {!!tab.count && <span className="tab-count">{tab.count}</span>}
        </button>
      ))}
    </div>
  )
}

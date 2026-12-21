import React, { useEffect, useRef, useState } from "react"

export const FILE_TYPES = [".xd", ".puz", ".jpz", ".ipuz", ".json", ".xml", ".puz.txt"]

/** Lets crossword files be dropped anywhere on the page */
export const FileDrop = ({ onFiles }: { onFiles: (files: File[]) => void }) => {
  const [isDragging, setIsDragging] = useState(false)

  useEffect(() => {
    // The drag enters and leaves each element it goes over, it's only gone when it has left all of them
    let depth = 0
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files")

    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth++
      setIsDragging(true)
    }
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setIsDragging(false)
    }
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      // Before the editor sees it, which would paste the file's path or text
      e.preventDefault()
      e.stopPropagation()
      depth = 0
      setIsDragging(false)
      const files = Array.from(e.dataTransfer?.files ?? [])
      if (files.length) onFiles(files)
    }

    window.addEventListener("dragenter", enter, true)
    window.addEventListener("dragleave", leave, true)
    window.addEventListener("dragover", over, true)
    window.addEventListener("drop", drop, true)
    return () => {
      window.removeEventListener("dragenter", enter, true)
      window.removeEventListener("dragleave", leave, true)
      window.removeEventListener("dragover", over, true)
      window.removeEventListener("drop", drop, true)
    }
  }, [onFiles])

  if (!isDragging) return null
  return (
    <div className="file-drop">
      <p>Drop it to open it</p>
      <p>{FILE_TYPES.join("  ")}</p>
    </div>
  )
}

interface FilePickerProps {
  label: string
  onFiles: (files: File[]) => void
  multiple?: boolean
  className?: string
}

export const FilePicker = ({ label, onFiles, multiple, className }: FilePickerProps) => {
  const input = useRef<HTMLInputElement>(null)

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => input.current?.click()}
        title={`${FILE_TYPES.join(", ")}. You can also drop files on the page`}
      >
        {label}
      </button>
      <input
        type="file"
        hidden
        ref={input}
        multiple={multiple}
        accept={FILE_TYPES.join(",")}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          if (files.length) onFiles(files)
          // So that the same file can be picked again
          e.target.value = ""
        }}
      />
    </>
  )
}

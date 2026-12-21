import React, { useEffect } from "react"

/** Something which went wrong, in the corner of the page until it's closed or has been up for a while */
export const ErrorNotice = ({ title, message, onClose }: { title: string; message: string | null; onClose: () => void }) => {
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(onClose, 10_000)
    return () => clearTimeout(timer)
  }, [message, onClose])

  if (!message) return null
  return (
    <div className="error-notice" role="alert">
      <div>
        <strong>{title}</strong>
        <p>{message}</p>
      </div>
      <button type="button" onClick={onClose}>
        Close
      </button>
    </div>
  )
}

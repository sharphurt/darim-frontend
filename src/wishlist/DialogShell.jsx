import { useEffect, useRef } from 'react'

export function DialogShell({ labelledBy, className = '', busy, onClose, dismissOnBackdrop, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const element = ref.current
    element.showModal()
    return () => element.close()
  }, [])

  return <dialog ref={ref} className={('board-dialog ' + className).trim()} aria-labelledby={labelledBy}
    onCancel={event => {
      event.preventDefault()
      if (!busy) onClose()
    }}
    onClick={event => {
      if (dismissOnBackdrop && !busy && event.target === event.currentTarget) onClose()
    }}>
    {children}
  </dialog>
}

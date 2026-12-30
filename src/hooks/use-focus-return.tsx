import { useCallback, useEffect, useRef, type ReactNode } from 'react'

export function useFocusReturn(onCloseAutoFocus?: (event: Event) => void): {
  onCloseAutoFocus: (event: Event) => void
  rememberOpener: ReactNode
} {
  const openerRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    openerRef.current = document.activeElement as HTMLElement | null
  }, [])

  const handleCloseAutoFocus = useCallback(
    (event: Event) => {
      onCloseAutoFocus?.(event)
      if (!event.defaultPrevented && openerRef.current?.isConnected) {
        event.preventDefault()
        openerRef.current.focus()
      }
      openerRef.current = null
    },
    [onCloseAutoFocus]
  )

  return { onCloseAutoFocus: handleCloseAutoFocus, rememberOpener: null }
}

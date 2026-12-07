// Keeps a growing list of lines at its newest one: the Build and Log panels.
import { useCallback, useEffect, useRef } from 'react'
import type { UIEvent } from 'react'

/**
 * Follows the end of a scrolling element as `newest` changes, unless it was scrolled up
 * to read. `again` follows once more, as after the list is emptied.
 */
export function useStickToBottom(newest: unknown) {
  const ref = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const follow = useCallback(() => {
    const element = ref.current
    if (element && stick.current) element.scrollTop = element.scrollHeight
  }, [])
  useEffect(follow, [newest, follow])
  // A hidden tab is taken out of the page and comes back scrolled to the top, with no
  // change to its lines: its size coming back says when.
  useEffect(() => {
    if (!ref.current) return
    const observer = new ResizeObserver(follow)
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [follow])
  const onScroll = useCallback((event: UIEvent<HTMLElement>) => {
    const element = event.currentTarget
    stick.current = element.scrollHeight - element.scrollTop - element.clientHeight < 24
  }, [])
  const again = useCallback(() => void (stick.current = true), [])
  return { ref, onScroll, again }
}

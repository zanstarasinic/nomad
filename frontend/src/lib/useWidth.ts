import { useEffect, useRef, useState } from 'react'

/** Real width of an element, so charts draw text at full size. */
export function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(1000)
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(Math.max(e.contentRect.width, 240)))
    watch.observe(ref.current!)
    return () => watch.disconnect()
  }, [])
  return [ref, width] as const
}

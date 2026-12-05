import { useEffect, useRef, useState } from 'react'

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** A value that follows `target` like a spring. */
export function useSpring(target: number) {
  const [value, setValue] = useState(target)
  const now = useRef({ x: target, v: 0 })
  useEffect(() => {
    const s = now.current
    if (calm()) { s.x = target; s.v = 0; setValue(target); return }
    let frame = 0, last = performance.now()
    const step = (t: number) => {
      const dt = Math.min((t - last) / 1000, 1 / 30); last = t
      s.v += (260 * (target - s.x) - 30 * s.v) * dt
      s.x += s.v * dt
      if (Math.abs(target - s.x) < .002 && Math.abs(s.v) < .01) { s.x = target; s.v = 0; setValue(target); return }
      setValue(s.x); frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [target])
  return value
}

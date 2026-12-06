import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLeave } from '../lib/motion'

/**
 * Phone bottom sheet: slides up from the tab bar, closes on backdrop tap, Escape or a swipe down on the handle.
 * Locks page scroll while open and gives focus back to whatever opened it.
 */
export default function Sheet({ label, close: closeNow, children }: { label: string; close: () => void; children: ReactNode }) {
  const [leaving, close] = useLeave(closeNow)
  const panel = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; dy: number } | null>(null)
  const [dy, setDy] = useState(0)

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    addEventListener('keydown', key)
    panel.current?.focus({ preventScroll: true })   // the sheet, not its first field: a focused input would pop the keyboard
    return () => { removeEventListener('keydown', key); document.body.style.overflow = overflow; opener?.focus?.({ preventScroll: true }) }
  }, [close])

  return createPortal(<>
    <div className={`${leaving ? 'fade-out' : 'fade-in'} fixed inset-0 z-[60] bg-[#050414]/70`} onClick={close} aria-hidden="true" />
    <div ref={panel} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}
      className={`${leaving ? 'sheet-out' : 'sheet'} outline-none fixed inset-x-0 bottom-0 z-[61] max-h-[85dvh] flex flex-col bg-surface shadow-[0_-4px_0_0_#4B45A8,0_-12px_0_0_#050414]`}
      style={{ paddingBottom: 'env(safe-area-inset-bottom)', transform: dy ? `translateY(${dy}px)` : undefined }}>
      <div className="shrink-0 pt-3 pb-2 grid place-items-center cursor-grab touch-none" aria-hidden="true"
        onPointerDown={e => { drag.current = { y: e.clientY, dy: 0 }; (e.target as HTMLElement).setPointerCapture(e.pointerId) }}
        onPointerMove={e => { if (!drag.current) return; drag.current.dy = Math.max(0, e.clientY - drag.current.y); setDy(drag.current.dy) }}
        onPointerUp={() => { const d = drag.current?.dy ?? 0; drag.current = null; setDy(0); if (d > 80) close() }}
        onPointerCancel={() => { drag.current = null; setDy(0) }}>
        <span className="block w-10 h-1.5 bg-[#4B45A8]" />
      </div>
      <div className="overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
    </div>
  </>, document.body)
}

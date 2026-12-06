import { useEffect, useRef, useState } from 'react'
import { RefreshCw } from '../lib/icons'
import { t } from '../lib/i18n'

const TRIGGER = 70   // px of pull (after damping) that starts a sync

/**
 * Pull-to-refresh for the phone app. iOS gives a home-screen app no native gesture, so this listens for a downward
 * drag that starts at the very top of the page and shows a pixel tile that turns as you pull.
 */
export default function PullRefresh({ onRefresh, busy }: { onRefresh: () => void; busy: boolean }) {
  const [pull, setPull] = useState(0)
  const start = useRef<number | null>(null)
  const latest = useRef(0)

  useEffect(() => {
    if (!matchMedia('(pointer: coarse)').matches) return
    const down = (e: TouchEvent) => { start.current = scrollY <= 0 && !busy && !document.body.style.overflow ? e.touches[0].clientY : null }
    const move = (e: TouchEvent) => {
      if (start.current === null) return
      const dy = e.touches[0].clientY - start.current
      if (dy <= 0) { latest.current = 0; setPull(0); return }
      if (e.cancelable) e.preventDefault()          // keep the page still while pulling
      document.documentElement.dataset.pulling = ''
      latest.current = Math.min(110, dy * 0.5); setPull(latest.current)
    }
    const up = () => {
      if (start.current !== null && latest.current >= TRIGGER) onRefresh()
      delete document.documentElement.dataset.pulling
      start.current = null; latest.current = 0; setPull(0)
    }
    addEventListener('touchstart', down, { passive: true }); addEventListener('touchmove', move, { passive: false })
    addEventListener('touchend', up); addEventListener('touchcancel', up)
    return () => { removeEventListener('touchstart', down); removeEventListener('touchmove', move); removeEventListener('touchend', up); removeEventListener('touchcancel', up) }
  }, [onRefresh, busy])

  const shown = busy ? TRIGGER : pull
  // the page slides down by the pull (CSS --pull on <html>, read by .pull-shift), revealing the tile in the gap above it
  useEffect(() => { document.documentElement.style.setProperty('--pull', `${Math.round(shown)}px`) }, [shown])
  useEffect(() => () => { document.documentElement.style.removeProperty('--pull') }, [])
  if (!shown) return null
  const ready = pull >= TRIGGER
  return <div role="status" aria-live="polite" className="desk:hidden fixed inset-x-0 z-50 flex items-center justify-center gap-3 pointer-events-none"
    style={{ top: `calc(env(safe-area-inset-top) + ${Math.max(4, Math.round(shown - 66))}px)`, opacity: busy ? 1 : Math.min(1, pull / 40) }}>
    <span className={`grid place-items-center w-11 h-11 bg-surface ${ready || busy ? 'text-[#2CE8F5]' : 'text-text-secondary'}`}
      style={{ boxShadow: `0 0 0 3px ${ready || busy ? '#2CE8F5' : '#4B45A8'}, 5px 6px 0 3px #050414` }}>
      <RefreshCw size={22} className={busy ? 'animate-spin' : ''} style={busy ? undefined : { transform: `rotate(${Math.round(pull * 3)}deg)` }} /></span>
    <span className="text-[12px] text-text-secondary">{busy ? t('Sinhroniziram …', 'Syncing …') : ready ? t('Spusti za osvežitev', 'Release to refresh') : t('Povleci za osvežitev', 'Pull to refresh')}</span>
  </div>
}

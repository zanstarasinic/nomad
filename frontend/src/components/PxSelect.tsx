import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronsUpDown } from '../lib/icons'
import { t } from '../lib/i18n'

export type Option = string | { value: string; label: string; disabled?: boolean }
const norm = (o: Option) => typeof o === 'string' ? { value: o, label: o, disabled: false } : { disabled: false, ...o }

/**
 * Pixel dropdown that replaces the native <select>, whose macOS menu cannot be styled.
 * Button + listbox (ARIA), keyboard: arrows, Home/End, Enter/Space, Escape, type to jump.
 */
export default function PxSelect({ value, onChange, options, placeholder, className = '', ...aria }: {
  value: string; onChange: (v: string) => void; options: Option[]; placeholder?: string; className?: string; 'aria-label'?: string
}) {
  const items = options.map(norm)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [pos, setPos] = useState({ left: 0, top: 0, width: 0, up: false })
  const btn = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const typed = useRef({ text: '', at: 0 })
  const id = useId()
  const current = items.find(i => i.value === value)

  const place = () => {
    const r = btn.current!.getBoundingClientRect()
    const up = r.bottom + 320 > innerHeight && r.top > innerHeight - r.bottom
    const width = Math.min(Math.max(r.width, 200), innerWidth - 16)
    setPos({ left: Math.max(8, Math.min(r.left, innerWidth - width - 8)), top: up ? r.top : r.bottom, width, up })
  }
  const show = () => { place(); setActive(Math.max(0, items.findIndex(i => i.value === value))); setOpen(true) }
  const choose = (i: number) => { const it = items[i]; if (!it || it.disabled) return; onChange(it.value); setOpen(false); btn.current?.focus() }
  const step = (from: number, by: number) => { let i = from; do { i = (i + by + items.length) % items.length } while (items[i].disabled && i !== from); return i }

  useLayoutEffect(() => { if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' }) }, [open, active])
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => { if (!list.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false) }
    const move = (e: Event) => { if (!list.current?.contains(e.target as Node)) setOpen(false) }
    addEventListener('pointerdown', away); addEventListener('scroll', move, true); addEventListener('resize', move)
    return () => { removeEventListener('pointerdown', away); removeEventListener('scroll', move, true); removeEventListener('resize', move) }
  }, [open])

  function key(e: React.KeyboardEvent) {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show() }
      return
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => step(a, 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => step(a, -1)) }
    else if (e.key === 'Home') { e.preventDefault(); setActive(step(-1 + items.length, 1)) }
    else if (e.key === 'End') { e.preventDefault(); setActive(step(0, -1)) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active) }
    else if (e.key === 'Escape' || e.key === 'Tab') { setOpen(false) }
    else if (e.key.length === 1) {
      const now = Date.now(), t = typed.current
      t.text = (now - t.at > 700 ? '' : t.text) + e.key.toLowerCase(); t.at = now
      const i = items.findIndex(it => !it.disabled && it.label.toLowerCase().startsWith(t.text))
      if (i >= 0) setActive(i)
    }
  }

  return <>
    <button ref={btn} type="button" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={id} {...aria}
      onClick={() => open ? setOpen(false) : show()} onKeyDown={key}
      className={`field inline-flex items-center justify-between gap-3 text-left ${open ? '!border-[#2CE8F5]' : ''} ${className}`}>
      <span className={`truncate ${current ? '' : 'text-text-secondary'}`}>{current?.label ?? placeholder ?? t('Izberi', 'Choose')}</span>
      <ChevronsUpDown size={16} className="text-[#2CE8F5]" />
    </button>
    {open && createPortal(<ul ref={list} id={id} role="listbox" tabIndex={-1} aria-label={aria['aria-label']} aria-activedescendant={`${id}-${active}`}
      className="fixed z-[100] max-h-[min(320px,50dvh)] overflow-y-auto bg-[#15133A] py-1 text-[15px]"
      style={{ left: pos.left, width: pos.width, ...(pos.up ? { bottom: innerHeight - pos.top + 6 } : { top: pos.top + 6 }),
        boxShadow: '0 -3px 0 0 #2CE8F5, 0 3px 0 0 #2CE8F5, -3px 0 0 0 #2CE8F5, 3px 0 0 0 #2CE8F5, 7px 8px 0 0 #050414' }}>
      {items.map((it, i) => <li key={it.value} id={`${id}-${i}`} data-i={i} role="option" aria-selected={it.value === value} aria-disabled={it.disabled}
        onPointerEnter={() => !it.disabled && setActive(i)} onPointerDown={e => e.preventDefault()} onClick={() => choose(i)}
        className={`flex items-center gap-2 px-3 py-2 [@media(pointer:coarse)]:py-3 cursor-pointer ${it.disabled ? 'opacity-40 cursor-default' : ''} ${i === active ? 'bg-[#2CE8F5] text-[#0B0A1F]' : 'text-text-primary'}`}>
        <span className="w-4 shrink-0">{it.value === value && <Check size={16} />}</span><span className="truncate">{it.label}</span>
      </li>)}
    </ul>, document.body)}
  </>
}

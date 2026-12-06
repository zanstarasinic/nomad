import { useRef } from 'react'
import { eur } from '../lib/api'
import { useWidth } from '../lib/useWidth'

export interface Bill { merchant_clean: string; amount: number; next_expected_date: string }
import { locale, t } from '../lib/i18n'
const week = () => t('Pon Tor Sre Čet Pet Sob Ned', 'Mon Tue Wed Thu Fri Sat Sun').split(' ')

/** The month as a calendar: what each past day cost against the daily budget, and which bills fall on the days ahead. */
export default function MonthCalendar({ month, length, known, spent, variable, budget, bills, day, setDay, focus, isToday }: {
  month: string; length: number; known: number; spent: number[]; variable: number[]; budget: number
  bills: Bill[]; day: number; setDay: (d: number) => void; focus: number[] | null; isToday: (d: number) => boolean
}) {
  const [ref, W] = useWidth()
  const grid = useRef<HTMLDivElement>(null)
  const compact = W / 7 < 96
  const offset = (new Date(`${month}-01T12:00`).getDay() + 6) % 7
  const due = (d: number) => bills.filter(b => +b.next_expected_date.slice(8, 10) === d)
  const open = (d: number) => d <= known || due(d).length > 0
  const name = (d: number) => new Date(`${month}-${String(d).padStart(2, '0')}T12:00`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })

  const move = (by: number) => {
    let d = day + by
    while (d >= 1 && d <= length && !open(d)) d += Math.sign(by)
    if (d < 1 || d > length) return
    setDay(d)
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${d}"]`)?.focus()
  }
  const keys: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

  return <div ref={ref}>
    <div className="grid grid-cols-7 gap-1.5 sm:gap-2 mb-2" aria-hidden="true">
      {week().map(w => <span key={w} className="text-xs sm:text-[13px] text-text-secondary px-1 sm:px-3">{compact ? w[0] : w}</span>)}
    </div>
    <div ref={grid} className="grid grid-cols-7 gap-1.5 sm:gap-2" role="group" aria-label={t('Dnevi v mesecu', 'Days of the month')}
      onKeyDown={e => { if (e.key in keys) { e.preventDefault(); move(keys[e.key]) } }}>
      {Array.from({ length: offset }, (_, i) => <span key={`x${i}`} />)}
      {Array.from({ length }, (_, i) => i + 1).map(d => {
        const past = d <= known, list = due(d), chosen = d === day, today = isToday(d)
        const value = focus ? focus[d - 1] : spent[d - 1]
        const v = variable[d - 1], under = Math.min(v, budget), overBy = Math.max(v - budget, 0)
        const quiet = focus !== null && past && value < .5
        const label = past
          ? `${name(d)}: ${t('porabljeno', 'spent')} ${eur(spent[d - 1])}${v > budget ? `, ${eur(overBy)} ${t('čez dnevni proračun', 'over the daily budget')}` : ''}`
          : `${name(d)}: ${list.map(b => `${b.merchant_clean} ${eur(b.amount)}`).join(', ') || t('nič ne zapade', 'nothing due')}`
        const shell = `relative text-left rounded-xl sm:rounded-2xl flex flex-col transition-colors ${compact ? 'min-h-[68px] p-1.5' : 'min-h-[112px] p-3'}`
        const look = chosen ? 'bg-[#221E5C] text-text-primary shadow-[inset_0_0_0_3px_#2CE8F5,6px_6px_0_0_#050414]'
          : past ? `bg-surface ${open(d) ? 'hover:bg-surface-hover' : ''}` : `border ${due(d).length ? 'border-border' : 'border-[#221E5C]'}`
        return <button key={d} data-day={d} type="button" disabled={!open(d)} tabIndex={chosen ? 0 : -1}
          aria-pressed={chosen} aria-label={label} title={label} onClick={() => setDay(d)}
          className={`${shell} ${look} ${quiet ? 'opacity-35' : ''} disabled:cursor-default`}>
          <span className={`num flex items-center justify-center rounded-full font-medium ${compact ? 'text-[11px] h-5 w-5 -m-0.5' : 'text-[13px] h-7 w-7 -m-1'}
            ${today ? 'bg-[#FFD23F] text-[#0B0A1F] font-bold' : chosen ? 'text-[#2CE8F5] font-bold' : 'text-text-secondary'}`}>{d}</span>{today && !compact && <span className="px absolute top-3.5 right-3 text-[8px] text-[#FFD23F] uppercase">{t('danes', 'today')}</span>}

          {past && <>
            <span className={`num font-semibold tracking-[-0.02em] mt-auto ${compact ? 'text-[11px]' : 'text-xl'} ${value < .5 && !chosen ? 'text-text-secondary' : ''}`}>
              {eur(value, value >= 100 || compact ? 0 : 2)}</span>
            {!focus && <span className={`relative block h-1.5 rounded-full mt-1.5 bg-[#0B0A1F]`} aria-hidden="true">
              <span className={`absolute inset-y-0 left-0 rounded-l-full ${overBy ? '' : 'rounded-r-full'} bg-[#2CE8F5]`} style={{ width: `${under / budget * 50}%` }} />
              {overBy > 0 && <span className="absolute inset-y-0 left-1/2 rounded-r-full bg-[#FF8A1F]" style={{ width: `${Math.min(overBy / budget, 1) * 50}%` }} />}
              <span className={`absolute -top-1 -bottom-1 left-1/2 w-0.5 -ml-px rounded-full bg-[#F4F1E8]`} />
            </span>}
          </>}

          {!past && list.length > 0 && <span className="mt-auto flex flex-col gap-1 min-w-0">
            {list.slice(0, compact ? 1 : 2).map((b, i) => <span key={i} className={`num rounded-md border flex items-baseline justify-between gap-2 min-w-0
              ${compact ? 'px-1 py-0.5 text-[10px]' : 'px-2 py-1 text-xs'} border-[#8B5CF6] text-text-primary`}>
              {!compact && <span className="truncate">{b.merchant_clean}</span>}<span className="font-semibold shrink-0">{eur(b.amount, 0)}</span></span>)}
            {list.length > (compact ? 1 : 2) && <span className="text-[11px] text-text-secondary">+{list.length - (compact ? 1 : 2)} {t('več', 'more')}</span>}
          </span>}
        </button>
      })}
    </div>
    <div className="num mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-text-secondary" aria-hidden="true">
      <span className="flex items-center gap-2"><span className="relative w-8 h-1.5 bg-[#0B0A1F]"><span className="absolute inset-y-0 left-0 w-1/2 bg-[#2CE8F5]" /><span className="absolute -top-1 -bottom-1 left-1/2 w-0.5 -ml-px bg-[#F4F1E8]" /></span>{t('dnevni proračun', 'daily budget')} {eur(budget, 0)}</span>
      <span className="flex items-center gap-2"><span className="w-4 h-1.5 rounded-full bg-[#FF8A1F]" />{t('čez proračun', 'over budget')}</span>
      {bills.length > 0 && <span className="flex items-center gap-2"><span className="w-4 h-3 rounded-[4px] border border-[#8B5CF6]" />{t('obveznosti', 'bills')} {eur(bills.reduce((n, b) => n + b.amount, 0), 0)}</span>}
    </div>
  </div>
}

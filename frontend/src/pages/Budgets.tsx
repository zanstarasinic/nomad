import { useEffect, useRef, useState } from 'react'
import PxSelect from '../components/PxSelect'
import WidgetErrorBoundary from '../components/WidgetErrorBoundary'
import { State, Tile, Title } from '../components/ui'
import { Check, ChevronLeft, ChevronRight, Plus, Trash2, Undo2 } from '../lib/icons'
import { eur, getBudgets, putBudget, type Budget } from '../lib/api'
import { lookOf } from '../lib/categoryLook'
import { catLabel, catOptions, t } from '../lib/i18n'
import { useData } from '../lib/useData'
import { BUDGET_COLOR } from '../lib/weather'
import { monthName, shift } from './Overview'

const SEG = 20

/** HP bar for one budget: filled blocks = what is left, ▼ = what should be left today. */
export function BudgetBar({ b }: { b: Budget }) {
  const color = BUDGET_COLOR[b.status], filled = Math.round(Math.max(b.left, 0) / b.limit * SEG)
  const planLeft = b.limit - b.expected_by_today
  return <div className="relative flex gap-[3px] h-4" role="img" aria-label={t(`Ostane ${eur(Math.max(b.left, 0), 0)} od ${eur(b.limit, 0)}`, `${eur(Math.max(b.left, 0), 0)} of ${eur(b.limit, 0)} left`)}>
    {Array.from({ length: SEG }, (_, i) => <span key={i} className="flex-1" style={{ background: i < filled ? color : b.status === 'over' ? '#FF3DA833' : '#221E5C' }} />)}
    {b.expected_by_today > 0 && planLeft > 0 && <span className="absolute -top-3.5 -translate-x-1/2 text-[#F4F1E8] text-[11px] leading-none" style={{ left: `${planLeft / b.limit * 100}%` }}
      title={t(`Po planu bi ostalo ${eur(planLeft, 0)}`, `${eur(planLeft, 0)} should be left by plan`)}>▼</span>}
  </div>
}

function Limit({ b, save, busy }: { b: Budget; save: (v: number) => void; busy: boolean }) {
  const [v, setV] = useState(String(b.limit))
  useEffect(() => setV(String(b.limit)), [b.limit])
  const cancel = useRef(false)   // Escape: blur must not save the stale typed value
  const commit = () => {
    const n = Math.round(+v.replace(',', '.') * 100) / 100
    if (!cancel.current && n > 0 && n !== b.limit) save(n); else setV(String(b.limit))
    cancel.current = false
  }
  return <label className="relative shrink-0">
    <span className="sr-only">{t(`Meja za ${catLabel(b.category)}`, `Limit for ${catLabel(b.category)}`)}</span>
    <span aria-hidden="true" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-secondary text-[15px]">€</span>
    <input className="field num w-[80px] sm:w-[92px] !pl-6 text-right" inputMode="decimal" value={v} disabled={busy} onChange={e => setV(e.target.value)}
      onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { cancel.current = true; (e.target as HTMLInputElement).blur() } }} />
  </label>
}

export default function Budgets({ month, setMonth, thisMonth }: { month: string; setMonth: (m: string) => void; thisMonth: string }) {
  const { data, error, reload } = useData(() => getBudgets(month), month)
  const [ask, setAsk] = useState<string | null>(null)
  const [gone, setGone] = useState<Budget[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  const [news, setNews] = useState('')
  const [pick, setPick] = useState('')
  const [amount, setAmount] = useState('')

  async function act(category: string, limit: number | null, after?: () => void) {
    setBusy(category); setProblem(''); setNews('')
    try { await putBudget(category, limit); after?.(); await reload() } catch (e) { setProblem((e as Error).message) } finally { setBusy(null) }
  }
  const remove = (b: Budget) => act(b.category, null, () => { setGone(g => [...g, b]); setAsk(null) })
  const undo = (b: Budget) => act(b.category, b.limit, () => setGone(g => g.filter(x => x.category !== b.category)))
  const add = (category: string, limit: number) => act(category, limit, () => {
    setGone(g => g.filter(x => x.category !== category)); setPick(''); setAmount('')
    setNews(t(`Proračun za ${catLabel(category)}: ${eur(limit, 0)} na mesec.`, `Budget for ${catLabel(category)}: ${eur(limit, 0)} a month.`))
  })

  const rows = data ? [...data.budgets.map(b => ({ b, removed: false })), ...gone.filter(g => !data.budgets.some(b => b.category === g.category)).map(b => ({ b, removed: true }))] : []
  const free = data ? data.categories.filter(c => !data.budgets.some(b => b.category === c)) : []
  const total = data?.budgets.reduce((n, b) => ({ spent: n.spent + b.spent, limit: n.limit + b.limit }), { spent: 0, limit: 0 })
  const newLimit = +amount.replace(',', '.')

  return <main className="page">
    <Title name={t('Proračuni', 'Budgets')}>
      <div className="flex items-center gap-1 -mr-2">
        <button aria-label={t('Prejšnji mesec', 'Previous month')} className="p-3 desk:p-2 text-[#2CE8F5] hover:bg-[#221E5C]" onClick={() => setMonth(shift(month, -1))}><ChevronLeft size={20} /></button>
        <span className="px text-[10px] sm:text-[12px] min-w-[130px] text-center whitespace-nowrap uppercase">{monthName(month)}</span>
        <button aria-label={t('Naslednji mesec', 'Next month')} className="p-3 desk:p-2 text-[#2CE8F5] hover:bg-[#221E5C] disabled:opacity-25" disabled={month >= thisMonth} onClick={() => setMonth(shift(month, 1))}><ChevronRight size={20} /></button>
      </div>
    </Title>
    {error || !data ? <State error={error} retry={reload} /> : <div className="max-w-[760px] space-y-5">
      {problem && <p role="alert" className="card !py-3 text-[#FFD23F]">{problem}</p>}
      <p role="status" className={news ? 'flex items-center gap-2 text-[15px]' : 'sr-only'}>{news && <Check size={16} className="text-[#3DFF7A] shrink-0" />}{news}</p>

      {total && total.limit > 0 && <section className="on-sky">
        <p className="px num text-[28px] sm:text-[40px] leading-none text-[#FFD23F] [text-shadow:4px_4px_0_#7A2A52]">{eur(total.spent, 0)}</p>
        <p className="soft text-[17px] mt-3">{t('od', 'of')} <span className="num text-text-primary">{eur(total.limit, 0)}</span> · <span className="num">{data.budgets.length}</span> {t(data.budgets.length === 1 ? 'proračun' : data.budgets.length === 2 ? 'proračuna' : data.budgets.length < 5 ? 'proračuni' : 'proračunov', data.budgets.length === 1 ? 'budget' : 'budgets')}</p>
      </section>}

      {rows.length > 0 ? <WidgetErrorBoundary><section className="card !p-0 overflow-hidden">
        <ul>{rows.map(({ b, removed }) => {
          const open = ask === b.category, color = BUDGET_COLOR[b.status]
          return <li key={b.category} className="px-3 sm:px-6 py-4 border-b-2 border-[#221E5C] last:border-0">
            <div className="flex items-center gap-3">
              <Tile look={lookOf(b.category)} />
              <div className="min-w-0 flex-1">
                <p className={`text-[16px] font-medium truncate ${removed ? 'line-through text-text-secondary' : ''}`} title={catLabel(b.category)}>{catLabel(b.category)}</p>
                <p className="text-[13px] text-text-secondary mt-0.5 [&>span]:whitespace-nowrap">{removed ? t('odstranjeno, poraba ostane', 'removed, spending stays')
                  : <><span><span className="num text-text-primary">{eur(b.spent, 0)}</span> / <span className="num">{eur(b.limit, 0)}</span></span> · <span className="num" style={{ color }}>{b.left >= 0 ? t(`še ${eur(b.left, 0)}`, `${eur(b.left, 0)} left`) : t(`${eur(-b.left, 0)} čez`, `${eur(-b.left, 0)} over`)}</span></>}</p>
              </div>
              {removed
                ? <button className="btn" disabled={busy !== null} onClick={() => undo(b)}><Undo2 size={14} />{busy === b.category ? '…' : t('Razveljavi', 'Undo')}</button>
                : <>
                  <Limit b={b} busy={busy === b.category} save={v => act(b.category, v)} />
                  <button aria-expanded={open} aria-label={t(`Odstrani proračun za ${catLabel(b.category)}`, `Remove the budget for ${catLabel(b.category)}`)}
                    className={`grid place-items-center w-10 h-10 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 -mr-1 ${open ? 'bg-[#221E5C] text-text-primary' : 'text-text-secondary hover:bg-[#221E5C] hover:text-text-primary'}`}
                    onClick={() => setAsk(open ? null : b.category)}><Trash2 size={18} /></button>
                </>}
            </div>
            {!removed && <div className="mt-4 sm:pl-[52px]"><BudgetBar b={b} /></div>}
            {open && !removed && <div className="mt-4 p-4 bg-canvas shadow-[inset_0_0_0_2px_#2C2870] text-[15px]" role="group" aria-label={t('Odstrani proračun', 'Remove budget')}>
              <p className="font-semibold">{t(`Odstranim proračun za ${catLabel(b.category)}?`, `Remove the budget for ${catLabel(b.category)}?`)}</p>
              <p className="text-text-secondary mt-1">{t(`Meja ${eur(b.limit, 0)} izgine, transakcije ostanejo. Takoj lahko razveljaviš ali ga spet dodaš.`, `The ${eur(b.limit, 0)} limit goes away, transactions stay. You can undo right away or add it again.`)}</p>
              <div className="flex flex-wrap gap-2 mt-4">
                <button className="btn go" disabled={busy !== null} onClick={() => remove(b)}>{busy === b.category ? '…' : t('Da, odstrani', 'Yes, remove')}</button>
                <button className="btn" onClick={() => setAsk(null)}>{t('Ne, pusti', 'No, keep it')}</button>
              </div>
            </div>}
          </li>
        })}</ul>
      </section></WidgetErrorBoundary>
        : <p className="card text-text-secondary">{t('Še ni proračunov. Dodaj mesečno mejo za kategorijo in NOMAD bo pokazal, koliko je še ostane.', 'No budgets yet. Add a monthly limit to a category and NOMAD shows how much is left.')}</p>}

      <WidgetErrorBoundary><section className="card" aria-labelledby="hint-title">
        <h2 id="hint-title">{t('Predlogi', 'Suggestions')}</h2>
        {data.suggestions.length > 0 && <ul className="mt-3 -mx-2">{data.suggestions.map(s => <li key={s.category} className="flex items-center gap-3 px-2 py-2">
          <Tile look={lookOf(s.category)} size={36} />
          <span className="min-w-0 flex-1 truncate text-[16px]" title={t('Mediana zadnjih 3 celih mesecev, zaokroženo navzgor', 'Median of the last 3 complete months, rounded up')}>{catLabel(s.category)}</span>
          <button className="btn shrink-0 min-w-[112px]" disabled={busy !== null} onClick={() => add(s.category, s.limit)} aria-label={t(`Dodaj proračun ${eur(s.limit, 0)} za ${catLabel(s.category)}`, `Add a ${eur(s.limit, 0)} budget for ${catLabel(s.category)}`)}>
            <Plus size={14} /><span className="num !font-[inherit]">{busy === s.category ? '…' : eur(s.limit, 0)}</span></button>
        </li>)}</ul>}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <PxSelect className="flex-1 min-w-[180px]" aria-label={t('Kategorija', 'Category')} value={pick} onChange={setPick} placeholder={t('Druga kategorija …', 'Other category …')} options={catOptions(free)} />
          <label className="relative"><span className="sr-only">{t('Mesečna meja', 'Monthly limit')}</span>
            <span aria-hidden="true" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-secondary text-[15px]">€</span>
            <input className="field num w-[92px] !pl-6 text-right" inputMode="decimal" placeholder="100" value={amount} onChange={e => setAmount(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && pick && newLimit > 0) add(pick, newLimit) }} /></label>
          <button className="btn go" disabled={!pick || !(newLimit > 0) || busy !== null} onClick={() => add(pick, newLimit)}><Plus size={14} />{t('Dodaj', 'Add')}</button>
        </div>
      </section></WidgetErrorBoundary>
    </div>}
  </main>
}

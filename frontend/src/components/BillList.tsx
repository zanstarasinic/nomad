import { ArrowUp, Check, EyeOff, Undo2 } from '../lib/icons'
import { useState } from 'react'
import { eur, hideSub, inDays, restoreSub, shortDate, type Subscription } from '../lib/api'
import type { Bill } from './MonthCalendar'
import { t } from '../lib/i18n'

export interface Pool { daily: number; free: number; days: number }

/**
 * Upcoming bills. Hiding one ("ni naročnina") explains exactly what changes before it happens,
 * stays visible with an undo, and hidden ones can always be brought back.
 */
export default function BillList({ bills, hidden, changed, pool, limit, highlight, onHover, hikes }: {
  bills: Bill[]; hidden: Subscription[]; changed: () => Promise<void>; pool: Pool
  limit?: number; highlight?: string | null; onHover?: (name: string | null) => void; hikes?: Set<string>
}) {
  const [ask, setAsk] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  const [news, setNews] = useState('')
  const [justHidden, setJustHidden] = useState<Bill[]>([])
  const [showHidden, setShowHidden] = useState(false)
  const after = (amount: number) => (pool.free + amount) / Math.max(pool.days, 1)

  async function act(name: string, hide: boolean, bill?: Bill, amount = 0) {
    setBusy(name); setProblem(''); setNews('')
    try {
      await (hide ? hideSub(name) : restoreSub(name))
      setJustHidden(j => hide && bill ? [...j, bill] : j.filter(b => b.merchant_clean !== name))
      setAsk(null)
      await changed()
      setNews(hide ? t(`${name} je skrit. Varno za porabo danes je zdaj ${eur(after(amount))}.`, `${name} is hidden. Safe to spend today is now ${eur(after(amount))}.`) : t(`${name} je spet med obveznostmi.`, `${name} counts as a bill again.`))
    } catch (e) { setProblem((e as Error).message) } finally { setBusy(null) }
  }

  const all = [...bills.map(b => ({ b, gone: false })), ...justHidden.filter(h => !bills.some(b => b.merchant_clean === h.merchant_clean)).map(b => ({ b, gone: true }))]
    .sort((x, y) => x.b.next_expected_date.localeCompare(y.b.next_expected_date))
  // The highlighted bill always shows, even when it is further down than the limit.
  const rows = limit ? all.filter((r, i) => i < limit || r.b.merchant_clean === highlight || r.b.merchant_clean === ask || r.gone) : all
  const older = hidden.filter(h => !justHidden.some(j => j.merchant_clean === h.merchant_clean))

  return <div onMouseLeave={() => onHover?.(null)}>
    {problem && <p role="alert" className="text-sm text-[#FFD23F] mb-2">{problem}</p>}
    <p role="status" className={news ? 'flex items-center gap-2 text-sm mb-2' : 'sr-only'}>{news && <Check size={15} strokeWidth={2} className="text-[#3DFF7A] shrink-0" />}{news}</p>
    <ul>
      {rows.map(({ b, gone }) => {
        const lit = highlight === b.merchant_clean, open = ask === b.merchant_clean
        return <li key={b.merchant_clean} onMouseEnter={() => onHover?.(b.merchant_clean)}>
          <div className={`group grid grid-cols-[1fr_auto_auto] sm:grid-cols-[84px_1fr_auto_auto] items-center gap-x-3 -mx-2 px-2 py-1.5 rounded-lg text-[15px] transition-colors ${lit ? 'bg-elevated' : ''}`}>
            <span className="hidden sm:block num text-sm text-text-secondary whitespace-nowrap">{shortDate(b.next_expected_date)}</span>
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0"><span className={`truncate min-w-0 max-w-full ${gone ? 'line-through text-text-secondary' : ''}`}>{b.merchant_clean}</span>
                {hikes?.has(b.merchant_clean) && !gone && <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-1 bg-[#FF8A1F] text-[#0B0A1F] px text-[8px] leading-none uppercase shadow-[2px_2px_0_0_#050414]" title={t('Zadnje plačilo je bilo dražje od prejšnjega', 'The last payment was higher than the one before')}><ArrowUp size={10} />{t('Dražje', 'Pricier')}</span>}</span>
              <span className="block text-xs text-text-secondary whitespace-nowrap truncate">
                <span className="sm:hidden num">{shortDate(b.next_expected_date)} · </span>{gone ? t('skrito, ne šteje več v obveznosti', 'hidden, no longer counted as a bill') : <span className="num">{inDays(b.next_expected_date)}</span>}
              </span>
            </span>
            <span className={`num ${gone ? 'line-through text-text-secondary' : ''}`}>{eur(b.amount)}</span>
            {gone
              ? <button className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[13px] border border-control bg-elevated hover:border-[#2CE8F5] disabled:opacity-50" disabled={busy !== null}
                onClick={() => act(b.merchant_clean, false)}><Undo2 size={14} strokeWidth={1.75} />{busy === b.merchant_clean ? '…' : t('Razveljavi', 'Undo')}</button>
              : <button aria-expanded={open} title={t(`${b.merchant_clean} ni naročnina? Skrij iz obveznosti`, `${b.merchant_clean} isn't a subscription? Hide it from bills`)}
                className={`grid place-items-center w-8 h-8 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:-mr-2 rounded-full transition-opacity hover:bg-elevated hover:text-text-primary focus-visible:opacity-100 [@media(hover:none)]:opacity-100
                  ${open ? 'opacity-100 bg-elevated text-text-primary' : 'opacity-0 group-hover:opacity-100 text-text-secondary'}`}
                onClick={() => { setAsk(open ? null : b.merchant_clean); setNews('') }}>
                <EyeOff size={16} strokeWidth={1.5} /><span className="sr-only">{t(`Skrij ${b.merchant_clean} iz obveznosti`, `Hide ${b.merchant_clean} from bills`)}</span></button>}
          </div>

          {open && !gone && <div className="mt-1 mb-3 rounded-xl border border-border bg-canvas p-4 text-sm" role="group" aria-label={t(`Skrij ${b.merchant_clean}`, `Hide ${b.merchant_clean}`)}>
            <p className="text-[15px] font-semibold">{t(`Skrijem ${b.merchant_clean} iz obveznosti?`, `Hide ${b.merchant_clean} from bills?`)}</p>
            <p className="text-text-secondary mt-1">{t('Naredi to, če to ni redno mesečno plačilo.', "Do this if it isn't a regular monthly payment.")}</p>
            <ul className="mt-3 space-y-1.5 list-disc pl-5 marker:text-text-secondary">
              <li><span>{t('Za', 'No')} <span className="num">{shortDate(b.next_expected_date)}</span> {t('ne bo več rezerviranih', 'reservation of')} <span className="num">{eur(b.amount)}</span>{t('.', ' any more.')}</span></li>
              <li><span>{t('Varno za porabo danes:', 'Safe to spend today:')} <span className="num">{eur(pool.daily)} → <b className="font-semibold text-[#3DFF7A]">{eur(after(b.amount))}</b></span></span></li>
              <li><span>{t('Pretekla plačila ostanejo, kot so. Nič se ne izbriše.', 'Past payments stay as they are. Nothing is deleted.')}</span></li>
              <li><span>{t('Kadarkoli ga vrneš pod »Skrite naročnine«.', 'Bring it back any time under "Hidden subscriptions".')}</span></li>
            </ul>
            <div className="flex flex-wrap gap-2 mt-4">
              <button className="btn go" disabled={busy !== null} onClick={() => act(b.merchant_clean, true, b, b.amount)}>{busy === b.merchant_clean ? t('Skrivam …', 'Hiding …') : t(`Da, skrij ${b.merchant_clean}`, `Yes, hide ${b.merchant_clean}`)}</button>
              <button className="btn" onClick={() => setAsk(null)}>{t('Ne, pusti', 'No, keep it')}</button>
            </div>
          </div>}
        </li>
      })}
      {!rows.length && <li className="py-2 text-text-secondary">{t('Do konca meseca ne pričakujem več naročnin.', 'No more subscriptions expected this month.')}</li>}
    </ul>

    {older.length > 0 && <div className="mt-3">
      <button className="text-sm text-text-secondary hover:text-text-primary" aria-expanded={showHidden} onClick={() => setShowHidden(!showHidden)}>
        {showHidden ? t(`Skrite naročnine (${older.length}) ▴`, `Hidden subscriptions (${older.length}) ▴`) : t(`Pokaži skrite naročnine (${older.length}) ▾`, `Show hidden subscriptions (${older.length}) ▾`)}</button>
      {showHidden && <>
        <p className="text-sm text-text-secondary mt-2 mb-1">{t('Te ne štejejo med obveznosti. »Vrni med obveznosti« jo spet doda in zmanjša znesek za porabo.', "These don't count as bills. \"Count as a bill again\" adds it back and lowers what is safe to spend.")}</p>
        <ul>
          {older.map(s => <li key={s.merchant_clean} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 py-1 text-[15px] text-text-secondary">
            <span className="truncate">{s.merchant_clean}</span><span className="num">{eur(s.latest_amount)}</span>
            <button className="h-8 px-3 rounded-full text-[13px] border border-control bg-elevated text-text-primary hover:border-[#2CE8F5] disabled:opacity-50" disabled={busy !== null}
              onClick={() => act(s.merchant_clean, false)} aria-label={t(`Vrni ${s.merchant_clean} med obveznosti`, `Count ${s.merchant_clean} as a bill again`)}>{busy === s.merchant_clean ? '…' : t('Vrni med obveznosti', 'Count as a bill again')}</button>
          </li>)}
        </ul>
      </>}
    </div>}
  </div>
}

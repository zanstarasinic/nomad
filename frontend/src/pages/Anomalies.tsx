import { useState } from 'react'
import DriftList from '../components/DriftList'
import InsightChart from '../components/InsightChart'
import WidgetErrorBoundary from '../components/WidgetErrorBoundary'
import TransactionDrawer from '../components/TransactionDrawer'
import { Days, State, Tile, Title } from '../components/ui'
import { ackAnomaly, eur, getAnomalies, getMining, getTransactions, linkFlik, unlink, type Anomaly, type InsightAction, type Tx } from '../lib/api'
import { AlertTriangle, Check, ChevronRight, Undo2 } from '../lib/icons'
import { useData } from '../lib/useData'
import { locale, plural, t } from '../lib/i18n'

const typeName = (k: string) => k === 'merchant_outlier' ? t('Nenavaden znesek', 'Unusual amount') : k === 'frequency_spike' ? t('Veliko nakupov', 'Many purchases') : t('Nov trgovec', 'New merchant')
const date = (iso: string) => new Date(iso.slice(0, 10) + 'T12:00').toLocaleDateString(locale(), { day: 'numeric', month: 'short' })

export default function Anomalies({ go }: { go: (page: 'Transactions', filter: { category?: string; month?: string }) => void }) {
  const [days, setDays] = useState(60)
  const { data, error, reload } = useData(() => getAnomalies(days), String(days))
  const mining = useData(getMining, 'mining')
  const [open, setOpen] = useState<string | null>(null)
  const [drawer, setDrawer] = useState<{ tx: Tx; start: 0 | 1 | 2 } | null>(null)
  const [news, setNews] = useState<{ text: string; undo?: () => Promise<void> } | null>(null)
  const [busy, setBusy] = useState(false)
  const [showDone, setShowDone] = useState(false)
  const todo = (data ?? []).filter(a => !a.acknowledged), done = (data ?? []).filter(a => a.acknowledged)

  async function act(work: () => Promise<{ text: string; undo?: () => Promise<void> } | void>) {
    setBusy(true)
    try { const r = await work(); if (r) setNews(r); await reload() } catch (e) { setNews({ text: (e as Error).message }) } finally { setBusy(false) }
  }
  const ack = (a: Anomaly, ok: boolean) => act(async () => {
    await ackAnomaly(a.id, ok)
    const name = a.explain?.headline ?? a.merchant_clean
    return ok ? { text: t(`»${name}« je označeno kot v redu.`, `"${name}" is marked as fine.`), undo: async () => { await ackAnomaly(a.id, false) } } : { text: t('Spet je med odstopanji za pregled.', 'It is back among the anomalies to review.') }
  })
  async function openTx(a: Anomaly | null, id: number, start: 0 | 1 | 2) {
    const code = a && a.transaction_id === id ? a.tx_code : undefined
    const list = await getTransactions(code ? { search: code } : {})
    const tx = list.find(t => t.id === id)
    if (tx) setDrawer({ tx, start })
  }
  function run(a: Anomaly, action: InsightAction) {
    if (action.type === 'week') return go('Transactions', { category: action.category, month: action.month })
    if (action.type === 'link_flik') return act(async () => {
      const tx = await linkFlik(action.transaction_id, action.other_id, action.amount)
      const link = tx.links.find(l => l.other_id === action.other_id)
      return { text: t(`Povezano: ${eur(action.amount)} se odšteje od nakupa, zdaj šteje ${eur(-tx.effective_amount)}.`, `Linked: ${eur(action.amount)} comes off the purchase, which now counts as ${eur(-tx.effective_amount)}.`), undo: link ? async () => { await unlink(link.id) } : undefined }
    })
    return openTx(a, action.transaction_id, action.type === 'split' ? 1 : 0)
  }

  return <main className="page">
    <Title name={t('Odstopanja', 'Anomalies')}><Days value={days} set={setDays} options={[30, 60, 90, 180]} /></Title>
    {error || !data ? <State error={error} retry={reload} /> : <div className="max-w-[860px] space-y-6">
      <p className="text-[15px] desk:text-[17px] text-text-secondary -mt-2">
        {todo.length ? <><span className="num text-[#FFD23F]">{todo.length}</span> {plural(todo.length, ['stvar', 'stvari', 'stvari', 'stvari'], ['thing', 'things'])} {t('za pregled. Klikni vrstico in izveš, zakaj je nenavadna, kaj pomeni zate in kaj lahko narediš.', 'to review. Open a row to see why it is unusual, what it means for you and what you can do.')}</> : t('Nič nenavadnega za pregled. Vse je v redu.', 'Nothing unusual to review. All good.')}
      </p>
      {news && <div role="status" className="card !py-4 flex flex-wrap items-center gap-3">
        <Check size={18} className="text-[#3DFF7A]" /><span className="mr-auto">{news.text}</span>
        {news.undo && <button className="btn" disabled={busy} onClick={() => { const u = news.undo!; setNews(null); void act(async () => { await u(); return { text: t('Razveljavljeno.', 'Undone.') } }) }}><Undo2 size={14} />{t('Razveljavi', 'Undo')}</button>}
      </div>}

      <ul className="space-y-3 desk:space-y-6">
        {todo.map(a => { const e = a.explain, on = open === a.id
          return <li key={a.id} className="card !p-0">
            <button className="w-full flex items-center gap-3 sm:gap-4 p-3 sm:p-6 text-left hover:bg-[#1A1748] active:bg-[#1A1748]" aria-expanded={on} onClick={() => setOpen(on ? null : a.id)}>
              <span className="desk:hidden"><Tile look={{ icon: AlertTriangle, color: a.severity === 'high' ? '#FF3DA8' : '#FF8A1F' }} /></span>
              <AlertTriangle size={22} className={`hidden desk:block ${a.severity === 'high' ? 'text-[#FF3DA8]' : 'text-[#FF8A1F]'}`} />
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] sm:text-[17px] font-semibold line-clamp-2 desk:truncate">{e?.headline ?? a.merchant_clean}</span>
                <span className="block text-[14px] text-text-secondary mt-0.5">{typeName(a.anomaly_type)} · {date(a.timestamp)}<span className="num sm:hidden text-[#FF8A1F] whitespace-nowrap"> · {eur(a.amount)}</span></span>
              </span>
              <span className="num hidden sm:inline text-[17px] text-[#FF8A1F] whitespace-nowrap">{eur(a.amount)}</span>
              <ChevronRight size={20} className={`text-[#2CE8F5] transition-transform ${on ? 'rotate-90' : ''}`} />
            </button>
            {on && e && <div className="px-5 sm:px-6 pb-6 space-y-6 border-t-2 border-[#221E5C] pt-5">
              <section>
                <h3 className="px text-[10px] text-[#2CE8F5] uppercase mb-3">{t('Zakaj je nenavadno', 'Why it is unusual')}</h3>
                <div className="space-y-1.5 text-[16px]">{e.why.map((w, i) => <p key={i} className={i ? 'text-text-secondary' : ''}>{w}</p>)}</div>
                {e.chart && <div className="mt-4"><InsightChart chart={e.chart} /></div>}
                {e.items.length > 0 && <ul className="mt-4 divide-y divide-[#221E5C] text-[15px]">
                  {e.items.map(it => <li key={it.id} className="grid grid-cols-[64px_1fr_auto] gap-3 py-2"><span className="num text-text-secondary">{date(it.date)}</span><span className="truncate">{it.merchant}</span><span className="num">{eur(it.amount)}</span></li>)}
                </ul>}
              </section>
              {e.impact.length > 0 && <section>
                <h3 className="px text-[10px] text-[#2CE8F5] uppercase mb-3">{t('Kaj to pomeni zate', 'What it means for you')}</h3>
                <ul className="space-y-1.5 text-[16px]">{e.impact.map((line, i) => <li key={i} className="flex gap-2.5"><span className="text-[#FFD23F]">▸</span><span>{line}</span></li>)}</ul>
              </section>}
              {e.reasons.length > 0 && <section>
                <h3 className="px text-[10px] text-[#2CE8F5] uppercase mb-3">{t('Mogoče', 'Maybe')}</h3>
                <ul className="space-y-3">{e.reasons.map((r, i) => <li key={i} className="bg-[#0B0A1F] p-4 flex flex-wrap items-center gap-3 shadow-[inset_0_0_0_2px_#221E5C]">
                  <span className="text-[15px] mr-auto min-w-[220px] flex-1">{r.text}</span>
                  {r.action && <button className="btn" disabled={busy} onClick={() => run(a, r.action!)}>{r.action.label}</button>}
                </li>)}</ul>
              </section>}
              <div className="flex flex-wrap gap-3 pt-1">
                {a.transaction_id != null && <button className="btn" onClick={() => openTx(a, a.transaction_id!, 0)}>{t('Odpri transakcijo', 'Open transaction')}</button>}
                <button className="btn go" disabled={busy} onClick={() => ack(a, true)} title={t('Umakne ga s seznama za pregled; kadarkoli ga vrneš', 'Takes it off the review list; bring it back any time')}>
                  <Check size={14} />{t('To je v redu', "It's fine")}</button>
              </div>
            </div>}
          </li> })}
      </ul>

      {mining.data && <WidgetErrorBoundary><DriftList items={mining.data.category_drift} min={mining.data.category_drift_min_eur}
        since={mining.data.common_start_date} open={category => go('Transactions', { category })} /></WidgetErrorBoundary>}

      {done.length > 0 && <section className="card">
        <button className="w-full flex items-center justify-between text-left" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
          <h2>{t('Pregledano', 'Reviewed')} ({done.length})</h2><ChevronRight size={18} className={`text-[#2CE8F5] transition-transform ${showDone ? 'rotate-90' : ''}`} />
        </button>
        {showDone && <>
          <p className="text-[14px] text-text-secondary mt-3">{t('Označena so kot v redu. »Vrni« jih spet doda med odstopanja za pregled.', 'Marked as fine. "Bring back" puts them back on the review list.')}</p>
          <ul className="mt-3 divide-y divide-[#221E5C]">{done.map(a => <li key={a.id} className="flex items-center gap-3 py-2.5 text-[15px]">
            <span className="min-w-0 mr-auto truncate">{a.explain?.headline ?? a.merchant_clean} <span className="text-text-secondary">· {date(a.timestamp)}</span></span>
            <span className="num text-text-secondary">{eur(a.amount)}</span>
            <button className="btn" disabled={busy} onClick={() => ack(a, false)}>{t('Vrni', 'Bring back')}</button>
          </li>)}</ul>
        </>}
      </section>}
    </div>}
    {drawer && <TransactionDrawer key={drawer.tx.id} tx={drawer.tx} start={drawer.start} close={() => setDrawer(null)} changed={async () => { await reload() }} />}
  </main>
}

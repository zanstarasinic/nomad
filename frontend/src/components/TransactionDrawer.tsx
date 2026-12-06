import { Plus, Trash2, X } from '../lib/icons'
import PxSelect from './PxSelect'
import { Tile } from './ui'
import { txLook } from '../lib/categoryLook'
import { useLeave } from '../lib/motion'
import { catOptions, locale, t as tr } from '../lib/i18n'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { CATEGORIES, eur, getTransactions, linkFlik, patchTx, saveSplits, unlink, type Tx } from '../lib/api'

const TABS = ['Kategorija in pravilo', 'Razdeli račun', 'Poveži Flik'] as const   // ids; shown through tabName()
const tabName = (id: (typeof TABS)[number]) => id === TABS[0] ? tr('Kategorija in pravilo', 'Category and rule') : id === TABS[1] ? tr('Razdeli račun', 'Split receipt') : tr('Poveži Flik', 'Link Flik')
const toNumber = (s: string) => Number(s.trim().replace(',', '.'))
const cents = (n: number) => Math.round(n * 100)

export default function TransactionDrawer({ tx, close: closeNow, changed, start = 0 }: { tx: Tx; close: () => void; changed: () => Promise<void>; start?: 0 | 1 | 2 }) {
  const [leaving, close] = useLeave(closeNow)
  const [tab, setTab] = useState<(typeof TABS)[number]>(TABS[start])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'   // the page behind the sheet stays put
    addEventListener('keydown', key)
    return () => { removeEventListener('keydown', key); document.body.style.overflow = overflow }
  }, [close])

  async function run(action: () => Promise<unknown>, done?: () => void) {
    setBusy(true); setError('')
    try { await action(); await changed(); done?.() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const props = { tx, run, busy, close }
  return createPortal(<>
    <div className={`!mt-0 ${leaving ? 'fade-out' : 'fade-in'} fixed inset-0 bg-[#050414]/70 z-[60]`} onClick={close} />
    <aside role="dialog" aria-label={tx.merchant_clean} className={`!mt-0 drawer ${leaving ? 'sheet-out' : 'sheet'} fixed z-[61] inset-x-0 bottom-0 max-h-[90dvh] shadow-[0_-4px_0_0_#4B45A8] md:inset-x-auto md:right-0 md:top-0 md:max-h-none md:h-screen md:w-[420px] md:shadow-[-4px_0_0_0_#4B45A8] bg-surface flex flex-col`}
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="relative p-5 pt-6 flex flex-col items-center text-center desk:flex-row desk:items-start desk:text-left gap-3">
        <span className="desk:hidden"><Tile look={txLook(tx)} size={52} /></span>
        <div className="min-w-0 desk:mr-auto max-w-full">
          <h2 className="text-lg font-semibold truncate" title={tx.raw_description}>{tx.merchant_clean}</h2>
          <p className="num font-px !font-normal text-[24px] text-[#FFD23F] desk:font-sans desk:!font-semibold desk:text-2xl desk:text-text-primary mt-3">{eur(tx.effective_amount)}</p>
          <p className="num text-xs text-text-secondary mt-2">{new Date(tx.timestamp.slice(0, 10) + 'T12:00').toLocaleDateString(locale())} · {tx.source === 'nlb' ? 'NLB' : 'Revolut'} · {tx.tx_code}</p>
          {tx.effective_amount !== tx.amount && <p className="num text-xs text-text-secondary">{tr('Plačano', 'Paid')} {eur(tx.amount)}</p>}
        </div>
        <button aria-label={tr('Zapri', 'Close')} onClick={close} className="absolute right-3 top-3 desk:static desk:-m-2 grid place-items-center w-11 h-11 text-text-secondary hover:text-text-primary"><X size={22} strokeWidth={1.5} /></button>
      </div>
      <div role="tablist" className="flex justify-center desk:justify-start border-b border-border px-5 gap-5 overflow-x-auto [scrollbar-width:none] shrink-0">
        {TABS.map(t => <button key={t} role="tab" aria-selected={t === tab} onClick={() => { setTab(t); setError('') }}
          className={`py-3 text-sm whitespace-nowrap border-b-2 ${t === tab ? 'border-[#2CE8F5] text-text-primary' : 'border-transparent text-text-secondary'}`}>{tabName(t)}</button>)}
      </div>
      <div className="p-5 overflow-y-auto flex-1 space-y-4">
        {error && <p role="alert" className="text-sm text-nomad-orange">{error}</p>}
        {tab === TABS[0] ? <CategoryTab {...props} /> : tx.is_internal_transfer
          ? <p className="label">{tr('To je prenos med računi, zato se ne šteje v porabo.', "This is a transfer between your accounts, so it doesn't count as spending.")}</p>
          : tab === TABS[1] ? <SplitTab key={`${tx.effective_amount}-${tx.splits.length}`} {...props} /> : <FlikTab {...props} />}
      </div>
    </aside>
  </>, document.body)
}

type P = { tx: Tx; run: (a: () => Promise<unknown>, done?: () => void) => void; busy: boolean; close: () => void }

function CategoryTab({ tx, run, busy, close }: P) {
  const [category, setCategory] = useState(tx.category)
  const [fixed, setFixed] = useState(String(tx.is_fixed_override ?? ''))
  const [rule, setRule] = useState(false)
  const before = String(tx.is_fixed_override ?? '')
  return <>
    <label className="block label">{tr('Kategorija', 'Category')}
      <PxSelect aria-label={tr('Kategorija', 'Category')} className="w-full mt-1.5" value={category} onChange={setCategory} options={catOptions(CATEGORIES)} /></label>
    <label className="block label">{tr('Vrsta', 'Type')}
      <PxSelect aria-label={tr('Vrsta', 'Type')} className="w-full mt-1.5" value={fixed} onChange={setFixed} options={[{ value: '', label: tr('Samodejno', 'Automatic') }, { value: '1', label: tr('Stalni strošek', 'Fixed cost') }, { value: '0', label: tr('Spremenljiv strošek', 'Variable cost') }]} /></label>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rule} onChange={e => setRule(e.target.checked)} />{tr('Shrani pravilo za prihodnje transakcije', 'Save a rule for future transactions')}</label>
    <button className="btn go w-full justify-center" disabled={busy} onClick={() => run(() => patchTx(tx.id, {
      category, is_reviewed: true, create_rule: rule, ...(fixed !== before ? { is_fixed_override: fixed === '' ? null : +fixed } : {}),
    }), close)}>{tr('Shrani', 'Save')}</button>
  </>
}

function SplitTab({ tx, run, busy }: P) {
  const sign = Math.sign(tx.effective_amount)
  const [rows, setRows] = useState(() => tx.splits.length
    ? tx.splits.map(s => ({ amount: Math.abs(s.amount).toFixed(2), category: s.category }))
    : [{ amount: Math.abs(tx.effective_amount).toFixed(2), category: tx.category }, { amount: '', category: 'Ostalo' }])
  const sum = rows.reduce((n, r) => n + cents(toNumber(r.amount) || 0), 0)
  const left = cents(Math.abs(tx.effective_amount)) - sum
  const valid = left === 0 && rows.every(r => toNumber(r.amount) > 0)
  const edit = (i: number, v: object) => setRows(rows.map((r, n) => n === i ? { ...r, ...v } : r))
  if (!sign) return <p className="label">{tr('Ni več ničesar za razdelitev.', 'Nothing left to split.')}</p>
  return <>
    {rows.map((r, i) => <div key={i} className="flex gap-2">
      <input aria-label={tr(`Znesek ${i + 1}`, `Amount ${i + 1}`)} inputMode="decimal" className="field num w-24" value={r.amount} onChange={e => edit(i, { amount: e.target.value })} />
      <PxSelect aria-label={tr(`Kategorija ${i + 1}`, `Category ${i + 1}`)} className="flex-1 min-w-0" value={r.category} onChange={v => edit(i, { category: v })} options={catOptions(CATEGORIES)} />
      <button aria-label={tr(`Odstrani del ${i + 1}`, `Remove part ${i + 1}`)} className="text-text-secondary hover:text-text-primary" onClick={() => setRows(rows.filter((_, n) => n !== i))}><Trash2 size={16} strokeWidth={1.5} /></button>
    </div>)}
    <div className="flex items-center justify-between">
      <button className="btn" onClick={() => setRows([...rows, { amount: left > 0 ? (left / 100).toFixed(2) : '', category: 'Ostalo' }])}><Plus size={16} strokeWidth={1.5} />{tr('Dodaj del', 'Add part')}</button>
      <span className="label">{tr('Ostane', 'Left')} <span className="num text-text-primary">{eur(left / 100)}</span></span>
    </div>
    <button className="btn go w-full justify-center" disabled={busy || !valid}
      onClick={() => run(() => saveSplits(tx.id, rows.map(r => ({ amount: sign * cents(toNumber(r.amount)) / 100, category: r.category }))))}>{tr('Shrani razdelitev', 'Save split')}</button>
    {tx.splits.length > 0 && <button className="btn w-full justify-center" disabled={busy} onClick={() => run(() => saveSplits(tx.id, []))}>{tr('Odstrani razdelitev', 'Remove split')}</button>}
  </>
}

function FlikTab({ tx, run, busy }: P) {
  const [options, setOptions] = useState<Tx[] | null>(null)
  const [problem, setProblem] = useState('')
  const [amounts, setAmounts] = useState<Record<number, string>>({})
  const expense = tx.amount < 0
  useEffect(() => {
    if (!expense) return
    const day = Date.parse(tx.timestamp)
    getTransactions({}).then(all => setOptions(all
      .filter(t => t.amount > 0 && t.effective_amount > 0 && !t.is_internal_transfer && !t.splits.length && !tx.links.some(l => l.other_id === t.id)
        && Math.abs(Date.parse(t.timestamp) - day) <= 30 * 864e5)
      .sort((a, b) => Math.abs(Date.parse(a.timestamp) - day) - Math.abs(Date.parse(b.timestamp) - day))), e => setProblem(e.message))
  }, [tx, expense])
  return <>
    {tx.links.map(l => <div key={l.id} className="flex items-center gap-3 text-sm bg-canvas rounded-2xl p-4">
      <span className="min-w-0 mr-auto truncate">{l.merchant_clean}</span><span className="num">{eur(l.linked_amount)}</span>
      <button className="btn" disabled={busy} onClick={() => run(() => unlink(l.id))}>{tr('Odstrani', 'Remove')}</button></div>)}
    {!expense ? <p className="label">{tr('Odpri strošek, ki ga je ta denar povrnil.', 'Open the expense this money paid back.')}</p>
      : tx.splits.length ? <p className="label">{tr('Najprej odstrani razdelitev.', 'Remove the split first.')}</p>
      : problem ? <p role="alert" className="text-sm text-nomad-orange">{problem}</p>
      : !options ? <p className="label">{tr('Nalagam …', 'Loading …')}</p>
      : !options.length ? <p className="label">{tr('V 30 dneh ni prilivov.', 'No incoming payments within 30 days.')}</p>
      : options.slice(0, 15).map(o => {
        const value = amounts[o.id] ?? Math.min(o.effective_amount, -tx.effective_amount).toFixed(2)
        return <div key={o.id} className="bg-canvas rounded-2xl p-4 space-y-2">
          <div className="flex gap-3 text-sm"><span className="truncate mr-auto" title={o.raw_description}>{o.merchant_clean}</span><span className="num">{eur(o.effective_amount)}</span></div>
          <div className="flex items-center gap-2"><span className="num text-xs text-text-secondary mr-auto">{new Date(o.timestamp.slice(0, 10) + 'T12:00').toLocaleDateString(locale())}</span>
            <input aria-label={tr(`Znesek od ${o.merchant_clean}`, `Amount from ${o.merchant_clean}`)} inputMode="decimal" className="field num w-24" value={value} onChange={e => setAmounts({ ...amounts, [o.id]: e.target.value })} />
            <button className="btn" disabled={busy || !(toNumber(value) > 0)} onClick={() => run(() => linkFlik(tx.id, o.id, toNumber(value)))}>{tr('Poveži', 'Link')}</button></div>
        </div>
      })}
  </>
}

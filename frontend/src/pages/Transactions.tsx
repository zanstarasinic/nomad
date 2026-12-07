import PxSelect from '../components/PxSelect'
import { createColumnHelper, flexRender, getCoreRowModel, getSortedRowModel, useReactTable, type SortingState } from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronsUpDown, Filter, Search } from '../lib/icons'
import { useCallback, useEffect, useMemo, useState } from 'react'
import TransactionDrawer from '../components/TransactionDrawer'
import { Chip, State, Tile, Title } from '../components/ui'
import Sheet from '../components/Sheet'
import { ExportLinks, monthName, thisMonth } from '../components/ExportLinks'
import { txLook } from '../lib/categoryLook'
import { CATEGORIES, eur, getTransactions, type Tx } from '../lib/api'
import { useData } from '../lib/useData'
import { catLabel, catOptions, locale, t as tr } from '../lib/i18n'

const col = createColumnHelper<Tx>()
const date = (iso: string) => new Date(iso.slice(0, 10) + 'T12:00').toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })

export default function Transactions({ reviewFirst, changed, initial = {} }: { reviewFirst: boolean; changed: () => void; initial?: { category?: string; month?: string } }) {
  const [month, setMonth] = useState(initial.month ?? '')
  const [category, setCategory] = useState(initial.category ?? '')
  const [source, setSource] = useState('')
  const [text, setText] = useState('')
  const [search, setSearch] = useState('')
  const [unreviewed, setUnreviewed] = useState(reviewFirst)
  const [openId, setOpenId] = useState<number | null>(null)
  const [kind, setKind] = useState<'all' | 'out' | 'in'>('all')
  const [filters, setFilters] = useState(false)
  const [limit, setLimit] = useState(100)
  const [sorting, setSorting] = useState<SortingState>([{ id: 'timestamp', desc: true }])
  useEffect(() => { const t = setTimeout(() => setSearch(text.trim()), 200); return () => clearTimeout(t) }, [text])
  const q: Record<string, string> = {}
  if (month) q.month = month
  if (category) q.category = category
  if (source) q.source = source
  if (search) q.search = search
  if (unreviewed) q.unreviewed_only = 'true'
  const key = JSON.stringify(q)
  const { data, error, reload } = useData(() => getTransactions(q), key)
  useEffect(() => setLimit(100), [key])
  const close = useCallback(() => setOpenId(null), [])
  const open = data?.find(t => t.id === openId)

  const columns = useMemo(() => [
    col.accessor('timestamp', { header: tr('Datum', 'Date'), cell: c => <span className="num text-text-secondary whitespace-nowrap">{date(c.getValue())}</span> }),
    col.accessor('merchant_clean', { header: tr('Trgovec', 'Merchant'), cell: c => { const t = c.row.original
      return <span className="flex items-center gap-2 min-w-0">{!!t.needs_review && <span className="w-1.5 h-1.5 rounded-full bg-[#2CE8F5] shrink-0" title={tr('Za pregled', 'To review')} />}
        <span className={`truncate ${t.is_internal_transfer ? 'text-text-secondary' : ''}`} title={`${t.raw_description} · ${t.tx_code}`}>{t.merchant_clean}</span></span> } }),
    col.accessor(t => t.is_internal_transfer ? tr('Prenos', 'Transfer') : t.splits.length ? tr(`Razdeljeno (${t.splits.length})`, `Split (${t.splits.length})`) : catLabel(t.category), { id: 'category', header: tr('Kategorija', 'Category'),
      cell: c => <span className="text-text-secondary truncate block">{c.getValue()}</span> }),
    col.accessor('effective_amount', { header: tr('Znesek', 'Amount'), cell: c => { const t = c.row.original, v = c.getValue()
      return <span className={`num whitespace-nowrap ${v > 0 ? 'text-[#3DFF7A]' : ''}`} title={t.links.length ? tr(`Prvotno ${eur(t.amount)}`, `Originally ${eur(t.amount)}`) : undefined}>{v > 0 ? '+' : ''}{eur(v)}</span> } }),
  ], [])
  const rows = useMemo(() => (data ?? []).filter(t => kind === 'all' || (!t.is_internal_transfer && (kind === 'out' ? t.effective_amount < 0 : t.effective_amount > 0))), [data, kind])
  const table = useReactTable({ data: rows, columns, state: { sorting }, onSortingChange: setSorting, getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel() })
  const sorted = table.getRowModel().rows
  const spent = (data ?? []).reduce((n, t) => t.is_internal_transfer || t.effective_amount > 0 ? n : n - t.effective_amount, 0)
  const width: Record<string, string> = { timestamp: 'w-[120px]', merchant_clean: '', category: 'hidden md:table-cell w-[200px]', source: 'hidden lg:table-cell w-[90px]', effective_amount: 'w-[120px] text-right' }

  return (
    <main className="page">
      <Title name={tr('Transakcije', 'Transactions')}>{data && <span className="label"><span className="num">{data.length}</span> · {tr('porabljeno', 'spent')} <span className="num">{eur(spent, 0)}</span></span>}
        <ExportLinks small month={month || thisMonth()} className="hidden desk:flex" /></Title>
      <div className="hidden desk:flex flex-wrap gap-3">
        <input aria-label={tr('Iskanje', 'Search')} type="search" enterKeyHint="search" placeholder={tr('Išči trgovca ali opis', 'Search merchant or description')} className="field col-span-2 sm:flex-1 sm:!min-w-[200px]" value={text} onChange={e => setText(e.target.value)} />
        <span className="relative min-w-0 grid">
          <input aria-label={tr('Mesec', 'Month')} type="month" className={`field num w-full ${month ? '' : 'text-transparent'}`} value={month} onChange={e => setMonth(e.target.value)} />
          {!month && <span aria-hidden="true" className="pointer-events-none absolute left-3 inset-y-0 flex items-center text-text-secondary">{tr('Vsi meseci', 'All months')}</span>}
        </span>
        <PxSelect aria-label={tr('Kategorija', 'Category')} className="min-w-0 sm:min-w-[200px]" value={category} onChange={setCategory} options={[{ value: '', label: tr('Vse kategorije', 'All categories') }, ...catOptions(CATEGORIES)]} />
        <PxSelect aria-label={tr('Banka', 'Bank')} className="min-w-0 sm:min-w-[140px]" value={source} onChange={setSource} options={[{ value: '', label: tr('Obe banki', 'Both banks') }, { value: 'nlb', label: 'NLB' }, { value: 'revolut', label: 'Revolut' }]} />
        <label className="btn cursor-pointer !m-0 sm:!m-[3px]"><input type="checkbox" checked={unreviewed} onChange={e => setUnreviewed(e.target.checked)} />{tr('Za pregled', 'To review')}</label>
      </div>
      <div className="desk:hidden space-y-3 -mt-1">
        <div className="flex gap-2">
          <label className="relative block flex-1"><span className="sr-only">{tr('Iskanje', 'Search')}</span>
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary pointer-events-none" />
          <input type="search" enterKeyHint="search" placeholder={tr('Išči trgovca ali opis', 'Search merchant or description')} className="field w-full !pl-10" value={text} onChange={e => setText(e.target.value)} /></label>
          <button type="button" onClick={() => setFilters(true)} aria-haspopup="dialog" aria-label={`${tr('Filtri: mesec, kategorija, banka', 'Filters: month, category, bank')}${(month ? 1 : 0) + (category ? 1 : 0) + (source ? 1 : 0) ? `, ${(month ? 1 : 0) + (category ? 1 : 0) + (source ? 1 : 0)} ${tr('vklopljeno', 'on')}` : ''}`}
            className={`relative shrink-0 w-11 h-11 grid place-items-center ${(month ? 1 : 0) + (category ? 1 : 0) + (source ? 1 : 0) ? 'bg-[#2CE8F5] text-[#0B0A1F]' : 'bg-canvas text-[#2CE8F5] shadow-[inset_0_0_0_2px_#4B45A8]'}`}>
            <Filter size={20} />{(month ? 1 : 0) + (category ? 1 : 0) + (source ? 1 : 0) > 0 && <span className="num absolute -top-2 -right-2 min-w-[18px] h-[18px] px-1 grid place-items-center bg-[#FF3DA8] text-[#0B0A1F] text-[10px] leading-none">{(month ? 1 : 0) + (category ? 1 : 0) + (source ? 1 : 0)}</span>}</button>
        </div>
        <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 [scrollbar-width:none]">
          <Chip active={kind === 'all' && !unreviewed} onClick={() => { setKind('all'); setUnreviewed(false) }}>{tr('Vse', 'All')}</Chip>
          <Chip active={kind === 'out'} onClick={() => setKind(kind === 'out' ? 'all' : 'out')}>{tr('Odhodki', 'Spending')}</Chip>
          <Chip active={kind === 'in'} onClick={() => setKind(kind === 'in' ? 'all' : 'in')}>{tr('Prihodki', 'Income')}</Chip>
          <Chip active={unreviewed} onClick={() => setUnreviewed(!unreviewed)}>{tr('Za pregled', 'To review')}</Chip>
        </div>
      </div>
      {error || !data ? <State error={error} retry={reload} /> : <>
      <Days rows={sorted.slice(0, limit).map(r => r.original)} open={setOpenId} />
      <section className="desk:card desk:!p-0 overflow-hidden">
        <table className="hidden desk:table w-full text-sm table-fixed">
          <thead className="sticky top-0 bg-surface z-[1]">{table.getHeaderGroups().map(g => <tr key={g.id} className="border-b border-border">
            {g.headers.map(h => { const dir = h.column.getIsSorted()
              return <th key={h.id} className={`font-normal text-xs text-text-secondary px-4 py-3 text-left ${width[h.id]}`} aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'}>
                <button className={`inline-flex items-center gap-1 hover:text-text-primary ${h.id === 'effective_amount' ? 'flex-row-reverse' : ''}`} onClick={h.column.getToggleSortingHandler()}>
                  {flexRender(h.column.columnDef.header, h.getContext())}
                  {dir === 'asc' ? <ArrowUp size={13} /> : dir === 'desc' ? <ArrowDown size={13} /> : <ChevronsUpDown size={13} className="opacity-40" />}</button></th> })}
          </tr>)}</thead>
          <tbody>
            {sorted.slice(0, limit).map(r => <tr key={r.id} data-tx tabIndex={0} onClick={() => setOpenId(r.original.id)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpenId(r.original.id) } }}
              className="border-b border-border last:border-0 cursor-pointer hover:bg-elevated focus-visible:bg-elevated focus-visible:outline-offset-[-2px]">
              {r.getVisibleCells().map(c => <td key={c.id} className={`px-4 py-3 ${width[c.column.id]}`}>{flexRender(c.column.columnDef.cell, c.getContext())}</td>)}
            </tr>)}
          </tbody>
        </table>
        {!rows.length && <p className="label py-10 text-center">{tr('Ni zadetkov. Poskusi z drugim iskanjem ali počisti filtre.', 'No matches. Try another search or clear the filters.')}</p>}
        {rows.length > limit && <div className="py-4 text-center desk:border-t border-border"><button className="btn" onClick={() => setLimit(limit + 100)}>{tr('Pokaži več', 'Show more')}</button></div>}
      </section></>}
      {filters && <Sheet label={tr('Filtri', 'Filters')} close={() => setFilters(false)}>
        <h2 className="px text-[12px] text-[#2CE8F5] uppercase mb-4">{tr('Filtri', 'Filters')}</h2>
        <div className="space-y-4">
          <div className="label">{tr('Mesec', 'Month')}<div className="mt-1.5 grid"><span className="relative min-w-0 grid">
          <input aria-label={tr('Mesec', 'Month')} type="month" className={`field num w-full ${month ? '' : 'text-transparent'}`} value={month} onChange={e => setMonth(e.target.value)} />
          {!month && <span aria-hidden="true" className="pointer-events-none absolute left-3 inset-y-0 flex items-center text-text-secondary">{tr('Vsi meseci', 'All months')}</span>}
        </span></div></div>
          <div className="label">{tr('Kategorija', 'Category')}<div className="mt-1.5 grid"><PxSelect aria-label={tr('Kategorija', 'Category')} className="w-full" value={category} onChange={setCategory} options={[{ value: '', label: tr('Vse kategorije', 'All categories') }, ...catOptions(CATEGORIES)]} /></div></div>
          <div className="label">{tr('Banka', 'Bank')}<div className="mt-1.5 grid"><PxSelect aria-label={tr('Banka', 'Bank')} className="w-full" value={source} onChange={setSource} options={[{ value: '', label: tr('Obe banki', 'Both banks') }, { value: 'nlb', label: 'NLB' }, { value: 'revolut', label: 'Revolut' }]} /></div></div>
        </div>
        <div className="grid grid-cols-2 gap-3 mt-6">
          <button className="btn" onClick={() => { setMonth(''); setCategory(''); setSource('') }}>{tr('Počisti', 'Clear')}</button>
          <button className="btn go" onClick={() => setFilters(false)}>{tr('Pokaži', 'Show')}{data ? ` ${rows.length}` : ''}</button>
        </div>
        <div className="label mt-6">{tr('Izvoz', 'Export')} · {monthName(month || thisMonth())}<ExportLinks month={month || thisMonth()} className="mt-1.5" /></div>
      </Sheet>}
      {open && <TransactionDrawer key={open.id} tx={open} close={close} changed={async () => { await reload(); changed() }} />}
    </main>
  )
}

const dayLabel = (d: string) => {
  const today = new Date(), key = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  const y = new Date(today); y.setDate(today.getDate() - 1)
  if (d === key(today)) return tr('Danes', 'Today')
  if (d === key(y)) return tr('Včeraj', 'Yesterday')
  return new Date(d + 'T12:00').toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' })
}

/** Phone list: one block per day with the day's net total, like a bank app's activity feed. */
function Days({ rows, open }: { rows: Tx[]; open: (id: number) => void }) {
  const days: [string, Tx[]][] = []
  for (const t of rows) { const d = t.timestamp.slice(0, 10); if (days.at(-1)?.[0] === d) days.at(-1)![1].push(t); else days.push([d, [t]]) }
  return <div className="desk:hidden space-y-5">
    {days.map(([d, list]) => { const net = list.reduce((n, t) => t.is_internal_transfer ? n : n + t.effective_amount, 0)
      return <section key={d} aria-label={dayLabel(d)}>
        <h3 className="flex justify-between items-baseline px-1 mb-2 text-[12px] uppercase tracking-[0.06em] text-text-secondary">
          <span>{dayLabel(d)}</span><span className={`num normal-case tracking-normal ${net > 0 ? 'text-[#3DFF7A]' : ''}`}>{net > 0 ? '+' : ''}{eur(net)}</span></h3>
        <ul className="card !p-0">
          {list.map(t => { const look = txLook(t), v = t.effective_amount
            return <li key={t.id} className="border-b-2 border-[#221E5C] last:border-0">
              <button className="w-full flex items-center gap-3 px-3 py-3 text-left active:bg-elevated" onClick={() => open(t.id)}>
                <Tile look={look} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2"><span className={`truncate text-[16px] ${t.is_internal_transfer ? 'text-text-secondary' : ''}`}>{t.merchant_clean}</span>
                    {!!t.needs_review && <span className="shrink-0 px text-[7px] leading-none px-1.5 py-1 bg-[#2CE8F5] text-[#0B0A1F]">{tr('PREGLED', 'REVIEW')}</span>}</span>
                  <span className="block text-[13px] text-text-secondary truncate mt-0.5">{t.is_internal_transfer ? tr('Prenos', 'Transfer') : t.splits.length ? tr(`Razdeljeno (${t.splits.length})`, `Split (${t.splits.length})`) : catLabel(t.category)} · {t.source === 'nlb' ? 'NLB' : 'Revolut'}</span>
                </span>
                <span className={`num text-[16px] whitespace-nowrap ${v > 0 ? 'text-[#3DFF7A]' : t.is_internal_transfer ? 'text-text-secondary' : ''}`}>{v > 0 ? '+' : ''}{eur(v)}</span>
              </button></li> })}
        </ul>
      </section> })}
  </div>
}

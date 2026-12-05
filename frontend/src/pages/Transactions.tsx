import PxSelect from '../components/PxSelect'
import { createColumnHelper, flexRender, getCoreRowModel, getSortedRowModel, useReactTable, type SortingState } from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronsUpDown, Filter, Search } from '../lib/icons'
import { useCallback, useEffect, useMemo, useState } from 'react'
import TransactionDrawer from '../components/TransactionDrawer'
import { Chip, State, Tile, Title } from '../components/ui'
import Sheet from '../components/Sheet'
import { txLook } from '../lib/categoryLook'
import { CATEGORIES, eur, getTransactions, type Tx } from '../lib/api'
import { useData } from '../lib/useData'

const col = createColumnHelper<Tx>()
const date = (iso: string) => new Date(iso.slice(0, 10) + 'T12:00').toLocaleDateString('sl-SI', { day: 'numeric', month: 'short', year: 'numeric' })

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
    col.accessor('timestamp', { header: 'Datum', cell: c => <span className="num text-text-secondary whitespace-nowrap">{date(c.getValue())}</span> }),
    col.accessor('merchant_clean', { header: 'Trgovec', cell: c => { const t = c.row.original
      return <span className="flex items-center gap-2 min-w-0">{!!t.needs_review && <span className="w-1.5 h-1.5 rounded-full bg-[#2CE8F5] shrink-0" title="Za pregled" />}
        <span className={`truncate ${t.is_internal_transfer ? 'text-text-secondary' : ''}`} title={`${t.raw_description} · ${t.tx_code}`}>{t.merchant_clean}</span></span> } }),
    col.accessor(t => t.is_internal_transfer ? 'Prenos' : t.splits.length ? `Razdeljeno (${t.splits.length})` : t.category, { id: 'category', header: 'Kategorija',
      cell: c => <span className="text-text-secondary truncate block">{c.getValue()}</span> }),
    col.accessor('effective_amount', { header: 'Znesek', cell: c => { const t = c.row.original, v = c.getValue()
      return <span className={`num whitespace-nowrap ${v > 0 ? 'text-[#3DFF7A]' : ''}`} title={t.links.length ? `Prvotno ${eur(t.amount)}` : undefined}>{v > 0 ? '+' : ''}{eur(v)}</span> } }),
  ], [])
  const rows = useMemo(() => (data ?? []).filter(t => kind === 'all' || (!t.is_internal_transfer && (kind === 'out' ? t.effective_amount < 0 : t.effective_amount > 0))), [data, kind])
  const table = useReactTable({ data: rows, columns, state: { sorting }, onSortingChange: setSorting, getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel() })
  const sorted = table.getRowModel().rows
  const spent = (data ?? []).reduce((n, t) => t.is_internal_transfer || t.effective_amount > 0 ? n : n - t.effective_amount, 0)
  const width: Record<string, string> = { timestamp: 'w-[120px]', merchant_clean: '', category: 'hidden md:table-cell w-[200px]', source: 'hidden lg:table-cell w-[90px]', effective_amount: 'w-[120px] text-right' }

  return (
    <main className="page">
      <Title name="Transakcije">{data && <span className="label"><span className="num">{data.length}</span> · porabljeno <span className="num">{eur(spent, 0)}</span></span>}</Title>
      <div className="hidden desk:flex flex-wrap gap-3">
        <input aria-label="Iskanje" type="search" enterKeyHint="search" placeholder="Išči trgovca ali opis" className="field col-span-2 sm:flex-1 sm:!min-w-[200px]" value={text} onChange={e => setText(e.target.value)} />
        <span className="relative min-w-0 grid">
          <input aria-label="Mesec" type="month" className={`field num w-full ${month ? '' : 'text-transparent'}`} value={month} onChange={e => setMonth(e.target.value)} />
          {!month && <span aria-hidden="true" className="pointer-events-none absolute left-3 inset-y-0 flex items-center text-text-secondary">Vsi meseci</span>}
        </span>
        <PxSelect aria-label="Kategorija" className="min-w-0 sm:min-w-[200px]" value={category} onChange={setCategory} options={[{ value: '', label: 'Vse kategorije' }, ...CATEGORIES]} />
        <PxSelect aria-label="Banka" className="min-w-0 sm:min-w-[140px]" value={source} onChange={setSource} options={[{ value: '', label: 'Obe banki' }, { value: 'nlb', label: 'NLB' }, { value: 'revolut', label: 'Revolut' }]} />
        <label className="btn cursor-pointer !m-0 sm:!m-[3px]"><input type="checkbox" checked={unreviewed} onChange={e => setUnreviewed(e.target.checked)} />Za pregled</label>
      </div>
      <div className="desk:hidden space-y-3 -mt-1">
        <div className="flex gap-2">
          <label className="relative block flex-1"><span className="sr-only">Iskanje</span>
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary pointer-events-none" />
          <input type="search" enterKeyHint="search" placeholder="Išči trgovca ali opis" className="field w-full !pl-10" value={text} onChange={e => setText(e.target.value)} /></label>
          <button type="button" onClick={() => setFilters(true)} aria-haspopup="dialog" aria-label={`Filtri: mesec, kategorija, banka${(month ? 1 : 0) + (category ? 1 : 0) + (source ? 1 : 0) ? `, ${(month ? 1 : 0) + (category ? 1 : 0) + (source ? 1 : 0)} vklopljeno` : ''}`}
            className={`relative shrink-0 w-11 h-11 grid place-items-center ${(month ? 1 : 0) + (category ? 1 : 0) + (source ? 1 : 0) ? 'bg-[#2CE8F5] text-[#0B0A1F]' : 'bg-canvas text-[#2CE8F5] shadow-[inset_0_0_0_2px_#4B45A8]'}`}>
            <Filter size={20} />{(month ? 1 : 0) + (category ? 1 : 0) + (source ? 1 : 0) > 0 && <span className="num absolute -top-2 -right-2 min-w-[18px] h-[18px] px-1 grid place-items-center bg-[#FF3DA8] text-[#0B0A1F] text-[10px] leading-none">{(month ? 1 : 0) + (category ? 1 : 0) + (source ? 1 : 0)}</span>}</button>
        </div>
        <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 [scrollbar-width:none]">
          <Chip active={kind === 'all' && !unreviewed} onClick={() => { setKind('all'); setUnreviewed(false) }}>Vse</Chip>
          <Chip active={kind === 'out'} onClick={() => setKind(kind === 'out' ? 'all' : 'out')}>Odhodki</Chip>
          <Chip active={kind === 'in'} onClick={() => setKind(kind === 'in' ? 'all' : 'in')}>Prihodki</Chip>
          <Chip active={unreviewed} onClick={() => setUnreviewed(!unreviewed)}>Za pregled</Chip>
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
        {!rows.length && <p className="label py-10 text-center">Ni zadetkov. Poskusi z drugim iskanjem ali počisti filtre.</p>}
        {rows.length > limit && <div className="py-4 text-center desk:border-t border-border"><button className="btn" onClick={() => setLimit(limit + 100)}>Pokaži več</button></div>}
      </section></>}
      {filters && <Sheet label="Filtri" close={() => setFilters(false)}>
        <h2 className="px text-[12px] text-[#2CE8F5] uppercase mb-4">Filtri</h2>
        <div className="space-y-4">
          <div className="label">Mesec<div className="mt-1.5 grid"><span className="relative min-w-0 grid">
          <input aria-label="Mesec" type="month" className={`field num w-full ${month ? '' : 'text-transparent'}`} value={month} onChange={e => setMonth(e.target.value)} />
          {!month && <span aria-hidden="true" className="pointer-events-none absolute left-3 inset-y-0 flex items-center text-text-secondary">Vsi meseci</span>}
        </span></div></div>
          <div className="label">Kategorija<div className="mt-1.5 grid"><PxSelect aria-label="Kategorija" className="w-full" value={category} onChange={setCategory} options={[{ value: '', label: 'Vse kategorije' }, ...CATEGORIES]} /></div></div>
          <div className="label">Banka<div className="mt-1.5 grid"><PxSelect aria-label="Banka" className="w-full" value={source} onChange={setSource} options={[{ value: '', label: 'Obe banki' }, { value: 'nlb', label: 'NLB' }, { value: 'revolut', label: 'Revolut' }]} /></div></div>
        </div>
        <div className="grid grid-cols-2 gap-3 mt-6">
          <button className="btn" onClick={() => { setMonth(''); setCategory(''); setSource('') }}>Počisti</button>
          <button className="btn go" onClick={() => setFilters(false)}>Pokaži{data ? ` ${rows.length}` : ''}</button>
        </div>
      </Sheet>}
      {open && <TransactionDrawer key={open.id} tx={open} close={close} changed={async () => { await reload(); changed() }} />}
    </main>
  )
}

const dayLabel = (d: string) => {
  const today = new Date(), key = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  const y = new Date(today); y.setDate(today.getDate() - 1)
  if (d === key(today)) return 'Danes'
  if (d === key(y)) return 'Včeraj'
  return new Date(d + 'T12:00').toLocaleDateString('sl-SI', { weekday: 'short', day: 'numeric', month: 'short' })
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
                    {!!t.needs_review && <span className="shrink-0 px text-[7px] leading-none px-1.5 py-1 bg-[#2CE8F5] text-[#0B0A1F]">PREGLED</span>}</span>
                  <span className="block text-[13px] text-text-secondary truncate mt-0.5">{t.is_internal_transfer ? 'Prenos' : t.splits.length ? `Razdeljeno (${t.splits.length})` : t.category} · {t.source === 'nlb' ? 'NLB' : 'Revolut'}</span>
                </span>
                <span className={`num text-[16px] whitespace-nowrap ${v > 0 ? 'text-[#3DFF7A]' : t.is_internal_transfer ? 'text-text-secondary' : ''}`}>{v > 0 ? '+' : ''}{eur(v)}</span>
              </button></li> })}
        </ul>
      </section> })}
  </div>
}

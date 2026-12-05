import { createColumnHelper, flexRender, getCoreRowModel, getSortedRowModel, useReactTable, type SortingState } from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import TransactionDrawer from '../components/TransactionDrawer'
import { State, Title } from '../components/ui'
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
      return <span className="flex items-center gap-2 min-w-0">{!!t.needs_review && <span className="w-1.5 h-1.5 rounded-full bg-[#0071E3] shrink-0" title="Za pregled" />}
        <span className={`truncate ${t.is_internal_transfer ? 'text-text-secondary' : ''}`} title={`${t.raw_description} · ${t.tx_code}`}>{t.merchant_clean}</span></span> } }),
    col.accessor(t => t.is_internal_transfer ? 'Prenos' : t.splits.length ? `Razdeljeno (${t.splits.length})` : t.category, { id: 'category', header: 'Kategorija',
      cell: c => <span className="text-text-secondary truncate block">{c.getValue()}</span> }),
    col.accessor('effective_amount', { header: 'Znesek', cell: c => { const t = c.row.original, v = c.getValue()
      return <span className={`num whitespace-nowrap ${v > 0 ? 'text-[#248A3D]' : ''}`} title={t.links.length ? `Prvotno ${eur(t.amount)}` : undefined}>{v > 0 ? '+' : ''}{eur(v)}</span> } }),
  ], [])
  const rows = useMemo(() => data ?? [], [data])
  const table = useReactTable({ data: rows, columns, state: { sorting }, onSortingChange: setSorting, getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel() })
  const sorted = table.getRowModel().rows
  const spent = rows.reduce((n, t) => t.is_internal_transfer || t.effective_amount > 0 ? n : n - t.effective_amount, 0)
  const width: Record<string, string> = { timestamp: 'w-[120px]', merchant_clean: '', category: 'hidden md:table-cell w-[200px]', source: 'hidden lg:table-cell w-[90px]', effective_amount: 'w-[120px] text-right' }

  return (
    <main className="page">
      <Title name="Transakcije">{data && <span className="label"><span className="num">{data.length}</span> · porabljeno <span className="num">{eur(spent, 0)}</span></span>}</Title>
      <div className="flex flex-wrap gap-3">
        <input aria-label="Iskanje" placeholder="Išči trgovca ali opis" className="field flex-1 !min-w-[200px]" value={text} onChange={e => setText(e.target.value)} />
        <input aria-label="Mesec" type="month" className={`field num ${month ? '' : 'text-text-secondary'}`} value={month} onChange={e => setMonth(e.target.value)} />
        <select aria-label="Kategorija" className="field" value={category} onChange={e => setCategory(e.target.value)}><option value="">Vse kategorije</option>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>
        <select aria-label="Banka" className="field" value={source} onChange={e => setSource(e.target.value)}><option value="">Obe banki</option><option value="nlb">NLB</option><option value="revolut">Revolut</option></select>
        <label className="btn cursor-pointer"><input type="checkbox" checked={unreviewed} onChange={e => setUnreviewed(e.target.checked)} />Za pregled</label>
      </div>
      {error || !data ? <State error={error} retry={reload} /> : <section className="card !p-0 overflow-hidden">
        <table className="hidden sm:table w-full text-sm table-fixed">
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
        <ul className="sm:hidden">
          {sorted.slice(0, limit).map(r => { const t = r.original
            return <li key={r.id} className="border-b border-border last:border-0">
              <button className="w-full grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-4 py-3 text-left hover:bg-elevated" onClick={() => setOpenId(t.id)}>
                <span className="min-w-0">
                  <span className={`flex items-center gap-2 ${t.is_internal_transfer ? 'text-text-secondary' : ''}`}>{!!t.needs_review && <span className="w-1.5 h-1.5 rounded-full bg-[#0071E3] shrink-0" />}<span className="truncate">{t.merchant_clean}</span></span>
                  <span className="block text-xs text-text-secondary truncate mt-0.5"><span className="num">{new Date(t.timestamp.slice(0, 10) + 'T12:00').toLocaleDateString('sl-SI', { day: 'numeric', month: 'numeric' })}</span> · {t.is_internal_transfer ? 'Prenos' : t.splits.length ? `Razdeljeno (${t.splits.length})` : t.category}</span>
                </span>
                <span className={`num self-center whitespace-nowrap ${t.effective_amount > 0 ? 'text-[#248A3D]' : ''}`}>{t.effective_amount > 0 ? '+' : ''}{eur(t.effective_amount)}</span>
              </button></li> })}
        </ul>
        {!data.length && <p className="label py-10 text-center">Ni zadetkov. Poskusi z drugim iskanjem ali počisti filtre.</p>}
        {data.length > limit && <div className="py-4 text-center border-t border-border"><button className="btn" onClick={() => setLimit(limit + 100)}>Pokaži več</button></div>}
      </section>}
      {open && <TransactionDrawer key={open.id} tx={open} close={close} changed={async () => { await reload(); changed() }} />}
    </main>
  )
}

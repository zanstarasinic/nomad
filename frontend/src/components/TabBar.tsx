import { useEffect, useState } from 'react'
import type { Account } from '../lib/api'
import { ChevronRight, LayoutGrid, More, RefreshCw } from '../lib/icons'
import Sheet from './Sheet'
import { Consent, items, LABEL, Version, type Page } from './Sidebar'

/** Daily places under the thumb, sync in the middle (the one action), everything else one tap away in "Več". */
const LEFT: Page[] = ['Overview', 'Transactions'], RIGHT: Page[] = ['Anomalies']
const MAIN = [...LEFT, ...RIGHT]
const SHORT: Partial<Record<Page, string>> = { 'Sync & Rules': 'Sinhronizacija' }
const icon = (p: Page) => items.find(i => i[0] === p)![1]

export default function TabBar({ accounts, page, go, unreviewed, sync, syncing }: { accounts: Account[]; page: Page; go: (p: Page) => void; unreviewed: number; sync: () => void; syncing: boolean }) {
  const [more, setMore] = useState(false)
  useEffect(() => setMore(false), [page])   // back button or any other navigation closes the sheet
  const rest = items.map(i => i[0]).filter(p => !MAIN.includes(p))
  const inMore = rest.includes(page)
  const tab = (active: boolean, Icon: typeof LayoutGrid, label: string, badge?: number) => <>
    <span className={`relative grid place-items-center w-12 h-8 ${active ? 'bg-[#2CE8F5] text-[#0B0A1F]' : 'text-[#A6A2D4]'}`}>
      <Icon size={22} />
      {badge ? <span className="num absolute -top-1.5 -right-1 min-w-[18px] h-[18px] px-1 grid place-items-center bg-[#FF3DA8] text-[#0B0A1F] text-[10px] leading-none shadow-[2px_2px_0_0_#050414]">{badge > 99 ? '99+' : badge}</span> : null}
    </span>
    <span className={`max-w-full px-0.5 truncate text-[11px] leading-none ${active ? 'text-text-primary font-semibold' : 'text-[#A6A2D4]'}`}>{label}</span>
  </>

  return <>
    <nav aria-label="Glavni meni" className="desk:hidden fixed inset-x-0 bottom-0 z-40 bg-sidebar shadow-[0_-4px_0_0_#2C2870]"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)', paddingLeft: 'env(safe-area-inset-left)', paddingRight: 'env(safe-area-inset-right)' }}>
      <ul className="grid grid-cols-5">
        {LEFT.map(p => <li key={p}>
          <button onClick={() => go(p)} aria-current={p === page ? 'page' : undefined}
            aria-label={p === 'Transactions' && unreviewed ? `${LABEL[p]}, ${unreviewed} za pregled` : LABEL[p]}
            className="w-full h-[62px] flex flex-col items-center justify-center gap-1.5 active:bg-[#221E5C]">
            {tab(p === page, icon(p), LABEL[p], p === 'Transactions' ? unreviewed : 0)}
          </button>
        </li>)}
        <li className="grid place-items-center">
          <button onClick={sync} disabled={syncing} aria-busy={syncing} aria-label={syncing ? 'Sinhroniziram …' : 'Sinhroniziraj banki'}
            className="-mt-7 w-14 h-14 grid place-items-center bg-[#2CE8F5] text-[#0B0A1F] shadow-[0_0_0_4px_#100E2E,0_0_0_7px_#9AF6FC,6px_8px_0_4px_#050414] active:translate-x-[3px] active:translate-y-[4px] disabled:opacity-80">
            <RefreshCw size={26} className={syncing ? 'animate-spin' : ''} /></button>
        </li>
        {RIGHT.map(p => <li key={p}>
          <button onClick={() => go(p)} aria-current={p === page ? 'page' : undefined}
            aria-label={p === 'Transactions' && unreviewed ? `${LABEL[p]}, ${unreviewed} za pregled` : LABEL[p]}
            className="w-full h-[62px] flex flex-col items-center justify-center gap-1.5 active:bg-[#221E5C]">
            {tab(p === page, icon(p), LABEL[p], p === 'Transactions' ? unreviewed : 0)}
          </button>
        </li>)}
        <li>
          <button onClick={() => setMore(true)} aria-haspopup="dialog" aria-expanded={more} aria-current={inMore ? 'page' : undefined}
            className="w-full h-[62px] flex flex-col items-center justify-center gap-1.5 active:bg-[#221E5C]">
            {inMore ? tab(true, icon(page), SHORT[page] ?? LABEL[page]) : tab(false, More, 'Več')}
          </button>
        </li>
      </ul>
    </nav>

    {more && <Sheet label="Več" close={() => setMore(false)}>
      <ul className="space-y-1">
        {rest.map(p => { const Icon = icon(p); return <li key={p}>
          <button onClick={() => { setMore(false); go(p) }} aria-current={p === page ? 'page' : undefined}
            className={`w-full h-14 px-3 flex items-center gap-4 text-[17px] ${p === page ? 'bg-[#2CE8F5] text-[#0B0A1F]' : 'text-text-primary active:bg-[#221E5C]'}`}>
            <Icon size={22} /><span className="mr-auto">{LABEL[p]}</span><ChevronRight size={18} className={p === page ? '' : 'text-text-secondary'} />
          </button>
        </li> })}
      </ul>
      <div className="mt-4 pt-4 border-t-2 border-[#221E5C] space-y-1.5">
        <p className="text-[13px] text-text-secondary mb-1">Dostop do banke še</p>
        <Consent accounts={accounts} />
      </div>
      <div className="mt-4 text-center"><Version /></div>
    </Sheet>}
  </>
}

import { useEffect, useState } from 'react'
import type { Account } from '../lib/api'
import { ChevronRight, LayoutGrid, More } from '../lib/icons'
import Sheet from './Sheet'
import { LangSwitch } from './ui'
import { t } from '../lib/i18n'
import { Consent, items, LABEL, Version, type Page } from './Sidebar'

/** Five equal tabs: the four places opened daily, everything else one tap away in "Več". Sync is pull-to-refresh on Pregled. */
const MAIN: Page[] = ['Overview', 'Calendar', 'Transactions', 'Anomalies']
const short = (p: Page) => p === 'Sync & Rules' ? t('Sinhronizacija', 'Sync') : p === 'Review' ? t('Leto', 'Year') : LABEL[p]
const icon = (p: Page) => items.find(i => i[0] === p)![1]

export default function TabBar({ accounts, page, go, unreviewed }: { accounts: Account[]; page: Page; go: (p: Page) => void; unreviewed: number }) {
  const [more, setMore] = useState(false)
  useEffect(() => setMore(false), [page])   // back button or any other navigation closes the sheet
  const rest = items.map(i => i[0]).filter(p => !MAIN.includes(p))
  const inMore = rest.includes(page)

  // Selected: icon and label turn cyan and a short pixel bar lights up on the bar's top edge. Unselected stay quiet.
  const tab = (active: boolean, Icon: typeof LayoutGrid, label: string, badge?: number) => <>
    {active && <span aria-hidden="true" className="absolute -top-1 left-1/2 -translate-x-1/2 w-8 h-1 bg-[#2CE8F5]" />}
    <span className={`relative ${active ? 'text-[#2CE8F5]' : 'text-[#6F6AA8]'}`}>
      <Icon size={24} />
      {badge ? <span className="num absolute -top-2 -right-3 min-w-[18px] h-[18px] px-1 grid place-items-center bg-[#FF3DA8] text-[#0B0A1F] text-[10px] leading-none">{badge > 99 ? '99+' : badge}</span> : null}
    </span>
    <span className={`max-w-full px-0.5 truncate text-[11px] leading-none ${active ? 'text-[#2CE8F5] font-semibold' : 'text-[#6F6AA8]'}`}>{label}</span>
  </>
  const cell = 'relative w-full h-[60px] flex flex-col items-center justify-center gap-1.5 active:bg-[#1A1748]'

  return <>
    <nav aria-label={t('Glavni meni', 'Main menu')} className="desk:hidden fixed inset-x-0 bottom-0 z-40 bg-sidebar shadow-[0_-4px_0_0_#2C2870]"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)', paddingLeft: 'env(safe-area-inset-left)', paddingRight: 'env(safe-area-inset-right)' }}>
      <ul className="grid grid-cols-5">
        {MAIN.map(p => <li key={p}>
          <button onClick={() => go(p)} aria-current={p === page ? 'page' : undefined}
            aria-label={p === 'Transactions' && unreviewed ? `${LABEL[p]}, ${unreviewed} ${t('za pregled', 'to review')}` : LABEL[p]} className={cell}>
            {tab(p === page, icon(p), LABEL[p], p === 'Transactions' ? unreviewed : 0)}
          </button>
        </li>)}
        <li>
          <button onClick={() => setMore(true)} aria-haspopup="dialog" aria-expanded={more} aria-current={inMore ? 'page' : undefined} className={cell}>
            {inMore ? tab(true, icon(page), short(page)) : tab(false, More, t('Več', 'More'))}
          </button>
        </li>
      </ul>
    </nav>

    {more && <Sheet label={t('Več', 'More')} close={() => setMore(false)}>
      <ul className="space-y-1">
        {rest.map(p => { const Icon = icon(p); return <li key={p}>
          <button onClick={() => { setMore(false); go(p) }} aria-current={p === page ? 'page' : undefined}
            className={`w-full h-14 px-3 flex items-center gap-4 text-[17px] ${p === page ? 'bg-[#2CE8F5] text-[#0B0A1F]' : 'text-text-primary active:bg-[#221E5C]'}`}>
            <Icon size={22} /><span className="mr-auto">{LABEL[p]}</span><ChevronRight size={18} className={p === page ? '' : 'text-text-secondary'} />
          </button>
        </li> })}
      </ul>
      <div className="mt-4 pt-4 border-t-2 border-[#221E5C] space-y-1.5">
        <p className="text-[13px] text-text-secondary mb-1">{t('Dostop do banke še', 'Bank access left')}</p>
        <Consent accounts={accounts} />
      </div>
      <div className="mt-4 pt-4 border-t-2 border-[#221E5C]"><LangSwitch /></div>
      <div className="mt-4 text-center"><Version /></div>
    </Sheet>}
  </>
}

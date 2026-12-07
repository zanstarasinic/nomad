import { Activity, AlertTriangle, ArrowLeftRight, CalendarDays, Crown, Flag, LayoutGrid, PanelLeft, Repeat, Settings2, SlidersHorizontal, Wallet } from '../lib/icons'
import { useState } from 'react'
import type { Account } from '../lib/api'
import NomadLogo from './NomadLogo'
import { LangSwitch } from './ui'
import { t } from '../lib/i18n'

export const items = [
  ['Overview', LayoutGrid], ['Calendar', CalendarDays], ['Transactions', ArrowLeftRight], ['Patterns', Activity], ['Subscriptions', Repeat],
  ['Budgets', Wallet], ['Goals', Flag], ['Review', Crown], ['Anomalies', AlertTriangle], ['Simulator', SlidersHorizontal], ['Sync & Rules', Settings2],
] as const

export type Page = (typeof items)[number][0]
export const PAGES = items.map(i => i[0]) as Page[]
const NAMES: Record<Page, [string, string]> = {
  Overview: ['Pregled', 'Overview'], Calendar: ['Koledar', 'Calendar'], Transactions: ['Transakcije', 'Transactions'], Patterns: ['Vzorci', 'Patterns'],
  Subscriptions: ['Naročnine', 'Subscriptions'], Budgets: ['Proračuni', 'Budgets'], Goals: ['Cilji', 'Goals'], Review: ['Leto v pregledu', 'Year in review'], Anomalies: ['Odstopanja', 'Anomalies'], Simulator: ['Simulator', 'Simulator'],
  'Sync & Rules': ['Sinhronizacija in pravila', 'Sync & rules'],
}
/** Page names in the current language, read at render time (LABEL[page]). */
export const LABEL = new Proxy({} as Record<Page, string>, { get: (_, p) => t(...NAMES[p as Page]) })

export default function Sidebar({ accounts, page, go, unreviewed, review }: { accounts: Account[]; page: Page; go: (p: Page) => void; unreviewed: number; review: () => void }) {
  const [open, setOpen] = useState(() => window.innerWidth > 1024)
  return (
    <aside className={`${open ? 'w-60' : 'w-16'} shrink-0 h-screen sticky top-0 z-10 bg-sidebar hidden desk:flex flex-col shadow-[4px_0_0_0_#2C2870]`}>
      <div className={`h-16 flex items-center ${open ? 'px-5' : 'justify-center'}`}><NomadLogo compact={!open} /></div>
      <nav className="flex-1 pt-2">
        {items.map(([name, Icon]) => <div key={name} className="relative">
          <button onClick={() => go(name)} title={LABEL[name]} aria-label={LABEL[name]}
            aria-current={name === page ? 'page' : undefined}
            className={`mx-3 w-[calc(100%-24px)] mb-1 !px-3 h-10 flex items-center gap-3 text-[16px] ${open ? 'px-[18px]' : 'justify-center'} ${name === page
              ? 'bg-[#2CE8F5] text-[#0B0A1F]' : 'text-[#A6A2D4] hover:bg-[#221E5C] hover:text-text-primary'}`}>
            <Icon size={18} strokeWidth={1.5} />{open && <span className="truncate">{LABEL[name]}</span>}
          </button>
          {name === 'Transactions' && unreviewed > 0 && <button onClick={review} title={t(`${unreviewed} transakcij brez kategorije`, `${unreviewed} transactions without a category`)} aria-label={t(`Razvrsti ${unreviewed} transakcij`, `Sort ${unreviewed} transactions`)}
            className={`num absolute top-1/2 -translate-y-1/2 rounded-full font-medium ${open
              ? 'right-6 h-5 px-1.5 px text-[9px] leading-5 bg-[#FF3DA8] text-[#0B0A1F] hover:bg-[#FF77C2]'
              : 'right-3 top-2 translate-y-0 w-2 h-2 bg-[#FF3DA8]'}`}>{open && unreviewed}</button>}
        </div>)}
      </nav>
      {open && <div className="px-5 py-3 border-t border-[#221E5C] space-y-1.5">
        <p className="text-[11px] text-text-secondary mb-1">{t('Dostop do banke še', 'Bank access left')}</p>
        <Consent accounts={accounts} />
      </div>}
      {open && <div className="px-5 py-3 border-t border-[#221E5C]"><LangSwitch /></div>}
      <button onClick={() => go('Sync & Rules')} aria-label={t('Nastavitve', 'Settings')} title={t('Nastavitve', 'Settings')}
        className={`h-11 border-t border-[#221E5C] flex items-center gap-3 text-sm text-text-secondary hover:text-text-primary ${open ? 'px-5' : 'justify-center'}`}>
        <Settings2 size={18} strokeWidth={1.5} />{open && t('Nastavitve', 'Settings')}
      </button>
      <div className={`h-11 border-t border-[#221E5C] flex items-center ${open ? 'pl-5 pr-3 justify-between' : 'justify-center'}`}>
        <button onClick={() => setOpen(!open)} aria-label={t('Skrij ali pokaži meni', 'Show or hide the menu')} className="p-1 -ml-1 text-text-secondary hover:text-text-primary">
          <PanelLeft size={18} strokeWidth={1.5} />
        </button>
        {open && <Version />}
      </div>
    </aside>
  )
}

/** Days left on each bank consent (shown in the sidebar and in the phone "Več" sheet). */
export function Consent({ accounts }: { accounts: Account[] }) {
  return <>
    {accounts.map(a => {
          const days = a.consent_valid_until ? Math.ceil((Date.parse(a.consent_valid_until) - Date.now()) / 864e5) : null
          return <div key={a.id} className="flex justify-between text-xs text-text-secondary"
            title={t(`${a.name}: dostop do banke ${days === null ? 'ni nastavljen' : days > 0 ? `poteče čez ${days} dni` : 'je potekel'}`,
              `${a.name}: bank access ${days === null ? 'not set up' : days > 0 ? `expires in ${days} days` : 'has expired'}`)}>
            <span>{a.id === 'nlb_eur' ? 'NLB' : 'Revolut'}</span>
            <span className={`num ${days !== null && days < 14 ? 'text-[#FFD23F]' : ''}`}>{days === null ? '–' : `${Math.max(days, 0)} d`}</span>
          </div>
        })}
  </>
}

export const Version = () => <span className="px text-[8px] text-text-secondary" title={`${t('Različica', 'Version')} ${__APP_VERSION__}${__APP_COMMIT__ ? `, commit ${__APP_COMMIT__}` : ''}`}>
  v{__APP_VERSION__.replace(/\.0$/, '')}{__APP_COMMIT__ && <span className="text-[#4B45A8]"> · {__APP_COMMIT__}</span>}</span>

import { Fragment, useEffect, useState } from 'react'
import Sidebar, { PAGES, type Page } from './components/Sidebar'
import TabBar from './components/TabBar'
import PullRefresh from './components/PullRefresh'
import { State } from './components/ui'
import { getOverview, getSettings, syncNow } from './lib/api'
import { setLang, t } from './lib/i18n'
import { useData } from './lib/useData'
import { weatherOf } from './lib/weather'
import Anomalies from './pages/Anomalies'
import Budgets from './pages/Budgets'
import Calendar from './pages/Calendar'
import Goals from './pages/Goals'
import Overview from './pages/Overview'
import Patterns from './pages/Patterns'
import Review from './pages/Review'
import Simulator from './pages/Simulator'
import Subscriptions from './pages/Subscriptions'
import SyncRules from './pages/SyncRules'
import Transactions from './pages/Transactions'

const now = new Date()
const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
const fromHash = (): Page => {
  const h = location.hash.slice(1)
  return PAGES.find(p => encodeURIComponent(p) === h || p === h) ?? 'Overview'
}

export default function App() {
  const [page, setPage] = useState<Page>(fromHash)
  const [review, setReview] = useState(false)
  const [filter, setFilter] = useState<{ category?: string; month?: string }>({})
  const [month, setMonth] = useState(() => new URLSearchParams(location.search).get('month') ?? thisMonth)
  const { data, error, reload } = useData(() => getOverview(month), month)
  // the saved language wins over this device's cached one (changed on another device, say)
  useEffect(() => { getSettings().then(s => s.language && setLang(s.language)).catch(() => {}) }, [])
  useEffect(() => { const f = () => { setPage(fromHash()); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  const weather = weatherOf(data, thisMonth)
  // Phone pull-to-refresh on Pregled: sync both banks, then remount the page so every widget refetches.
  const [syncing, setSyncing] = useState(false)
  const [epoch, setEpoch] = useState(0)
  const [notice, setNotice] = useState('')
  async function sync() {
    setSyncing(true); setNotice('')
    try {
      const result = await syncNow()
      const failed = Object.entries(result).filter(([, r]) => r.status === 'error')
      const name = (id: string) => id === 'nlb_eur' ? 'NLB' : 'Revolut'
      setNotice(failed.length ? failed.map(([id, r]) => `${t(`Sinhronizacija ${name(id)} ni uspela.`, `${name(id)} sync failed.`)} ${r.reason ?? ''}`).join('\n') : t('Sinhronizirano.', 'Synced.'))
      await reload(); setEpoch(e => e + 1)
    } catch (e) { setNotice((e as Error).message) } finally { setSyncing(false) }
  }
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), notice.length > 40 ? 8000 : 4000); return () => clearTimeout(t) }, [notice])
  const go = (p: Page, f: { category?: string; month?: string } = {}) => { setReview(false); setFilter(f); location.hash = encodeURIComponent(p); setPage(p); scrollTo(0, 0) }
  return (
    <div className="relative flex min-h-screen bg-canvas" data-weather={weather.kind}>
      <div className="stars" aria-hidden="true" /><div className="crt" aria-hidden="true" />
      <Sidebar accounts={data?.accounts ?? []} page={page} go={p => go(p)} unreviewed={data?.unreviewed_count ?? 0} review={() => { go('Transactions'); setReview(true) }} />
      <Fragment key={epoch}>{page === 'Transactions' ? <Transactions key={JSON.stringify(filter) + review} reviewFirst={review} initial={filter} changed={reload} />
        : page === 'Patterns' ? <Patterns /> : page === 'Subscriptions' ? <Subscriptions />
        : page === 'Budgets' ? <Budgets month={month} setMonth={setMonth} thisMonth={thisMonth} />
        : page === 'Goals' ? <Goals />
        : page === 'Review' ? <Review />
        : page === 'Anomalies' ? <Anomalies go={go} /> : page === 'Simulator' ? <Simulator />
        : page === 'Sync & Rules' ? <SyncRules accounts={data?.accounts ?? []} changed={reload} />
        : error || !data ? <main className="page"><State error={error} retry={reload} /></main>
        : page === 'Calendar' ? <Calendar data={data} month={month} setMonth={setMonth} thisMonth={thisMonth} />
        : <Overview data={data} month={month} setMonth={setMonth} thisMonth={thisMonth} reload={reload} go={go} weather={weather} />}</Fragment>
      <TabBar accounts={data?.accounts ?? []} page={page} go={p => go(p)} unreviewed={data?.unreviewed_count ?? 0} />
      {page === 'Overview' && <PullRefresh onRefresh={sync} busy={syncing} />}
      {notice && <p role="status" className="desk:hidden fade-in fixed inset-x-4 z-50 card !m-0 !py-3 text-[15px] text-center whitespace-pre-line" style={{ bottom: 'calc(86px + env(safe-area-inset-bottom))' }}>{notice}</p>}
    </div>
  )
}

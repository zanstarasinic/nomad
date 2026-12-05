import { useEffect, useState } from 'react'
import Sidebar, { PAGES, type Page } from './components/Sidebar'
import TabBar from './components/TabBar'
import { State } from './components/ui'
import { getOverview } from './lib/api'
import { useData } from './lib/useData'
import { weatherOf } from './lib/weather'
import Anomalies from './pages/Anomalies'
import Calendar from './pages/Calendar'
import Overview from './pages/Overview'
import Patterns from './pages/Patterns'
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
  useEffect(() => { const f = () => { setPage(fromHash()); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  const weather = weatherOf(data, thisMonth)
  const go = (p: Page, f: { category?: string; month?: string } = {}) => { setReview(false); setFilter(f); location.hash = encodeURIComponent(p); setPage(p); scrollTo(0, 0) }
  return (
    <div className="relative flex min-h-screen bg-canvas" data-weather={weather.kind}>
      <div className="stars" aria-hidden="true" /><div className="crt" aria-hidden="true" />
      <Sidebar accounts={data?.accounts ?? []} page={page} go={p => go(p)} unreviewed={data?.unreviewed_count ?? 0} review={() => { go('Transactions'); setReview(true) }} />
      {page === 'Transactions' ? <Transactions key={JSON.stringify(filter) + review} reviewFirst={review} initial={filter} changed={reload} />
        : page === 'Patterns' ? <Patterns /> : page === 'Subscriptions' ? <Subscriptions />
        : page === 'Anomalies' ? <Anomalies go={go} /> : page === 'Simulator' ? <Simulator />
        : page === 'Sync & Rules' ? <SyncRules accounts={data?.accounts ?? []} changed={reload} />
        : error || !data ? <main className="page"><State error={error} retry={reload} /></main>
        : page === 'Calendar' ? <Calendar data={data} month={month} setMonth={setMonth} thisMonth={thisMonth} />
        : <Overview data={data} month={month} setMonth={setMonth} thisMonth={thisMonth} reload={reload} go={go} weather={weather} />}
      <TabBar accounts={data?.accounts ?? []} page={page} go={p => go(p)} unreviewed={data?.unreviewed_count ?? 0} />
    </div>
  )
}

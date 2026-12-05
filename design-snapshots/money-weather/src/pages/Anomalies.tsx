import { useState } from 'react'
import { Days, State, Title } from '../components/ui'
import { eur, getAnomalies } from '../lib/api'
import { useData } from '../lib/useData'

const NAMES: Record<string, string> = { merchant_outlier: 'Nenavaden znesek', frequency_spike: 'Veliko nakupov', new_merchant_high: 'Nov trgovec' }

export default function Anomalies() {
  const [days, setDays] = useState(60)
  const { data, error, reload } = useData(() => getAnomalies(days), String(days))
  return <main className="page">
    <Title name="Odstopanja"><Days value={days} set={setDays} options={[30, 60, 90, 180]} /></Title>
    {error || !data ? <State error={error} retry={reload} /> : <section className="card !p-0 overflow-hidden max-w-[760px]">
      <ul>
        {data.map(a => <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 px-6 py-4 border-b border-[#F2F2F4] last:border-0">
          <div className="min-w-0">
            <p className="text-[15px] flex flex-wrap items-center gap-2"><span className="font-medium truncate">{a.anomaly_type === 'frequency_spike' ? a.category : a.merchant_clean}</span>
              <span className="text-[12px] rounded-full px-2 py-0.5 text-[#B25000] bg-[#FF9500]/12">{NAMES[a.anomaly_type]}</span></p>
            <p className="text-[13px] text-text-secondary mt-1">{a.reason}</p>
          </div>
          <div className="text-right">
            <p className="num text-[15px]">{eur(a.amount)}</p>
            <p className="text-[13px] text-text-secondary mt-1">{new Date(a.timestamp.slice(0, 10) + 'T12:00').toLocaleDateString('sl-SI', { day: 'numeric', month: 'short' })}</p>
          </div>
        </li>)}
        {!data.length && <li className="px-6 py-12 text-center text-text-secondary">V tem obdobju nič nenavadnega.</li>}
      </ul>
    </section>}
  </main>
}

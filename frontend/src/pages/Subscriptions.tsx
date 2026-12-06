import { useState } from 'react'
import { Monogram, State, Title } from '../components/ui'
import { ArrowUp } from '../lib/icons'
import { eur, getSubs, restoreSub, shortDate } from '../lib/api'
import { useData } from '../lib/useData'
import { t } from '../lib/i18n'

const cycle = (c: string) => c === 'monthly' ? t('mesečno', 'monthly') : c === 'quarterly' ? t('četrtletno', 'quarterly') : c === 'annual' ? t('letno', 'yearly') : c

export default function Subscriptions() {
  const { data, error, reload } = useData(getSubs, '')
  const [busy, setBusy] = useState<string | null>(null)
  return <main className="page">
    <Title name={t('Naročnine', 'Subscriptions')} />
    {error || !data ? <State error={error} retry={reload} /> : <div className="max-w-[760px] space-y-5">
      <section className="on-sky">
        <p className="px num text-[32px] sm:text-[44px] leading-none text-[#FFD23F] [text-shadow:4px_4px_0_#7A2A52]">{eur(data.monthly_total)}</p>
        <p className="soft text-[17px] mt-3">{t('na mesec', 'a month')} · <span className="num">{eur(data.annualized_total, 0)}</span> {t('na leto', 'a year')} · <span className="num">{data.subscriptions.length}</span> {t('naročnin', 'subscriptions')}</p>
      </section>
      <section className="card !p-0 overflow-hidden">
        <ul>
          {data.subscriptions.map(s => <li key={s.merchant_clean} className="grid grid-cols-[auto_minmax(0,1fr)_auto] desk:grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 desk:gap-x-4 px-3 sm:px-6 py-3 desk:py-4 border-b-2 border-[#221E5C] last:border-0">
            <span className="desk:hidden"><Monogram name={s.merchant_clean} /></span>
            <div className="min-w-0">
              <p className="text-[15px] flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-medium truncate min-w-0 max-w-full">{s.merchant_clean}</span>
                {s.price_hike && <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-1 bg-[#FF8A1F] text-[#0B0A1F] text-[12px] font-semibold leading-none shadow-[2px_2px_0_0_#050414]" title={`${t('Prej', 'Before')} ${eur(s.previous_amount)}`}><ArrowUp size={12} />{t('dražje za', 'up')} {eur(s.hike_delta_eur)}</span>}</p>
              <p className="text-[13px] text-text-secondary mt-1 truncate">{cycle(s.cycle)} · {t('naslednje', 'next')} <span className="num">{shortDate(s.next_expected_date)}</span></p>
            </div>
            <p className="num text-[15px] self-center">{eur(s.latest_amount)}</p>
          </li>)}
          {!data.subscriptions.length && <li className="px-6 py-12 text-center text-text-secondary">{t('Ni najdenih naročnin.', 'No subscriptions found.')}</li>}
        </ul>
      </section>
      {data.hidden.length > 0 && <section className="card">
        <h2 className="text-[17px] font-semibold">{t('Skrite naročnine', 'Hidden subscriptions')}</h2>
        <p className="text-[13px] text-text-secondary mt-1">{t('Označene so kot »ni naročnina«, zato ne štejejo med obveznosti.', 'Marked as "not a subscription", so they don\'t count as bills.')}</p>
        <ul className="mt-3">{data.hidden.map(s => <li key={s.merchant_clean} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[1fr_auto_auto] items-center gap-x-4 gap-y-1 py-2 text-[15px]">
          <span className="truncate">{s.merchant_clean}</span><span className="num text-text-secondary">{eur(s.latest_amount)}</span>
          <button className="btn !h-8 !text-[13px] col-span-2 sm:col-span-1 justify-self-start" disabled={busy !== null}
            onClick={async () => { setBusy(s.merchant_clean); try { await restoreSub(s.merchant_clean); await reload() } finally { setBusy(null) } }}>{busy === s.merchant_clean ? '…' : t('Vrni med obveznosti', 'Count as a bill again')}</button>
        </li>)}</ul>
      </section>}
    </div>}
  </main>
}

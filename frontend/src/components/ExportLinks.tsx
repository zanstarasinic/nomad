import { useEffect, useState } from 'react'
import PxSelect from './PxSelect'
import { Download, Printer } from '../lib/icons'
import { exportUrl, getExportMonths } from '../lib/api'
import { useData } from '../lib/useData'
import { locale, t } from '../lib/i18n'

export const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
export const monthName = (m: string) => new Date(m + '-15T12:00').toLocaleDateString(locale(), { month: 'long', year: 'numeric' })

/** CSV download + printable report (opens in a new tab with the print dialog, where it is saved as PDF). */
export function ExportLinks({ month, className = '', small = false }: { month: string; className?: string; small?: boolean }) {
  const name = monthName(month)
  return <div className={`${small ? 'flex gap-2' : 'grid gap-2'} ${className}`}>
    <a className={`btn ${small ? '!h-9 !px-3' : 'w-full'}`} href={exportUrl('csv', month)} download title={t(`Prenesi transakcije za ${name} (CSV)`, `Download transactions for ${name} (CSV)`)}
      aria-label={t(`CSV za ${name}`, `CSV for ${name}`)}><Download size={16} />CSV</a>
    <a className={`btn ${small ? '!h-9 !px-3' : 'w-full'}`} href={exportUrl('report', month)} target="_blank" rel="noopener" title={t(`Poročilo za ${name}: v oknu za tiskanje izberi Shrani kot PDF`, `Report for ${name}: choose Save as PDF in the print dialog`)}
      aria-label={t(`Poročilo (PDF) za ${name}`, `Report (PDF) for ${name}`)}><Printer size={16} />{t('Poročilo', 'Report')}{small ? '' : ' (PDF)'}</a>
  </div>
}

/** Sync & rules card: pick a month with data, then CSV or report. */
export default function ExportCard() {
  const months = useData(getExportMonths, 'export-months')
  const [month, setMonth] = useState(thisMonth())
  useEffect(() => { if (months.data?.length && !months.data.includes(month)) setMonth(months.data[0]) }, [months.data])
  const options = (months.data?.length ? months.data : [month]).map(m => ({ value: m, label: monthName(m) }))
  return <section className="card space-y-4"><h2 className="label">{t('Izvoz', 'Export')}</h2>
    <PxSelect aria-label={t('Mesec za izvoz', 'Month to export')} className="w-full" value={month} onChange={setMonth} options={options} />
    <ExportLinks month={month} />
    <p className="text-[13px] text-text-secondary">{t('PDF: v oknu za tiskanje izberi »Shrani kot PDF«.', 'PDF: choose “Save as PDF” in the print dialog.')}</p>
  </section>
}

import { RefreshCw, Trash2, Upload } from '../lib/icons'
import PxSelect from '../components/PxSelect'
import { useEffect, useState } from 'react'
import MerchantTriage from '../components/MerchantTriage'
import ExportCard from '../components/ExportLinks'
import WidgetErrorBoundary from '../components/WidgetErrorBoundary'
import { LangSwitch, State, Title } from '../components/ui'
import { addRule, CATEGORIES, deleteRule, eur, getHealth, getRules, getSettings, importCsv, makeBackup, putSettings, syncNow, type Account, type Settings } from '../lib/api'
import { useData } from '../lib/useData'
import { catLabel, catOptions, locale, t } from '../lib/i18n'

type NumKey = Exclude<keyof Settings, 'language'>
const FIELDS: NumKey[] = ['monthly_variable_target', 'monthly_savings_target', 'new_merchant_anomaly_threshold', 'category_drift_min_eur']
const fieldName = (k: NumKey) => ({
  monthly_variable_target: t('Mesečna meja porabe', 'Monthly spending limit'), monthly_savings_target: t('Mesečni cilj varčevanja', 'Monthly savings target'),
  new_merchant_anomaly_threshold: t('Opozorilo za nov trgovec', 'New merchant alert'), category_drift_min_eur: t('Prag za lezenje stroškov (na mesec)', 'Cost creep threshold (per month)'),
})[k]
const bank = (id: string) => id.startsWith('nlb') ? 'NLB' : 'Revolut'
const when = (iso: string | null) => iso ? new Date(iso).toLocaleString(locale(), { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–'
const empty = { pattern: '', merchant_clean: '', category: CATEGORIES[0], is_fixed_default: false }

export default function SyncRules({ accounts, changed }: { accounts: Account[]; changed: () => void }) {
  const rules = useData(getRules, '')
  const settings = useData(getSettings, '')
  const health = useData(getHealth, 'health')
  const [form, setForm] = useState<Record<string, string>>({})
  const [rule, setRule] = useState(empty)
  const [source, setSource] = useState('revolut')
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null)
  const [busy, setBusy] = useState('')
  const [filter, setFilter] = useState('')
  const [showRules, setShowRules] = useState(false)
  useEffect(() => { if (settings.data) setForm(Object.fromEntries(Object.entries(settings.data).map(([k, v]) => [k, String(v)]))) }, [settings.data])

  async function run(name: string, action: () => Promise<{ text: string; bad?: boolean }>) {
    setBusy(name); setNote(null)
    try { setNote(await action()); changed() } catch (e) { setNote({ text: (e as Error).message, bad: true }) } finally { setBusy('') }
  }
  const sync = () => run('sync', async () => {
    const r = Object.entries(await syncNow()).filter(([k]) => k !== 'pipeline')
    void health.reload()
    return { bad: r.some(([, v]) => v.status === 'error'), text: r.map(([id, v]) => `${bank(id)}: ${v.status === 'error' ? `${v.reason ?? ''} (${v.error})` : v.status === 'ok' ? t('sinhronizirano', 'synced') : t('ni povezano', 'not connected')}`).join(' · ') }
  })
  const backup = () => run('backup', async () => {
    const r = await makeBackup()
    await health.reload()
    return { text: t(`Varnostna kopija shranjena (${r.name})`, `Backup saved (${r.name})`) + (r.pruned.length ? t(`, starih odstranjenih: ${r.pruned.length}`, `, old ones removed: ${r.pruned.length}`) : '') }
  })
  const upload = (file?: File) => file && run('csv', async () => {
    const r = await importCsv(file, source)
    return { bad: r.errors.length > 0, text: t(`Dodano ${r.imported}, že obstaja ${r.duplicates}, preskočeno ${r.ignored}`, `Added ${r.imported}, already there ${r.duplicates}, skipped ${r.ignored}`) + (r.errors.length ? t(`, napake ${r.errors.length}: ${r.errors[0]}`, `, errors ${r.errors.length}: ${r.errors[0]}`) : '') }
  })
  const save = () => run('settings', async () => {
    const body = Object.fromEntries(FIELDS.map(k => [k, Number((form[k] ?? '').replace(',', '.'))])) as Record<NumKey, number>
    if (FIELDS.some(k => !(form[k] ?? '').trim() || !(body[k] >= 0))) throw new Error(t('Vnesi števila, enaka 0 ali večja', 'Enter numbers of 0 or more'))
    settings.setData(await putSettings(body as Settings))
    return { text: t('Nastavitve shranjene', 'Settings saved') }
  })
  const list = rules.data?.filter(r => (r.merchant_clean + r.pattern).toLowerCase().includes(filter.toLowerCase()))
  return <main className="page">
    <Title name={t('Sinhronizacija in pravila', 'Sync & rules')} />
    {note && <p role="status" className={`card !p-4 text-sm break-words ${note.bad ? 'text-nomad-orange' : ''}`}>{note.text}</p>}
    <div className="grid gap-6 lg:grid-cols-3">
      <section className="card space-y-4"><h2 className="label">{t('Banke', 'Banks')}</h2>
        {accounts.map(a => <div key={a.id} className="flex justify-between text-sm" title={a.consent_valid_until ? `${t('Dostop do banke do', 'Bank access until')} ${new Date(a.consent_valid_until).toLocaleDateString(locale())}` : t('Ni povezano', 'Not connected')}><span>{bank(a.id)}</span><span className="num">{eur(a.current_balance)}</span></div>)}
        <button className="btn w-full justify-center" disabled={!!busy} onClick={sync}><RefreshCw size={16} strokeWidth={1.5} className={busy === 'sync' ? 'animate-spin' : ''} />{busy === 'sync' ? t('Sinhroniziram …', 'Syncing …') : t('Sinhroniziraj', 'Sync')}</button>
        {health.data && <div className="text-[13px] text-text-secondary space-y-1">
          <p>{t('Zadnja sinhronizacija:', 'Last sync:')} <span className="num text-text-primary">{when(health.data.last_sync_at)}</span></p>
          {Object.entries(health.data.banks ?? {}).filter(([, b]) => b.status === 'error').map(([id, b]) =>
            <div key={id} className="text-nomad-orange">
              <p>{bank(id)}: {t('zadnja sinhronizacija ni uspela', 'last sync failed')} (<span className="num">{when(b.at)}</span>). {b.reason}</p>
              <details className="mt-1 text-text-secondary"><summary className="cursor-pointer">{t('Podrobnosti', 'Details')}</summary><p className="num break-all mt-1">{b.error}</p></details>
            </div>)}
          <p>{health.data.next_scheduled_sync ? <>{t('Samodejno vsak dan, naslednja:', 'Automatically every day, next:')} <span className="num text-text-primary">{when(health.data.next_scheduled_sync)}</span></> : t('Samodejna sinhronizacija je izklopljena.', 'Automatic sync is off.')}</p>
        </div>}
        <div className="border-t-2 border-[#221E5C] pt-4 space-y-3">
          <h3 className="label">{t('Varnostna kopija', 'Backup')}</h3>
          {health.data && <p className="text-[13px] text-text-secondary">{t('Zadnja:', 'Last:')} <span className="num text-text-primary">{when(health.data.last_backup_at)}</span> · {t('shranjenih', 'kept')} <span className="num text-text-primary">{health.data.backup_count}</span></p>}
          <button className="btn w-full justify-center" disabled={!!busy} onClick={backup}>{busy === 'backup' ? t('Shranjujem …', 'Saving …') : t('Naredi kopijo zdaj', 'Back up now')}</button>
        </div>
      </section>
      <div className="space-y-6"><section className="card space-y-4"><h2 className="label">{t('Uvoz CSV', 'CSV import')}</h2>
        <PxSelect aria-label={t('Banka za CSV', 'Bank of the CSV')} className="w-full" value={source} onChange={setSource} options={[{ value: 'revolut', label: 'Revolut' }, { value: 'nlb', label: 'NLB' }]} />
        <label className="border border-dashed border-[#4B45A8] rounded-md py-6 flex flex-col items-center gap-2 text-sm text-text-secondary cursor-pointer hover:bg-surface-hover"
          onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!busy) void upload(e.dataTransfer.files[0]) }}>
          <Upload size={18} strokeWidth={1.5} />{busy === 'csv' ? t('Uvažam …', 'Importing …') : t('Izberi ali spusti datoteko', 'Choose or drop a file')}
          <input type="file" accept=".csv,text/csv" className="sr-only" disabled={!!busy} onChange={e => { void upload(e.target.files?.[0]); e.target.value = '' }} /></label>
      </section>
      <WidgetErrorBoundary><ExportCard /></WidgetErrorBoundary></div>
      <section className="card space-y-3"><h2 className="label">{t('Nastavitve', 'Settings')} (€)</h2>
        {settings.error ? <State error={settings.error} retry={settings.reload} /> : FIELDS.map(k => <label key={k} className="flex items-center justify-between gap-3 text-sm">{fieldName(k)}
          <input inputMode="decimal" disabled={!form[k] && !settings.data} className="field num w-24" value={form[k] ?? ''} onChange={e => setForm({ ...form, [k]: e.target.value })} /></label>)}
        <button className="btn w-full justify-center" disabled={!!busy || !settings.data} onClick={save}>{t('Shrani nastavitve', 'Save settings')}</button>
        <div className="pt-3 border-t-2 border-[#221E5C]"><LangSwitch /></div></section>
    </div>
    <MerchantTriage changed={() => { changed(); void rules.reload() }} />
    <section className="card">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto"><h2 className="text-[17px] font-semibold">{t('Pravila', 'Rules')} <span className="num text-text-secondary font-normal">{rules.data?.length}</span></h2>
          <p className="text-[13px] text-text-secondary mt-1">{t('Pravila samodejno razvrstijo nove transakcije po trgovcu.', 'Rules sort new transactions by merchant automatically.')}</p></div>
        <button className="btn" aria-expanded={showRules} onClick={() => setShowRules(!showRules)}>{showRules ? t('Skrij pravila', 'Hide rules') : t('Pokaži pravila', 'Show rules')}</button>
      </div>
      {showRules && <>
        <form className="mt-5 flex flex-wrap gap-3" onSubmit={e => { e.preventDefault(); void run('rule', async () => { await addRule(rule); setRule(empty); await rules.reload(); return { text: t('Pravilo dodano', 'Rule added') } }) }}>
          <input aria-label={t('Besedilo v bančnem opisu', 'Text in the bank description')} required minLength={2} placeholder={t('Besedilo v opisu banke', 'Text in the bank description')} className="field flex-1 !min-w-[160px]" value={rule.pattern} onChange={e => setRule({ ...rule, pattern: e.target.value })} />
          <input aria-label={t('Ime trgovca', 'Merchant name')} required placeholder={t('Ime trgovca', 'Merchant name')} className="field flex-1 !min-w-[140px]" value={rule.merchant_clean} onChange={e => setRule({ ...rule, merchant_clean: e.target.value })} />
          <PxSelect aria-label={t('Kategorija pravila', 'Rule category')} className="min-w-[200px]" value={rule.category} onChange={v => setRule({ ...rule, category: v })} options={catOptions(CATEGORIES)} />
          <label className="btn cursor-pointer"><input type="checkbox" checked={rule.is_fixed_default} onChange={e => setRule({ ...rule, is_fixed_default: e.target.checked })} />{t('Stalni strošek', 'Fixed cost')}</label>
          <button className="btn" disabled={!!busy}>{t('Dodaj pravilo', 'Add rule')}</button></form>
        <input aria-label={t('Najdi pravilo', 'Find a rule')} placeholder={t('Najdi pravilo', 'Find a rule')} className="field w-full mt-5" value={filter} onChange={e => setFilter(e.target.value)} />
        {rules.error || !list ? <State error={rules.error} retry={rules.reload} /> : <ul className="mt-3">
          {list.map(r => <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 py-2.5 border-b border-[#221E5C] last:border-0 text-[15px]">
            <span className="truncate" title={`${t('Ujema', 'Matches')}: ${r.pattern}`}>{r.merchant_clean}</span>
            <span className="text-[13px] text-text-secondary text-right">{catLabel(r.category)}</span>
            <button aria-label={t(`Izbriši pravilo ${r.merchant_clean}`, `Delete rule ${r.merchant_clean}`)} disabled={!!busy} className="p-1.5 rounded-full text-text-secondary hover:text-text-primary hover:bg-black/5"
              onClick={() => confirm(t(`Izbrišem pravilo za ${r.merchant_clean}?\n\nŽe razvrščene transakcije ostanejo, kot so. Nove transakcije tega trgovca ne bodo več samodejno razvrščene. Pravilo lahko kadarkoli dodaš znova.`,
                `Delete the rule for ${r.merchant_clean}?\n\nTransactions already sorted stay as they are. New transactions from this merchant will no longer be sorted automatically. You can add the rule again any time.`)) && void run('rule', async () => { await deleteRule(r.id); await rules.reload(); return { text: t(`Pravilo za ${r.merchant_clean} izbrisano`, `Rule for ${r.merchant_clean} deleted`) } })}><Trash2 size={16} strokeWidth={1.5} /></button>
          </li>)}
          {!list.length && <li className="py-6 text-center text-text-secondary">{t('Ni pravil za to iskanje.', 'No rules match this search.')}</li>}
        </ul>}
      </>}
    </section>
  </main>
}

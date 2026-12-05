import { RefreshCw, Trash2, Upload } from '../lib/icons'
import PxSelect from '../components/PxSelect'
import { useEffect, useState } from 'react'
import MerchantTriage from '../components/MerchantTriage'
import { State, Title } from '../components/ui'
import { addRule, CATEGORIES, deleteRule, eur, getHealth, getRules, getSettings, importCsv, makeBackup, putSettings, syncNow, type Account, type Settings } from '../lib/api'
import { useData } from '../lib/useData'

const FIELDS: [keyof Settings, string][] = [['monthly_variable_target', 'Mesečna meja porabe'], ['monthly_savings_target', 'Mesečni cilj varčevanja'], ['new_merchant_anomaly_threshold', 'Opozorilo za nov trgovec'], ['category_drift_min_eur', 'Prag za lezenje stroškov (na mesec)']]
const bank = (id: string) => id.startsWith('nlb') ? 'NLB' : 'Revolut'
const when = (iso: string | null) => iso ? new Date(iso).toLocaleString('sl-SI', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–'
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
    return { bad: r.some(([, v]) => v.status === 'error'), text: r.map(([id, v]) => `${bank(id)}: ${v.status === 'error' ? v.error : v.status === 'ok' ? 'sinhronizirano' : 'ni povezano'}`).join(' · ') }
  })
  const backup = () => run('backup', async () => {
    const r = await makeBackup()
    await health.reload()
    return { text: `Varnostna kopija shranjena (${r.name})` + (r.pruned.length ? `, starih odstranjenih: ${r.pruned.length}` : '') }
  })
  const upload = (file?: File) => file && run('csv', async () => {
    const r = await importCsv(file, source)
    return { bad: r.errors.length > 0, text: `Dodano ${r.imported}, že obstaja ${r.duplicates}, preskočeno ${r.ignored}` + (r.errors.length ? `, napake ${r.errors.length}: ${r.errors[0]}` : '') }
  })
  const save = () => run('settings', async () => {
    const body = Object.fromEntries(FIELDS.map(([k]) => [k, Number((form[k] ?? '').replace(',', '.'))])) as unknown as Settings
    if (FIELDS.some(([k]) => !(form[k] ?? '').trim() || !(body[k] >= 0))) throw new Error('Vnesi števila, enaka 0 ali večja')
    settings.setData(await putSettings(body))
    return { text: 'Nastavitve shranjene' }
  })
  const list = rules.data?.filter(r => (r.merchant_clean + r.pattern).toLowerCase().includes(filter.toLowerCase()))
  return <main className="page">
    <Title name="Sinhronizacija in pravila" />
    {note && <p role="status" className={`card !p-4 text-sm break-words ${note.bad ? 'text-nomad-orange' : ''}`}>{note.text}</p>}
    <div className="grid gap-6 lg:grid-cols-3">
      <section className="card space-y-4"><h2 className="label">Banke</h2>
        {accounts.map(a => <div key={a.id} className="flex justify-between text-sm" title={a.consent_valid_until ? `Dostop do banke do ${new Date(a.consent_valid_until).toLocaleDateString('sl-SI')}` : 'Ni povezano'}><span>{bank(a.id)}</span><span className="num">{eur(a.current_balance)}</span></div>)}
        <button className="btn w-full justify-center" disabled={!!busy} onClick={sync}><RefreshCw size={16} strokeWidth={1.5} className={busy === 'sync' ? 'animate-spin' : ''} />{busy === 'sync' ? 'Sinhroniziram …' : 'Sinhroniziraj'}</button>
        {health.data && <div className="text-[13px] text-text-secondary space-y-1">
          <p>Zadnja sinhronizacija: <span className="num text-text-primary">{when(health.data.last_sync_at)}</span></p>
          <p>{health.data.next_scheduled_sync ? <>Samodejno vsak dan, naslednja: <span className="num text-text-primary">{when(health.data.next_scheduled_sync)}</span></> : 'Samodejna sinhronizacija je izklopljena.'}</p>
        </div>}
        <div className="border-t-2 border-[#221E5C] pt-4 space-y-3">
          <h3 className="label">Varnostna kopija</h3>
          {health.data && <p className="text-[13px] text-text-secondary">Zadnja: <span className="num text-text-primary">{when(health.data.last_backup_at)}</span> · shranjenih <span className="num text-text-primary">{health.data.backup_count}</span></p>}
          <button className="btn w-full justify-center" disabled={!!busy} onClick={backup}>{busy === 'backup' ? 'Shranjujem …' : 'Naredi kopijo zdaj'}</button>
        </div>
      </section>
      <section className="card space-y-4"><h2 className="label">Uvoz CSV</h2>
        <PxSelect aria-label="Banka za CSV" className="w-full" value={source} onChange={setSource} options={[{ value: 'revolut', label: 'Revolut' }, { value: 'nlb', label: 'NLB' }]} />
        <label className="border border-dashed border-[#4B45A8] rounded-md py-6 flex flex-col items-center gap-2 text-sm text-text-secondary cursor-pointer hover:bg-surface-hover"
          onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!busy) void upload(e.dataTransfer.files[0]) }}>
          <Upload size={18} strokeWidth={1.5} />{busy === 'csv' ? 'Uvažam …' : 'Izberi ali spusti datoteko'}
          <input type="file" accept=".csv,text/csv" className="sr-only" disabled={!!busy} onChange={e => { void upload(e.target.files?.[0]); e.target.value = '' }} /></label>
      </section>
      <section className="card space-y-3"><h2 className="label">Nastavitve (€)</h2>
        {settings.error ? <State error={settings.error} retry={settings.reload} /> : FIELDS.map(([k, n]) => <label key={k} className="flex items-center justify-between gap-3 text-sm">{n}
          <input inputMode="decimal" disabled={!form[k] && !settings.data} className="field num w-24" value={form[k] ?? ''} onChange={e => setForm({ ...form, [k]: e.target.value })} /></label>)}
        <button className="btn w-full justify-center" disabled={!!busy || !settings.data} onClick={save}>Shrani nastavitve</button></section>
    </div>
    <MerchantTriage changed={() => { changed(); void rules.reload() }} />
    <section className="card">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto"><h2 className="text-[17px] font-semibold">Pravila <span className="num text-text-secondary font-normal">{rules.data?.length}</span></h2>
          <p className="text-[13px] text-text-secondary mt-1">Pravila samodejno razvrstijo nove transakcije po trgovcu.</p></div>
        <button className="btn" aria-expanded={showRules} onClick={() => setShowRules(!showRules)}>{showRules ? 'Skrij pravila' : 'Pokaži pravila'}</button>
      </div>
      {showRules && <>
        <form className="mt-5 flex flex-wrap gap-3" onSubmit={e => { e.preventDefault(); void run('rule', async () => { await addRule(rule); setRule(empty); await rules.reload(); return { text: 'Pravilo dodano' } }) }}>
          <input aria-label="Besedilo v bančnem opisu" required minLength={2} placeholder="Besedilo v opisu banke" className="field flex-1 !min-w-[160px]" value={rule.pattern} onChange={e => setRule({ ...rule, pattern: e.target.value })} />
          <input aria-label="Ime trgovca" required placeholder="Ime trgovca" className="field flex-1 !min-w-[140px]" value={rule.merchant_clean} onChange={e => setRule({ ...rule, merchant_clean: e.target.value })} />
          <PxSelect aria-label="Kategorija pravila" className="min-w-[200px]" value={rule.category} onChange={v => setRule({ ...rule, category: v })} options={CATEGORIES} />
          <label className="btn cursor-pointer"><input type="checkbox" checked={rule.is_fixed_default} onChange={e => setRule({ ...rule, is_fixed_default: e.target.checked })} />Stalni strošek</label>
          <button className="btn" disabled={!!busy}>Dodaj pravilo</button></form>
        <input aria-label="Najdi pravilo" placeholder="Najdi pravilo" className="field w-full mt-5" value={filter} onChange={e => setFilter(e.target.value)} />
        {rules.error || !list ? <State error={rules.error} retry={rules.reload} /> : <ul className="mt-3">
          {list.map(r => <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 py-2.5 border-b border-[#221E5C] last:border-0 text-[15px]">
            <span className="truncate" title={`Ujema: ${r.pattern}`}>{r.merchant_clean}</span>
            <span className="text-[13px] text-text-secondary text-right">{r.category}</span>
            <button aria-label={`Izbriši pravilo ${r.merchant_clean}`} disabled={!!busy} className="p-1.5 rounded-full text-text-secondary hover:text-text-primary hover:bg-black/5"
              onClick={() => confirm(`Izbrišem pravilo za ${r.merchant_clean}?\n\nŽe razvrščene transakcije ostanejo, kot so. Nove transakcije tega trgovca ne bodo več samodejno razvrščene. Pravilo lahko kadarkoli dodaš znova.`) && void run('rule', async () => { await deleteRule(r.id); await rules.reload(); return { text: `Pravilo za ${r.merchant_clean} izbrisano` } })}><Trash2 size={16} strokeWidth={1.5} /></button>
          </li>)}
          {!list.length && <li className="py-6 text-center text-text-secondary">Ni pravil za to iskanje.</li>}
        </ul>}
      </>}
    </section>
  </main>
}

import { useEffect, useState, type ReactNode } from 'react'
import PxSelect from '../components/PxSelect'
import Sheet from '../components/Sheet'
import WidgetErrorBoundary from '../components/WidgetErrorBoundary'
import { State, Title } from '../components/ui'
import { Archive, Check, ChevronRight, Flag, Pencil, Plus, Trash2, Trophy, Undo2 } from '../lib/icons'
import { addDeposit, addGoal, deleteDeposit, deleteGoal, eur, getGoals, patchGoal, shortDate, type Deposit, type Goal } from '../lib/api'
import { locale, plural, t } from '../lib/i18n'
import { useData } from '../lib/useData'

const SEG = 20
const COLOR = { done: '#3DFF7A', ok: '#3DFF7A', behind: '#FFD23F', overdue: '#FF3DA8', open: '#2CE8F5' } as const
const DESK = '(min-width: 768px) and (min-height: 540px)'
const today = () => new Date().toLocaleDateString('sv-SE')   // YYYY-MM-DD, local
const longDate = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })
/** "maj 2027" mid-sentence in Slovenian, "May 2027" in English. */
const etaMonth = (m: string) => new Date(`${m}-01T12:00`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' })
const months = (n: number) => plural(n, ['mesec', 'meseca', 'meseci', 'mesecev'], ['month', 'months'])
const num = (s: string) => Math.round(+s.replace(/\s/g, '').replace(',', '.') * 100) / 100
const label = (s: Goal['status']) => ({ done: t('CILJ DOSEŽEN', 'GOAL REACHED'), ok: t('V REDU', 'ON TRACK'), behind: t('ZAOSTAJA', 'BEHIND'), overdue: t('ROK MIMO', 'PAST DUE'), open: t('BREZ ROKA', 'NO DEADLINE') })[s]

function useDesk() {
  const [desk, setDesk] = useState(() => matchMedia(DESK).matches)
  useEffect(() => { const m = matchMedia(DESK), f = () => setDesk(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])
  return desk
}

/** Quest progress: 20 blocks filled by what is saved, ▼ = where a straight line from start to deadline says you should be today. */
function QuestBar({ g }: { g: Goal }) {
  const color = COLOR[g.status], filled = g.saved > 0 ? Math.max(1, Math.min(SEG, Math.floor(g.saved / g.target * SEG))) : 0   // any saving shows one block
  const mark = g.expected !== null && !g.done && g.expected > 0 && g.expected < g.target ? g.expected / g.target : null
  return <div className="relative flex gap-[3px] h-5" role="img" aria-label={t(`Privarčevano ${eur(g.saved, 0)} od ${eur(g.target, 0)} (${Math.round(g.pct)} %)`, `${eur(g.saved, 0)} of ${eur(g.target, 0)} saved (${Math.round(g.pct)}%)`)}>
    {Array.from({ length: SEG }, (_, i) => <span key={i} className="flex-1" style={{ background: i < filled ? color : '#221E5C' }} />)}
    {mark !== null && <span className="absolute -top-3.5 -translate-x-1/2 text-[#F4F1E8] text-[11px] leading-none" style={{ left: `${mark * 100}%` }}
      title={t(`Po planu bi danes imel ${eur(g.expected!, 0)}`, `By plan you would have ${eur(g.expected!, 0)} today`)}>▼</span>}
  </div>
}

const Money = ({ value, set, label: name, autoFocus, signed }: { value: string; set: (v: string) => void; label: string; autoFocus?: boolean; signed?: boolean }) =>
  <label className="relative block">
    <span className="sr-only">{name}</span>
    <span aria-hidden="true" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-secondary text-[15px]">€</span>
    <input className="field num w-full !pl-6 text-right" inputMode={signed ? 'text' : 'decimal'} placeholder="100" value={value} autoFocus={autoFocus} onChange={e => set(e.target.value)} />
  </label>

/** New goal or edit: name, target, optional deadline. Editing also offers archiving (asks first). */
function GoalForm({ goal, busy, save, archive, cancel }: { goal?: Goal; busy: boolean; save: (b: { name: string; target: number; deadline: string | null }) => void; archive?: () => void; cancel: () => void }) {
  const [name, setName] = useState(goal?.name ?? '')
  const [target, setTarget] = useState(goal ? String(goal.target) : '')
  const [deadline, setDeadline] = useState(goal?.deadline ?? '')
  const [ask, setAsk] = useState(false)
  const ok = name.trim().length > 0 && name.trim().length <= 60 && num(target) > 0 && (!deadline || deadline >= (goal?.created ?? today()))
  return <form className="space-y-3" onSubmit={e => { e.preventDefault(); if (ok) save({ name: name.trim(), target: num(target), deadline: deadline || null }) }}>
    <label className="block"><span className="text-[13px] text-text-secondary">{t('Ime', 'Name')}</span>
      <input className="field w-full mt-1" maxLength={60} autoFocus={!goal && matchMedia(DESK).matches} placeholder={t('Potovanje Japonska', 'Trip to Japan')} value={name} onChange={e => setName(e.target.value)} /></label>
    <div className="grid grid-cols-2 gap-3">
      <div><span className="text-[13px] text-text-secondary">{t('Znesek', 'Amount')}</span><div className="mt-1"><Money value={target} set={setTarget} label={t('Ciljni znesek', 'Target amount')} /></div></div>
      <label className="block"><span className="text-[13px] text-text-secondary">{t('Rok (neobvezno)', 'Deadline (optional)')}</span>
        <input type="date" className="field w-full mt-1 num" min={goal?.created ?? today()} value={deadline} onChange={e => setDeadline(e.target.value)} /></label>
    </div>
    <div className="flex flex-wrap gap-2 pt-1">
      <button className="btn go" disabled={!ok || busy}>{busy ? '…' : goal ? t('Shrani', 'Save') : <><Plus size={14} />{t('Ustvari', 'Create')}</>}</button>
      <button type="button" className="btn" onClick={cancel}>{t('Prekliči', 'Cancel')}</button>
      {archive && !ask && <button type="button" className="btn ml-auto" onClick={() => setAsk(true)}><Archive size={14} />{t('Arhiviraj', 'Archive')}</button>}
    </div>
    {archive && ask && <Confirm text={t('Arhiviram cilj?', 'Archive this goal?')} sub={t('Skrije se s seznama, pologi ostanejo. Obnoviš ga v arhivu na dnu strani.', 'It leaves the list, deposits stay. Restore it from the archive at the bottom of the page.')}
      yes={t('Da, arhiviraj', 'Yes, archive')} busy={busy} onYes={archive} onNo={() => setAsk(false)} />}
  </form>
}

function Confirm({ text, sub, yes, busy, onYes, onNo }: { text: string; sub: string; yes: string; busy: boolean; onYes: () => void; onNo: () => void }) {
  return <div className="mt-3 p-4 bg-canvas shadow-[inset_0_0_0_2px_#2C2870] text-[15px]" role="group" aria-label={text}>
    <p className="font-semibold">{text}</p>
    <p className="text-text-secondary mt-1">{sub}</p>
    <div className="flex flex-wrap gap-2 mt-4">
      <button type="button" className="btn go" disabled={busy} onClick={onYes}>{busy ? '…' : yes}</button>
      <button type="button" className="btn" onClick={onNo}>{t('Ne, pusti', 'No, keep it')}</button>
    </div>
  </div>
}

/** Deposit or withdrawal with an optional note; dated today. */
function DepositForm({ goal, busy, save, cancel }: { goal: Goal; busy: boolean; save: (amount: number, note: string) => void; cancel: () => void }) {
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [out, setOut] = useState(false)
  const n = num(amount)
  return <form className="space-y-3" onSubmit={e => { e.preventDefault(); if (n > 0) save(out ? -n : n, note.trim()) }}>
    <div role="radiogroup" aria-label={t('Vrsta', 'Type')} className="flex shadow-[inset_0_0_0_2px_#4B45A8] w-fit">
      {[false, true].map(w => <button key={String(w)} type="button" role="radio" aria-checked={out === w} onClick={() => setOut(w)}
        className={`px text-[9px] px-4 h-10 [@media(pointer:coarse)]:h-11 uppercase ${out === w ? 'bg-[#2CE8F5] text-[#0B0A1F]' : 'text-text-secondary hover:text-text-primary'}`}>{w ? t('Dvig', 'Withdraw') : t('Polog', 'Deposit')}</button>)}
    </div>
    <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-3">
      <Money value={amount} set={setAmount} label={t('Znesek', 'Amount')} autoFocus={matchMedia(DESK).matches} />
      <label><span className="sr-only">{t('Opomba', 'Note')}</span>
        <input className="field w-full" maxLength={120} placeholder={t('Opomba (neobvezno)', 'Note (optional)')} value={note} onChange={e => setNote(e.target.value)} /></label>
    </div>
    <div className="flex flex-wrap gap-2">
      <button className="btn go" disabled={!(n > 0) || busy}>{busy ? '…' : out ? t(`Dvigni ${n > 0 ? eur(n, 0) : ''}`, `Withdraw ${n > 0 ? eur(n, 0) : ''}`) : <><Plus size={14} />{t(`Dodaj ${n > 0 ? eur(n, 0) : ''}`, `Add ${n > 0 ? eur(n, 0) : ''}`)}</>}</button>
      <button type="button" className="btn" onClick={cancel}>{t('Prekliči', 'Cancel')}</button>
    </div>
    {!goal.done && goal.left > 0 && <p className="text-[13px] text-text-secondary">{t(`Do cilja manjka ${eur(goal.left, 0)}.`, `${eur(goal.left, 0)} to go.`)}</p>}
  </form>
}

type Form = { kind: 'new' } | { kind: 'edit' | 'deposit'; goal: Goal } | null
type Notice = { text: string; undo?: () => Promise<unknown> } | null

export default function Goals() {
  const { data, error, reload } = useData(getGoals, '')
  const desk = useDesk()
  const [form, setForm] = useState<Form>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  const [notice, setNotice] = useState<Notice>(null)
  const [open, setOpen] = useState<Record<string, boolean>>({})          // deposit history shown
  const [ask, setAsk] = useState<string | null>(null)                     // deposit or archived goal waiting for "yes"
  const [goneDeps, setGoneDeps] = useState<Record<string, Deposit[]>>({}) // removed deposits kept visible for undo
  const [goneGoals, setGoneGoals] = useState<Goal[]>([])
  const [showArchive, setShowArchive] = useState(false)
  const [pick, setPick] = useState('')

  async function act(key: string, run: () => Promise<unknown>, after?: () => void) {
    setBusy(key); setProblem(''); setNotice(null)   // an older undo no longer applies
    try { await run(); after?.(); await reload() } catch (e) { setProblem((e as Error).message) } finally { setBusy(null) }
  }
  const close = () => setForm(null)
  const create = (b: { name: string; target: number; deadline: string | null }) => act('form', () => addGoal(b), () => {
    close(); setNotice({ text: t(`Nov cilj: ${b.name}, ${eur(b.target, 0)}.`, `New goal: ${b.name}, ${eur(b.target, 0)}.`) })
  })
  const edit = (g: Goal, b: { name: string; target: number; deadline: string | null }) => act('form', () => patchGoal(g.id, b), close)
  const archive = (g: Goal) => act(g.id, () => patchGoal(g.id, { archived: true }), () => {
    close(); setNotice({ text: t(`Arhivirano: ${g.name}.`, `Archived: ${g.name}.`), undo: () => patchGoal(g.id, { archived: false }) })
  })
  const unarchive = (g: Goal) => act(g.id, () => patchGoal(g.id, { archived: false }), () => setNotice({ text: t(`${g.name} je spet med cilji.`, `${g.name} is back among your goals.`) }))
  const deposit = (g: Goal, amount: number, note: string) => act('form', () => addDeposit(g.id, { amount, note: note || undefined }), () => {
    close(); setOpen(o => ({ ...o, [g.id]: true }))
    setNotice({ text: amount > 0 ? t(`${eur(amount, 0)} dodano k cilju ${g.name}.`, `${eur(amount, 0)} added to ${g.name}.`) : t(`${eur(-amount, 0)} dvignjeno s cilja ${g.name}.`, `${eur(-amount, 0)} withdrawn from ${g.name}.`) })
  })
  const dropDep = (g: Goal, d: Deposit) => act(d.id, () => deleteDeposit(g.id, d.id), () => { setAsk(null); setGoneDeps(x => ({ ...x, [g.id]: [...(x[g.id] ?? []), d] })) })
  const undoDep = (g: Goal, d: Deposit) => act(d.id, () => addDeposit(g.id, d), () => setGoneDeps(x => ({ ...x, [g.id]: (x[g.id] ?? []).filter(y => y.id !== d.id) })))
  const dropGoal = (g: Goal) => act(g.id, () => deleteGoal(g.id), () => { setAsk(null); setGoneGoals(x => [...x, g]) })
  const undoGoal = (g: Goal) => act(g.id, () => addGoal(g), () => setGoneGoals(x => x.filter(y => y.id !== g.id)))
  const undoNotice = (n: NonNullable<Notice>) => act('notice', n.undo!, () => setNotice(null))

  const goals = data?.goals ?? []
  const open_goals = goals.filter(g => !g.done)
  const sug = data?.suggestion
  const sugGoal = open_goals.find(g => g.id === pick) ?? open_goals[0]
  const fits = data ? data.needed_per_month <= data.savings_target : true
  const archived = data ? [...data.archived.map(g => ({ g, gone: false })), ...goneGoals.filter(g => !data.archived.some(a => a.id === g.id)).map(g => ({ g, gone: true }))] : []

  // Desktop: forms open in place. Phone: in a bottom sheet.
  const panel = (title: string, body: ReactNode, inline: ReactNode = null) => desk ? inline : <Sheet label={title} close={close}><h2 className="px text-[12px] text-[#2CE8F5] uppercase mb-4 leading-relaxed">{title}</h2>{body}</Sheet>
  const newForm = <GoalForm busy={busy === 'form'} save={create} cancel={close} />
  const formFor = (g: Goal) => form && form.kind !== 'new' && form.goal.id === g.id ? form : null

  return <main className="page">
    <Title name={t('Cilji', 'Goals')}>
      {goals.length > 0 && <button className="btn go" onClick={() => setForm({ kind: 'new' })} aria-expanded={form?.kind === 'new'}><Plus size={14} />{t('Nov cilj', 'New goal')}</button>}
    </Title>
    {error || !data ? <State error={error} retry={reload} /> : <div className="max-w-[1040px] space-y-5">
      {problem && <p role="alert" className="card !py-3 text-[#FFD23F]">{problem}</p>}
      <p role="status" className={notice ? 'flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px]' : 'sr-only'}>
        {notice && <><Check size={16} className="text-[#3DFF7A] shrink-0" /><span>{notice.text}</span>
          {notice.undo && <button className="btn !h-8" disabled={busy !== null} onClick={() => undoNotice(notice)}><Undo2 size={14} />{busy === 'notice' ? '…' : t('Razveljavi', 'Undo')}</button>}</>}
      </p>

      <section className="on-sky grid grid-cols-2 gap-4 sm:flex sm:gap-x-14" aria-label={t('Varčevanje', 'Saving')}>
        <div title={t('Nakazila na Trading 212 ta mesec (dvigi odšteti), proti mesečnemu cilju varčevanja iz nastavitev.', 'Transfers to Trading 212 this month (withdrawals subtracted), against the monthly savings target in settings.')}>
          <p className="px num text-[22px] sm:text-[40px] leading-none text-[#FFD23F] [text-shadow:3px_3px_0_#7A2A52] sm:[text-shadow:4px_4px_0_#7A2A52]">{eur(data.savings_this_month, 0)}</p>
          <p className="soft text-[14px] sm:text-[16px] mt-3 leading-snug">{t('privarčevano ta mesec', 'saved this month')}<br />{t('od cilja', 'of target')} <span className="num text-text-primary">{eur(data.savings_target, 0)}</span></p>
        </div>
        {data.needed_per_month > 0 && <div title={t('Vsota »na mesec do roka« vseh odprtih ciljev z rokom. Cilj z zamujenim rokom šteje ves preostanek.', 'Sum of "a month until the deadline" for all open goals with a deadline. A goal past its deadline counts its whole remainder.')}>
          <p className="px num text-[22px] sm:text-[40px] leading-none" style={{ color: fits ? '#3DFF7A' : '#FFD23F' }}>{eur(data.needed_per_month, 0)}</p>
          <p className="soft text-[14px] sm:text-[16px] mt-3 leading-snug">{t('na mesec za vse cilje', 'a month for all goals')}<br /><span className="num" style={{ color: fits ? '#3DFF7A' : '#FFD23F' }}>
            {fits ? t('gre v cilj varčevanja', 'fits the savings target') : t(`${eur(data.needed_per_month - data.savings_target, 0)} nad ciljem`, `${eur(data.needed_per_month - data.savings_target, 0)} over target`)}</span></p>
        </div>}
      </section>

      {sug && sugGoal && <section className="frost !py-4 flex flex-wrap items-center gap-3" aria-label={t('Predlog pologa', 'Deposit suggestion')}>
        <Flag size={20} className="text-[#2CE8F5]" />
        <p className="text-[15px] mr-auto">{t('Nakazilo na Trading 212', 'Transfer to Trading 212')} · <span className="num">{shortDate(sug.date)}</span></p>
        {open_goals.length > 1 && <PxSelect className="min-w-[170px]" aria-label={t('Cilj', 'Goal')} value={sugGoal.id} onChange={setPick} options={open_goals.map(g => ({ value: g.id, label: g.name }))} />}
        <button className="btn go" disabled={busy !== null} onClick={() => act('sug', () => addDeposit(sugGoal.id, { amount: sug.amount, date: sug.date, tx: sug.transaction_id }),
          () => setNotice({ text: t(`${eur(sug.amount, 0)} dodano k cilju ${sugGoal.name}.`, `${eur(sug.amount, 0)} added to ${sugGoal.name}.`) }))}>
          <Plus size={14} />{busy === 'sug' ? '…' : t(`${eur(sug.amount, 0)} kot polog`, `${eur(sug.amount, 0)} as deposit`)}</button>
      </section>}

      {form?.kind === 'new' && panel(t('Nov cilj', 'New goal'), newForm, <section className="card max-w-[520px]"><h2 className="mb-4">{t('Nov cilj', 'New goal')}</h2>{newForm}</section>)}

      {goals.length === 0 ? <section className="card flex flex-wrap items-center gap-4">
        <p className="text-text-secondary mr-auto">{t('Še ni ciljev. Npr. potovanje €1.500 do junija.', 'No goals yet. Say, a €1,500 trip by June.')}</p>
        <button className="btn go" onClick={() => setForm({ kind: 'new' })}><Plus size={14} />{t('Nov cilj', 'New goal')}</button>
      </section>
        : <ul className="grid gap-5 lg:grid-cols-2 items-start">{goals.map(g => {
          const color = COLOR[g.status], f = formFor(g), gone = goneDeps[g.id] ?? []
          const deps = [...g.deposits.map(d => ({ d, removed: false })), ...gone.filter(x => !g.deposits.some(d => d.id === x.id)).map(d => ({ d, removed: true }))]
          return <li key={g.id} className="min-w-0"><WidgetErrorBoundary><article className={`card ${g.done ? 'quest-done' : ''}`} aria-label={g.name}>
            <div className="flex items-start gap-3">
              <span aria-hidden="true" className="grid place-items-center shrink-0 w-10 h-10" style={{ color, background: `${color}22`, boxShadow: `inset 0 0 0 2px ${color}66` }}>
                {g.done ? <Trophy size={20} /> : <Flag size={20} />}</span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[17px] font-semibold leading-tight break-words">{g.name}</h3>
                <p className="mt-1.5"><span className={`px text-[8px] leading-none inline-block px-1.5 py-1 ${g.done ? 'quest-badge' : ''}`} style={{ color: g.done ? '#0B0A1F' : color, background: g.done ? color : 'transparent', boxShadow: `inset 0 0 0 2px ${color}` }}>{label(g.status)}</span></p>
              </div>
              <button aria-label={t(`Uredi ${g.name}`, `Edit ${g.name}`)} aria-expanded={f?.kind === 'edit'} onClick={() => setForm(f?.kind === 'edit' ? null : { kind: 'edit', goal: g })}
                className={`grid place-items-center w-10 h-10 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 -mr-1 -mt-1 ${f?.kind === 'edit' ? 'bg-[#221E5C] text-text-primary' : 'text-text-secondary hover:bg-[#221E5C] hover:text-text-primary'}`}><Pencil size={18} /></button>
            </div>

            <p className="mt-5 flex items-baseline flex-wrap gap-x-2 gap-y-1">
              <span className="px num text-[22px] sm:text-[26px] leading-none text-[#FFD23F] [text-shadow:3px_3px_0_#7A2A52]">{eur(g.saved, 0)}</span>
              <span className="num text-[16px] text-text-secondary">/ {eur(g.target, 0)}</span>
              <span className="num text-[14px] ml-auto" style={{ color }}>{Math.round(g.pct)} %</span>
            </p>
            <div className="mt-5"><QuestBar g={g} /></div>
            <p className="mt-3 text-[14px] text-text-secondary [&>span]:whitespace-nowrap">
              {g.done ? <span>{t('Cilj je dosežen.', 'Goal reached.')}</span>
                : g.deadline ? <>
                  <span>{t('do', 'by')} <span className="num text-text-primary">{longDate(g.deadline)}</span></span>{' · '}
                  {g.months_left ? <><span title={t(`${g.months_left} ${months(g.months_left)} do roka, ta mesec šteje`, `${g.months_left} ${months(g.months_left)} to the deadline, counting this one`)}>
                    <span className="num" style={{ color }}>{eur(g.per_month_needed!, 0)}</span>{t('/mesec do cilja', '/month to go')}</span></>
                    : <span style={{ color }}>{t(`manjka ${eur(g.left, 0)}`, `${eur(g.left, 0)} short`)}</span>}
                </>
                : g.eta ? <span title={t(`Povprečni polog zadnje 3 mesece: ${eur(g.avg_monthly!, 0)}/mesec`, `Average deposit over the last 3 months: ${eur(g.avg_monthly!, 0)}/month`)}>
                  {t('ob tem tempu', 'at this pace')} <span className="num text-text-primary">{etaMonth(g.eta)}</span></span>
                : <span>{t('brez roka · dodaj polog za oceno', 'no deadline · add a deposit for an estimate')}</span>}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {g.done
                ? <button className="btn go" disabled={busy !== null} onClick={() => setAsk(`arch:${g.id}`)}><Archive size={14} />{t('Arhiviraj', 'Archive')}</button>
                : <button className="btn go" aria-expanded={f?.kind === 'deposit'} onClick={() => setForm(f?.kind === 'deposit' ? null : { kind: 'deposit', goal: g })}><Plus size={14} />{t('Polog', 'Deposit')}</button>}
              {deps.length > 0 && <button className="btn" aria-expanded={!!open[g.id]} onClick={() => setOpen(o => ({ ...o, [g.id]: !o[g.id] }))}>
                <ChevronRight size={14} className={open[g.id] ? 'rotate-90' : ''} />{t('Pologi', 'Deposits')} <span className="num !font-[inherit]">{g.deposits.length}</span></button>}
            </div>
            {ask === `arch:${g.id}` && <Confirm text={t('Arhiviram dosežen cilj?', 'Archive this reached goal?')} sub={t('Skrije se s seznama, pologi ostanejo. Obnoviš ga v arhivu na dnu strani.', 'It leaves the list, deposits stay. Restore it from the archive at the bottom of the page.')}
              yes={t('Da, arhiviraj', 'Yes, archive')} busy={busy === g.id} onYes={() => { setAsk(null); archive(g) }} onNo={() => setAsk(null)} />}

            {f?.kind === 'deposit' && panel(t(`Polog · ${g.name}`, `Deposit · ${g.name}`), <DepositForm goal={g} busy={busy === 'form'} save={(a, n) => deposit(g, a, n)} cancel={close} />,
              <div className="mt-4 pt-4 border-t-2 border-[#221E5C]"><DepositForm goal={g} busy={busy === 'form'} save={(a, n) => deposit(g, a, n)} cancel={close} /></div>)}
            {f?.kind === 'edit' && panel(t('Uredi cilj', 'Edit goal'), <GoalForm goal={g} busy={busy !== null} save={b => edit(g, b)} archive={() => archive(g)} cancel={close} />,
              <div className="mt-4 pt-4 border-t-2 border-[#221E5C]"><GoalForm goal={g} busy={busy !== null} save={b => edit(g, b)} archive={() => archive(g)} cancel={close} /></div>)}

            {open[g.id] && deps.length > 0 && <ul className="mt-4 -mx-2 border-t-2 border-[#221E5C] pt-2">{deps.map(({ d, removed }) => <li key={d.id} className="px-2">
              <div className="flex items-center gap-3 min-h-11">
                <span className="num text-[13px] text-text-secondary w-[58px] shrink-0">{shortDate(d.date)}</span>
                <span className={`min-w-0 flex-1 truncate text-[15px] ${removed ? 'line-through text-text-secondary' : ''}`}>{d.note || (d.tx ? 'Trading 212' : d.amount > 0 ? t('polog', 'deposit') : t('dvig', 'withdrawal'))}</span>
                <span className={`num text-[15px] ${removed ? 'line-through text-text-secondary' : d.amount > 0 ? 'text-[#3DFF7A]' : 'text-[#FF3DA8]'}`} aria-label={removed ? t(`odstranjeno ${eur(d.amount)}`, `removed ${eur(d.amount)}`) : undefined}>{d.amount > 0 ? '+' : ''}{eur(d.amount, d.amount % 1 ? 2 : 0)}</span>
                {removed
                  ? <button className="btn !px-3 shrink-0" aria-label={t(`Razveljavi odstranitev ${eur(d.amount)}`, `Undo removing ${eur(d.amount)}`)} disabled={busy !== null} onClick={() => undoDep(g, d)}><Undo2 size={14} /><span className="hidden sm:inline">{busy === d.id ? '…' : t('Razveljavi', 'Undo')}</span></button>
                  : <button aria-label={t(`Odstrani polog ${eur(d.amount)}`, `Remove the ${eur(d.amount)} deposit`)} aria-expanded={ask === d.id} onClick={() => setAsk(ask === d.id ? null : d.id)}
                    className={`grid place-items-center w-10 h-10 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 -mr-1 ${ask === d.id ? 'bg-[#221E5C] text-text-primary' : 'text-text-secondary hover:bg-[#221E5C] hover:text-text-primary'}`}><Trash2 size={16} /></button>}
              </div>
              {ask === d.id && !removed && <Confirm text={t(`Odstranim polog ${eur(d.amount)}?`, `Remove the ${eur(d.amount)} deposit?`)}
                sub={t('Napredek cilja se zmanjša, transakcije ostanejo. Takoj lahko razveljaviš.', 'The goal\'s progress goes down, transactions stay. You can undo right away.')}
                yes={t('Da, odstrani', 'Yes, remove')} busy={busy === d.id} onYes={() => dropDep(g, d)} onNo={() => setAsk(null)} />}
            </li>)}</ul>}
          </article></WidgetErrorBoundary></li>
        })}</ul>}

      {archived.length > 0 && <WidgetErrorBoundary><section className="card">
        <button className="w-full flex items-center gap-3 text-left min-h-11 -my-2" aria-expanded={showArchive} onClick={() => setShowArchive(s => !s)}>
          <Archive size={18} className="text-text-secondary" /><h2 className="mr-auto">{t('Arhiv', 'Archive')} {data.archived.length > 0 && <span className="num">{data.archived.length}</span>}</h2>
          <ChevronRight size={18} className={`text-text-secondary ${showArchive ? 'rotate-90' : ''}`} />
        </button>
        {showArchive && <ul className="mt-3">{archived.map(({ g, gone }) => <li key={g.id} className="py-3 border-t-2 border-[#221E5C]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="min-w-0 flex-1">
              <p className={`text-[15px] font-medium truncate ${gone ? 'line-through text-text-secondary' : ''}`}>{g.name}</p>
              <p className="text-[13px] text-text-secondary">{gone ? t('izbrisano za vedno', 'deleted for good') : <><span className="num">{eur(g.saved, 0)} / {eur(g.target, 0)}</span>{g.done ? ` · ${t('dosežen', 'reached')}` : ''}</>}</p>
            </div>
            {gone
              ? <button className="btn" disabled={busy !== null} onClick={() => undoGoal(g)}><Undo2 size={14} />{busy === g.id ? '…' : t('Razveljavi', 'Undo')}</button>
              : <>
                <button className="btn" disabled={busy !== null} onClick={() => unarchive(g)}><Undo2 size={14} />{busy === g.id ? '…' : t('Obnovi', 'Restore')}</button>
                <button aria-label={t(`Izbriši ${g.name}`, `Delete ${g.name}`)} aria-expanded={ask === g.id} onClick={() => setAsk(ask === g.id ? null : g.id)}
                  className={`grid place-items-center w-10 h-10 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 ${ask === g.id ? 'bg-[#221E5C] text-text-primary' : 'text-text-secondary hover:bg-[#221E5C] hover:text-text-primary'}`}><Trash2 size={18} /></button>
              </>}
          </div>
          {ask === g.id && !gone && <Confirm text={t(`Izbrišem ${g.name}?`, `Delete ${g.name}?`)}
            sub={t(`Cilj in ${g.deposits.length} ${plural(g.deposits.length, ['polog', 'pologa', 'pologi', 'pologov'], ['deposit', 'deposits'])} izginejo, transakcije ostanejo. Takoj lahko razveljaviš.`, `The goal and its ${g.deposits.length} ${plural(g.deposits.length, ['', '', '', ''], ['deposit', 'deposits'])} go away, transactions stay. You can undo right away.`)}
            yes={t('Da, izbriši', 'Yes, delete')} busy={busy === g.id} onYes={() => dropGoal(g)} onNo={() => setAsk(null)} />}
        </li>)}</ul>}
      </section></WidgetErrorBoundary>}
    </div>}
  </main>
}

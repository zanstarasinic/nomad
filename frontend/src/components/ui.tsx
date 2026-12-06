import PxSelect from './PxSelect'
import { useState, type ReactNode } from 'react'
import { putSettings } from '../lib/api'
import { lang, setLang, t, type Lang } from '../lib/i18n'

export const Title = ({ name, children }: { name: string; children?: ReactNode }) =>
  <header className="flex flex-wrap items-center gap-3 pb-2 min-h-[56px] md:pb-6 md:min-h-[88px]"><h1 className="text-[20px] sm:text-[24px] mr-auto text-[#FFD23F] [text-shadow:4px_4px_0_#050414]">{name}<span className="blink text-[#2CE8F5]">_</span></h1>{children}</header>

export const State = ({ error, retry }: { error: string; retry: () => void }) => error
  ? <div className="card text-center space-y-4"><p role="alert" className="text-[#FFD23F]">{error}</p><button className="btn" onClick={retry}>{t('Poskusi znova', 'Try again')}</button></div>
  : <p className="label py-10 text-center">{t('Nalagam …', 'Loading …')}</p>

export const Kpi = ({ name, value, tone = '' }: { name: string; value: string; tone?: string }) =>
  <section className="card"><h2 className="label">{name}</h2><p className={`num text-4xl font-semibold mt-3 ${tone}`}>{value}</p></section>

export const Days = ({ value, set, options }: { value: number; set: (n: number) => void; options: number[] }) =>
  <PxSelect aria-label={t('Obdobje', 'Period')} value={String(value)} onChange={v => set(+v)} options={options.map(d => ({ value: String(d), label: t(`${d} dni`, `${d} days`) }))} />

/** Square category tile: tinted block with the category's pixel icon (phone lists, detail sheet). */
export const Tile = ({ look, size = 40 }: { look: { icon: (p: { size?: number }) => JSX.Element; color: string }; size?: number }) =>
  <span aria-hidden="true" className="grid place-items-center shrink-0" style={{ width: size, height: size, color: look.color, background: `${look.color}22`, boxShadow: `inset 0 0 0 2px ${look.color}66` }}>
    <look.icon size={Math.round(size * 0.5)} /></span>

/** Filter chip: square, 40px tall, cyan when on. */
export const Chip = ({ active, onClick, children, ...rest }: { active: boolean; onClick: () => void; children: ReactNode; 'aria-label'?: string; 'aria-haspopup'?: 'dialog' }) =>
  <button type="button" aria-pressed={rest['aria-haspopup'] ? undefined : active} onClick={onClick} {...rest}
    className={`shrink-0 h-10 px-4 inline-flex items-center gap-2 text-[15px] whitespace-nowrap ${active ? 'bg-[#2CE8F5] text-[#0B0A1F] font-semibold' : 'bg-surface text-text-primary shadow-[inset_0_0_0_2px_#4B45A8] active:bg-[#221E5C]'}`}>{children}</button>

const TILE_COLORS = ['#2CE8F5', '#FF3DA8', '#FFD23F', '#3DFF7A', '#FF8A1F', '#B98CFF']
/** Merchant monogram tile: first letter in the arcade face, colour fixed per name. */
export const Monogram = ({ name, size = 40 }: { name: string; size?: number }) => {
  const color = TILE_COLORS[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % TILE_COLORS.length]
  return <span aria-hidden="true" className="grid place-items-center shrink-0 px text-[14px]" style={{ width: size, height: size, color, background: `${color}22`, boxShadow: `inset 0 0 0 2px ${color}66` }}>
    {name.trim()[0]?.toUpperCase() ?? '?'}</span>
}

/**
 * SL / EN switch. Changes the page at once and saves the choice on the server, so the other devices and the
 * morning summary follow. If saving fails, the page still switches (the choice is kept locally).
 */
export function LangSwitch({ className = '' }: { className?: string }) {
  const [, redraw] = useState(0)
  const pick = (l: Lang) => { setLang(l); redraw(n => n + 1); putSettings({ language: l } as never).catch(() => {}) }
  const now = lang()
  return <div role="radiogroup" aria-label={t('Jezik', 'Language')} className={`flex items-center gap-3 ${className}`}>
    <span className="text-[12px] text-text-secondary mr-auto">{t('Jezik', 'Language')}</span>
    <span className="flex shadow-[inset_0_0_0_2px_#4B45A8]">
      {(['sl', 'en'] as const).map(l => <button key={l} type="button" role="radio" aria-checked={now === l} onClick={() => pick(l)}
        className={`px text-[9px] w-11 h-8 [@media(pointer:coarse)]:h-10 ${now === l ? 'bg-[#2CE8F5] text-[#0B0A1F]' : 'text-text-secondary hover:text-text-primary'}`}>{l.toUpperCase()}</button>)}
    </span>
  </div>
}

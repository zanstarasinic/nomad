import PxSelect from './PxSelect'
import type { ReactNode } from 'react'

export const Title = ({ name, children }: { name: string; children?: ReactNode }) =>
  <header className="flex flex-wrap items-center gap-3 pb-2 min-h-[56px] md:pb-6 md:min-h-[88px]"><h1 className="text-[20px] sm:text-[24px] mr-auto text-[#FFD23F] [text-shadow:4px_4px_0_#050414]">{name}<span className="blink text-[#2CE8F5]">_</span></h1>{children}</header>

export const State = ({ error, retry }: { error: string; retry: () => void }) => error
  ? <div className="card text-center space-y-4"><p role="alert" className="text-[#FFD23F]">{error}</p><button className="btn" onClick={retry}>Poskusi znova</button></div>
  : <p className="label py-10 text-center">Nalagam …</p>

export const Kpi = ({ name, value, tone = '' }: { name: string; value: string; tone?: string }) =>
  <section className="card"><h2 className="label">{name}</h2><p className={`num text-4xl font-semibold mt-3 ${tone}`}>{value}</p></section>

export const Days = ({ value, set, options }: { value: number; set: (n: number) => void; options: number[] }) =>
  <PxSelect aria-label="Obdobje" value={String(value)} onChange={v => set(+v)} options={options.map(d => ({ value: String(d), label: `${d} dni` }))} />

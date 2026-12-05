import type { ReactNode } from 'react'

export const Title = ({ name, children }: { name: string; children?: ReactNode }) =>
  <header className="flex flex-wrap items-center gap-3 pb-6 min-h-[88px]"><h1 className="text-[34px] leading-tight font-semibold tracking-[-0.03em] mr-auto text-white">{name}</h1>{children}</header>

export const State = ({ error, retry }: { error: string; retry: () => void }) => error
  ? <div className="card text-center space-y-4"><p role="alert" className="text-[#B25000]">{error}</p><button className="btn" onClick={retry}>Poskusi znova</button></div>
  : <p className="label py-10 text-center">Nalagam …</p>

export const Kpi = ({ name, value, tone = '' }: { name: string; value: string; tone?: string }) =>
  <section className="card"><h2 className="label">{name}</h2><p className={`num text-4xl font-semibold mt-3 ${tone}`}>{value}</p></section>

export const Days = ({ value, set, options }: { value: number; set: (n: number) => void; options: number[] }) =>
  <select aria-label="Obdobje" className="field num" value={value} onChange={e => set(+e.target.value)}>
    {options.map(d => <option key={d} value={d}>{d} dni</option>)}
  </select>

import { catLabel } from '../lib/i18n'
import { eur } from '../lib/api'

const BLUE = '#2CE8F5'

/** What the money became, up to the chosen day. Every category keeps its place and colour. */
export default function Cargo({ items, scale, on, hover, pick }: { items: { name: string; value: number }[]; scale: number; on?: string | null; hover?: (n: string | null) => void; pick?: (n: string) => void }) {
  return <ul className={pick ? '-mx-3' : 'space-y-3.5'} onMouseLeave={() => hover?.(null)}>
    {items.map(i => {
      const row = 'w-full text-left grid grid-cols-[1fr_auto] sm:grid-cols-[160px_1fr_72px] items-center gap-x-4 gap-y-2 text-sm'
      const inside = <>
        <span className="truncate" title={catLabel(i.name)}>{catLabel(i.name)}</span>
        <span className="order-last col-span-2 sm:order-none sm:col-span-1 block h-2.5"><span className="block h-full rounded-r-full" style={{ width: `${i.value / scale * 100}%`, minWidth: i.value > .5 ? 4 : 0, background: BLUE, opacity: on && on !== i.name ? .35 : 1 }} /></span>
        <span className="num text-right font-medium">{eur(i.value, 0)}</span>
      </>
      return <li key={i.name}>{pick
        ? <button aria-pressed={on === i.name} className={`${row} px-3 py-2 rounded-xl ${on === i.name ? 'bg-surface-hover' : ''}`} onMouseEnter={() => hover?.(i.name)} onFocus={() => hover?.(i.name)} onBlur={() => hover?.(null)} onClick={() => pick(i.name)}>{inside}</button>
        : <div className={row}>{inside}</div>}</li>
    })}
  </ul>
}

import { useSyncExternalStore } from 'react'

/**
 * Slovenian / English. Every piece of text carries both versions where it is used: t('Pregled', 'Overview').
 * The choice is saved on the server (settings.language, so the phone summary follows it) and cached locally so
 * the first paint is already in the right language. Changing it remounts the app, so everything re-renders and
 * refetches text the server writes (explanations, forecasts) in the new language.
 *
 * Module-level constants must not call t(): they are evaluated once. Translate where the text is rendered.
 */
export type Lang = 'sl' | 'en'

const KEY = 'nomad-lang'
let current: Lang = localStorage.getItem(KEY) === 'en' ? 'en' : 'sl'
document.documentElement.lang = current
const listeners = new Set<() => void>()

export const lang = () => current
export const t = (sl: string, en: string) => current === 'en' ? en : sl
/** Locale for dates and numbers: Slovenian, or British English (day before month, like Slovenian). */
export const locale = () => current === 'en' ? 'en-GB' : 'sl-SI'

export function setLang(next: Lang) {
  if (next === current) return
  current = next
  localStorage.setItem(KEY, next)
  document.documentElement.lang = next
  listeners.forEach(f => f())
}

/** Re-render on language change. */
export const useLang = () => useSyncExternalStore(f => { listeners.add(f); return () => listeners.delete(f) }, lang)

/** Category labels. Stored values (rules, transactions) stay Slovenian; only what is shown changes. */
const CATEGORY_EN: Record<string, string> = {
  'Trgovina / Vsakdan': 'Groceries / Everyday', 'Hrana zunaj': 'Eating out', Dostava: 'Delivery',
  'Šport / Dodatki': 'Sport / Supplements', 'Najem športa': 'Sports venues', Prevoz: 'Transport',
  Naročnine: 'Subscriptions', Oblačila: 'Clothing', Elektronika: 'Electronics', 'Osebni nakupi / Oprema': 'Personal / Gear',
  'Druženje / Zabava': 'Going out / Fun', Stave: 'Betting', Gotovina: 'Cash', 'Bančni stroški': 'Bank fees',
  'P2P / Flik': 'P2P / Flik', Prihodki: 'Income', Ostalo: 'Other',
}
export const catLabel = (c: string) => current === 'en' ? CATEGORY_EN[c] ?? c : c

/** Slovenian plural forms (1, 2, 3–4, 5+) or English singular/plural. */
export function plural(n: number, sl: [string, string, string, string], en: [string, string]) {
  if (current === 'en') return n === 1 ? en[0] : en[1]
  const m = Math.abs(n) % 100
  return m === 1 ? sl[0] : m === 2 ? sl[1] : m === 3 || m === 4 ? sl[2] : sl[3]
}
/** Dropdown options for categories: value stays the stored name, label is translated. */
export const catOptions = (list: readonly string[]) => list.map(c => ({ value: c, label: catLabel(c) }))

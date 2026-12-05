export interface Split { amount: number; category: string; note?: string | null }
export interface TxLink { id: number; linked_amount: number; other_id: number; tx_code: string; merchant_clean: string; timestamp: string }
export interface Tx {
  id: number; tx_code: string; timestamp: string; source: string; amount: number; effective_amount: number
  raw_description: string; merchant_clean: string; category: string; is_internal_transfer: number
  is_fixed_override: number | null; is_reviewed: number; needs_review?: number; splits: Split[]; links: TxLink[]
}
export interface Patterns {
  by_weekday: { weekday: string; average_spend: number }[]; by_hour: { hour: number; total_spend: number; count: number }[]
  by_category: { category: string; total: number; pct: number }[]; exact_time_sample_count: number
  by_weekday_hour: { weekday: string; hour: number; total_spend: number; count: number }[]
  category_comparison: { category: string; current: number; monthly_average: number }[]
}
export interface Subscription {
  merchant_clean: string; cycle: string; latest_amount: number; previous_amount: number; annualized_cost: number; monthly_equivalent: number
  next_expected_date: string; price_hike: boolean; hike_delta_eur: number; hike_delta_pct: number
}
export interface Subs { subscriptions: Subscription[]; annualized_total: number; monthly_total: number; price_hikes: Subscription[]; hidden: Subscription[] }
export interface Simulation { baseline_weekly: Record<string, number>; weekly_saved: number; monthly_saved: number; six_month_saved: number; twelve_month_saved: number }
export interface Rule { id: number; pattern: string; is_regex: number; merchant_clean: string; category: string; is_fixed_default: number; priority: number }
export interface Settings { monthly_variable_target: number; monthly_savings_target: number; new_merchant_anomaly_threshold: number }
export interface ImportResult { imported: number; duplicates: number; ignored: number; errors: string[] }
export const CATEGORIES = ['Trgovina / Vsakdan', 'Hrana zunaj', 'Dostava', 'Šport / Dodatki', 'Najem športa', 'Prevoz', 'Naročnine', 'Oblačila', 'Elektronika', 'Osebni nakupi / Oprema', 'Druženje / Zabava', 'Stave', 'Gotovina', 'Bančni stroški', 'P2P / Flik', 'Prihodki', 'Ostalo']
export interface Anomaly { id: string; timestamp: string; tx_code: string; merchant_clean: string; category: string; amount: number; anomaly_type: string; reason: string; severity: string; merchant_median: number | null; merchant_q1: number | null; merchant_q3: number | null; iqr_upper_bound: number | null }
export interface Account { id: string; name: string; consent_valid_until: string | null; current_balance: number; balance_updated_at: string | null }
export interface Overview {
  month: string; unreviewed_count: number; anomalies: Anomaly[]; recent: Tx[]; accounts: Account[]
  safe_to_spend: { daily_safe_to_spend: number; free_pool: number; total_liquid: number; unpaid_fixed_bills: number; monthly_savings_target: number; remaining_days: number; unpaid_bills_list: { merchant_clean: string; amount: number; next_expected_date: string }[] }
  fixed_vs_variable: { fixed_total: number; variable_total: number; fixed_pct: number; variable_pct: number }
  burn_rate: {
    series: { day: number; actual_cumulative: number | null; ideal_cumulative: number }[]
    actual_total: number; pace_delta_eur: number; pace_delta_pct: number; status: string; monthly_variable_target: number
    by_weekday: { weekday: string; average_spend: number }[]
  }
}
export type SyncResult = Record<string, { status?: string; error?: string }>

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response
  try { r = await fetch('/api' + path, init) } catch { throw new Error('NOMAD ni dosegljiv. Ali strežnik teče?') }
  if (!r.ok) {
    const body = await r.json().catch(() => null)
    throw new Error(typeof body?.detail === 'string' ? body.detail : `Zahteva ni uspela (${r.status})`)
  }
  return r.json()
}
const send = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
export const getTransactions = (q: Record<string, string>) => call<Tx[]>('/transactions?' + new URLSearchParams(q))
export const patchTx = (id: number, body: object) => call<Tx>(`/transactions/${id}`, send('PATCH', body))
export const saveSplits = (id: number, splits: Split[]) => call<Tx>(`/transactions/${id}/splits`, send('POST', splits))
export const linkFlik = (id: number, other: number, amount: number) =>
  call<Tx>(`/transactions/${id}/link-flik`, send('POST', { reimbursement_transaction_id: other, linked_amount: amount }))
export const unlink = (id: number) => call(`/links/${id}`, { method: 'DELETE' })
export interface Flow { month: string; income: number; spent: number; nodes: { id: string; label: string; color: string }[]; links: { source: string; target: string; value: number }[] }
export interface Group { merchant_clean: string; tx_count: number; total_amount: number; latest_date: string; sample_descriptions: string[] }
export interface Band { merchant_clean: string; median: number; q1: number; q3: number; upper: number; count: number; recent: { timestamp: string; amount: number; outlier: boolean }[] }
export const getBands = (days: number) => call<Band[]>(`/anomalies/bands?days=${days}`)
export const getFlow = (month: string) => call<Flow>(`/patterns/sankey?month=${month}`)
export const getGroups = () => call<Group[]>('/rules/unreviewed-groups')
export const bulkAssign = (body: { merchant_clean: string; category: string; is_fixed_default: boolean; save_rule: boolean }) => call<{ updated: number }>('/rules/bulk-assign', send('POST', body))
export const getPatterns = (days: number) => call<Patterns>(`/patterns?days=${days}`)
export const getSubs = () => call<Subs>('/subscriptions')
export const getAnomalies = (days: number) => call<Anomaly[]>(`/anomalies?days=${days}`)
export const simulate = (r: Record<string, number>) => call<Simulation>('/simulator', send('POST', { category_weekly_reductions: r }))
export const getRules = () => call<Rule[]>('/rules')
export const addRule = (r: object) => call<Rule>('/rules', send('POST', r))
export const deleteRule = (id: number) => call(`/rules/${id}`, { method: 'DELETE' })
export const getSettings = () => call<Settings>('/settings')
export const putSettings = (s: Settings) => call<Settings>('/settings', send('PUT', s))
export function importCsv(file: File, source: string) {
  const body = new FormData(); body.append('file', file); body.append('source', source)
  return call<ImportResult>('/import-csv', { method: 'POST', body })
}
export const getOverview = (month: string) => call<Overview>(`/overview?month=${month}`)
export const hideSub = (merchant: string) => call<{ hidden: string[] }>('/subscriptions/hide', send('POST', { merchant_clean: merchant }))
export const restoreSub = (merchant: string) => call<{ hidden: string[] }>('/subscriptions/restore', send('POST', { merchant_clean: merchant }))
export const syncNow = () => call<SyncResult>('/sync', { method: 'POST' })

/** Money as €1.234,56 (Slovenian digits, minus sign for outflows). */
export function eur(v: number, decimals = 2) {
  const n = Math.abs(v).toLocaleString('sl-SI', { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: true })
  return `${v < 0 ? '−' : ''}€${n}`
}
/** "čez 4 dni", "jutri", "danes" */
export function inDays(iso: string, from = new Date()) {
  const a = new Date(`${iso.slice(0, 10)}T12:00`), b = new Date(from); b.setHours(12, 0, 0, 0)
  const d = Math.round((a.getTime() - b.getTime()) / 864e5)
  if (d === 0) return 'danes'
  if (d === 1) return 'jutri'
  if (d < 0) return `pred ${-d} ${-d === 1 ? 'dnevom' : 'dnevi'}`
  return `čez ${d} dni`
}
export const shortDate = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00`).toLocaleDateString('sl-SI', { day: 'numeric', month: 'short' })

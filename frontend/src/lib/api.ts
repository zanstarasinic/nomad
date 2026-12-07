import { lang, locale, t, type Lang } from './i18n'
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
export interface Settings { monthly_variable_target: number; monthly_savings_target: number; new_merchant_anomaly_threshold: number; category_drift_min_eur: number; language?: Lang }
export interface Forecast {
  month: string; today_day: number; days_in_month: number; monthly_variable_target: number; actual_mtd: number; history_days: number
  prob_within_target: number | null; projected_median_end: number | null; projected_p90_end: number | null
  forecast_series: { day: number; p10: number; p25: number; p50: number; p75: number; p90: number }[]
  explain?: {
    history_from: string; history_to: string; sims: number; within: number; example_end: number
    weekdays: { weekday: number; days: number; zero_days: number; average: number; max: number }[]
    example: { date: string; from: string; amount: number }[]
    histogram: { from: number; to: number; count: number }[]
  }
}
export interface Drift {
  category: string; baseline_monthly_avg: number; recent_monthly_avg: number; monthly_delta_eur: number; pct_increase: number | null
  p_value: number; reason: string; recent_weeks: number[]; baseline_weeks: number[]; recent_from: string; baseline_from: string
}
export interface SeqRule { antecedent: string; consequent: string; support: number; antecedent_count: number; confidence: number; lift: number; summary: string }
export interface Archetype { label: string; color: string; days: number; avg_spend: number; avg_tx_count: number; weekend_share: number; historical_monthly_avg_days: number; expected_so_far: number; current_month_days: number }
export interface Mining {
  common_start_date: string | null; category_drift_min_eur: number; category_drift: Drift[]; sequential_patterns: SeqRule[]
  day_clusters: { archetypes: Archetype[]; days_total: number; current_month_days: number; common_start_date: string | null }
}
export interface ImportResult { imported: number; duplicates: number; ignored: number; errors: string[] }
export const CATEGORIES = ['Trgovina / Vsakdan', 'Hrana zunaj', 'Dostava', 'Šport / Dodatki', 'Najem športa', 'Prevoz', 'Naročnine', 'Oblačila', 'Elektronika', 'Osebni nakupi / Oprema', 'Druženje / Zabava', 'Stave', 'Gotovina', 'Bančni stroški', 'P2P / Flik', 'Prihodki', 'Ostalo']
export type InsightAction =
  | { type: 'link_flik'; label: string; transaction_id: number; other_id: number; amount: number }
  | { type: 'split' | 'open'; label: string; transaction_id: number }
  | { type: 'week'; label: string; category: string; month: string }
export type InsightChart =
  | { type: 'strip'; points: { date: string; amount: number }[]; q1: number; q3: number; median: number; upper: number; value: number }
  | { type: 'weeks'; weeks: { start: string; count: number; total: number }[]; current: string }
  | { type: 'compare'; usual: number; usual_label: string; value: number }
export interface Insight {
  headline: string; why: string[]; chart: InsightChart | null; impact: string[]
  reasons: { kind: string; text: string; action?: InsightAction }[]
  items: { id: number; date: string; merchant: string; amount: number }[]; extra: number
}
export interface Anomaly { id: string; timestamp: string; tx_code: string; merchant_clean: string; category: string; amount: number; anomaly_type: string; reason: string; severity: string; merchant_median: number | null; merchant_q1: number | null; merchant_q3: number | null; iqr_upper_bound: number | null; transaction_id?: number | null; transaction_ids?: number[]; acknowledged?: boolean; explain?: Insight }
export interface Account { id: string; name: string; consent_valid_until: string | null; current_balance: number; balance_updated_at: string | null }
export interface Overview {
  month: string; unreviewed_count: number; anomalies: Anomaly[]; recent: Tx[]; accounts: Account[]
  safe_to_spend: { daily_safe_to_spend: number; free_pool: number; total_liquid: number; unpaid_fixed_bills: number; monthly_savings_target: number; remaining_days: number; unpaid_bills_list: { merchant_clean: string; amount: number; next_expected_date: string }[] }
  monte_carlo: Forecast
  fixed_vs_variable: { fixed_total: number; variable_total: number; fixed_pct: number; variable_pct: number }
  burn_rate: {
    series: { day: number; actual_cumulative: number | null; ideal_cumulative: number }[]
    actual_total: number; pace_delta_eur: number; pace_delta_pct: number; status: string; monthly_variable_target: number
    by_weekday: { weekday: string; average_spend: number }[]
  }
}
export type SyncResult = Record<string, { status?: string; error?: string; reason?: string }>

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response
  // the server writes explanations and summaries in the language the page shows
  const headers = new Headers(init?.headers); headers.set('X-Nomad-Lang', lang())
  try { r = await fetch('/api' + path, { ...init, headers }) } catch { throw new Error(t('NOMAD ni dosegljiv. Ali strežnik teče?', 'NOMAD is not reachable. Is the server running?')) }
  if (!r.ok) {
    const body = await r.json().catch(() => null)
    throw new Error(typeof body?.detail === 'string' ? body.detail : t(`Zahteva ni uspela (${r.status})`, `Request failed (${r.status})`))
  }
  return r.json()
}
const send = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
export const getExportMonths = () => call<string[]>('/export/months')
/** Download links (a plain <a href> sends no headers, so the language travels as ?lang=). */
export const exportUrl = (kind: 'csv' | 'report', month: string) =>
  kind === 'csv' ? `/api/export.csv?${new URLSearchParams({ month, lang: lang() })}` : `/api/export/report?${new URLSearchParams({ month, lang: lang(), print: '1' })}`
export const getTransactions = (q: Record<string, string>) => call<Tx[]>('/transactions?' + new URLSearchParams(q))
export const patchTx = (id: number, body: object) => call<Tx>(`/transactions/${id}`, send('PATCH', body))
export interface RulePreview { merchant: string; pattern: string; category: string; rule_category: string; affected: number; offer: boolean; existing_rule: Rule | null }
export interface RuleUndo { rule_id: number; previous: Omit<Rule, 'id'> | null }
export const rulePreview = (id: number, category: string) => call<RulePreview>(`/transactions/${id}/rule-preview?` + new URLSearchParams({ category }))
export const saveMerchantRule = (id: number, category: string) => call<{ rule: Rule; affected: number; undo: RuleUndo }>(`/transactions/${id}/rule`, send('POST', { category }))
export const undoRule = (undo: RuleUndo) => call('/rules/undo', send('POST', undo))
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
export interface Health { status: string; mode: 'production' | 'dev'; last_sync_at: string | null; next_scheduled_sync: string | null; auto_sync: boolean; backup_count: number; last_backup_at: string | null; notifications: boolean
  banks?: Record<string, { at: string; status: 'ok' | 'error'; error?: string; reason?: string }> }
export const getHealth = () => call<Health>('/health')
export const makeBackup = () => call<{ name: string; pruned: string[] }>('/backup', { method: 'POST' })
export const getMining = () => call<Mining>('/datamining/insights')
export const getPatterns = (days: number) => call<Patterns>(`/patterns?days=${days}`)
export const getSubs = () => call<Subs>('/subscriptions')
export const ackAnomaly = (id: string, ok: boolean) => call<{ acknowledged: string[] }>('/anomalies/ack', send('POST', { id, ok }))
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
export interface Budget { category: string; limit: number; spent: number; expected_by_today: number; left: number; status: 'ok' | 'ahead' | 'over' }
export interface Budgets { month: string; budgets: Budget[]; suggestions: { category: string; limit: number }[]; categories: string[] }
export const getBudgets = (month: string) => call<Budgets>(`/budgets?month=${month}`)
export const putBudget = (category: string, limit: number | null) => call<{ category_budgets: Record<string, number> }>('/budgets', send('PUT', { category, limit }))

/** Money as €1.234,56 (Slovenian) or €1,234.56 (English), minus sign for outflows. */
export function eur(v: number, decimals = 2) {
  const n = Math.abs(v).toLocaleString(locale(), { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: true })
  return `${v < 0 ? '−' : ''}€${n}`
}
/** "čez 4 dni" / "in 4 days", "jutri" / "tomorrow", "danes" / "today" */
export function inDays(iso: string, from = new Date()) {
  const a = new Date(`${iso.slice(0, 10)}T12:00`), b = new Date(from); b.setHours(12, 0, 0, 0)
  const d = Math.round((a.getTime() - b.getTime()) / 864e5)
  if (d === 0) return t('danes', 'today')
  if (d === 1) return t('jutri', 'tomorrow')
  if (d < 0) return t(`pred ${-d} ${-d === 1 ? 'dnevom' : 'dnevi'}`, `${-d} ${-d === 1 ? 'day' : 'days'} ago`)
  return t(`čez ${d} dni`, `in ${d} days`)
}
export const shortDate = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })
export interface Deposit { id: string; date: string; amount: number; note?: string; tx?: number }
export interface Goal {
  id: string; name: string; target: number; deadline: string | null; created: string; deposits: Deposit[]; archived: boolean
  saved: number; left: number; pct: number; done: boolean; months_left: number | null; per_month_needed: number | null
  expected: number | null; on_track: boolean | null; eta: string | null; avg_monthly: number | null; status: 'done' | 'ok' | 'behind' | 'overdue' | 'open'
}
export interface Goals {
  goals: Goal[]; archived: Goal[]; savings_this_month: number; savings_target: number; needed_per_month: number
  suggestion: { transaction_id: number; date: string; amount: number } | null
}
export const getGoals = () => call<Goals>('/goals')
export const addGoal = (g: { name: string; target: number; deadline?: string | null } | Goal) => call<Goal>('/goals', send('POST', g))
export const patchGoal = (id: string, body: Partial<Pick<Goal, 'name' | 'target' | 'deadline' | 'archived'>>) => call<Goal>(`/goals/${id}`, send('PATCH', body))
export const deleteGoal = (id: string) => call<Goal>(`/goals/${id}`, { method: 'DELETE' })
export const addDeposit = (id: string, d: { amount: number; date?: string; note?: string; tx?: number; id?: string }) => call<Deposit>(`/goals/${id}/deposits`, send('POST', d))
export const deleteDeposit = (id: string, dep: string) => call<Deposit>(`/goals/${id}/deposits/${dep}`, { method: 'DELETE' })

export interface ReviewStat {
  key: string; label: string; value: number; unit: 'eur' | 'count' | 'days' | 'hour'; caption: string; name?: string
  items?: { category: string; total: number; pct: number }[]; of?: number; count?: number; date?: string; rate?: number | null
  savings_transfers?: number; before?: number; weekday?: number; rises?: { merchant: string; from: number; to: number; date: string }[]
}
export interface Review {
  year: number; years: number[]; from: string | null; to: string | null; days: number; months: number; partial: boolean; coverage: string
  stats: ReviewStat[]; rank: { key: string; title: string; why: string } | null
  summary: { spent: number; income: number; net: number; top_category: string; top_merchant: string | null; purchases: number } | null
}
export const getReview = (year?: number) => call<Review>(`/review${year ? `?year=${year}` : ''}`)

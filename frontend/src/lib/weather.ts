import type { Overview } from './api'
import { t } from './i18n'

export type Kind = 'clear' | 'mixed' | 'storm'
export interface Weather { kind: Kind; label: string; line: string }

/**
 * The month as weather: clear while spending is within plan, changeable when it runs ahead
 * of plan, a storm once the monthly limit is passed. Drives the sky behind the whole app.
 */
export function weatherOf(data: Overview | null | undefined, thisMonth: string): Weather {
  if (!data) return { kind: 'clear', label: t('V REDU', 'ON TRACK'), line: '' }
  const burn = data.burn_rate, target = burn.monthly_variable_target
  const known = burn.series.filter(p => p.actual_cumulative !== null).length
  const used = burn.series[known - 1]?.actual_cumulative ?? 0
  const current = data.month === thisMonth
  const plan = current ? burn.series[known - 1]?.ideal_cumulative ?? 0 : target
  if (used > target) return { kind: 'storm', label: t('PREKORAČENO', 'OVER LIMIT'), line: t('Mesečna meja je presežena.', 'The monthly limit is exceeded.') }
  if (current && used > plan * 1.05) return { kind: 'mixed', label: t('POZOR', 'CAREFUL'), line: t('Porabljaš hitreje od plana.', 'You are spending faster than planned.') }
  return { kind: 'clear', label: t('V REDU', 'ON TRACK'), line: current ? t('Porabljaš v okviru plana.', 'You are spending within plan.') : t('Mesec je ostal pod mejo.', 'The month stayed under the limit.') }
}

/** Budget status in the month HP bar's colours: V REDU green, POZOR yellow, PREKORAČENO magenta. */
export const BUDGET_COLOR = { ok: '#3DFF7A', ahead: '#FFD23F', over: '#FF3DA8' } as const

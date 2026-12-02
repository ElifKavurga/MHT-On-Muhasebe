import {
  DEFAULT_UNUSUAL_EXPENSE_CRITICAL_PCT,
  DEFAULT_UNUSUAL_EXPENSE_MONTHS,
  DEFAULT_UNUSUAL_EXPENSE_WARN_PCT,
  UNUSUAL_EXPENSE_CRITICAL_PCT_KEY,
  UNUSUAL_EXPENSE_MONTHS_KEY,
  UNUSUAL_EXPENSE_WARN_PCT_KEY
} from '@shared/constants/alerts'
import { formatTL } from '@shared/utils/currency'
import { lastMonths } from '@shared/utils/period'
import { parseRetentionSetting } from '../../backup/retention'
import type { NotificationRule, RuleContext, RuleFinding } from '../rule'

/**
 * Sıra dışı gider kuralı (FR-47; eşikler kullanıcı kararı). Bu sürümde gider = onaylı alış faturaları
 * (KDV hariç); fatura dışı gider kayıtları (FR-34) Sprint 7'de eklenince kapsama alınmalı.
 * Bu ayın toplamı, önceki N tam ayın ortalamasının uyarı yüzdesini (150) aşarsa uyarı, kritik yüzdesini
 * (200) aşarsa kritik. Ortalama sıfırsa (önceki aylarda hiç alış yoksa) kural sessiz kalır: gerekçesiz
 * uyarı üretilmez. Ay başına tek bildirim; ay bitince kapanır.
 */
export const UNUSUAL_EXPENSE_RULE_CODE = 'UNUSUAL_EXPENSE'

export interface UnusualExpenseData {
  /** "YYYY-AA" */
  month: string
  current: number
  /** Önceki tam aylar, en eskiden; her biri KDV hariç alış toplamı. */
  previous: { month: string; total: number }[]
  warnPct: number
  criticalPct: number
}

const MONTH_NAMES = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık'
] as const

export function monthName(month: string): string {
  const [year = '', m = ''] = month.split('-')
  return `${MONTH_NAMES[Number(m) - 1] ?? month} ${year}`
}

export function unusualExpenseThresholds(ctx: RuleContext): {
  warnPct: number
  criticalPct: number
  months: number
} {
  const warnPct = parseRetentionSetting(
    ctx.setting(UNUSUAL_EXPENSE_WARN_PCT_KEY),
    DEFAULT_UNUSUAL_EXPENSE_WARN_PCT,
    101,
    9999
  )
  const critical = parseRetentionSetting(
    ctx.setting(UNUSUAL_EXPENSE_CRITICAL_PCT_KEY),
    DEFAULT_UNUSUAL_EXPENSE_CRITICAL_PCT,
    101,
    9999
  )
  return {
    warnPct,
    // Kritik eşik uyarıdan düşük girilmişse uyarı eşiğine eşitlenir.
    criticalPct: Math.max(critical, warnPct),
    months: parseRetentionSetting(
      ctx.setting(UNUSUAL_EXPENSE_MONTHS_KEY),
      DEFAULT_UNUSUAL_EXPENSE_MONTHS,
      1,
      12
    )
  }
}

export function unusualExpenseFindings(d: UnusualExpenseData): RuleFinding[] {
  const n = d.previous.length
  const sum = d.previous.reduce((s, p) => s + p.total, 0)
  if (n === 0 || sum === 0 || d.current === 0) return []
  // Tam sayıyla karşılaştırma: current / (sum / n) > pct / 100  ⇔  current · n · 100 > sum · pct
  const ratioOver = (pct: number): boolean => d.current * n * 100 > sum * pct
  if (!ratioOver(d.warnPct)) return []
  const critical = ratioOver(d.criticalPct)
  const average = Math.round(sum / n)
  const ratio = Math.round((d.current * n * 100) / sum)
  const first = d.previous[0]?.month ?? ''
  const last = d.previous[n - 1]?.month ?? ''
  const span = n === 1 ? monthName(first) : `${monthName(first)} – ${monthName(last)}`
  return [
    {
      severity: critical ? 'CRITICAL' : 'WARNING',
      entityType: null,
      entityId: null,
      key: d.month,
      title: `Sıra dışı gider: ${monthName(d.month)} alışları ortalamanın üzerinde`,
      reason:
        `${monthName(d.month)} alış faturaları KDV hariç ${formatTL(d.current)}; önceki ${String(n)} ayın ` +
        `(${span}) ortalaması ${formatTL(average)}. Oran %${String(ratio)}; uyarı eşiği %${String(d.warnPct)}, ` +
        `kritik eşiği %${String(d.criticalPct)}. Gider olarak alış faturaları sayılır.`
    }
  ]
}

export const unusualExpenseRule: NotificationRule<UnusualExpenseData> = {
  code: UNUSUAL_EXPENSE_RULE_CODE,
  load: (db, ctx) => {
    const { warnPct, criticalPct, months } = unusualExpenseThresholds(ctx)
    const window = lastMonths(ctx.today, months + 1)
    const totals = new Map(
      (
        db
          .prepare(
            `SELECT substr(issue_date, 1, 7) AS month,
                    SUM(CASE WHEN is_return = 1 THEN -subtotal ELSE subtotal END) AS total
               FROM Invoice
              WHERE type = 'PURCHASE' AND status = 'ISSUED' AND issue_date BETWEEN ? AND ?
              GROUP BY month`
          )
          .all(window.startDate, window.endDate) as { month: string; total: number }[]
      ).map((r) => [r.month, r.total])
    )
    const all = window.months
    const month = all[all.length - 1] ?? ''
    return {
      month,
      current: totals.get(month) ?? 0,
      previous: all.slice(0, -1).map((m) => ({ month: m, total: totals.get(m) ?? 0 })),
      warnPct,
      criticalPct
    }
  },
  evaluate: (data) => unusualExpenseFindings(data)
}

import type { CashProjection, ProjectionDay, ProjectionItem } from '@shared/schemas/cashflow'
import { addDays } from '@shared/utils/period'

/** Projeksiyona giren açık fatura (kalan tutar > 0). */
export interface PlannedInvoice extends Omit<ProjectionItem, 'amount'> {
  remaining: number
}

export interface ProjectionInput {
  /** Bugün, "YYYY-AA-GG". */
  today: string
  horizonDays: number
  /** Bugünkü kasa/banka mevcudu. */
  opening: number
  invoices: readonly PlannedInvoice[]
}

/**
 * Nakit projeksiyonu formülü (FR-46), saf fonksiyon. Gün 0 = bugün, son gün = bugün + horizonDays.
 * gün sonu = gün başı + Σ(o gün vadeli satış kalanları) − Σ(o gün vadeli alış kalanları); gün başı = önceki
 * günün sonu, ilk gün başı = opening. Vadesi bugünden önce olan açık faturalar çizgiye girmez,
 * `overdue` içinde toplanır; ufuktan sonra vadeli olanlar ve kalanı olmayanlar yok sayılır.
 */
export function projectCash({
  today,
  horizonDays,
  opening,
  invoices
}: ProjectionInput): CashProjection {
  const endDate = addDays(today, horizonDays)
  const byDate = new Map<string, ProjectionItem[]>()
  const overdue = { receivable: 0, receivableCount: 0, payable: 0, payableCount: 0 }
  for (const inv of invoices) {
    if (inv.remaining <= 0 || inv.dueDate > endDate) continue
    if (inv.dueDate < today) {
      if (inv.type === 'SALES') {
        overdue.receivable += inv.remaining
        overdue.receivableCount++
      } else {
        overdue.payable += inv.remaining
        overdue.payableCount++
      }
      continue
    }
    const { remaining, ...rest } = inv
    const day = byDate.get(inv.dueDate)
    if (day) day.push({ ...rest, amount: remaining })
    else byDate.set(inv.dueDate, [{ ...rest, amount: remaining }])
  }

  const days: ProjectionDay[] = []
  let balance = opening
  let firstNegativeDate: string | null = null
  let lowest = { date: today, closing: opening }
  for (let i = 0; i <= horizonDays; i++) {
    const date = addDays(today, i)
    const items = byDate.get(date) ?? []
    const inflow = items.filter((x) => x.type === 'SALES').reduce((s, x) => s + x.amount, 0)
    const outflow = items.filter((x) => x.type === 'PURCHASE').reduce((s, x) => s + x.amount, 0)
    const closing = balance + inflow - outflow
    days.push({ date, opening: balance, inflow, outflow, closing, items })
    if (closing < 0 && firstNegativeDate === null) firstNegativeDate = date
    if (i === 0 || closing < lowest.closing) lowest = { date, closing }
    balance = closing
  }
  const inflow = days.reduce((s, d) => s + d.inflow, 0)
  const outflow = days.reduce((s, d) => s + d.outflow, 0)
  const closing = opening + inflow - outflow
  return {
    startDate: today,
    endDate,
    opening,
    days,
    totals: { inflow, outflow, closing },
    firstNegativeDate,
    lowest,
    overdue: { ...overdue, closingIfSettled: closing + overdue.receivable - overdue.payable }
  }
}

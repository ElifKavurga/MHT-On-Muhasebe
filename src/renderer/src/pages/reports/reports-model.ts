import type { ProfitLossReport, ProfitLossRequest } from '@shared/schemas/report'
import type { IpcResult } from '@shared/types/ipc'
import { dateToDateOnly } from '@shared/utils/date'

export type PeriodKey = 'month' | 'year' | 'custom'

export const PERIOD_OPTIONS: readonly { value: PeriodKey; label: string }[] = [
  { value: 'month', label: 'Bu ay' },
  { value: 'year', label: 'Bu yıl' },
  { value: 'custom', label: 'Özel aralık' }
]

export const LOAD_ERROR_MESSAGE = 'Rapor yüklenemedi'
export const CUSTOM_RANGE_REQUIRED = 'Başlangıç ve bitiş tarihini seçin'
export const CUSTOM_RANGE_REVERSED = 'Bitiş tarihi başlangıç tarihinden önce olamaz'

/** Hazır dönemin aralığı; `today` yerel gündür. Bu ay: ayın ilk ve son günü, bu yıl: 1 Ocak - 31 Aralık. */
export function presetRange(period: 'month' | 'year', today: Date): ProfitLossRequest {
  const y = today.getFullYear()
  if (period === 'year') {
    return {
      startDate: dateToDateOnly(new Date(y, 0, 1)),
      endDate: dateToDateOnly(new Date(y, 11, 31))
    }
  }
  const m = today.getMonth()
  return {
    startDate: dateToDateOnly(new Date(y, m, 1)),
    endDate: dateToDateOnly(new Date(y, m + 1, 0))
  }
}

/** `GG.AA.YYYY` -> `YYYY-AA-GG`; geçersiz takvim günü `null`. */
export function displayDateToIso(text: string): string | null {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text.trim())
  if (!match) return null
  const iso = `${match[3] ?? ''}-${match[2] ?? ''}-${match[1] ?? ''}`
  const date = new Date(`${iso}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null
}

/** Özel aralık girdisini isteğe çevirir; eksik veya ters aralıkta alan mesajı döner. */
export function customRange(
  from: string,
  to: string
): { ok: true; range: ProfitLossRequest } | { ok: false; message: string } {
  const startDate = displayDateToIso(from)
  const endDate = displayDateToIso(to)
  if (!startDate || !endDate) return { ok: false, message: CUSTOM_RANGE_REQUIRED }
  if (startDate > endDate) return { ok: false, message: CUSTOM_RANGE_REVERSED }
  return { ok: true, range: { startDate, endDate } }
}

export type ReportState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty' }
  | { status: 'ready'; report: ProfitLossReport }

interface ReportApi {
  getProfitLoss: (request: ProfitLossRequest) => Promise<IpcResult<ProfitLossReport>>
}

/** Aralıkta hiç onaylı fatura veya nakit hareketi yoksa boş durum döner. */
export async function loadProfitLoss(
  api: ReportApi,
  range: ProfitLossRequest
): Promise<ReportState> {
  try {
    const result = await api.getProfitLoss(range)
    if (!result.ok) return { status: 'error', message: result.message }
    const r = result.data
    if (r.invoiceCount === 0 && r.cashMovementCount === 0) return { status: 'empty' }
    return { status: 'ready', report: r }
  } catch {
    return { status: 'error', message: LOAD_ERROR_MESSAGE }
  }
}

export type ProfitTone = 'profit' | 'loss' | 'neutral'

export function profitTone(cents: number): ProfitTone {
  if (cents > 0) return 'profit'
  return cents < 0 ? 'loss' : 'neutral'
}

/** Durum renge ek olarak yazıyla verilir. */
export const PROFIT_LABELS: Record<ProfitTone, string> = {
  profit: 'Kar',
  loss: 'Zarar',
  neutral: 'Başa baş'
}

export function vatLabel(cents: number): string {
  if (cents > 0) return 'Ödenecek KDV'
  return cents < 0 ? 'Devreden KDV' : 'KDV farkı yok'
}

/** Tahsilat - ödeme: dönemde kasaya net giren (+) veya çıkan (-) tutar. */
export function cashBalance(
  report: Pick<ProfitLossReport, 'totalCollections' | 'totalPayments'>
): number {
  return report.totalCollections - report.totalPayments
}

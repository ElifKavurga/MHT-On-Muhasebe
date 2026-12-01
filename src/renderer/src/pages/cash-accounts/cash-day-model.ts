import {
  CASH_DAY_IN_KINDS,
  CASH_DAY_KINDS,
  CASH_DAY_KIND_LABELS,
  type CashDayAccount,
  type CashDayKind,
  type CashDayMovement,
  type CashDayReport,
  type CashDayRequest
} from '@shared/schemas/cash-day'
import type { CashAccountRecord } from '@shared/types/cash-account'
import type { IpcResult } from '@shared/types/ipc'
import { formatTL } from '@shared/utils/currency'
import { formatDate, formatDateTime } from '@shared/utils/date'

/** Gün sonu kasa raporu sekmesinin görünüm modeli (FR-35). Tutarlar tam sayı kuruştur. */

export const CASH_DAY_LOAD_ERROR = 'Gün sonu raporu yüklenemedi'

export type CashDayState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; report: CashDayReport }

interface CashDayApi {
  getCashDay: (request: CashDayRequest) => Promise<IpcResult<CashDayReport>>
}

export async function loadCashDay(api: CashDayApi, request: CashDayRequest): Promise<CashDayState> {
  try {
    const result = await api.getCashDay(request)
    return result.ok
      ? { status: 'ready', report: result.data }
      : { status: 'error', message: result.message }
  } catch {
    return { status: 'error', message: CASH_DAY_LOAD_ERROR }
  }
}

/** Hesap seçimi: 0 = tüm hesaplar (istekte null). */
export const ALL_ACCOUNTS = 0

export function accountOptions(
  accounts: readonly Pick<CashAccountRecord, 'id' | 'name' | 'isActive'>[]
): { value: number; label: string }[] {
  return [
    { value: ALL_ACCOUNTS, label: 'Tüm hesaplar' },
    ...accounts.map((a) => ({ value: a.id, label: `${a.name}${a.isActive ? '' : ' (pasif)'}` }))
  ]
}

export interface AccountRow {
  key: string
  accountId: number | null
  name: string
  opening: number
  inflow: number
  outflow: number
  closing: number
  movementCount: number
  isTotal: boolean
}

/** Hesap özet satırları; birden fazla hesap varsa en altta toplam. */
export function accountRows(report: CashDayReport): AccountRow[] {
  const rows: AccountRow[] = report.accounts.map((a: CashDayAccount) => ({
    key: String(a.accountId),
    accountId: a.accountId,
    name: `${a.code ? `${a.code} · ` : ''}${a.name}${a.isActive ? '' : ' (pasif)'}`,
    opening: a.opening,
    inflow: a.inflow,
    outflow: a.outflow,
    closing: a.closing,
    movementCount: a.movementCount,
    isTotal: false
  }))
  if (rows.length > 1) {
    const t = report.totals
    rows.push({
      key: 'total',
      accountId: null,
      name: 'Toplam',
      opening: t.opening,
      inflow: t.inflow,
      outflow: t.outflow,
      closing: t.closing,
      movementCount: t.movementCount,
      isTotal: true
    })
  }
  return rows
}

export interface BreakdownRow {
  kind: CashDayKind
  label: string
  direction: 'in' | 'out'
  amount: number
}

/** Tür kırılımı: yalnızca o gün tutarı olan türler, önce girişler. */
export function breakdownRows(report: CashDayReport): BreakdownRow[] {
  return CASH_DAY_KINDS.filter((k) => report.totals.breakdown[k] > 0).map((kind) => ({
    kind,
    label: CASH_DAY_KIND_LABELS[kind],
    direction: CASH_DAY_IN_KINDS.includes(kind) ? 'in' : 'out',
    amount: report.totals.breakdown[kind]
  }))
}

export interface MovementRow extends CashDayMovement {
  /** Kayıt saati (Türkiye saati), "14:05". */
  time: string
  kindLabel: string
  /** Cari adı; virmanda karşı hesap. */
  counterparty: string
}

export function movementRows(report: CashDayReport): MovementRow[] {
  return report.movements.map((m) => ({
    ...m,
    time: formatDateTime(m.createdAt).slice(11),
    kindLabel: CASH_DAY_KIND_LABELS[m.kind],
    counterparty:
      m.partyName ??
      (m.counterpartAccountName
        ? `${m.type === 'IN' ? 'Gelen' : 'Giden'}: ${m.counterpartAccountName}`
        : '')
  }))
}

/** Kart başlığının yanındaki özet: "20.11.2026 · gün başı … · giriş … · çıkış … · gün sonu …". */
export function daySummaryText(report: CashDayReport): string {
  const t = report.totals
  return [
    formatDate(report.date),
    `gün başı ${formatTL(t.opening)}`,
    `giriş ${formatTL(t.inflow)}`,
    `çıkış ${formatTL(t.outflow)}`,
    `gün sonu ${formatTL(t.closing)}`
  ].join(' · ')
}

/** Seçim uygulama açıkken bellekte tutulur; tarih null ise bugün. */
export interface CashDaySelection {
  date: string | null
  accountId: number
}

let remembered: CashDaySelection = { date: null, accountId: ALL_ACCOUNTS }

export function getRememberedCashDay(): CashDaySelection {
  return remembered
}

export function rememberCashDay(selection: CashDaySelection): void {
  remembered = selection
}

export function toRequest(selection: CashDaySelection, today: string): CashDayRequest {
  return {
    date: selection.date ?? today,
    cashAccountId: selection.accountId === ALL_ACCOUNTS ? null : selection.accountId
  }
}

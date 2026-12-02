import {
  CHEQUE_DIRECTION_LABELS,
  CHEQUE_KIND_LABELS,
  CHEQUE_STATUS_LABELS,
  CHEQUE_STATUSES,
  CHEQUE_TRANSITIONS,
  type ChequeDirection,
  type ChequeKind,
  type ChequeStatus
} from '@shared/constants/cheque'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import { chequeInputSchema, type ChequeRecord } from '@shared/schemas/cheque'
import type { IpcResult } from '@shared/types/ipc'
import { tryParseTLToCents } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import { addDays, monthRange } from '@shared/utils/period'
import { displayDateToIso, todayInTurkey } from '../reports/reports-model'

export type DuePeriod = 'all' | 'month' | 'next30' | 'overdue'

export const DUE_OPTIONS: { value: DuePeriod; label: string }[] = [
  { value: 'all', label: 'Tüm vadeler' },
  { value: 'month', label: 'Bu ay vadeli' },
  { value: 'next30', label: 'Önümüzdeki 30 gün' },
  { value: 'overdue', label: 'Vadesi geçmiş' }
]

export type DirectionFilter = ChequeDirection | 'ALL'
export const DIRECTION_OPTIONS: { value: DirectionFilter; label: string }[] = [
  { value: 'ALL', label: 'Alınan ve verilen' },
  { value: 'RECEIVED', label: CHEQUE_DIRECTION_LABELS.RECEIVED },
  { value: 'ISSUED', label: CHEQUE_DIRECTION_LABELS.ISSUED }
]

export type StatusFilter = ChequeStatus | 'ALL'
export const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'ALL', label: 'Tüm durumlar' },
  ...CHEQUE_STATUSES.map((s) => ({ value: s, label: CHEQUE_STATUS_LABELS[s] }))
]

export interface ChequeFilters {
  direction: DirectionFilter
  status: StatusFilter
  due: DuePeriod
}

export const DEFAULT_FILTERS: ChequeFilters = { direction: 'ALL', status: 'ALL', due: 'all' }

export function toListRequest(
  f: ChequeFilters,
  today: string = todayInTurkey()
): IpcRequest<'cheque:list'> {
  const range =
    f.due === 'month'
      ? { dueFrom: monthRange(today).startDate, dueTo: monthRange(today).endDate }
      : f.due === 'next30'
        ? { dueFrom: today, dueTo: addDays(today, 30) }
        : f.due === 'overdue'
          ? { dueTo: addDays(today, -1) }
          : {}
  return {
    ...range,
    ...(f.direction === 'ALL' ? {} : { direction: f.direction }),
    ...(f.status === 'ALL' ? {} : { status: f.status })
  }
}

/** Henüz sonuçlanmamış (portföyde veya verildi) kayıt, vadesi bugünden önceyse gecikmiştir. */
export function isOverdue(c: Pick<ChequeRecord, 'status' | 'dueDate'>, today: string): boolean {
  return (c.status === 'PORTFOLIO' || c.status === 'ISSUED') && c.dueDate < today
}

export type ListData = IpcResponse<'cheque:list'>
export type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty'; hasFilters: boolean }
  | { status: 'ready'; data: ListData }

interface ListApi {
  list: (request: IpcRequest<'cheque:list'>) => Promise<IpcResult<IpcResponse<'cheque:list'>>>
}

export const LIST_LOAD_ERROR = 'Çek/senet kayıtları yüklenemedi'

export async function loadCheques(api: ListApi, f: ChequeFilters): Promise<ListState> {
  try {
    const result = await api.list(toListRequest(f))
    if (!result.ok) return { status: 'error', message: result.message }
    if (result.data.items.length === 0) {
      return { status: 'empty', hasFilters: JSON.stringify(f) !== JSON.stringify(DEFAULT_FILTERS) }
    }
    return { status: 'ready', data: result.data }
  } catch {
    return { status: 'error', message: LIST_LOAD_ERROR }
  }
}

export function kindDirectionText(c: Pick<ChequeRecord, 'kind' | 'direction'>): string {
  return `${CHEQUE_DIRECTION_LABELS[c.direction]} ${CHEQUE_KIND_LABELS[c.kind].toLowerCase()}`
}

export interface ChequeValues {
  direction: ChequeDirection
  kind: ChequeKind
  documentNumber: string
  bankName: string
  bankBranch: string
  /** "GG.AA.YYYY" */
  issueDate: string
  dueDate: string
  amount: string
  accountPartyId: number | null
  description: string
}
export type ChequeField = keyof ChequeValues

export function initialValues(today: string = todayInTurkey()): ChequeValues {
  return {
    direction: 'RECEIVED',
    kind: 'CHEQUE',
    documentNumber: '',
    bankName: '',
    bankBranch: '',
    issueDate: formatDate(today),
    dueDate: '',
    amount: '',
    accountPartyId: null,
    description: ''
  }
}

export type ConvertResult =
  | { ok: true; input: IpcRequest<'cheque:create'> }
  | { ok: false; fieldErrors: Partial<Record<ChequeField, string>> }

/** Form değerlerini (TL metni, gün.ay.yıl) kuruşa ve ISO tarihe çevirip şemayla doğrular. */
export function convertValues(values: ChequeValues): ConvertResult {
  const fieldErrors: Partial<Record<ChequeField, string>> = {}
  if (values.accountPartyId === null) fieldErrors.accountPartyId = 'Cari seçin'
  const cents = values.amount.trim() === '' ? null : tryParseTLToCents(values.amount.trim())
  if (cents === null) {
    fieldErrors.amount =
      values.amount.trim() === '' ? 'Tutarı girin' : 'Tutar geçerli değil. Örnek: 1.250,50'
  }
  const issueDate = displayDateToIso(values.issueDate)
  const dueDate = displayDateToIso(values.dueDate)
  const dateHint = 'Tarihi gün.ay.yıl biçiminde girin. Örnek: 05.12.2026'
  if (issueDate === null) fieldErrors.issueDate = dateHint
  if (dueDate === null) {
    fieldErrors.dueDate = values.dueDate.trim() === '' ? 'Vade tarihini girin' : dateHint
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors }

  const parsed = chequeInputSchema.safeParse({
    direction: values.direction,
    kind: values.kind,
    documentNumber: values.documentNumber,
    bankName: values.kind === 'NOTE' ? '' : values.bankName,
    bankBranch: values.kind === 'NOTE' ? '' : values.bankBranch,
    issueDate,
    dueDate,
    amount: cents,
    accountPartyId: values.accountPartyId,
    description: values.description
  })
  if (parsed.success) return { ok: true, input: parsed.data }
  for (const issue of parsed.error.issues) {
    const key = issue.path[0]
    if (typeof key === 'string' && key in values) {
      fieldErrors[key as ChequeField] ??= issue.message
    }
  }
  return { ok: false, fieldErrors }
}

export function serverFieldErrors(
  fieldErrors: Record<string, string[]> | undefined
): Partial<Record<ChequeField, string>> {
  const out: Partial<Record<ChequeField, string>> = {}
  const known = initialValues()
  for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
    const message = messages[0]
    if (message !== undefined && key in known) out[key as ChequeField] = message
  }
  return out
}

/** İşlem menüsündeki ve pencere başlığındaki eylem adları. */
export const TRANSITION_ACTIONS: Record<ChequeTransition, string> = {
  COLLECTED: 'Tahsil et',
  ENDORSED: 'Ciro et',
  PAID: 'Ödendi',
  BOUNCED: 'Karşılıksız çıktı',
  CANCELLED: 'İptal et (hatalı kayıt)'
}

export type ChequeTransition = 'COLLECTED' | 'ENDORSED' | 'PAID' | 'BOUNCED' | 'CANCELLED'

/** Pencerede gösterilen, işlemin etkisini anlatan açıklama (cari/kasa etkisi). */
export function transitionEffect(
  c: Pick<ChequeRecord, 'direction' | 'status'>,
  to: ChequeTransition
): string {
  switch (to) {
    case 'COLLECTED':
      return 'Tutar seçilen kasa/banka hesabına girer. Cari bakiye değişmez; çek kaydedilirken alacağı zaten düşmüştü.'
    case 'PAID':
      return 'Tutar seçilen kasa/banka hesabından çıkar. Cari bakiye değişmez; çek verilirken borcu zaten düşmüştü.'
    case 'ENDORSED':
      return 'Ciro edilen carinin borcu tutar kadar düşer (ödeme gibi). Çeki veren carinin bakiyesi değişmez.'
    case 'BOUNCED':
      if (c.direction === 'ISSUED')
        return 'Cari borcu, çek verilirken düşen tutar kadar geri açılır.'
      return c.status === 'ENDORSED'
        ? 'Çeki veren carinin alacağı geri açılır; ciro edilen carinin borcu da geri açılır.'
        : 'Çeki veren carinin alacağı, çek kaydedilirken düşen tutar kadar geri açılır.'
    case 'CANCELLED':
      return 'Kayıt silinmez; kayıt anında cariye yazılan etki ters hareketle geri alınır. Yalnızca hatalı girilmiş kayıtlar için kullanın.'
  }
}

/** Kaydın şu an yapılabilecek işlemleri (izinli durum geçişleri). */
export function availableTransitions(
  c: Pick<ChequeRecord, 'direction' | 'status'>
): ChequeTransition[] {
  const next = CHEQUE_TRANSITIONS[c.direction][c.status] ?? []
  return next as ChequeTransition[]
}

export interface TransitionValues {
  /** "GG.AA.YYYY" */
  date: string
  cashAccountId: number | null
  endorsedPartyId: number | null
}
export type TransitionField = keyof TransitionValues

export function initialTransition(today: string = todayInTurkey()): TransitionValues {
  return { date: formatDate(today), cashAccountId: null, endorsedPartyId: null }
}

export type TransitionResult =
  | { ok: true; input: IpcRequest<'cheque:transition'> }
  | { ok: false; fieldErrors: Partial<Record<TransitionField, string>> }

export function convertTransition(
  id: number,
  to: ChequeTransition,
  values: TransitionValues
): TransitionResult {
  const fieldErrors: Partial<Record<TransitionField, string>> = {}
  const date = displayDateToIso(values.date)
  if (date === null) fieldErrors.date = 'Tarihi gün.ay.yıl biçiminde girin. Örnek: 05.12.2026'
  if ((to === 'COLLECTED' || to === 'PAID') && values.cashAccountId === null) {
    fieldErrors.cashAccountId = 'Kasa veya banka hesabı seçin'
  }
  if (to === 'ENDORSED' && values.endorsedPartyId === null) {
    fieldErrors.endorsedPartyId = 'Ciro edilen cariyi seçin'
  }
  if (Object.keys(fieldErrors).length > 0 || date === null) return { ok: false, fieldErrors }
  return {
    ok: true,
    input: {
      id,
      to,
      date,
      ...(to === 'COLLECTED' || to === 'PAID'
        ? { cashAccountId: values.cashAccountId ?? undefined }
        : {}),
      ...(to === 'ENDORSED' ? { endorsedPartyId: values.endorsedPartyId ?? undefined } : {})
    }
  }
}

export function transitionNotice(to: ChequeTransition): string {
  return to === 'CANCELLED'
    ? 'Kayıt iptal edildi'
    : `Durum güncellendi: ${CHEQUE_STATUS_LABELS[to]}`
}

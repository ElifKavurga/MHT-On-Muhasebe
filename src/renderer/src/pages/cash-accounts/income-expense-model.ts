import {
  INCOME_EXPENSE_CATEGORIES,
  INCOME_EXPENSE_TYPE_LABELS,
  type IncomeExpenseType
} from '@shared/constants/income-expense'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import { incomeExpenseInputSchema } from '@shared/schemas/income-expense'
import type { IpcResult } from '@shared/types/ipc'
import { formatDate } from '@shared/utils/date'
import { tryParseTLToCents } from '@shared/utils/currency'
import { displayDateToIso, presetRange, todayInTurkey } from '../reports/reports-model'

export type IncomeExpensePeriod = 'month' | 'lastMonth' | 'year' | 'all'

export const PERIOD_OPTIONS: { value: IncomeExpensePeriod; label: string }[] = [
  { value: 'month', label: 'Bu ay' },
  { value: 'lastMonth', label: 'Geçen ay' },
  { value: 'year', label: 'Bu yıl' },
  { value: 'all', label: 'Tümü' }
]

export type TypeFilter = IncomeExpenseType | 'ALL'

export const TYPE_FILTER_OPTIONS: { value: TypeFilter; label: string }[] = [
  { value: 'ALL', label: 'Gelir ve gider' },
  { value: 'INCOME', label: INCOME_EXPENSE_TYPE_LABELS.INCOME },
  { value: 'EXPENSE', label: INCOME_EXPENSE_TYPE_LABELS.EXPENSE }
]

export function toListRequest(
  period: IncomeExpensePeriod,
  type: TypeFilter,
  today: string = todayInTurkey()
): IpcRequest<'income-expense:list'> {
  const range = period === 'all' ? {} : presetRange(period, today)
  return type === 'ALL' ? range : { ...range, type }
}

export type ListData = IpcResponse<'income-expense:list'>

export type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty' }
  | { status: 'ready'; data: ListData }

interface ListApi {
  list: (
    request: IpcRequest<'income-expense:list'>
  ) => Promise<IpcResult<IpcResponse<'income-expense:list'>>>
}

export const LIST_LOAD_ERROR = 'Gelir ve gider kayıtları yüklenemedi'

export async function loadIncomeExpenses(
  api: ListApi,
  request: IpcRequest<'income-expense:list'>
): Promise<ListState> {
  try {
    const result = await api.list(request)
    if (!result.ok) return { status: 'error', message: result.message }
    return result.data.items.length === 0
      ? { status: 'empty' }
      : { status: 'ready', data: result.data }
  } catch {
    return { status: 'error', message: LIST_LOAD_ERROR }
  }
}

export interface IncomeExpenseValues {
  type: IncomeExpenseType
  category: string | null
  cashAccountId: number | null
  amount: string
  /** "GG.AA.YYYY" */
  date: string
  documentNo: string
  description: string
}

export type IncomeExpenseField = keyof IncomeExpenseValues

export function initialValues(today: string = todayInTurkey()): IncomeExpenseValues {
  return {
    type: 'EXPENSE',
    category: null,
    cashAccountId: null,
    amount: '',
    date: formatDate(today),
    documentNo: '',
    description: ''
  }
}

export function categoryOptions(type: IncomeExpenseType): { value: string; label: string }[] {
  return INCOME_EXPENSE_CATEGORIES[type].map((c) => ({ value: c, label: c }))
}

export type ConvertResult =
  | { ok: true; input: IpcRequest<'income-expense:create'> }
  | { ok: false; fieldErrors: Partial<Record<IncomeExpenseField, string>> }

/** Form değerlerini (TL metni, gün.ay.yıl) kuruşa ve ISO tarihe çevirip şemayla doğrular. */
export function convertValues(values: IncomeExpenseValues): ConvertResult {
  const fieldErrors: Partial<Record<IncomeExpenseField, string>> = {}
  if (values.category === null) fieldErrors.category = 'Kategori seçin'
  if (values.cashAccountId === null) fieldErrors.cashAccountId = 'Kasa veya banka hesabı seçin'
  const cents = values.amount.trim() === '' ? null : tryParseTLToCents(values.amount.trim())
  if (cents === null) {
    fieldErrors.amount =
      values.amount.trim() === '' ? 'Tutarı girin' : 'Tutar geçerli değil. Örnek: 1.250,50'
  }
  const date = displayDateToIso(values.date)
  if (date === null) fieldErrors.date = 'Tarihi gün.ay.yıl biçiminde girin. Örnek: 05.12.2026'
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors }

  const parsed = incomeExpenseInputSchema.safeParse({
    type: values.type,
    category: values.category,
    amount: cents,
    date,
    cashAccountId: values.cashAccountId,
    documentNo: values.documentNo,
    description: values.description
  })
  if (parsed.success) return { ok: true, input: parsed.data }
  for (const issue of parsed.error.issues) {
    const key = issue.path[0]
    if (typeof key === 'string' && key in values) {
      fieldErrors[key as IncomeExpenseField] ??= issue.message
    }
  }
  return { ok: false, fieldErrors }
}

export function serverFieldErrors(
  fieldErrors: Record<string, string[]> | undefined
): Partial<Record<IncomeExpenseField, string>> {
  const out: Partial<Record<IncomeExpenseField, string>> = {}
  for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
    const message = messages[0]
    if (message !== undefined && key in initialValues()) out[key as IncomeExpenseField] = message
  }
  return out
}

export function summaryText(data: ListData): string {
  const net = data.incomeTotal - data.expenseTotal
  const word = net > 0 ? 'artı' : net < 0 ? 'eksi' : 'başa baş'
  return `Geçerli kayıtlar: gelir ve gider farkı ${word}`
}

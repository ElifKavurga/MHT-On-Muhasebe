/** Fatura dışı gelir/gider türleri ve kategorileri (FR-34). Kategori listesi sabittir. */
export const INCOME_EXPENSE_TYPES = ['INCOME', 'EXPENSE'] as const
export type IncomeExpenseType = (typeof INCOME_EXPENSE_TYPES)[number]

export const INCOME_EXPENSE_TYPE_LABELS: Record<IncomeExpenseType, string> = {
  INCOME: 'Gelir',
  EXPENSE: 'Gider'
}

export const INCOME_CATEGORIES = [
  'Kira geliri',
  'Faiz geliri',
  'Hizmet geliri',
  'Diğer gelir'
] as const

export const EXPENSE_CATEGORIES = [
  'Kira',
  'Elektrik, su, doğalgaz',
  'İletişim',
  'Personel',
  'Vergi ve harç',
  'Ulaşım ve yakıt',
  'Banka masrafı',
  'Bakım ve onarım',
  'Diğer gider'
] as const

export const INCOME_EXPENSE_CATEGORIES: Record<IncomeExpenseType, readonly string[]> = {
  INCOME: INCOME_CATEGORIES,
  EXPENSE: EXPENSE_CATEGORIES
}

export const INCOME_EXPENSE_STATUS_LABELS = { ISSUED: 'Geçerli', CANCELLED: 'İptal' } as const
export type IncomeExpenseStatus = keyof typeof INCOME_EXPENSE_STATUS_LABELS

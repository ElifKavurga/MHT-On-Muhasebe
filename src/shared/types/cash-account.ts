export const CASH_ACCOUNT_TYPES = ['CASH', 'BANK', 'POS'] as const
export type CashAccountType = (typeof CASH_ACCOUNT_TYPES)[number]

export const CASH_ACCOUNT_TYPE_LABELS: Record<CashAccountType, string> = {
  CASH: 'Kasa',
  BANK: 'Banka',
  POS: 'POS'
}

/** Hesap kaydı (okuma modeli). Bakiye tam sayı kuruştur ve negatif olabilir. */
export interface CashAccountRecord {
  id: number
  code: string | null
  name: string
  type: CashAccountType
  bankName: string | null
  iban: string | null
  accountNumber: string | null
  balance: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export const ACCOUNT_PARTY_TYPES = ['CUSTOMER', 'SUPPLIER', 'BOTH'] as const
export type AccountPartyType = (typeof ACCOUNT_PARTY_TYPES)[number]

export const ACCOUNT_PARTY_TYPE_LABELS: Record<AccountPartyType, string> = {
  CUSTOMER: 'Müşteri',
  SUPPLIER: 'Tedarikçi',
  BOTH: 'Müşteri ve tedarikçi'
}

/** Cari kaydı (okuma modeli). Tutarlar tam sayı kuruştur. */
export interface AccountPartyRecord {
  id: number
  code: string | null
  name: string
  type: AccountPartyType
  taxOffice: string | null
  taxNumber: string | null
  phone: string | null
  email: string | null
  address: string | null
  paymentTermDays: number
  creditLimit: number
  alacakBakiye: number
  borcBakiye: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

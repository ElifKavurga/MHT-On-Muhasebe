export const ACCOUNT_MOVEMENT_TYPES = [
  'INVOICE_SALES',
  'INVOICE_PURCHASE',
  'COLLECTION',
  'PAYMENT',
  'CANCEL'
] as const
export type AccountMovementType = (typeof ACCOUNT_MOVEMENT_TYPES)[number]

export const ACCOUNT_MOVEMENT_TYPE_LABELS: Record<AccountMovementType, string> = {
  INVOICE_SALES: 'Satış faturası',
  INVOICE_PURCHASE: 'Alış faturası',
  COLLECTION: 'Tahsilat',
  PAYMENT: 'Ödeme',
  CANCEL: 'Fatura iptali'
}

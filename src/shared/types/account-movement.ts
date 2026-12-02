export const ACCOUNT_MOVEMENT_TYPES = [
  'INVOICE_SALES',
  'INVOICE_PURCHASE',
  'COLLECTION',
  'PAYMENT',
  'CANCEL',
  'RETURN_SALES',
  'RETURN_PURCHASE',
  'CHEQUE_RECEIVED',
  'CHEQUE_ISSUED',
  'CHEQUE_ENDORSED',
  'CHEQUE_BOUNCED'
] as const
export type AccountMovementType = (typeof ACCOUNT_MOVEMENT_TYPES)[number]

export const ACCOUNT_MOVEMENT_TYPE_LABELS: Record<AccountMovementType, string> = {
  INVOICE_SALES: 'Satış faturası',
  INVOICE_PURCHASE: 'Alış faturası',
  COLLECTION: 'Tahsilat',
  PAYMENT: 'Ödeme',
  CANCEL: 'Fatura iptali',
  RETURN_SALES: 'Satış iadesi',
  RETURN_PURCHASE: 'Alış iadesi',
  CHEQUE_RECEIVED: 'Çek/senet alındı',
  CHEQUE_ISSUED: 'Çek/senet verildi',
  CHEQUE_ENDORSED: 'Çek/senet ciro edildi',
  CHEQUE_BOUNCED: 'Çek/senet karşılıksız'
}

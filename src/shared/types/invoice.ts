import type { VatRate } from './product'

export const INVOICE_TYPES = ['SALES', 'PURCHASE'] as const
export type InvoiceType = (typeof INVOICE_TYPES)[number]

export const INVOICE_STATUSES = ['DRAFT', 'ISSUED', 'CANCELLED'] as const
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number]

export const STOCK_MOVEMENT_TYPES = ['IN', 'OUT'] as const
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number]

export const INVOICE_TYPE_LABELS: Record<InvoiceType, string> = {
  SALES: 'Satış',
  PURCHASE: 'Alış'
}

/** Ekranda ve çıktıda fatura türü adı: iade faturası "Satış iadesi" / "Alış iadesi" olarak anılır. */
export function invoiceTypeLabel(type: InvoiceType, isReturn: boolean): string {
  return isReturn ? `${INVOICE_TYPE_LABELS[type]} iadesi` : INVOICE_TYPE_LABELS[type]
}

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  DRAFT: 'Taslak',
  ISSUED: 'Onaylandı',
  CANCELLED: 'İptal'
}

/** Fatura kalemi (okuma modeli). Tutarlar tam sayı kuruştur. */
export interface InvoiceItemRecord {
  id: number
  invoiceId: number
  productId: number
  quantity: number
  unitPrice: number
  vatRate: VatRate
  discountAmount: number
  vatAmount: number
  lineTotal: number
}

/** Fatura başlığı (okuma modeli). Toplamlar kalemlerden türetilir. */
export interface InvoiceRecord {
  id: number
  invoiceNumber: string | null
  type: InvoiceType
  accountPartyId: number
  issueDate: string
  dueDate: string | null
  subtotal: number
  vatTotal: number
  discountTotal: number
  grandTotal: number
  status: InvoiceStatus
  description: string | null
  isActive: boolean
  createdAt: string
  updatedAt: string
}

/** Stok hareketi (okuma modeli). */
export interface StockMovementRecord {
  id: number
  productId: number
  invoiceId: number | null
  type: StockMovementType
  quantity: number
  unitPrice: number
  date: string
  description: string | null
  createdAt: string
}

import { describe, expect, it } from 'vitest'
import type { ProductSummaryReport, ProductSummaryRow } from '@shared/schemas/product-summary'
import {
  PRODUCT_SUMMARY_LOAD_ERROR,
  getRememberedProductStatus,
  loadProductSummary,
  productSummaryRows,
  productSummaryText,
  rememberProductStatus,
  stockStatus
} from './product-summary-model'

const RANGE = { startDate: '2026-02-01', endDate: '2026-02-28' }
const base: ProductSummaryRow = {
  productId: 2,
  code: 'D1',
  name: 'Defter',
  unit: 'ADET',
  isActive: false,
  openingStock: 3,
  stockIn: 0,
  stockOut: 0,
  closingStock: 3,
  criticalLevel: 5,
  isCritical: true,
  salesQty: 0,
  salesNet: 0,
  purchaseQty: 0,
  purchaseNet: 0,
  costKnownNet: 0,
  cost: 0,
  grossProfit: 0,
  unknownCostNet: 0
}
const report: ProductSummaryReport = {
  ...RANGE,
  rows: [base],
  totals: {
    salesNet: 120_000,
    purchaseNet: 40_000,
    cost: 0,
    grossProfit: 0,
    unknownCostNet: 0,
    criticalCount: 1
  }
}

describe('ürün özeti modeli', () => {
  it('satırlar kod, ad ve pasif işaretiyle', () => {
    expect(productSummaryRows(report).map((r) => [r.key, r.label])).toEqual([
      ['2', 'D1 · Defter (pasif)']
    ])
  })

  it('stok durumu: eksi, kritik, yeterli', () => {
    expect(stockStatus({ closingStock: -1, isCritical: true })).toEqual({
      tone: 'negative',
      text: 'Eksi stok'
    })
    expect(stockStatus({ closingStock: 3, isCritical: true })).toEqual({
      tone: 'critical',
      text: 'Kritik'
    })
    expect(stockStatus({ closingStock: 30, isCritical: false })).toEqual({
      tone: 'ok',
      text: 'Yeterli'
    })
  })

  it('başlık özeti; kritik yoksa söylemez', () => {
    expect(productSummaryText(report)).toBe(
      '1 ürün · satış 1.200,00 ₺ · alış 400,00 ₺ (KDV hariç) · 1 kritik'
    )
    expect(productSummaryText({ ...report, totals: { ...report.totals, criticalCount: 0 } })).toBe(
      '1 ürün · satış 1.200,00 ₺ · alış 400,00 ₺ (KDV hariç)'
    )
  })

  it('yükleme: başarı, hata, özel durum', async () => {
    const request = { ...RANGE, status: 'all' as const }
    expect(
      await loadProductSummary(
        { getProductSummary: () => Promise.resolve({ ok: true as const, data: report }) },
        request
      )
    ).toEqual({ status: 'ready', report })
    expect(
      await loadProductSummary(
        {
          getProductSummary: () =>
            Promise.resolve({ ok: false as const, code: 'UNAUTHORIZED' as const, message: 'Yok' })
        },
        request
      )
    ).toEqual({ status: 'error', message: 'Yok' })
    expect(
      await loadProductSummary({ getProductSummary: () => Promise.reject(new Error('x')) }, request)
    ).toEqual({ status: 'error', message: PRODUCT_SUMMARY_LOAD_ERROR })
  })

  it('durum süzgeci bellekte tutulur', () => {
    expect(getRememberedProductStatus()).toBe('all')
    rememberProductStatus('passive')
    expect(getRememberedProductStatus()).toBe('passive')
    rememberProductStatus('all')
  })
})

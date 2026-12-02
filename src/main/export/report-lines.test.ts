import { describe, expect, it } from 'vitest'
import type { PeriodReport } from '@shared/schemas/report'
import { periodReportLines, profitText, vatText } from './report-lines'

const side = { net: 0, vat: 0, gross: 0, invoiceCount: 0 }
const report = (over: Partial<PeriodReport> = {}): PeriodReport => ({
  startDate: '2026-11-01',
  endDate: '2026-11-30',
  income: { net: 10_000, vat: 2_000, gross: 12_000, invoiceCount: 2 },
  expense: { ...side, net: 4_000, vat: 800, gross: 4_800, invoiceCount: 1 },
  other: { income: 500, expense: 100, incomeCount: 1, expenseCount: 2 },
  profit: 6_400,
  grossProfit: { salesNet: 8_000, cost: 5_000, profit: 3_000, unknownNet: 2_000 },
  vat: { collected: 2_000, paid: 800, net: 1_200 },
  cash: {
    opening: 1_000,
    openingEntries: 0,
    inflow: 500,
    outflow: 200,
    closing: 1_300,
    accounts: [
      {
        accountId: 1,
        name: 'Kasa A',
        type: 'CASH',
        isActive: false,
        opening: 1_000,
        openingEntries: 0,
        inflow: 500,
        outflow: 200,
        transferIn: 0,
        transferOut: 0,
        closing: 1_300
      }
    ]
  },
  isEmpty: false,
  ...over
})

describe('periodReportLines', () => {
  it('dönem, gelir, gider, fark, KDV, nakit toplamı ve hesap satırları sırayla', () => {
    const lines = periodReportLines(report())
    expect(lines[0]).toEqual({
      section: 'Dönem',
      item: '01.11.2026 – 30.11.2026',
      amount: null,
      count: null
    })
    expect(lines.map((l) => l.section)).toEqual([
      'Dönem',
      ...Array<string>(3).fill('Gelir'),
      ...Array<string>(3).fill('Gider'),
      ...Array<string>(2).fill('Fatura dışı'),
      ...Array<string>(4).fill('Brüt kâr'),
      'Fark',
      ...Array<string>(3).fill('KDV'),
      ...Array<string>(5).fill('Nakit (toplam)'),
      ...Array<string>(7).fill('Kasa: Kasa A (pasif)')
    ])
    expect(lines).toContainEqual({
      section: 'Fatura dışı',
      item: 'Gider',
      amount: 100,
      count: 2
    })
    expect(lines).toContainEqual({
      section: 'Gelir',
      item: 'Satış (KDV hariç)',
      amount: 10_000,
      count: 2
    })
    expect(lines).toContainEqual({
      section: 'KDV',
      item: 'Ödenecek KDV',
      amount: 1_200,
      count: null
    })
    expect(lines.at(-1)).toEqual({
      section: 'Kasa: Kasa A (pasif)',
      item: 'Dönem sonu',
      amount: 1_300,
      count: null
    })
  })

  it('fark ve KDV yönü yazıyla', () => {
    expect(profitText(1)).toBe('Gelir−gider farkı (kâr yönünde)')
    expect(profitText(-1)).toBe('Gelir−gider farkı (zarar yönünde)')
    expect(profitText(0)).toBe('Gelir−gider farkı (başa baş)')
    expect(vatText(-5)).toBe('Devreden KDV')
    expect(vatText(0)).toBe('KDV farkı yok')
  })
})

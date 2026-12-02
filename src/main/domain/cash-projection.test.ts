import { describe, expect, it } from 'vitest'
import { type PlannedInvoice, projectCash } from './cash-projection'

/**
 * S6-A5.1 / SRS S6-A5 kabul ölçütü: "Projeksiyon formülü birim testiyle doğrulanır."
 * gün sonu = gün başı + o gün vadeli tahsilatlar − o gün vadeli ödemeler; ilk gün başı = bugünkü mevcut.
 */

const TODAY = '2026-12-01'

let seq = 0
const inv = (
  type: 'SALES' | 'PURCHASE',
  dueDate: string,
  remaining: number,
  over: Partial<PlannedInvoice> = {}
): PlannedInvoice => ({
  invoiceId: ++seq,
  chequeId: null,
  invoiceNumber: `F-${String(seq)}`,
  type,
  accountPartyId: 1,
  partyName: 'Cari',
  dueDate,
  dueDateMissing: false,
  remaining,
  ...over
})

const project = (opening: number, invoices: PlannedInvoice[], horizonDays = 30) =>
  projectCash({ today: TODAY, horizonDays, opening, invoices })

describe('projeksiyon formülü', () => {
  it('fatura yoksa her gün bakiye mevcut kadar; 31 gün (bugün + 30)', () => {
    const p = project(10_000, [])
    expect(p.days).toHaveLength(31)
    expect(p.startDate).toBe('2026-12-01')
    expect(p.endDate).toBe('2026-12-31')
    expect(p.days.every((d) => d.opening === 10_000 && d.closing === 10_000)).toBe(true)
    expect(p.totals).toEqual({ inflow: 0, outflow: 0, closing: 10_000 })
    expect(p.firstNegativeDate).toBeNull()
  })

  it('gün sonu = gün başı + tahsilat − ödeme; ertesi gün başı = önceki gün sonu', () => {
    const p = project(10_000, [
      inv('SALES', '2026-12-01', 3_000), // bugün
      inv('PURCHASE', '2026-12-03', 5_000),
      inv('SALES', '2026-12-03', 1_000),
      inv('PURCHASE', '2026-12-31', 2_000) // son gün
    ])
    const day = (date: string) => p.days.find((d) => d.date === date)
    expect(day('2026-12-01')).toMatchObject({
      opening: 10_000,
      inflow: 3_000,
      outflow: 0,
      closing: 13_000
    })
    expect(day('2026-12-02')).toMatchObject({ opening: 13_000, closing: 13_000 })
    expect(day('2026-12-03')).toMatchObject({
      opening: 13_000,
      inflow: 1_000,
      outflow: 5_000,
      closing: 9_000
    })
    expect(day('2026-12-31')).toMatchObject({ opening: 9_000, outflow: 2_000, closing: 7_000 })
    for (let i = 1; i < p.days.length; i++) {
      expect(p.days[i]?.opening).toBe(p.days[i - 1]?.closing)
    }
    for (const d of p.days) expect(d.closing).toBe(d.opening + d.inflow - d.outflow)
    expect(p.totals).toEqual({ inflow: 4_000, outflow: 7_000, closing: 7_000 })
    expect(p.totals.closing).toBe(p.opening + p.totals.inflow - p.totals.outflow)
  })

  it('ufuktan sonra vadeli fatura ve kalanı olmayan fatura sayılmaz', () => {
    const p = project(0, [inv('SALES', '2027-01-01', 9_999), inv('SALES', '2026-12-10', 0)])
    expect(p.totals).toEqual({ inflow: 0, outflow: 0, closing: 0 })
  })

  it('vadesi geçmiş açık faturalar çizgiye girmez; ayrı toplanır ve "gerçekleşirse" bakiyesi verilir', () => {
    const p = project(10_000, [
      inv('SALES', '2026-11-20', 4_000),
      inv('SALES', '2026-10-01', 1_000),
      inv('PURCHASE', '2026-11-30', 2_500),
      inv('SALES', '2026-12-05', 500)
    ])
    expect(p.days[0]?.opening).toBe(10_000)
    expect(p.totals.closing).toBe(10_500)
    expect(p.overdue).toEqual({
      receivable: 5_000,
      receivableCount: 2,
      payable: 2_500,
      payableCount: 1,
      closingIfSettled: 10_500 + 5_000 - 2_500
    })
  })

  it('bakiyenin ilk eksiye düştüğü gün ve en düşük nokta', () => {
    const p = project(1_000, [
      inv('PURCHASE', '2026-12-05', 1_500), // -500
      inv('SALES', '2026-12-06', 2_000), // 1.500
      inv('PURCHASE', '2026-12-20', 4_000) // -2.500
    ])
    expect(p.firstNegativeDate).toBe('2026-12-05')
    expect(p.lowest).toEqual({ date: '2026-12-20', closing: -2_500 })
  })

  it('mevcut zaten eksiyse ilk gün eksidir', () => {
    const p = project(-100, [])
    expect(p.firstNegativeDate).toBe('2026-12-01')
    expect(p.lowest).toEqual({ date: '2026-12-01', closing: -100 })
  })

  it('her günün kalemleri o günün vadeli faturalarıdır; tutar kalan tutardır', () => {
    const p = project(0, [
      inv('SALES', '2026-12-10', 1_200, {
        invoiceId: 77,
        dueDateMissing: true,
        partyName: 'Yılmaz'
      })
    ])
    expect(p.days.find((d) => d.date === '2026-12-10')?.items).toEqual([
      {
        invoiceId: 77,
        chequeId: null,
        invoiceNumber: expect.any(String) as string,
        type: 'SALES',
        accountPartyId: 1,
        partyName: 'Yılmaz',
        dueDate: '2026-12-10',
        dueDateMissing: true,
        amount: 1_200
      }
    ])
  })

  it('ay ve yıl sınırını geçen ufuk', () => {
    const p = projectCash({ today: '2026-12-20', horizonDays: 30, opening: 0, invoices: [] })
    expect(p.days.at(-1)?.date).toBe('2027-01-19')
  })
})

import { describe, expect, it } from 'vitest'
import type { CriticalStockItem, UpcomingDue } from '@shared/schemas/dashboard'
import { criticalStockFindings } from './critical-stock'
import { dueSeverity, invoiceDueFindings } from './invoice-due'

/** S6-A4.2: kural fonksiyonlarının birim testleri (veritabanı yok; saf `evaluate`). */

const stock = (over: Partial<CriticalStockItem>): CriticalStockItem => ({
  productId: 1,
  code: 'K1',
  name: 'Kalem',
  unit: 'ADET',
  stock: 10,
  criticalLevel: 5,
  ...over
})

describe('kritik stok kuralı', () => {
  it.each([
    [6, 5, null],
    [5, 5, 'WARNING'],
    [1, 5, 'WARNING'],
    [0, 5, 'CRITICAL'],
    [0, 0, null],
    [10, 0, null],
    [-2, 0, 'CRITICAL'],
    [-2, 5, 'CRITICAL']
  ] as const)('stok %i, seviye %i -> %s', (qty, level, severity) => {
    const findings = criticalStockFindings([stock({ stock: qty, criticalLevel: level })])
    expect(findings[0]?.severity ?? null).toBe(severity)
  })

  it('gerekçe stoğu ve seviyeyi söyler; ilgili kayıt ürün', () => {
    expect(criticalStockFindings([stock({ stock: 3 })])).toEqual([
      {
        severity: 'WARNING',
        entityType: 'PRODUCT',
        entityId: 1,
        key: '1',
        title: 'Kritik stok: K1 · Kalem',
        reason: 'Stok 3 ADET, kritik seviye 5: stok kritik seviyede ya da altında.'
      }
    ])
    expect(criticalStockFindings([stock({ stock: 0 })])[0]?.title).toBe('Stok tükendi: K1 · Kalem')
    const negative = criticalStockFindings([stock({ code: null, stock: -2, criticalLevel: 0 })])[0]
    expect(negative?.title).toBe('Stok eksiye düştü: Kalem')
    expect(negative?.reason).toContain('Stok -2 ADET')
    expect(negative?.reason).not.toContain('Kritik seviye')
  })

  it('en çok eksilen önce', () => {
    const findings = criticalStockFindings([
      stock({ productId: 1, stock: 4, criticalLevel: 5 }),
      stock({ productId: 2, stock: -3, criticalLevel: 0 }),
      stock({ productId: 3, stock: 1, criticalLevel: 10 })
    ])
    expect(findings.map((f) => f.entityId)).toEqual([3, 2, 1])
  })
})

const due = (over: Partial<UpcomingDue>): UpcomingDue => ({
  invoiceId: 7,
  invoiceNumber: 'SAT-2026-0007',
  type: 'SALES',
  accountPartyId: 3,
  partyName: 'Yılmaz',
  dueDate: '2026-12-01',
  dueDateMissing: false,
  daysLeft: 0,
  remaining: 290_000,
  ...over
})

describe('vade kuralı', () => {
  it.each([
    [7, 'INFO'],
    [0, 'INFO'],
    [-1, 'WARNING'],
    [-30, 'WARNING'],
    [-31, 'CRITICAL']
  ] as const)('%i gün -> %s', (days, severity) => {
    expect(dueSeverity(days)).toBe(severity)
  })

  it('pencere dışı, kalanı olmayan fatura bulgu üretmez', () => {
    expect(
      invoiceDueFindings({
        soonDays: 7,
        dues: [due({ daysLeft: 8 }), due({ daysLeft: -3, remaining: 0 })]
      })
    ).toEqual([])
  })

  it('geciken tahsilat: gecikme günü, kalan alacak, ilgili kayıt fatura', () => {
    expect(
      invoiceDueFindings({ soonDays: 7, dues: [due({ daysLeft: -19, dueDate: '2026-11-12' })] })
    ).toEqual([
      {
        severity: 'WARNING',
        entityType: 'INVOICE',
        entityId: 7,
        key: '7',
        title: 'Geciken tahsilat: SAT-2026-0007 · Yılmaz',
        reason: 'Vade 12.11.2026, 19 gün gecikti. Kalan alacak 2.900,00 ₺.'
      }
    ])
  })

  it('yaklaşan ödeme ve bugün vadeli; pencere gerekçede yazar', () => {
    const [soon, today] = invoiceDueFindings({
      soonDays: 10,
      dues: [
        due({ type: 'PURCHASE', daysLeft: 4, dueDate: '2026-12-05' }),
        due({ invoiceId: 8, daysLeft: 0 })
      ]
    })
    expect(soon?.title).toBe('Yaklaşan ödeme: SAT-2026-0007 · Yılmaz')
    expect(soon?.reason).toBe(
      'Vade 05.12.2026, 4 gün kaldı (yaklaşan vade penceresi 10 gün). Kalan borç 2.900,00 ₺.'
    )
    expect(today?.reason).toContain('vadesi bugün')
  })

  it('30 günden fazla gecikme kritik ve gerekçesi yazar; vadesiz fatura belirtilir', () => {
    const [f] = invoiceDueFindings({
      soonDays: 7,
      dues: [due({ daysLeft: -45, dueDateMissing: true, invoiceNumber: null })]
    })
    expect(f?.severity).toBe('CRITICAL')
    expect(f?.title).toBe('Geciken tahsilat: Numarasız fatura · Yılmaz')
    expect(f?.reason).toContain('Vade tarihi yazılmamış; düzenlendiği gün vadeli sayıldı.')
    expect(f?.reason).toContain('30 günden fazla gecikme kritik sayılır.')
  })
})

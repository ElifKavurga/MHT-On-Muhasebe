import { describe, expect, it } from 'vitest'
import type { RuleContext } from '../rule'
import { type RiskyParty, riskyCollectionFindings } from './risky-collection'
import {
  type UnusualExpenseData,
  monthName,
  unusualExpenseFindings,
  unusualExpenseThresholds
} from './unusual-expense'

/** S6-A4.3: sıra dışı gider ve riskli tahsilat kurallarının birim testleri (saf `evaluate`). */

const expense = (current: number, previous: number[]): UnusualExpenseData => ({
  month: '2026-12',
  current,
  previous: previous.map((total, i) => ({
    month: `2026-${String(9 + i).padStart(2, '0')}`,
    total
  })),
  warnPct: 150,
  criticalPct: 200
})

describe('sıra dışı gider', () => {
  it.each([
    [15_000, null], // tam %150: eşiği aşmıyor
    [15_001, 'WARNING'],
    [20_000, 'WARNING'], // tam %200: kritik değil
    [20_001, 'CRITICAL'],
    [9_000, null]
  ] as const)('bu ay %i, ortalama 10.000 -> %s', (current, severity) => {
    const f = unusualExpenseFindings(expense(current, [10_000, 10_000, 10_000]))
    expect(f[0]?.severity ?? null).toBe(severity)
  })

  it('önceki aylarda alış yoksa veya bu ay alış yoksa sessiz', () => {
    expect(unusualExpenseFindings(expense(50_000, [0, 0, 0]))).toEqual([])
    expect(unusualExpenseFindings(expense(0, [10_000, 0, 0]))).toEqual([])
    expect(unusualExpenseFindings(expense(50_000, []))).toEqual([])
  })

  it('ortalamaya alışsız aylar da girer (sıfır sayılır)', () => {
    // Ortalama (30.000 + 0 + 0) / 3 = 10.000; 16.000 → %160.
    expect(unusualExpenseFindings(expense(16_000, [30_000, 0, 0]))[0]?.severity).toBe('WARNING')
  })

  it('gerekçe: tutar, dönem, ortalama, oran ve eşikler; ay başına tek anahtar', () => {
    expect(unusualExpenseFindings(expense(4_500_000, [2_000_000, 1_800_000, 2_200_000]))).toEqual([
      {
        severity: 'CRITICAL',
        entityType: null,
        entityId: null,
        key: '2026-12',
        title: 'Sıra dışı gider: Aralık 2026 giderleri ortalamanın üzerinde',
        reason:
          'Aralık 2026 giderleri 45.000,00 ₺; önceki 3 ayın (Eylül 2026 – Kasım 2026) ' +
          'ortalaması 20.000,00 ₺. Oran %225; uyarı eşiği %150, kritik eşiği %200. Gider olarak KDV hariç ' +
          'alış faturaları ve fatura dışı giderler sayılır.'
      }
    ])
    expect(monthName('2027-01')).toBe('Ocak 2027')
  })

  it('eşikler ayardan; geçersiz değer varsayılana, kritik uyarıdan düşükse eşitlenir', () => {
    const ctx = (values: Record<string, string>): RuleContext => ({
      today: '2026-12-01',
      setting: (k) => values[k] ?? null
    })
    expect(unusualExpenseThresholds(ctx({}))).toEqual({ warnPct: 150, criticalPct: 200, months: 3 })
    expect(
      unusualExpenseThresholds(
        ctx({
          'alerts.unusual_expense_warn_pct': '300',
          'alerts.unusual_expense_critical_pct': '250',
          'alerts.unusual_expense_months': '6'
        })
      )
    ).toEqual({ warnPct: 300, criticalPct: 300, months: 6 })
    expect(
      unusualExpenseThresholds(
        ctx({ 'alerts.unusual_expense_warn_pct': 'abc', 'alerts.unusual_expense_months': '99' })
      )
    ).toEqual({ warnPct: 150, criticalPct: 200, months: 3 })
  })
})

const party = (over: Partial<RiskyParty>): RiskyParty => ({
  accountPartyId: 4,
  name: 'Yılmaz',
  net: 0,
  creditLimit: 0,
  longOverdueAmount: 0,
  maxOverdueDays: null,
  ...over
})

describe('riskli tahsilat', () => {
  const run = (p: RiskyParty) => riskyCollectionFindings({ overdueDays: 60, parties: [p] })

  it.each([
    [{ net: 10_000, creditLimit: 10_000 }, null], // limitte, aşmıyor
    [{ net: 10_001, creditLimit: 10_000 }, 'WARNING'],
    [{ net: 50_000, creditLimit: 0 }, null], // limit tanımlı değil
    [{ net: 1_000, longOverdueAmount: 500, maxOverdueDays: 60 }, null], // tam 60: aşmıyor
    [{ net: 1_000, longOverdueAmount: 500, maxOverdueDays: 61 }, 'WARNING'],
    [{ net: 12_000, creditLimit: 10_000, longOverdueAmount: 500, maxOverdueDays: 90 }, 'CRITICAL']
  ] as const)('%o -> %s', (over, severity) => {
    expect(run(party(over))[0]?.severity ?? null).toBe(severity)
  })

  it('gerekçe: borç, limit, aşım; gecikmiş tutar ve en eski gecikme; ilgili kayıt cari', () => {
    expect(
      run(
        party({
          net: 1_200_000,
          creditLimit: 1_000_000,
          longOverdueAmount: 450_000,
          maxOverdueDays: 75
        })
      )
    ).toEqual([
      {
        severity: 'CRITICAL',
        entityType: 'ACCOUNT_PARTY',
        entityId: 4,
        key: '4',
        title: 'Riskli tahsilat: Yılmaz',
        reason:
          'Net borç 12.000,00 ₺, kredi limiti 10.000,00 ₺ (2.000,00 ₺ aşım). 60 günü aşan gecikmiş ' +
          'alacak 4.500,00 ₺; en eski gecikme 75 gün. Limit aşımı ve uzun gecikme birlikte olduğu için kritik.'
      }
    ])
    expect(run(party({ net: 2_000, creditLimit: 1_000 }))[0]?.reason).toBe(
      'Net borç 20,00 ₺, kredi limiti 10,00 ₺ (10,00 ₺ aşım). Yeni satışta tahsilatı izleyin.'
    )
  })

  it('alacaklı (biz borçluyuz) cari limit aşımı sayılmaz', () => {
    expect(run(party({ net: -50_000, creditLimit: 1_000 }))).toEqual([])
  })
})

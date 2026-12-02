import { describe, expect, it } from 'vitest'
import type { CashProjection, ProjectionDay, ProjectionItem } from '@shared/schemas/cashflow'
import {
  CASHFLOW_LOAD_ERROR,
  balanceChart,
  cashflowKpis,
  dayRows,
  getRememberedDayFilter,
  isProjectionEmpty,
  loadProjection,
  negativeWarning,
  overdueText,
  rememberDayFilter,
  weekdayShort
} from './cashflow-model'

/** S6-A5.2: nakit akışı sekmesinin görünüm modeli. */

const item = (type: ProjectionItem['type'], amount: number, id = 1): ProjectionItem => ({
  invoiceId: id,
  chequeId: null,
  invoiceNumber: `F-${String(id)}`,
  type,
  accountPartyId: 1,
  partyName: 'Cari',
  dueDate: '2026-12-03',
  dueDateMissing: false,
  amount
})

/** Bugün 01.12, 4 günlük kısa ufuk (formül S6-A5.1'de test edildi; burada yalnızca görünüm). */
function projection(over: Partial<CashProjection> = {}): CashProjection {
  const days: ProjectionDay[] = [
    { date: '2026-12-01', opening: 1_000, inflow: 0, outflow: 0, closing: 1_000, items: [] },
    { date: '2026-12-02', opening: 1_000, inflow: 0, outflow: 0, closing: 1_000, items: [] },
    {
      date: '2026-12-03',
      opening: 1_000,
      inflow: 500,
      outflow: 2_000,
      closing: -500,
      items: [item('SALES', 500, 1), item('PURCHASE', 2_000, 2)]
    },
    { date: '2026-12-04', opening: -500, inflow: 0, outflow: 0, closing: -500, items: [] }
  ]
  return {
    startDate: '2026-12-01',
    endDate: '2026-12-04',
    opening: 1_000,
    days,
    totals: { inflow: 500, outflow: 2_000, closing: -500 },
    firstNegativeDate: '2026-12-03',
    lowest: { date: '2026-12-03', closing: -500 },
    overdue: {
      receivable: 0,
      receivableCount: 0,
      payable: 0,
      payableCount: 0,
      closingIfSettled: -500
    },
    ...over
  }
}

describe('yükleme', () => {
  it('başarı, sunucu hatası ve kopan bağlantı', async () => {
    const p = projection()
    expect(
      await loadProjection({ getProjection: () => Promise.resolve({ ok: true, data: p }) })
    ).toEqual({ status: 'ready', projection: p })
    expect(
      await loadProjection({
        getProjection: () =>
          Promise.resolve({ ok: false, code: 'UNAUTHORIZED', message: 'Oturum yok' })
      })
    ).toEqual({ status: 'error', message: 'Oturum yok' })
    expect(await loadProjection({ getProjection: () => Promise.reject(new Error('x')) })).toEqual({
      status: 'error',
      message: CASHFLOW_LOAD_ERROR
    })
  })
})

describe('kartlar ve uyarılar', () => {
  it('dört kart: mevcut, planlı tahsilat/ödeme (fatura sayısıyla), son gün bakiyesi', () => {
    const k = cashflowKpis(projection())
    expect(k.map((x) => [x.key, x.label, x.negative])).toEqual([
      ['opening', 'Bugünkü mevcut', false],
      ['inflow', 'Planlı tahsilat', false],
      ['outflow', 'Planlı ödeme', false],
      ['closing', 'Tahmini bakiye', true]
    ])
    expect(k[1]?.hint).toBe('1 fatura, 30 gün içinde')
    expect(k[3]?.hint).toBe('04.12.2026 gün sonu')
    expect(k[3]?.value).toContain('5,00')
  })

  it('eksi bakiye uyarısı ilk günü ve en düşük noktayı söyler; düşmüyorsa yok', () => {
    expect(negativeWarning(projection())).toMatchObject({
      title: 'Bakiye 03.12.2026 tarihinde eksiye düşüyor'
    })
    expect(negativeWarning(projection())?.description).toContain('En düşük nokta 03.12.2026')
    expect(negativeWarning(projection({ firstNegativeDate: '2026-12-01' }))?.title).toBe(
      'Bakiye bugün gün sonunda eksiye düşüyor'
    )
    expect(
      negativeWarning(projection({ firstNegativeDate: '2026-12-01', opening: -1 }))?.title
    ).toBe('Kasa ve banka bakiyesi bugün eksi')
    expect(negativeWarning(projection({ firstNegativeDate: null }))).toBeNull()
  })

  it('vadesi geçmişler ayrı metinde, "gerçekleşirse" bakiyesiyle; yoksa yok', () => {
    expect(overdueText(projection())).toBeNull()
    const text = overdueText(
      projection({
        overdue: {
          receivable: 3_000,
          receivableCount: 2,
          payable: 1_000,
          payableCount: 1,
          closingIfSettled: 1_500
        }
      })
    )
    expect(text).toContain('tahsilat 30,00 ₺ (2 fatura), ödeme 10,00 ₺ (1 fatura)')
    expect(text).toContain('günlük bakiyeye katılmadı')
    expect(text).toContain('04.12.2026 bakiyesi 15,00 ₺')
  })

  it('boş: mevcut sıfır, kalem ve gecikmiş yok', () => {
    expect(isProjectionEmpty(projection())).toBe(false)
    const days = projection().days.map((d) => ({ ...d, items: [] }))
    expect(isProjectionEmpty(projection({ opening: 0, days }))).toBe(true)
    expect(isProjectionEmpty(projection({ opening: 5, days }))).toBe(false)
  })
})

describe('gün tablosu', () => {
  it('hareketli günler: bugün ve kalemi olan günler; tüm günler: hepsi', () => {
    const p = projection()
    expect(dayRows(p, 'active').map((r) => r.label)).toEqual([
      '01.12.2026 Sal (bugün)',
      '03.12.2026 Per'
    ])
    expect(dayRows(p, 'all')).toHaveLength(4)
    expect(dayRows(p, 'all')[0]?.isToday).toBe(true)
  })

  it('haftanın günü takvim gününden', () => {
    expect(weekdayShort('2026-12-06')).toBe('Paz')
    expect(weekdayShort('2027-01-01')).toBe('Cum')
  })

  it('seçim bellekte kalır', () => {
    expect(getRememberedDayFilter()).toBe('active')
    rememberDayFilter('all')
    expect(getRememberedDayFilter()).toBe('all')
    rememberDayFilter('active')
  })
})

describe('bakiye grafiği', () => {
  it('artılar sıfırın üstünde, eksiler altında; bölgeler tavanlarıyla orantılı', () => {
    const c = balanceChart(projection())
    expect(c.top).toBe(1_000) // 10 TL
    expect(c.bottom).toBe(500) // 5 TL
    expect(c.zeroPercent).toBe(67)
    expect(c.bars.map((b) => [b.negative, b.percent])).toEqual([
      [false, 100],
      [false, 100],
      [true, 100],
      [true, 100]
    ])
    expect(c.bottomLabel).toBe('−5 ₺')
    expect(c.bars[2]?.title).toMatch(/^03\.12\.2026 · Gün sonu: .5,00 ₺$/)
  })

  it('hiç eksi yoksa sıfır çizgisi en altta; ekseni yok', () => {
    const days = projection().days.map((d) => ({ ...d, closing: 400 }))
    const c = balanceChart(projection({ days }))
    expect(c.zeroPercent).toBe(100)
    expect(c.bottomLabel).toBeNull()
    // 4 TL için eksen tavanı 5 TL: çubuk %80.
    expect(c.bars.every((b) => !b.negative && b.percent === 80)).toBe(true)
  })

  it('sıfır gün sonu çubuk çizmez; etiket ilk, son ve her 5. gün', () => {
    const days = projection().days.map((d) => ({ ...d, closing: 0 }))
    const c = balanceChart(projection({ days }))
    expect(c.bars.every((b) => b.percent === 0)).toBe(true)
    expect(c.bars.map((b) => b.label)).toEqual(['1', '', '', '4'])
    expect(c.summary).toContain('01.12.2026–04.12.2026')
  })
})

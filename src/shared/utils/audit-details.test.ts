import { describe, expect, it } from 'vitest'
import { detailLines, detailSummary } from './audit-details'

describe('denetim ayrıntısı', () => {
  it('JSON nesnesi anahtar-değer satırlarına açılır; tutar TL, iç içe "›" ile', () => {
    expect(
      detailLines(
        JSON.stringify({ liste: 'Cariler', amount: 150050, kapalı: false, iç: { satır: 3 } })
      )
    ).toEqual([
      { label: 'liste', value: 'Cariler' },
      { label: 'amount', value: '1.500,50 ₺' },
      { label: 'kapalı', value: 'Hayır' },
      { label: 'iç › satır', value: '3' }
    ])
  })

  it('düz metin ve kesilmiş JSON tek satır; boş ayrıntı satırsız', () => {
    expect(detailLines('Yeni cari (C-1)')).toEqual([{ label: 'Ayrıntı', value: 'Yeni cari (C-1)' }])
    expect(detailLines('{"a": "kes…')).toEqual([{ label: 'Ayrıntı', value: '{"a": "kes…' }])
    expect(detailLines(null)).toEqual([])
    expect(detailLines('  ')).toEqual([])
  })

  it('özet tek satır', () => {
    expect(detailSummary('{"liste":"Cariler","satır":4}')).toBe('liste: Cariler · satır: 4')
    expect(detailSummary('Metin')).toBe('Metin')
  })
})

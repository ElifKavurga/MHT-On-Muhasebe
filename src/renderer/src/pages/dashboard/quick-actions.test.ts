import { describe, expect, it } from 'vitest'
import { QUICK_ACTIONS } from './quick-actions'

describe('hızlı işlemler', () => {
  it('dört düğme sırayla tanımlıdır, yalnızca ilki birincildir', () => {
    expect(QUICK_ACTIONS.map((a) => a.label)).toEqual([
      'Yeni fatura',
      'Yeni cari',
      'Tahsilat/ödeme ekle',
      'Yeni ürün/stok'
    ])
    expect(QUICK_ACTIONS.filter((a) => a.primary).map((a) => a.key)).toEqual(['yeni-fatura'])
  })
})

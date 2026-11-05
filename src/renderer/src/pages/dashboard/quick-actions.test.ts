import { describe, expect, it } from 'vitest'
import { NAV_ITEMS } from '@renderer/components/layout/nav-items'
import { QUICK_ACTIONS, quickActionTarget } from './quick-actions'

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

  it('her düğme doğru sayfaya yönlenir', () => {
    expect(quickActionTarget('yeni-fatura')).toBe('faturalar')
    expect(quickActionTarget('yeni-cari')).toBe('cariler')
    expect(quickActionTarget('yeni-urun')).toBe('urun-stok')
    expect(quickActionTarget('tahsilat-odeme')).toBe('kasa-banka')
  })

  it('hedefler menüde var', () => {
    const keys = NAV_ITEMS.map((i) => i.key)
    for (const a of QUICK_ACTIONS) expect(keys).toContain(a.target)
  })

  it('bilinmeyen anahtar hata verir', () => {
    expect(() => quickActionTarget('yok' as never)).toThrow()
  })
})

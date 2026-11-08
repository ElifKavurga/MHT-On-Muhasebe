import { describe, expect, it } from 'vitest'
import {
  CATALOGS,
  canArchive,
  catalogConfig,
  convertCatalogValues,
  serverCatalogErrors
} from './catalog-manager-model'

describe('kart tanımları', () => {
  it('depo, kategori ve birim sekmeleri sırayla tanımlıdır', () => {
    expect(CATALOGS.map((c) => c.tabLabel)).toEqual(['Depolar', 'Kategoriler', 'Birimler'])
    for (const c of CATALOGS) {
      expect(c.emptyTitle).toMatch(/Henüz/)
      expect(c.loadingMessage).toMatch(/yükleniyor$/)
    }
  })

  it('alanlar türe göre değişir', () => {
    expect(catalogConfig('category').fields.map((f) => f.name)).toEqual(['name'])
    expect(catalogConfig('unit').fields.map((f) => f.name)).toEqual(['name', 'code'])
    expect(catalogConfig('warehouse').fields.map((f) => f.label)).toEqual(['Depo kodu', 'Depo adı'])
  })
})

describe('convertCatalogValues', () => {
  it('geçerli depo girdisinde kod boş kalabilir', () => {
    expect(convertCatalogValues('warehouse', { name: 'Şube deposu' })).toEqual({
      ok: true,
      input: { code: '', name: 'Şube deposu' }
    })
  })

  it('birim kodunu büyük harfe çevirir', () => {
    expect(convertCatalogValues('unit', { name: 'Kilogram', code: 'kg' })).toEqual({
      ok: true,
      input: { name: 'Kilogram', code: 'KG' }
    })
  })

  it('kısa ad ve boş kod için alan hataları verir', () => {
    expect(convertCatalogValues('category', { name: 'A' })).toEqual({
      ok: false,
      fieldErrors: { name: 'Kategori adı en az 2 karakter olmalı' }
    })
    const unit = convertCatalogValues('unit', { name: 'Adet', code: '' })
    expect(unit).toEqual({ ok: false, fieldErrors: { code: 'Birim kodu boş olamaz' } })
  })

  it('geçersiz depo kodunu reddeder', () => {
    const r = convertCatalogValues('warehouse', { code: 'a b', name: 'Şube' })
    expect(r.ok).toBe(false)
  })
})

describe('yardımcılar', () => {
  it('sunucu alan hatalarından yalnızca forma bağlanabilenleri alır', () => {
    expect(serverCatalogErrors({ name: ['Kullanılıyor'], baska: ['x'] })).toEqual({
      name: 'Kullanılıyor'
    })
    expect(serverCatalogErrors(undefined)).toEqual({})
  })

  it('varsayılan veya pasif kart pasife alınamaz', () => {
    expect(canArchive({ isActive: true, isDefault: true })).toBe(false)
    expect(canArchive({ isActive: false })).toBe(false)
    expect(canArchive({ isActive: true, isDefault: false })).toBe(true)
    expect(canArchive({ isActive: true })).toBe(true)
  })
})

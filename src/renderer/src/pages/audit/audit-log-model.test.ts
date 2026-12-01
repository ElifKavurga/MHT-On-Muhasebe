import { describe, expect, it, vi } from 'vitest'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import {
  ALL_ACTIONS,
  AUDIT_LOAD_ERROR,
  INITIAL_AUDIT_FILTERS,
  actionLabel,
  auditDetailFields,
  auditRecordTarget,
  detailText,
  neighbourIndex,
  toAuditFilter,
  formatLocalDateTime,
  hasAuditFilters,
  loadAuditLogs,
  toAuditListRequest,
  userText,
  withAuditFilterChange
} from './audit-log-model'

const record = {
  id: 1,
  userId: 1,
  username: 'elif',
  action: 'LOGIN',
  entityType: null,
  entityId: null,
  details: null,
  createdAt: '2026-03-01T08:00:00.000Z'
}

describe('istek oluşturma', () => {
  it('varsayılan süzgeç yalnızca sayfalama gönderir', () => {
    expect(toAuditListRequest(INITIAL_AUDIT_FILTERS)).toEqual({ page: 1, pageSize: 50 })
  })

  it('arama kırpılır, eylem seçilmişse gönderilir; Tümü gönderilmez', () => {
    expect(
      toAuditListRequest({ ...INITIAL_AUDIT_FILTERS, search: '  parola ', action: 'LOGIN' })
    ).toEqual({ search: 'parola', action: 'LOGIN', page: 1, pageSize: 50 })
    expect(
      toAuditListRequest({ ...INITIAL_AUDIT_FILTERS, action: ALL_ACTIONS })
    ).not.toHaveProperty('action')
  })

  it('arama, eylem veya sayfa boyutu değişince sayfa 1e döner', () => {
    const on3 = { ...INITIAL_AUDIT_FILTERS, page: 3 }
    expect(withAuditFilterChange(on3, { search: 'x' }).page).toBe(1)
    expect(withAuditFilterChange(on3, { action: 'LOGIN' }).page).toBe(1)
    expect(withAuditFilterChange(on3, { pageSize: 100 })).toMatchObject({ page: 1, pageSize: 100 })
  })

  it('hasAuditFilters süzgeç varlığını söyler', () => {
    expect(hasAuditFilters(INITIAL_AUDIT_FILTERS)).toBe(false)
    expect(hasAuditFilters({ ...INITIAL_AUDIT_FILTERS, search: 'a' })).toBe(true)
    expect(hasAuditFilters({ ...INITIAL_AUDIT_FILTERS, action: 'LOGIN' })).toBe(true)
  })
})

describe('loadAuditLogs', () => {
  it('kayıt varsa ready döner', async () => {
    const list = vi.fn().mockResolvedValue({
      ok: true,
      data: { items: [record], total: 1, page: 1, pageSize: 50, actions: ['LOGIN'] }
    })
    expect(await loadAuditLogs({ list }, INITIAL_AUDIT_FILTERS)).toEqual({
      status: 'ready',
      items: [record],
      total: 1,
      actions: ['LOGIN']
    })
    expect(list).toHaveBeenCalledWith({ page: 1, pageSize: 50 })
  })

  it('kayıt yoksa empty döner; süzgeç varsa hasFilters true', async () => {
    const list = vi.fn().mockResolvedValue({
      ok: true,
      data: { items: [], total: 0, page: 1, pageSize: 50, actions: [] }
    })
    expect(await loadAuditLogs({ list }, INITIAL_AUDIT_FILTERS)).toMatchObject({
      status: 'empty',
      hasFilters: false
    })
    expect(await loadAuditLogs({ list }, { ...INITIAL_AUDIT_FILTERS, search: 'x' })).toMatchObject({
      status: 'empty',
      hasFilters: true
    })
  })

  it('başarısız yanıtta sunucu mesajıyla error döner', async () => {
    const list = vi
      .fn()
      .mockResolvedValue({ ok: false, code: 'UNAUTHORIZED', message: 'Oturum yok.' })
    expect(await loadAuditLogs({ list }, INITIAL_AUDIT_FILTERS)).toEqual({
      status: 'error',
      message: 'Oturum yok.'
    })
  })

  it('istisnada genel hata mesajı verir', async () => {
    const list = vi.fn().mockRejectedValue(new Error('köprü koptu'))
    expect(await loadAuditLogs({ list }, INITIAL_AUDIT_FILTERS)).toEqual({
      status: 'error',
      message: AUDIT_LOAD_ERROR
    })
  })
})

describe('hücre biçimleri', () => {
  it('UTC zamanı yerel saate çevirir (gg.aa.yyyy ss:dd:ss)', () => {
    expect(formatLocalDateTime('2026-03-01T08:05:09.000Z', 'Europe/Istanbul')).toBe(
      '01.03.2026 11:05:09'
    )
    expect(formatLocalDateTime('2026-03-01T22:30:00.000Z', 'Europe/Istanbul')).toBe(
      '02.03.2026 01:30:00'
    )
  })

  it('geçersiz tarihte ham metni döner', () => {
    expect(formatLocalDateTime('bozuk')).toBe('bozuk')
  })

  it('eylem kodunu Türkçe adlandırır, bilinmeyeni olduğu gibi bırakır', () => {
    expect(actionLabel('LOGIN')).toBe('Giriş yapıldı')
    expect(actionLabel('PASSWORD_CHANGE')).toBe('Parola değiştirildi')
    expect(actionLabel('BILINMEYEN')).toBe('BILINMEYEN')
  })

  it('kullanıcı ve açıklama hücreleri boşken tire gösterir', () => {
    expect(userText(record)).toBe('elif')
    expect(userText({ username: null })).toBe('—')
    expect(detailText(record)).toBe('—')
    expect(detailText({ entityType: 'AccountParty', entityId: '7', details: 'Yeni cari' })).toBe(
      'Cari #7 · Yeni cari'
    )
    expect(detailText({ entityType: null, entityId: null, details: 'Yalnız ayrıntı' })).toBe(
      'Yalnız ayrıntı'
    )
  })
})

describe('eylem etiketleri', () => {
  it('tüm denetim eylemlerinin Türkçe etiketi vardır', () => {
    for (const code of Object.values(AUDIT_ACTIONS)) {
      expect(actionLabel(code)).not.toBe(code)
    }
  })

  it('cari, ürün, kasa/banka ve firma etiketleri cümle düzenindedir', () => {
    expect(actionLabel('ACCOUNT_PARTY_CREATE')).toBe('Cari oluşturuldu')
    expect(actionLabel('ACCOUNT_PARTY_UPDATE')).toBe('Cari güncellendi')
    expect(actionLabel('ACCOUNT_PARTY_ARCHIVE')).toBe('Cari pasife alındı')
    expect(actionLabel('PRODUCT_CREATE')).toBe('Ürün eklendi')
    expect(actionLabel('PRODUCT_UPDATE')).toBe('Ürün güncellendi')
    expect(actionLabel('PRODUCT_ARCHIVE')).toBe('Ürün pasife alındı')
    expect(actionLabel('CASH_ACCOUNT_CREATE')).toBe('Kasa/banka hesabı oluşturuldu')
    expect(actionLabel('CASH_ACCOUNT_UPDATE')).toBe('Kasa/banka hesabı güncellendi')
    expect(actionLabel('CASH_ACCOUNT_ARCHIVE')).toBe('Kasa/banka hesabı pasife alındı')
    expect(actionLabel('COMPANY_INFO_UPDATE')).toBe('Firma bilgileri güncellendi')
  })
})

describe('S6-A6 süzgeç ve ayrıntı modeli', () => {
  const base = {
    id: 1,
    userId: 1,
    username: 'elif',
    action: 'INVOICE_CANCEL',
    entityType: 'Invoice',
    entityId: '12',
    details: null,
    createdAt: '2026-11-20T09:30:00.000Z'
  }

  it('süzgeç isteği: "tümü" ve boşlar gönderilmez', () => {
    expect(toAuditFilter(INITIAL_AUDIT_FILTERS)).toEqual({})
    expect(
      toAuditFilter({
        ...INITIAL_AUDIT_FILTERS,
        entityType: 'Invoice',
        dateFrom: '2026-11-01',
        dateTo: null
      })
    ).toEqual({ entityType: 'Invoice', dateFrom: '2026-11-01' })
  })

  it('ilgili kayıt hedefi: bilinen tür ve sayı kimlik', () => {
    expect(auditRecordTarget(base)).toEqual({ kind: 'invoice', id: 12 })
    expect(auditRecordTarget({ entityType: 'AccountParty', entityId: '3' })).toEqual({
      kind: 'party',
      id: 3
    })
    expect(auditRecordTarget({ entityType: 'Export', entityId: null })).toBeNull()
    expect(auditRecordTarget({ entityType: 'Invoice', entityId: 'abc' })).toBeNull()
  })

  it('ayrıntı alanları Türkiye saatiyle ve okunur adlarla', () => {
    expect(auditDetailFields(base)).toEqual([
      { label: 'Tarih ve saat', value: '20.11.2026 12:30:00' },
      { label: 'İşlem', value: 'Fatura iptal edildi' },
      { label: 'İşlem kodu', value: 'INVOICE_CANCEL' },
      { label: 'Varlık', value: 'Fatura' },
      { label: 'Kayıt no', value: '12' },
      { label: 'Kullanıcı', value: 'elif' }
    ])
  })

  it('önceki/sonraki sınırlarda durur', () => {
    expect(neighbourIndex(0, 3, -1)).toBeNull()
    expect(neighbourIndex(0, 3, 1)).toBe(1)
    expect(neighbourIndex(2, 3, 1)).toBeNull()
  })
})

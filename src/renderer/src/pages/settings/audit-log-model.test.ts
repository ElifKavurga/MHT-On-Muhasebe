import { describe, expect, it, vi } from 'vitest'
import {
  ALL_ACTIONS,
  AUDIT_LOAD_ERROR,
  INITIAL_AUDIT_FILTERS,
  actionLabel,
  detailText,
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
    expect(actionLabel('LOGIN')).toBe('Giriş')
    expect(actionLabel('PASSWORD_CHANGE')).toBe('Parola değişimi')
    expect(actionLabel('BILINMEYEN')).toBe('BILINMEYEN')
  })

  it('kullanıcı ve açıklama hücreleri boşken tire gösterir', () => {
    expect(userText(record)).toBe('elif')
    expect(userText({ username: null })).toBe('—')
    expect(detailText(record)).toBe('—')
    expect(detailText({ entityType: 'AccountParty', entityId: '7', details: 'Yeni cari' })).toBe(
      'AccountParty #7 · Yeni cari'
    )
    expect(detailText({ entityType: null, entityId: null, details: 'Yalnız ayrıntı' })).toBe(
      'Yalnız ayrıntı'
    )
  })
})

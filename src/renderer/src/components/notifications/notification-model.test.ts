import { describe, expect, it } from 'vitest'
import {
  NOTIFICATION_ENTITY_TYPES,
  NOTIFICATION_SEVERITIES,
  type NotificationListResponse
} from '@shared/schemas/notification'
import {
  DEFAULT_LIST_FILTERS,
  LIST_ERROR,
  MARK_ERROR,
  type NotificationApi,
  SEVERITY_LABELS,
  SEVERITY_TAG,
  TARGET_LABELS,
  UNREAD_ERROR,
  badgeText,
  bellLabel,
  emptyText,
  loadList,
  loadUnread,
  markAllRead,
  markRead,
  notificationTarget,
  stateText
} from './notification-model'

const empty: NotificationListResponse = { items: [], total: 0, unread: 0 }
const fail = { ok: false as const, code: 'UNAUTHORIZED' as const, message: 'Oturum yok' }

const api = (over: Partial<NotificationApi> = {}): NotificationApi => ({
  list: () => Promise.resolve({ ok: true as const, data: empty }),
  unreadCount: () => Promise.resolve({ ok: true as const, data: { unread: 0, highest: null } }),
  markRead: () => Promise.resolve({ ok: true as const, data: { marked: 1 } }),
  markAllRead: () => Promise.resolve({ ok: true as const, data: { marked: 2 } }),
  ...over
})

describe('bildirim modeli', () => {
  it('her önem için etiket ve renk; her varlık türü için hedef ve düğme metni', () => {
    for (const s of NOTIFICATION_SEVERITIES) {
      expect(SEVERITY_LABELS[s]).not.toBe('')
      expect(SEVERITY_TAG[s]).not.toBe('')
    }
    for (const t of NOTIFICATION_ENTITY_TYPES) {
      const target = notificationTarget({ entityType: t, entityId: 5 })
      expect(target?.id).toBe(5)
      if (target) expect(TARGET_LABELS[target.kind]).not.toBe('')
    }
  })

  it('ilgili kayıt eşlemesi; kayda bağlı olmayan bildirimde hedef yok', () => {
    expect(notificationTarget({ entityType: 'INVOICE', entityId: 3 })).toEqual({
      kind: 'invoice',
      id: 3
    })
    expect(notificationTarget({ entityType: 'ACCOUNT_PARTY', entityId: 4 })).toEqual({
      kind: 'party',
      id: 4
    })
    expect(notificationTarget({ entityType: 'PRODUCT', entityId: 1 })).toEqual({
      kind: 'product',
      id: 1
    })
    expect(notificationTarget({ entityType: 'CASH_ACCOUNT', entityId: 2 })).toEqual({
      kind: 'account',
      id: 2
    })
    expect(notificationTarget({ entityType: null, entityId: null })).toBeNull()
  })

  it('zil rozeti ve metni', () => {
    expect(badgeText(3)).toBe('3')
    expect(badgeText(120)).toBe('99+')
    expect(bellLabel({ unread: 0, highest: null })).toBe('Bildirimler: okunmamış yok')
    expect(bellLabel({ unread: 5, highest: 'CRITICAL' })).toBe(
      'Bildirimler: 5 okunmamış, en yüksek önem kritik'
    )
  })

  it('durum metni: kapandı, okundu, okunmadı', () => {
    expect(stateText({ readAt: null, resolvedAt: '2026-12-01T00:00:00.000Z' })).toBe(
      'Kapandı (koşul ortadan kalktı)'
    )
    expect(stateText({ readAt: '2026-12-01T00:00:00.000Z', resolvedAt: null })).toBe('Okundu')
    expect(stateText({ readAt: null, resolvedAt: null })).toBe('Okunmadı')
  })

  it('boş liste metni süzgece göre; varsayılan süzgeç okunmamış', () => {
    expect(DEFAULT_LIST_FILTERS).toEqual({ filter: 'unread', severity: 'ALL', page: 1 })
    expect(emptyText('unread').title).toBe('Okunmamış bildirim yok')
    expect(emptyText('open').title).toBe('Açık bildirim yok')
    expect(emptyText('all').title).toBe('Henüz bildirim yok')
  })
})

describe('yükleme ve işlemler', () => {
  it('liste isteği süzgeç, sayfa ve (varsa) önem taşır', async () => {
    const requests: unknown[] = []
    const a = api({
      list: (r) => {
        requests.push(r)
        return Promise.resolve({ ok: true as const, data: empty })
      }
    })
    await loadList(a, DEFAULT_LIST_FILTERS)
    await loadList(a, { filter: 'all', severity: 'CRITICAL', page: 2 })
    expect(requests).toEqual([
      { filter: 'unread', page: 1, pageSize: 20 },
      { filter: 'all', page: 2, pageSize: 20, severity: 'CRITICAL' }
    ])
  })

  it('hata ve özel durumlar sabit veya sunucu mesajıyla', async () => {
    const broken = api({
      list: () => Promise.reject(new Error('x')),
      unreadCount: () => Promise.resolve(fail),
      markRead: () => Promise.reject(new Error('x')),
      markAllRead: () => Promise.resolve(fail)
    })
    expect(await loadList(broken, DEFAULT_LIST_FILTERS)).toEqual({
      status: 'error',
      message: LIST_ERROR
    })
    expect(await loadUnread(broken)).toEqual({ status: 'error', message: 'Oturum yok' })
    expect(await loadUnread(api({ unreadCount: () => Promise.reject(new Error('x')) }))).toEqual({
      status: 'error',
      message: UNREAD_ERROR
    })
    expect(await markRead(broken, 1)).toBe(MARK_ERROR)
    expect(await markAllRead(broken)).toBe('Oturum yok')
  })

  it('başarılı işlemde hata yok', async () => {
    expect(await markRead(api(), 1)).toBeNull()
    expect(await markAllRead(api())).toBeNull()
    expect(await loadUnread(api())).toEqual({ status: 'ready', data: { unread: 0, highest: null } })
  })
})

import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import type { NotificationSeverity } from '@shared/schemas/notification'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import type { NotificationRule } from '../notifications/rule'
import { NOTIFICATION_RULES } from '../notifications/rules'
import { NotificationService } from './notification-service'

/** S6-A4.1: bildirim servisi ve kanalları (ekran S6-A4.4'te). */

let db: Database.Database
let session: SessionStore
let service: NotificationService
let findings: { id: number; severity: NotificationSeverity }[]

const testRule: NotificationRule<typeof findings> = {
  code: 'TEST',
  load: () => findings,
  evaluate: (data, ctx) =>
    data.map((f) => ({
      severity: f.severity,
      entityType: 'PRODUCT',
      entityId: f.id,
      key: String(f.id),
      title: `Ürün ${String(f.id)}`,
      reason: `Örnek gerekçe ${ctx.today}`
    }))
}

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  session = new SessionStore()
  session.start(1, 'elif')
  findings = []
  service = new NotificationService(db, session, {
    rules: [testRule],
    // 30 Kasım 21:30 UTC = 1 Aralık 00:30 Türkiye saati.
    now: () => new Date('2026-11-30T21:30:00Z')
  })
})
afterEach(() => {
  db.close()
})

describe('NotificationService', () => {
  it('liste istenince kurallar değerlendirilir; bugün Türkiye günüdür', () => {
    findings = [{ id: 1, severity: 'WARNING' }]
    const r = service.list({})
    expect(r.total).toBe(1)
    expect(r.unread).toBe(1)
    expect(r.items[0]).toMatchObject({
      ruleCode: 'TEST',
      severity: 'WARNING',
      entityType: 'PRODUCT',
      entityId: 1,
      reason: 'Örnek gerekçe 2026-12-01',
      readAt: null,
      resolvedAt: null
    })
  })

  it('okunmamış sayısı ve en yüksek önem; sayı istenince de değerlendirilir', () => {
    expect(service.unreadCount()).toEqual({ unread: 0, highest: null })
    findings = [
      { id: 1, severity: 'INFO' },
      { id: 2, severity: 'CRITICAL' },
      { id: 3, severity: 'WARNING' }
    ]
    // Test kuralı veriyi bellekten okur; gerçek kurallar veritabanından okuduğu için veri değişikliği
    // bir yazmayla taklit edilir (veri değişmediyse değerlendirme atlanır).
    db.prepare("INSERT INTO Setting (key, value) VALUES ('test.change', '1')").run()
    expect(service.unreadCount()).toEqual({ unread: 3, highest: 'CRITICAL' })
  })

  it('veri değişmediyse kurallar yeniden değerlendirilmez', () => {
    findings = [{ id: 1, severity: 'INFO' }]
    expect(service.unreadCount().unread).toBe(1)
    findings = []
    expect(service.unreadCount().unread).toBe(1)
    db.prepare("INSERT INTO Setting (key, value) VALUES ('test.change', '1')").run()
    expect(service.unreadCount().unread).toBe(0)
  })

  it('okundu işaretleme ve tümünü okundu sayma; olmayan bildirim için ne yapılacağını söyler', () => {
    findings = [
      { id: 1, severity: 'INFO' },
      { id: 2, severity: 'WARNING' }
    ]
    const [first] = service.list({}).items
    if (!first) throw new Error('bildirim yok')
    expect(service.markRead({ id: first.id })).toEqual({ marked: 1 })
    expect(service.markRead({ id: first.id })).toEqual({ marked: 0 })
    expect(service.unreadCount().unread).toBe(1)
    expect(service.markAllRead()).toEqual({ marked: 1 })
    expect(service.unreadCount()).toEqual({ unread: 0, highest: null })
    expect(() => service.markRead({ id: 999 })).toThrow(AppError)
  })

  it('süzgeçler: okunmamış, açık, tümü (kapananlar dahil) ve önem; sıralama önce okunmamış ve önemli', () => {
    findings = [
      { id: 1, severity: 'INFO' },
      { id: 2, severity: 'CRITICAL' },
      { id: 3, severity: 'WARNING' }
    ]
    const ids = service.list({}).items.map((n) => n.entityId)
    expect(ids).toEqual([2, 3, 1])
    const info = service.list({ severity: 'INFO' }).items[0]
    if (!info) throw new Error('bildirim yok')
    service.markRead({ id: info.id })
    findings = [
      { id: 2, severity: 'CRITICAL' },
      { id: 1, severity: 'INFO' }
    ] // 3 kapanır
    expect(service.list({ filter: 'unread' }).items.map((n) => n.entityId)).toEqual([2])
    expect(service.list({ filter: 'open' }).items.map((n) => n.entityId)).toEqual([2, 1])
    const all = service.list({ filter: 'all' })
    expect(all.total).toBe(3)
    expect(all.items.at(-1)).toMatchObject({ entityId: 3 })
    expect(all.items.at(-1)?.resolvedAt).not.toBeNull()
  })

  it('sayfalama', () => {
    findings = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, severity: 'INFO' as const }))
    const page2 = service.list({ page: 2, pageSize: 25 })
    expect(page2.total).toBe(30)
    expect(page2.items).toHaveLength(5)
  })

  it('oturum yoksa reddeder', () => {
    session.end()
    expect(() => service.list({})).toThrow(AppError)
    expect(() => service.unreadCount()).toThrow(AppError)
    expect(() => service.markAllRead()).toThrow(AppError)
  })

  it('uygulamanın kuralları: kritik stok, vade, sıra dışı gider, riskli tahsilat; kodlar benzersiz', () => {
    const codes = NOTIFICATION_RULES.map((r) => r.code)
    expect(codes).toEqual([
      'CRITICAL_STOCK',
      'INVOICE_DUE',
      'UNUSUAL_EXPENSE',
      'RISKY_COLLECTION',
      'CHEQUE_DUE'
    ])
    expect(new Set(codes).size).toBe(codes.length)
  })
})

describe('notification:* kanalları', () => {
  it('Zod: bilinmeyen süzgeç, büyük sayfa, geçersiz kimlik ve fazla alan reddedilir', async () => {
    const list = createIpcHandler('notification:list', (r) => service.list(r))
    const mark = createIpcHandler('notification:mark-read', (r) => service.markRead(r))
    const count = createIpcHandler('notification:unread-count', () => service.unreadCount())
    expect(await list({ filter: 'x' })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(await list({ pageSize: 500 })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(await list({ x: 1 })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(await mark({ id: 0 })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(await count({ x: 1 })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(await list(undefined)).toMatchObject({ ok: true, data: { total: 0 } })
    expect(await mark({ id: 99 })).toMatchObject({ ok: false, code: AppErrorCode.NOT_FOUND })
  })

  it('oturum yokken kanal oturum hatası döner', async () => {
    session.end()
    const count = createIpcHandler('notification:unread-count', () => service.unreadCount())
    const result = await count(undefined)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.code).toBe(AppErrorCode.UNAUTHORIZED)
  })
})

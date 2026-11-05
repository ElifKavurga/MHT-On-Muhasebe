import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { ipcContract } from '@shared/ipc/contract'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { AuditLogRepository } from '../repositories/audit-log-repository'
import { AuditLogService } from './audit-log-service'

let db: Database.Database
let session: SessionStore
let service: AuditLogService

function seed(
  action: string,
  createdAt: string,
  extra: { details?: string; entityType?: string; entityId?: string; userId?: number } = {}
): void {
  db.prepare(
    `INSERT INTO AuditLog (user_id, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    extra.userId ?? null,
    action,
    extra.entityType ?? null,
    extra.entityId ?? null,
    extra.details ?? null,
    createdAt
  )
}

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  db.prepare(
    `INSERT INTO User (id, username, password_hash, created_at, updated_at)
     VALUES (1, 'elif', 'x', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`
  ).run()
  session = new SessionStore()
  session.start(1, 'elif')
  service = new AuditLogService(db, session)
  seed('LOGIN', '2026-03-01T08:00:00.000Z', { userId: 1 })
  seed('PASSWORD_CHANGE', '2026-03-02T09:00:00.000Z', { userId: 1, details: 'Parola değiştirildi' })
  seed('ACCOUNT_PARTY_CREATE', '2026-03-03T10:00:00.000Z', {
    userId: 1,
    entityType: 'AccountParty',
    entityId: '7',
    details: '50% indirimli müşteri'
  })
  seed('LOGIN', '2026-03-04T11:00:00.000Z')
})

afterEach(() => {
  db.close()
})

const req = (over: Record<string, unknown> = {}) => ({ page: 1, pageSize: 50, ...over }) as never

describe('AuditLogService.list', () => {
  it('en yeni kayıt önce gelir; kullanıcı adı birleştirilir, kullanıcısız kayıt null olur', () => {
    const { items, total, actions } = service.list(req())
    expect(total).toBe(4)
    expect(items.map((i) => i.createdAt)).toEqual([
      '2026-03-04T11:00:00.000Z',
      '2026-03-03T10:00:00.000Z',
      '2026-03-02T09:00:00.000Z',
      '2026-03-01T08:00:00.000Z'
    ])
    expect(items[0]?.username).toBeNull()
    expect(items[1]?.username).toBe('elif')
    expect(actions).toEqual(['ACCOUNT_PARTY_CREATE', 'LOGIN', 'PASSWORD_CHANGE'])
  })

  it('eylem türüne göre süzer', () => {
    const { items, total } = service.list(req({ action: 'LOGIN' }))
    expect(total).toBe(2)
    expect(items.every((i) => i.action === 'LOGIN')).toBe(true)
  })

  it('eylem, ayrıntı, varlık türü ve varlık numarasında arar', () => {
    expect(service.list(req({ search: 'parola' })).total).toBe(1)
    expect(service.list(req({ search: 'AccountParty' })).total).toBe(1)
    expect(service.list(req({ search: 'ACCOUNT_PARTY' })).items[0]?.entityId).toBe('7')
    expect(service.list(req({ search: '7' })).total).toBe(1)
  })

  it('arama LIKE özel karakterlerini düz metin sayar', () => {
    expect(service.list(req({ search: '50%' })).total).toBe(1)
    expect(service.list(req({ search: '%' })).total).toBe(1)
    // '_' joker değil düz karakterdir: yalnızca alt çizgi içeren iki eylem eşleşir (joker olsaydı 4).
    expect(service.list(req({ search: '_' })).total).toBe(2)
  })

  it('arama ve eylem süzgeci birlikte uygulanır', () => {
    expect(service.list(req({ action: 'LOGIN', search: 'parola' })).total).toBe(0)
  })

  it('sayfalama: toplam sabit kalır, sayfa dilimlenir', () => {
    const p1 = service.list(req({ pageSize: 3, page: 1 }))
    const p2 = service.list(req({ pageSize: 3, page: 2 }))
    expect(p1.total).toBe(4)
    expect(p1.items).toHaveLength(3)
    expect(p2.items).toHaveLength(1)
    expect(p2.items[0]?.createdAt).toBe('2026-03-01T08:00:00.000Z')
    expect(p2).toMatchObject({ page: 2, pageSize: 3 })
  })

  it('hiç kayıt yoksa boş liste ve boş eylem listesi döner', () => {
    db.prepare('DELETE FROM AuditLog').run()
    expect(service.list(req())).toMatchObject({ items: [], total: 0, actions: [] })
  })

  it('oturum yoksa UNAUTHORIZED verir', () => {
    session.end()
    try {
      service.list(req())
      throw new Error('Hata beklenirdi')
    } catch (err) {
      expect(err).toBeInstanceOf(AppError)
      expect((err as AppError).code).toBe(AppErrorCode.UNAUTHORIZED)
    }
  })
})

describe('salt okunur', () => {
  it('repository yalnızca okuma yöntemleri sunar', () => {
    const methods = Object.getOwnPropertyNames(AuditLogRepository.prototype).filter(
      (m) => m !== 'constructor'
    )
    expect(methods.sort()).toEqual(['list', 'listActions'])
  })

  it('servis yalnızca list sunar', () => {
    const methods = Object.getOwnPropertyNames(AuditLogService.prototype).filter(
      (m) => m !== 'constructor'
    )
    expect(methods).toEqual(['list'])
  })

  it('yalnızca audit-log:list kanalı vardır; yazma/silme kanalı yoktur', () => {
    const channels = Object.keys(ipcContract).filter((c) => c.startsWith('audit-log:'))
    expect(channels).toEqual(['audit-log:list'])
  })

  it('listeleme tabloyu değiştirmez', () => {
    service.list(req())
    expect(db.prepare('SELECT COUNT(*) AS n FROM AuditLog').get()).toEqual({ n: 4 })
  })
})

describe('IPC kanalı', () => {
  const list = (): ((p: unknown) => Promise<unknown>) =>
    createIpcHandler('audit-log:list', (r) => service.list(r))

  it('varsayılanlarla çalışır (boş istek)', async () => {
    expect(await list()({})).toMatchObject({
      ok: true,
      data: { total: 4, page: 1, pageSize: 50 }
    })
  })

  it('geçersiz sayfa boyutu ve bilinmeyen alan VALIDATION_ERROR verir', async () => {
    expect(await list()({ pageSize: 0 })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(await list()({ pageSize: 1000 })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(await list()({ page: 0 })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(await list()({ sil: true })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
  })

  it('oturum yoksa UNAUTHORIZED iletilir', async () => {
    session.end()
    expect(await list()({})).toMatchObject({ ok: false, code: 'UNAUTHORIZED' })
  })
})

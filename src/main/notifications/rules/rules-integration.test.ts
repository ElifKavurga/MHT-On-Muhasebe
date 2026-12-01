import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { NotificationRecord } from '@shared/schemas/notification'
import { SessionStore } from '../../auth/session-store'
import { runMigrations } from '../../db/migration-runner'
import { loadMigrations } from '../../db/migrations-loader'
import { CashMovementService } from '../../services/cash-movement-service'
import { DashboardService } from '../../services/dashboard-service'
import { InvoiceService } from '../../services/invoice-service'
import { NotificationService } from '../../services/notification-service'
import { NOTIFICATION_RULES } from '../rules'

/**
 * S6-A4.2: kuralların gerçek veriyle çalışması: bildirimler ana sayfa blokları ile aynı listeden doğar,
 * koşul kalkınca kapanır, gün ilerledikçe önemi artar.
 */

let db: Database.Database
let session: SessionStore
let now: Date
let invoices: InvoiceService
let cash: CashMovementService
let notifications: NotificationService

const CUSTOMER = 1
const SUPPLIER = 2
const PEN = 1
const KASA = 1

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri A', 'CUSTOMER')").run()
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Tedarikçi B', 'SUPPLIER')").run()
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
  db.prepare(
    "INSERT INTO Product (name, code, unit, critical_stock_level) VALUES ('Kalem', 'K1', 'ADET', 5)"
  ).run()
  db.prepare("INSERT INTO Setting (key, value) VALUES ('allow_negative_stock', '1')").run()
  session = new SessionStore()
  session.start(1, 'elif')
  now = new Date('2026-12-01T09:00:00Z')
  invoices = new InvoiceService(db, session)
  cash = new CashMovementService(db, session)
  notifications = new NotificationService(db, session, {
    rules: NOTIFICATION_RULES,
    now: () => now
  })
})
afterEach(() => {
  db.close()
})

const open = (): NotificationRecord[] => notifications.list({ filter: 'open' }).items
const byRule = (code: string): NotificationRecord[] => open().filter((n) => n.ruleCode === code)

const invoice = (
  type: 'SALES' | 'PURCHASE',
  qty: number,
  issueDate: string,
  dueDate: string | null
): number =>
  invoices.create({
    type,
    accountPartyId: type === 'SALES' ? CUSTOMER : SUPPLIER,
    issueDate,
    dueDate,
    items: [{ productId: PEN, quantity: qty, unitPrice: 1_000, vatRate: 0 }]
  }).id

describe('kritik stok bildirimi', () => {
  it('stok seviyeye inince açılır, stok girince kendiliğinden kapanır', () => {
    invoice('PURCHASE', 8, '2026-11-01', '2026-12-30')
    expect(byRule('CRITICAL_STOCK')).toEqual([])
    invoice('SALES', 4, '2026-11-20', '2026-12-30') // 4 <= 5
    expect(byRule('CRITICAL_STOCK')).toMatchObject([
      {
        severity: 'WARNING',
        entityType: 'PRODUCT',
        entityId: PEN,
        title: 'Kritik stok: K1 · Kalem'
      }
    ])
    invoice('PURCHASE', 10, '2026-11-25', '2026-12-30') // 14 > 5
    expect(byRule('CRITICAL_STOCK')).toEqual([])
    expect(notifications.list({ filter: 'all' }).items.some((n) => n.resolvedAt !== null)).toBe(
      true
    )
  })

  it('pasif ürün için bildirim yok', () => {
    invoice('SALES', 2, '2026-11-20', null)
    expect(byRule('CRITICAL_STOCK')).toHaveLength(1)
    db.prepare('UPDATE Product SET is_active = 0').run()
    expect(byRule('CRITICAL_STOCK')).toEqual([])
  })
})

describe('vade bildirimi', () => {
  it('yaklaşan → geciken → 30 günden fazla: aynı bildirimin önemi artar ve yeniden okunmamış olur', () => {
    invoice('PURCHASE', 20, '2026-11-01', null)
    const id = invoice('SALES', 2, '2026-11-25', '2026-12-05')
    const first = byRule('INVOICE_DUE').find((n) => n.entityId === id)
    expect(first).toMatchObject({
      severity: 'INFO',
      title: expect.stringContaining('Yaklaşan tahsilat') as string
    })
    notifications.markAllRead()
    now = new Date('2026-12-10T09:00:00Z') // 5 gün gecikti
    const late = byRule('INVOICE_DUE').find((n) => n.entityId === id)
    expect(late).toMatchObject({ id: first?.id, severity: 'WARNING', readAt: null })
    expect(late?.title).toContain('Geciken tahsilat')
    notifications.markAllRead()
    now = new Date('2026-12-20T09:00:00Z') // 15 gün: önem aynı, okundu korunur
    expect(byRule('INVOICE_DUE').find((n) => n.entityId === id)?.readAt).not.toBeNull()
    now = new Date('2027-01-10T09:00:00Z') // 36 gün
    expect(byRule('INVOICE_DUE').find((n) => n.entityId === id)).toMatchObject({
      severity: 'CRITICAL',
      readAt: null
    })
  })

  it('tahsilat faturayı kapatınca bildirim kapanır; iptal de kapatır', () => {
    invoice('PURCHASE', 20, '2026-11-01', null)
    const paid = invoice('SALES', 1, '2026-11-01', '2026-11-20') // 1.000, gecikmiş
    const cancelled = invoice('SALES', 1, '2026-11-02', '2026-11-21')
    const ids = (): (number | null)[] => byRule('INVOICE_DUE').map((n) => n.entityId)
    expect(ids()).toEqual(expect.arrayContaining([paid, cancelled]))
    cash.createCollection({ accountPartyId: CUSTOMER, cashAccountId: KASA, amount: 1_000 })
    invoices.cancel({ id: cancelled })
    expect(ids()).not.toContain(paid)
    expect(ids()).not.toContain(cancelled)
  })

  it('pencere ayardan okunur', () => {
    invoice('PURCHASE', 20, '2026-11-01', null)
    const id = invoice('SALES', 1, '2026-11-25', '2026-12-20') // 19 gün kaldı
    expect(byRule('INVOICE_DUE').map((n) => n.entityId)).not.toContain(id)
    db.prepare("INSERT INTO Setting (key, value) VALUES ('dashboard.due_soon_days', '30')").run()
    expect(byRule('INVOICE_DUE').map((n) => n.entityId)).toContain(id)
  })
})

describe('ana sayfa ile aynı liste', () => {
  it('açık vade ve kritik stok bildirimleri ana sayfa bloklarıyla birebir aynı kayıtlar', () => {
    invoice('PURCHASE', 6, '2026-10-01', '2026-11-15') // 6 adet, alış gecikmiş
    invoice('SALES', 2, '2026-11-10', null) // stok 4 <= 5, vadesiz gecikmiş
    invoice('SALES', 1, '2026-11-28', '2026-12-04') // yaklaşan; stok 3
    invoice('SALES', 1, '2026-11-28', '2026-12-25') // pencere dışı
    const dashboard = new DashboardService(db, session, undefined, () => now)
    const dues = dashboard.getUpcomingDues()
    expect(dues.overdue.count + dues.upcoming.count).toBe(byRule('INVOICE_DUE').length)
    expect(
      byRule('INVOICE_DUE')
        .map((n) => n.entityId)
        .sort()
    ).toEqual(dues.items.map((d) => d.invoiceId).sort())
    const stock = dashboard.getCriticalStock()
    expect(byRule('CRITICAL_STOCK').map((n) => n.entityId)).toEqual(
      stock.items.map((s) => s.productId)
    )
  })
})

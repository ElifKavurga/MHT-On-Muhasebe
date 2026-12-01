import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { NotificationRecord } from '@shared/schemas/notification'
import { SessionStore } from '../../auth/session-store'
import { runMigrations } from '../../db/migration-runner'
import { loadMigrations } from '../../db/migrations-loader'
import { CashMovementService } from '../../services/cash-movement-service'
import { InvoiceService } from '../../services/invoice-service'
import { NotificationService } from '../../services/notification-service'
import { NOTIFICATION_RULES } from '../rules'

/** S6-A4.3: sıra dışı gider ve riskli tahsilat kurallarının gerçek veriyle çalışması. */

let db: Database.Database
let session: SessionStore
let now: Date
let invoices: InvoiceService
let cash: CashMovementService
let notifications: NotificationService

const CUSTOMER = 1
const SUPPLIER = 2

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare(
    "INSERT INTO AccountParty (name, type, credit_limit) VALUES ('Müşteri A', 'CUSTOMER', 10000)"
  ).run()
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Tedarikçi B', 'SUPPLIER')").run()
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
  db.prepare("INSERT INTO Product (name, critical_stock_level) VALUES ('Kalem', 0)").run()
  db.prepare("INSERT INTO Setting (key, value) VALUES ('allow_negative_stock', '1')").run()
  session = new SessionStore()
  session.start(1, 'elif')
  now = new Date('2026-12-15T09:00:00Z')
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

const byRule = (code: string): NotificationRecord[] =>
  notifications.list({ filter: 'open' }).items.filter((n) => n.ruleCode === code)

const invoice = (
  type: 'SALES' | 'PURCHASE',
  date: string,
  net: number,
  dueDate: string | null = null
): number =>
  invoices.create({
    type,
    accountPartyId: type === 'SALES' ? CUSTOMER : SUPPLIER,
    issueDate: date,
    dueDate,
    items: [{ productId: 1, quantity: 1, unitPrice: net, vatRate: 20 }]
  }).id

describe('sıra dışı gider (gerçek veri)', () => {
  it('bu ay alışları önceki 3 ayın ortalamasını aşınca açılır; KDV hariç sayılır; iptal düşer', () => {
    invoice('PURCHASE', '2026-09-10', 10_000)
    invoice('PURCHASE', '2026-10-10', 10_000)
    invoice('PURCHASE', '2026-11-10', 10_000)
    invoice('PURCHASE', '2026-12-01', 14_000) // %140: yok
    expect(byRule('UNUSUAL_EXPENSE')).toEqual([])
    const big = invoice('PURCHASE', '2026-12-05', 8_000) // 22.000: %220 kritik
    expect(byRule('UNUSUAL_EXPENSE')).toMatchObject([{ severity: 'CRITICAL', entityType: null }])
    expect(byRule('UNUSUAL_EXPENSE')[0]?.reason).toContain('KDV hariç 220,00 ₺')
    invoices.cancel({ id: big })
    expect(byRule('UNUSUAL_EXPENSE')).toEqual([])
  })

  it('satış faturaları gider sayılmaz; geçmiş yoksa sessiz', () => {
    invoice('SALES', '2026-12-02', 99_000)
    invoice('PURCHASE', '2026-12-03', 50_000)
    expect(byRule('UNUSUAL_EXPENSE')).toEqual([])
  })

  it('ay değişince bildirim kapanır, yeni ay kendi değerlendirmesini yapar', () => {
    invoice('PURCHASE', '2026-09-10', 10_000)
    invoice('PURCHASE', '2026-10-10', 10_000)
    invoice('PURCHASE', '2026-11-10', 10_000)
    invoice('PURCHASE', '2026-12-05', 30_000)
    expect(byRule('UNUSUAL_EXPENSE')).toHaveLength(1)
    now = new Date('2027-01-05T09:00:00Z') // Ocak: henüz alış yok
    expect(byRule('UNUSUAL_EXPENSE')).toEqual([])
  })
})

describe('riskli tahsilat (gerçek veri)', () => {
  it('net borç kredi limitini aşınca uyarı; tahsilatla limit altına inince kapanır', () => {
    invoice('SALES', '2026-12-01', 9_000, '2026-12-31') // 10.800 > 10.000
    expect(byRule('RISKY_COLLECTION')).toMatchObject([
      { severity: 'WARNING', entityType: 'ACCOUNT_PARTY', entityId: CUSTOMER }
    ])
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: 1,
      amount: 1_000,
      date: '2026-12-10'
    })
    expect(byRule('RISKY_COLLECTION')).toEqual([])
  })

  it('60 günü aşan gecikmiş alacak uyarı; limit aşımıyla birlikte kritik', () => {
    db.prepare('UPDATE AccountParty SET credit_limit = 0 WHERE id = ?').run(CUSTOMER)
    invoice('SALES', '2026-09-01', 1_000, '2026-10-01') // 75 gün gecikti
    expect(byRule('RISKY_COLLECTION')).toMatchObject([{ severity: 'WARNING' }])
    expect(byRule('RISKY_COLLECTION')[0]?.reason).toContain('en eski gecikme 75 gün')
    db.prepare('UPDATE AccountParty SET credit_limit = 500 WHERE id = ?').run(CUSTOMER)
    expect(byRule('RISKY_COLLECTION')).toMatchObject([{ severity: 'CRITICAL' }])
  })

  it('gecikme eşiği ayardan; alış faturası gecikmesi riskli tahsilat sayılmaz', () => {
    db.prepare('UPDATE AccountParty SET credit_limit = 0 WHERE id = ?').run(CUSTOMER)
    invoice('SALES', '2026-10-01', 1_000, '2026-11-05') // 40 gün
    invoice('PURCHASE', '2026-08-01', 1_000, '2026-08-10')
    expect(byRule('RISKY_COLLECTION')).toEqual([])
    db.prepare("INSERT INTO Setting (key, value) VALUES ('alerts.risky_overdue_days', '30')").run()
    expect(byRule('RISKY_COLLECTION').map((n) => n.entityId)).toEqual([CUSTOMER])
  })
})

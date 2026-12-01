import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { NotificationRecord } from '@shared/schemas/notification'
import { SessionStore } from '../../auth/session-store'
import { runMigrations } from '../../db/migration-runner'
import { loadMigrations } from '../../db/migrations-loader'
import { CashMovementService } from '../../services/cash-movement-service'
import { InvoicePaymentService } from '../../services/invoice-payment-service'
import { InvoiceService } from '../../services/invoice-service'
import { NotificationService } from '../../services/notification-service'
import { NOTIFICATION_RULES } from '../rules'

/**
 * S6-A4.5: kuralların sınır durumları (gerçek veriyle): kısmi ödeme, taslak, iptal, pasif kayıt, az
 * geçmiş veri ve stokun kart alanından değil hareketlerden okunması.
 */

let db: Database.Database
let session: SessionStore
let now: Date
let invoices: InvoiceService
let cash: CashMovementService
let notifications: NotificationService

const CUSTOMER = 1
const SUPPLIER = 2
const KASA = 1

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare(
    "INSERT INTO AccountParty (name, type, credit_limit) VALUES ('Müşteri A', 'CUSTOMER', 0)"
  ).run()
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Tedarikçi B', 'SUPPLIER')").run()
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
  db.prepare(
    "INSERT INTO Product (name, code, unit, critical_stock_level, stock_quantity) VALUES ('Kalem', 'K1', 'ADET', 5, 999)"
  ).run()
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
  notifications.list({ filter: 'open', pageSize: 100 }).items.filter((n) => n.ruleCode === code)

const invoice = (
  type: 'SALES' | 'PURCHASE',
  issueDate: string,
  dueDate: string | null,
  net: number,
  qty = 1
): number =>
  invoices.create({
    type,
    accountPartyId: type === 'SALES' ? CUSTOMER : SUPPLIER,
    issueDate,
    dueDate,
    items: [{ productId: 1, quantity: qty, unitPrice: net, vatRate: 0 }]
  }).id

const draft = (
  type: 'SALES' | 'PURCHASE',
  issueDate: string,
  dueDate: string | null,
  net: number
): void => {
  invoices.createDraft({
    type,
    accountPartyId: type === 'SALES' ? CUSTOMER : SUPPLIER,
    issueDate,
    dueDate,
    items: [{ productId: 1, quantity: 1, unitPrice: net, vatRate: 0 }]
  })
}

describe('vade kuralı sınır durumları', () => {
  it('kısmi ödenmiş faturada gerekçe kalan tutarı söyler; tamamlanınca kapanır', () => {
    const id = invoice('SALES', '2026-11-01', '2026-12-01', 10_000)
    new InvoicePaymentService(db, session).payInvoice({
      invoiceId: id,
      cashAccountId: KASA,
      amount: 4_000,
      date: '2026-12-05'
    })
    const [n] = byRule('INVOICE_DUE')
    expect(n?.reason).toContain('Kalan alacak 60,00 ₺')
    expect(n?.reason).toContain('14 gün gecikti')
    cash.createCollection({ accountPartyId: CUSTOMER, cashAccountId: KASA, amount: 6_000 })
    expect(byRule('INVOICE_DUE')).toEqual([])
  })

  it('taslak fatura vade bildirimi üretmez', () => {
    draft('SALES', '2026-11-01', '2026-11-10', 10_000)
    expect(byRule('INVOICE_DUE')).toEqual([])
  })
})

describe('riskli tahsilat sınır durumları', () => {
  it('pasif cari de değerlendirilir (alacak gerçektir)', () => {
    invoice('SALES', '2026-08-01', '2026-09-01', 5_000) // 105 gün
    db.prepare('UPDATE AccountParty SET is_active = 0 WHERE id = ?').run(CUSTOMER)
    expect(byRule('RISKY_COLLECTION').map((n) => n.entityId)).toEqual([CUSTOMER])
  })

  it('iptal edilen gecikmiş fatura ve taslak sayılmaz', () => {
    const id = invoice('SALES', '2026-08-01', '2026-09-01', 5_000)
    draft('SALES', '2026-08-02', '2026-09-02', 5_000)
    invoices.cancel({ id })
    expect(byRule('RISKY_COLLECTION')).toEqual([])
  })

  it('kısmi tahsilat gecikmiş tutarı düşürür; gerekçe kalanı söyler', () => {
    invoice('SALES', '2026-08-01', '2026-09-01', 5_000)
    cash.createCollection({ accountPartyId: CUSTOMER, cashAccountId: KASA, amount: 1_500 })
    expect(byRule('RISKY_COLLECTION')[0]?.reason).toContain('gecikmiş alacak 35,00 ₺')
  })
})

describe('sıra dışı gider sınır durumları', () => {
  it('taslak alış sayılmaz', () => {
    invoice('PURCHASE', '2026-09-10', null, 10_000)
    invoice('PURCHASE', '2026-10-10', null, 10_000)
    invoice('PURCHASE', '2026-11-10', null, 10_000)
    draft('PURCHASE', '2026-12-02', null, 90_000)
    expect(byRule('UNUSUAL_EXPENSE')).toEqual([])
  })

  it('az geçmiş veri: yalnızca bir önceki ayda alış varsa ortalama 3 aya bölünür, gerekçe bunu söyler', () => {
    invoice('PURCHASE', '2026-11-10', null, 30_000) // ortalama 10.000
    invoice('PURCHASE', '2026-12-02', null, 16_000) // %160
    const [n] = byRule('UNUSUAL_EXPENSE')
    expect(n?.severity).toBe('WARNING')
    expect(n?.reason).toContain('önceki 3 ayın (Eylül 2026 – Kasım 2026) ortalaması 100,00 ₺')
    expect(n?.reason).toContain('Oran %160')
  })
})

describe('kritik stok sınır durumları', () => {
  it('stok ürün kartındaki alandan değil hareketlerden okunur', () => {
    // Kartta 999 yazıyor ama hiç hareket yok: stok 0, seviye 5 → stok tükendi (kritik).
    expect(byRule('CRITICAL_STOCK')).toMatchObject([{ severity: 'CRITICAL', entityId: 1 }])
    invoice('PURCHASE', '2026-12-01', null, 100, 10)
    expect(byRule('CRITICAL_STOCK')).toEqual([])
  })

  it('iptal edilen satış stoğu geri verir, bildirim kapanır', () => {
    invoice('PURCHASE', '2026-12-01', null, 100, 10)
    const id = invoice('SALES', '2026-12-02', null, 200, 7) // 3 <= 5
    expect(byRule('CRITICAL_STOCK')).toHaveLength(1)
    invoices.cancel({ id })
    expect(byRule('CRITICAL_STOCK')).toEqual([])
  })
})

import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { CashMovementService } from './cash-movement-service'
import { InvoiceService } from './invoice-service'

let db: Database.Database
let invoices: InvoiceService
let cash: CashMovementService

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Cari', 'BOTH')").run()
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Diğer', 'CUSTOMER')").run()
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 1000)").run()
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
  const session = new SessionStore()
  session.start(1, 'elif')
  invoices = new InvoiceService(db, session)
  cash = new CashMovementService(db, session)
})
afterEach(() => {
  db.close()
})

const make = (type: 'SALES' | 'PURCHASE', date: string, party = 1) =>
  invoices.create({
    type,
    accountPartyId: party,
    issueDate: date,
    items: [{ productId: 1, quantity: 1, unitPrice: 10_000, vatRate: 20 }]
  })
const remaining = (): Record<number, number | null> =>
  Object.fromEntries(
    invoices.list({ page: 1, pageSize: 50 }).items.map((i) => [i.id, i.remainingAmount])
  )

describe('kalan bakiye', () => {
  it('tahsilat yoksa kalan fatura toplamıdır', () => {
    const a = make('SALES', '2026-01-01')
    expect(remaining()[a.id]).toBe(12_000)
  })

  it('tahsilat en eski onaylı faturadan başlayarak dağıtılır', () => {
    const a = make('SALES', '2026-01-01')
    const b = make('SALES', '2026-01-02')
    cash.createCollection({ accountPartyId: 1, cashAccountId: 1, amount: 15_000 })
    expect(remaining()).toEqual({ [a.id]: 0, [b.id]: 9_000 })
    expect(invoices.getById({ id: b.id }).remainingAmount).toBe(9_000)
  })

  it('satış tahsilatı alış faturasını etkilemez; ödeme alışı kapatır', () => {
    const sale = make('SALES', '2026-01-01')
    const buy = make('PURCHASE', '2026-01-02')
    cash.createCollection({ accountPartyId: 1, cashAccountId: 1, amount: 12_000 })
    expect(remaining()).toEqual({ [sale.id]: 0, [buy.id]: 12_000 })
    cash.createPayment({ accountPartyId: 1, cashAccountId: 1, amount: 5_000 })
    expect(remaining()[buy.id]).toBe(7_000)
  })

  it('başka carinin tahsilatı sayılmaz; iptal edilen fatura dağıtıma girmez', () => {
    const a = make('SALES', '2026-01-01')
    const b = make('SALES', '2026-01-02')
    const other = make('SALES', '2026-01-03', 2)
    invoices.cancel({ id: a.id })
    cash.createCollection({ accountPartyId: 1, cashAccountId: 1, amount: 4_000 })
    const r = remaining()
    expect(r[a.id]).toBeNull()
    expect(r[b.id]).toBe(8_000)
    expect(r[other.id]).toBe(12_000)
  })

  it('taslakta kalan boştur', () => {
    const draft = invoices.createDraft({
      type: 'SALES',
      accountPartyId: 1,
      issueDate: '2026-01-01',
      items: [{ productId: 1, quantity: 1, unitPrice: 1_000, vatRate: 20 }]
    })
    expect(remaining()[draft.id]).toBeNull()
  })
})

import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyReturnCredits } from '@shared/utils/invoice-remaining'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import type { AppError } from '../errors/app-error'
import { ReportRepository } from '../repositories/report-repository'
import { AccountMovementService } from './account-movement-service'
import { AgingService } from './aging-service'
import { InvoicePaymentService } from './invoice-payment-service'
import { InvoiceService } from './invoice-service'

let db: Database.Database
let session: SessionStore
let service: InvoiceService

const CUSTOMER = 1
const SUPPLIER = 2
const PRODUCT = 1

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const party = db.prepare('INSERT INTO AccountParty (name, type) VALUES (?, ?)')
  party.run('Müşteri', 'CUSTOMER')
  party.run('Tedarikçi', 'SUPPLIER')
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 100)").run()
  session = new SessionStore()
  session.start(1, 'elif')
  service = new InvoiceService(db, session)
})
afterEach(() => {
  db.close()
})

type Create = Parameters<InvoiceService['create']>[0]
const sale = (quantity = 4, unitPrice = 8_000): Create => ({
  type: 'SALES',
  accountPartyId: CUSTOMER,
  issueDate: '2026-03-02',
  items: [{ productId: PRODUCT, quantity, unitPrice, vatRate: 20 }]
})
const purchase = (quantity = 6): Create => ({
  type: 'PURCHASE',
  accountPartyId: SUPPLIER,
  issueDate: '2026-03-01',
  items: [{ productId: PRODUCT, quantity, unitPrice: 5_000, vatRate: 20 }]
})

const stock = (): number =>
  (db.prepare('SELECT stock_quantity AS s FROM Product WHERE id = ?').get(PRODUCT) as { s: number })
    .s
const balance = (id: number): number => {
  const r = db
    .prepare('SELECT borc_bakiye AS b, alacak_bakiye AS a FROM AccountParty WHERE id = ?')
    .get(id) as { b: number; a: number }
  return r.b - r.a
}
const movements = (invoiceId: number): unknown[] =>
  db
    .prepare(
      'SELECT movement_type AS t, debit_amount AS d, credit_amount AS c FROM AccountMovement WHERE invoice_id = ? ORDER BY id'
    )
    .all(invoiceId)
const thrown = (fn: () => unknown): AppError => {
  try {
    fn()
  } catch (e) {
    return e as AppError
  }
  throw new Error('hata bekleniyordu')
}
const giveBack = (sourceId: number, quantity: number, date = '2026-03-05') => {
  const source = service.getById({ id: sourceId })
  const item = source.items[0]
  if (!item) throw new Error('kalem yok')
  return service.createReturn({
    sourceInvoiceId: sourceId,
    issueDate: date,
    description: '',
    items: [{ sourceItemId: item.id, quantity }]
  })
}

describe('satış iadesi', () => {
  it('stoğa girer, cariyi alacaklandırır, ayrı numara serisi alır', () => {
    const original = service.create(sale()) // 4 x 8.000 + %20 = 38.400
    expect(stock()).toBe(96)
    expect(balance(CUSTOMER)).toBe(38_400)

    const ret = giveBack(original.id, 1)
    expect(ret).toMatchObject({
      isReturn: true,
      type: 'SALES',
      status: 'ISSUED',
      sourceInvoiceId: original.id,
      sourceInvoiceNumber: original.invoiceNumber,
      subtotal: 8_000,
      vatTotal: 1_600,
      grandTotal: 9_600,
      invoiceNumber: 'SIA-2026-0001'
    })
    expect(stock()).toBe(97)
    expect(balance(CUSTOMER)).toBe(28_800)
    expect(movements(ret.id)).toEqual([{ t: 'RETURN_SALES', d: 0, c: 9_600 }])
    expect(
      db.prepare('SELECT type, quantity FROM StockMovement WHERE invoice_id = ?').all(ret.id)
    ).toEqual([{ type: 'IN', quantity: 1 }])
    expect(service.getById({ id: original.id }).items[0]?.returnedQuantity).toBe(1)
    expect(service.getById({ id: original.id }).returnedAmount).toBe(9_600)
    expect(giveBack(original.id, 1).invoiceNumber).toBe('SIA-2026-0002')
  })

  it('kalan iade hakkını aşamaz; kısmi iadelerin toplamı kaynağı tam karşılar (yuvarlama)', () => {
    const original = service.create(sale(3, 3_333)) // 9.999 + KDV 2.000 = 11.999
    const err = thrown(() => giveBack(original.id, 4))
    expect(err.message).toMatch(/en fazla 3/)
    expect(err.fieldErrors).toHaveProperty(['items.0.quantity'])
    const total = [1, 1, 1].reduce((sum) => sum + giveBack(original.id, 1).grandTotal, 0)
    expect(total).toBe(original.grandTotal)
    expect(balance(CUSTOMER)).toBe(0)
    expect(thrown(() => giveBack(original.id, 1)).message).toMatch(/en fazla 0/)
  })

  it('iadeyi iptal etmek stoğu, cariyi ve iade hakkını geri verir; kaynak iade varken iptal edilemez', () => {
    const original = service.create(sale())
    const ret = giveBack(original.id, 2)
    expect(thrown(() => service.cancel({ id: original.id })).message).toMatch(/iade faturası var/)

    const cancelled = service.cancel({ id: ret.id })
    expect(cancelled.status).toBe('CANCELLED')
    expect(stock()).toBe(96)
    expect(balance(CUSTOMER)).toBe(38_400)
    expect(movements(ret.id)).toEqual([
      { t: 'RETURN_SALES', d: 0, c: 19_200 },
      { t: 'CANCEL', d: 19_200, c: 0 }
    ])
    expect(service.getById({ id: original.id }).items[0]?.returnedQuantity).toBe(0)
    // Numara yeniden kullanılmaz.
    expect(giveBack(original.id, 1).invoiceNumber).toBe('SIA-2026-0002')
    expect(service.cancel({ id: giveBack(original.id, 1).id }).status).toBe('CANCELLED')
  })

  it('kalan tutara mahsup edilir; dönem raporu ve yaşlandırma net çıkar', () => {
    const original = service.create(sale())
    giveBack(original.id, 1)
    expect(service.getById({ id: original.id }).remainingAmount).toBe(28_800)
    expect(service.getById({ id: giveBack(original.id, 1).id }).remainingAmount).toBeNull()

    const side = new ReportRepository(db).invoiceSide('SALES', {
      startDate: '2026-03-01',
      endDate: '2026-03-31'
    })
    expect(side).toMatchObject({ net: 16_000, vat: 3_200, gross: 19_200, invoiceCount: 1 })

    const aging = new AgingService(db, session).getAging({ asOfDate: '2026-03-31' })
    expect(aging.receivable.totals.total).toBe(19_200)
  })
})

describe('alış iadesi', () => {
  it('stoktan çıkar, cari alacağını düşürür; stok yetmezse engellenir', () => {
    const original = service.create(purchase()) // 6 x 5.000 + %20 = 36.000
    expect(balance(SUPPLIER)).toBe(-36_000)
    const ret = giveBack(original.id, 2)
    expect(ret).toMatchObject({ type: 'PURCHASE', isReturn: true, invoiceNumber: 'AIA-2026-0001' })
    expect(ret.grandTotal).toBe(12_000)
    expect(stock()).toBe(104)
    expect(balance(SUPPLIER)).toBe(-24_000)
    expect(movements(ret.id)).toEqual([{ t: 'RETURN_PURCHASE', d: 12_000, c: 0 }])

    db.prepare('UPDATE Product SET stock_quantity = 1 WHERE id = ?').run(PRODUCT)
    expect(thrown(() => giveBack(original.id, 2)).message).toMatch(/Stok yetersiz/)
    expect(giveBack(original.id, 1).grandTotal).toBe(6_000) // stok 1: yeterli

    const cancelled = service.cancel({ id: ret.id })
    expect(cancelled.status).toBe('CANCELLED')
    expect(stock()).toBe(2)
    expect(balance(SUPPLIER)).toBe(-30_000)
  })
})

describe('iade kuralları', () => {
  it('taslak, iptal edilmiş ve iade faturasına iade kesilemez; tarih kaynaktan önce olamaz', () => {
    const draft = service.createDraft(sale())
    const item = draft.items[0]
    expect(item).toBeDefined()
    expect(thrown(() => giveBack(draft.id, 1)).message).toMatch(/onaylı faturaya/)
    const original = service.create(sale())
    expect(thrown(() => giveBack(original.id, 1, '2026-03-01')).message).toMatch(/tarihinden önce/)
    const ret = giveBack(original.id, 1)
    expect(thrown(() => giveBack(ret.id, 1)).message).toMatch(/İade faturasına iade/)
    service.cancel({ id: ret.id })
    service.cancel({ id: original.id })
    expect(thrown(() => giveBack(original.id, 1)).message).toMatch(/onaylı faturaya/)
    session.end()
    expect(() => giveBack(original.id, 1)).toThrow()
  })

  it('iade tutarı kaynağın açık tutarını aşarsa fazlası avans olarak dağıtılır', () => {
    const invoices = [{ id: 1, partyId: 7, type: 'SALES', grandTotal: 100 }]
    const out = applyReturnCredits(invoices, new Map([[1, 80]]), new Map([[1, 50]]))
    expect(out.direct.get(1)).toBe(100)
    expect(out.extra.get('7:SALES')).toBe(30)
    const none = applyReturnCredits(invoices, new Map(), new Map([[1, 40]]))
    expect(none.direct.get(1)).toBe(40)
    expect(none.extra.size).toBe(0)
  })
})

describe('iade ve ödeme/cari detayı (S7-A3 doğrulaması)', () => {
  it('iade faturasına tahsilat girilemez; cari detayında açık fatura iadeyle azalır, iade listelenmez', () => {
    db.prepare("INSERT INTO CashAccount (name, type, balance) VALUES ('Kasa', 'CASH', 0)").run()
    const original = service.create(sale()) // 38.400
    const ret = giveBack(original.id, 1) // 9.600
    const payments = new InvoicePaymentService(db, session)
    const attempt = thrown(() =>
      payments.payInvoice({
        invoiceId: ret.id,
        cashAccountId: 1,
        amount: 100,
        date: '2026-03-06',
        description: ''
      })
    )
    expect(attempt.message).toMatch(/kalan tutarı yok/)
    expect(db.prepare('SELECT COUNT(*) AS n FROM CashMovement').get()).toEqual({ n: 0 })

    const detail = new AccountMovementService(db, session).getAccountPartyDetailWithSummary({
      accountPartyId: CUSTOMER
    })
    expect(detail.openInvoices).toHaveLength(1)
    expect(detail.openInvoices[0]).toMatchObject({ id: original.id, remainingAmount: 28_800 })
    expect(detail.summary.netBalance).toBe(28_800)
  })
})

import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AgingService } from './aging-service'
import { CashflowService } from './cashflow-service'
import { ChequeService } from './cheque-service'
import { InvoiceService } from './invoice-service'

/**
 * S7-A4.3: çek/senet, yaşlandırma ve nakit projeksiyonunda sayılır. Her adımdan sonra yaşlandırmadaki
 * alacak − borç toplamı, ham cari hareketlerinden hesaplanan net bakiyeye eşit olmalıdır.
 */

const TODAY = '2026-12-01'
const CUSTOMER = 1
const SUPPLIER = 2
const KASA = 1

let db: Database.Database
let session: SessionStore
let invoices: InvoiceService
let cheques: ChequeService
let aging: AgingService
let cashflow: CashflowService

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const party = db.prepare('INSERT INTO AccountParty (name, type) VALUES (?, ?)')
  party.run('Müşteri', 'CUSTOMER')
  party.run('Tedarikçi', 'SUPPLIER')
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 100)").run()
  session = new SessionStore()
  session.start(1, 'elif')
  invoices = new InvoiceService(db, session)
  cheques = new ChequeService(db, session)
  aging = new AgingService(db, session)
  cashflow = new CashflowService(db, session, () => new Date(`${TODAY}T09:00:00Z`))
})
afterEach(() => {
  db.close()
})

const sale = (amount: number): number =>
  invoices.create({
    type: 'SALES',
    accountPartyId: CUSTOMER,
    issueDate: '2026-10-01',
    dueDate: '2026-11-15',
    items: [{ productId: 1, quantity: 1, unitPrice: amount, vatRate: 0 }]
  }).id
const purchase = (amount: number): number =>
  invoices.create({
    type: 'PURCHASE',
    accountPartyId: SUPPLIER,
    issueDate: '2026-10-01',
    dueDate: '2026-12-10',
    items: [{ productId: 1, quantity: 1, unitPrice: amount, vatRate: 0 }]
  }).id
const cheque = (over: Partial<Parameters<ChequeService['create']>[0]> = {}) =>
  cheques.create({
    direction: 'RECEIVED',
    kind: 'CHEQUE',
    documentNumber: 'C-1',
    bankName: 'Ziraat',
    bankBranch: '',
    issueDate: '2026-11-01',
    dueDate: '2026-12-15',
    amount: 4_000,
    accountPartyId: CUSTOMER,
    description: '',
    ...over
  })

/** Ham hareketlerden net bakiye (borç − alacak). */
const net = (id: number): number =>
  (
    db
      .prepare(
        'SELECT COALESCE(SUM(debit_amount - credit_amount), 0) AS v FROM AccountMovement WHERE account_party_id = ?'
      )
      .get(id) as { v: number }
  ).v
const agingNet = (id: number, asOfDate = TODAY): number => {
  const r = aging.getAging({ asOfDate })
  const pick = (rows: { accountPartyId: number; total: number }[]): number =>
    rows.find((x) => x.accountPartyId === id)?.total ?? 0
  return pick(r.receivable.rows) - pick(r.payable.rows)
}
const expectConsistent = (): void => {
  for (const id of [CUSTOMER, SUPPLIER]) expect(agingNet(id)).toBe(net(id))
}

describe('yaşlandırma çek hareketlerini sayar', () => {
  it('alınan çek alacağı kapatır; karşılıksız çıkınca geri açar; iptalde de tutarlı', () => {
    sale(10_000)
    expect(agingNet(CUSTOMER)).toBe(10_000)
    const c = cheque()
    expect(agingNet(CUSTOMER)).toBe(6_000) // alacak 6.000'e düştü
    expectConsistent()

    cheques.transition({ id: c.id, to: 'BOUNCED', date: '2026-11-20' })
    expect(agingNet(CUSTOMER)).toBe(10_000)
    expectConsistent()

    const again = cheque({ documentNumber: 'C-2' })
    cheques.transition({ id: again.id, to: 'CANCELLED', date: '2026-11-21' })
    expect(agingNet(CUSTOMER)).toBe(10_000)
    expectConsistent()
  })

  it('tahsil cariyi değiştirmez; geçmiş tarihli rapor çek kaydından önceki durumu gösterir', () => {
    sale(10_000)
    const c = cheque() // düzenleme 2026-11-01
    cheques.transition({ id: c.id, to: 'COLLECTED', cashAccountId: KASA, date: '2026-12-02' })
    expect(agingNet(CUSTOMER)).toBe(6_000)
    expect(agingNet(CUSTOMER, '2026-10-20')).toBe(10_000) // çekten önce
    expectConsistent()
  })

  it('ciro: tedarikçi borcu azalır, müşteri alacağı kapalı kalır; karşılıksızda ikisi geri döner', () => {
    sale(10_000)
    purchase(7_000)
    const c = cheque({ amount: 5_000 })
    cheques.transition({ id: c.id, to: 'ENDORSED', endorsedPartyId: SUPPLIER, date: '2026-11-10' })
    expect(agingNet(SUPPLIER)).toBe(-2_000) // borcumuz 7.000 → 2.000
    expect(agingNet(CUSTOMER)).toBe(5_000)
    expectConsistent()
    cheques.transition({ id: c.id, to: 'BOUNCED', date: '2026-11-25' })
    expect(agingNet(SUPPLIER)).toBe(-7_000)
    expect(agingNet(CUSTOMER)).toBe(10_000)
    expectConsistent()
  })

  it('verilen çek alış borcunu kapatır; ödenince değişmez', () => {
    purchase(7_000)
    const c = cheque({ direction: 'ISSUED', accountPartyId: SUPPLIER, amount: 3_000 })
    expect(agingNet(SUPPLIER)).toBe(-4_000)
    cheques.transition({ id: c.id, to: 'PAID', cashAccountId: KASA, date: '2026-12-01' })
    expect(agingNet(SUPPLIER)).toBe(-4_000)
    expectConsistent()
  })
})

describe('nakit projeksiyonu çek/senedi sayar', () => {
  const items = () => cashflow.getProjection().days.flatMap((d) => d.items)

  it('portföydeki alınan çek vade gününe tahsilat, verilen çek ödeme olarak girer; fatura kalanı çift sayılmaz', () => {
    sale(10_000) // vadesi geçmiş fatura (overdue)
    cheque({ dueDate: '2026-12-15' })
    cheque({
      documentNumber: 'V-1',
      direction: 'ISSUED',
      accountPartyId: SUPPLIER,
      amount: 1_500,
      dueDate: '2026-12-20'
    })
    const p = cashflow.getProjection()
    expect(items().map((i) => [i.invoiceNumber, i.type, i.amount, i.invoiceId, i.dueDate])).toEqual(
      [
        ['Çek C-1', 'SALES', 4_000, null, '2026-12-15'],
        ['Çek V-1', 'PURCHASE', 1_500, null, '2026-12-20']
      ]
    )
    expect(p.totals).toMatchObject({ inflow: 4_000, outflow: 1_500 })
    // Faturanın kalanı 6.000 (çek 4.000'i kapattı); gecikmiş toplamda yalnızca kalan var.
    expect(p.overdue.receivable).toBe(6_000)
  })

  it('tahsil edilen, karşılıksız ve iptal çek projeksiyondan çıkar; ufuk dışı vade girmez; gecikmiş çek gecikmişlere yazılır', () => {
    const a = cheque({ documentNumber: 'A' })
    const b = cheque({ documentNumber: 'B' })
    const c = cheque({ documentNumber: 'C' })
    cheque({ documentNumber: 'FAR', dueDate: '2027-03-01' })
    cheque({ documentNumber: 'LATE', dueDate: '2026-11-20', amount: 900 })
    cheques.transition({ id: a.id, to: 'COLLECTED', cashAccountId: KASA, date: '2026-12-01' })
    cheques.transition({ id: b.id, to: 'BOUNCED' })
    cheques.transition({ id: c.id, to: 'CANCELLED' })
    const p = cashflow.getProjection()
    expect(items()).toEqual([])
    expect(p.overdue.receivable).toBe(900)
    expect(p.opening).toBe(4_000) // tahsil edilen çek kasada
  })
})

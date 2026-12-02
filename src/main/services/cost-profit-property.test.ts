import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { InvoiceService } from './invoice-service'
import { ReportService } from './report-service'

/**
 * S7-A5 doğrulaması: tohumlu rastgele alış, satış, iade ve iptal dizisinde ortalama maliyet ve brüt kâr,
 * servisten bağımsız yazılmış bir modelle (oracle) her adımda karşılaştırılır. Model aynı kuralları
 * ayrı koddan uygular: giriş ağırlıklı ortalamayı günceller (stok ≤ 0 ise giriş maliyeti), çıkış
 * değiştirmez; satış çıkışı o anki ortalamayı sabitler; satış iadesi/iptali satışın maliyetiyle girer.
 */

const PRODUCTS = [1, 2]
const ALL = { startDate: '2000-01-01', endDate: '2099-12-31' }

function rng(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Doc {
  id: number
  kind: 'sale' | 'purchase' | 'saleReturn' | 'purchaseReturn'
  product: number
  qty: number
  /** Satışta/iade çıkışında sabitlenen maliyet; girişte (alış) birim fiyat. */
  cost: number
  active: boolean
  /** İade için kaynak belge. */
  source?: Doc
  /** Aktif iade adedi. */
  returned: number
}

/** a / b yarım yukarı, tam sayı. */
const half = (a: number, b: number): number => Math.floor((2 * a + b) / (2 * b))

let db: Database.Database
let invoices: InvoiceService
let reports: ReportService

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const party = db.prepare('INSERT INTO AccountParty (name, type) VALUES (?, ?)')
  party.run('Müşteri', 'CUSTOMER')
  party.run('Tedarikçi', 'SUPPLIER')
  const p = db.prepare(
    'INSERT INTO Product (name, stock_quantity, average_cost) VALUES (?, 10, 100)'
  )
  p.run('A')
  p.run('B')
  db.prepare("INSERT INTO Setting (key, value) VALUES ('allow_negative_stock', '1')").run()
  const session = new SessionStore()
  session.start(1, 'elif')
  invoices = new InvoiceService(db, session)
  reports = new ReportService(db, session)
})
afterEach(() => {
  db.close()
})

function run(seed: number, steps: number): Record<Doc['kind'], number> {
  const rand = rng(seed)
  const pick = <T>(list: T[]): T | undefined => list[Math.floor(rand() * list.length)]
  const stock = new Map(PRODUCTS.map((p) => [p, 10]))
  const avg = new Map(PRODUCTS.map((p) => [p, 100]))
  const docs: Doc[] = []

  const stockIn = (product: number, qty: number, cost: number): void => {
    const onHand = stock.get(product) ?? 0
    const cur = avg.get(product) ?? 0
    avg.set(product, onHand <= 0 ? cost : half(onHand * cur + qty * cost, onHand + qty))
    stock.set(product, onHand + qty)
  }
  const stockOut = (product: number, qty: number): void => {
    stock.set(product, (stock.get(product) ?? 0) - qty)
  }
  const giveBack = (src: Doc, qty: number): Doc => {
    const item = invoices.getById({ id: src.id }).items[0]
    if (!item) throw new Error('kalem yok')
    const id = invoices.createReturn({
      sourceInvoiceId: src.id,
      issueDate: '2026-03-10',
      description: '',
      items: [{ sourceItemId: item.id, quantity: qty }]
    }).id
    src.returned += qty
    return {
      id,
      kind: src.kind === 'sale' ? 'saleReturn' : 'purchaseReturn',
      product: src.product,
      qty,
      cost: 0,
      active: true,
      source: src,
      returned: 0
    }
  }

  for (let step = 0; step < steps; step += 1) {
    const product = pick(PRODUCTS) ?? 1
    const roll = rand()
    const qty = 1 + Math.floor(rand() * 9)
    if (roll < 0.28) {
      const price = 100 + Math.floor(rand() * 900)
      const id = invoices.create({
        type: 'PURCHASE',
        accountPartyId: 2,
        issueDate: '2026-03-01',
        items: [{ productId: product, quantity: qty, unitPrice: price, vatRate: 20 }]
      }).id
      stockIn(product, qty, price)
      docs.push({ id, kind: 'purchase', product, qty, cost: price, active: true, returned: 0 })
    } else if (roll < 0.58) {
      const id = invoices.create({
        type: 'SALES',
        accountPartyId: 1,
        issueDate: '2026-03-02',
        items: [{ productId: product, quantity: qty, unitPrice: 1_000, vatRate: 20 }]
      }).id
      const cost = avg.get(product) ?? 0
      stockOut(product, qty)
      docs.push({ id, kind: 'sale', product, qty, cost, active: true, returned: 0 })
    } else if (roll < 0.74) {
      const src = pick(
        docs.filter(
          (d) => d.active && (d.kind === 'sale' || d.kind === 'purchase') && d.returned < d.qty
        )
      )
      if (!src) continue
      const r = 1 + Math.floor(rand() * (src.qty - src.returned))
      const doc = giveBack(src, r)
      if (src.kind === 'sale') {
        doc.cost = src.cost
        stockIn(src.product, r, src.cost)
      } else {
        doc.cost = avg.get(src.product) ?? 0
        stockOut(src.product, r)
      }
      docs.push(doc)
    } else {
      const target = pick(
        docs.filter(
          (d) => d.active && !((d.kind === 'sale' || d.kind === 'purchase') && d.returned > 0)
        )
      )
      if (!target) continue
      invoices.cancel({ id: target.id })
      target.active = false
      switch (target.kind) {
        case 'sale':
          stockIn(target.product, target.qty, target.cost)
          break
        case 'purchase':
          stockOut(target.product, target.qty)
          break
        case 'saleReturn':
          stockOut(target.product, target.qty)
          if (target.source) target.source.returned -= target.qty
          break
        case 'purchaseReturn':
          stockIn(target.product, target.qty, target.cost)
          if (target.source) target.source.returned -= target.qty
          break
      }
    }

    // Her adımda: stok ve ortalama maliyet modelle aynı.
    for (const p of PRODUCTS) {
      const row = db
        .prepare('SELECT stock_quantity s, average_cost a FROM Product WHERE id = ?')
        .get(p) as { s: number; a: number }
      expect({ product: p, step, stock: row.s, avg: row.a }).toEqual({
        product: p,
        step,
        stock: stock.get(p),
        avg: avg.get(p)
      })
    }
  }

  // Brüt kâr: aktif satışlar (net 1.000 × adet − maliyet × adet) − aktif satış iadeleri (aynı hesap).
  const expectProfit = (product: number | null): { net: number; cost: number } => {
    let net = 0
    let cost = 0
    for (const d of docs) {
      if (!d.active || (product !== null && d.product !== product)) continue
      if (d.kind === 'sale') {
        net += 1_000 * d.qty
        cost += d.cost * d.qty
      } else if (d.kind === 'saleReturn') {
        net -= 1_000 * d.qty
        cost -= d.cost * d.qty
      }
    }
    return { net, cost }
  }
  const total = expectProfit(null)
  const report = reports.getPeriodReport(ALL)
  expect(report.grossProfit).toEqual({
    salesNet: total.net,
    cost: total.cost,
    profit: total.net - total.cost,
    unknownNet: 0
  })
  expect(report.grossProfit.salesNet).toBe(report.income.net)
  const summary = reports.getProductSummary({ ...ALL, status: 'all' })
  for (const p of PRODUCTS) {
    const e = expectProfit(p)
    const row = summary.rows.find((r) => r.productId === p)
    expect(row).toMatchObject({ costKnownNet: e.net, cost: e.cost, grossProfit: e.net - e.cost })
  }
  expect(summary.totals.grossProfit).toBe(report.grossProfit.profit)
  const counts = { sale: 0, purchase: 0, saleReturn: 0, purchaseReturn: 0 }
  for (const d of docs) counts[d.kind] += 1
  return counts
}

describe('maliyet ve kâr: rastgele işlem dizisi (model karşılaştırması)', () => {
  it.each([1, 7, 42, 2026, 31415])('tohum %i: 80 işlem', (seed) => {
    const counts = run(seed, 80)
    // Dizi her işlem türünü gerçekten çalıştırmış olmalı (boş geçen test olmasın).
    expect(Object.values(counts).every((n) => n > 0)).toBe(true)
  })
})

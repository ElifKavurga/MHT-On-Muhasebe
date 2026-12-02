import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { InvoicePaymentService } from './invoice-payment-service'
import { InvoiceService } from './invoice-service'
import { QuickSaleService } from './quick-sale-service'
import { ReportService } from './report-service'

/**
 * S7-A6 doğrulaması: tohumlu rastgele hızlı satış dizisi (nakit/kart/veresiye, geçerli ve hatalı) servisten
 * bağımsız bir modelle karşılaştırılır: stok, kasa/banka bakiyeleri, cari bakiyeleri, fatura numarası
 * (boşluksuz, benzersiz), kalan tutar ve dönem geliri. Hatalı satış (stok yetersiz, yanlış hesap türü,
 * perakendeye veresiye, istemci fiyatı) hiçbir şey değiştirmez.
 */

const ALL = { startDate: '2000-01-01', endDate: '2099-12-31' }
const PRODUCTS = [
  { price: 1_999, vat: 20, stock: 40 },
  { price: 333, vat: 10, stock: 60 },
  { price: 12_050, vat: 1, stock: 25 }
]
const CASH = 1
const BANK = 2
const POS = 3
const CUSTOMER = 1

function rng(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const half = (a: number, b: number): number => Math.floor((2 * a + b) / (2 * b))

let db: Database.Database
let service: QuickSaleService
let invoices: InvoiceService
let reports: ReportService

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const acc = db.prepare('INSERT INTO CashAccount (name, type, balance) VALUES (?, ?, 0)')
  acc.run('Kasa', 'CASH')
  acc.run('Banka', 'BANK')
  acc.run('POS', 'POS')
  // Pasif hesaplar (4: kasa, 5: banka): kullanılamaz.
  db.prepare(
    "INSERT INTO CashAccount (name, type, balance, is_active) VALUES ('Pasif kasa', 'CASH', 0, 0)"
  ).run()
  db.prepare(
    "INSERT INTO CashAccount (name, type, balance, is_active) VALUES ('Pasif banka', 'BANK', 0, 0)"
  ).run()
  const p = db.prepare(
    'INSERT INTO Product (name, sale_price, vat_rate, stock_quantity) VALUES (?, ?, ?, ?)'
  )
  PRODUCTS.forEach((x, i) => p.run(`Ürün ${String(i)}`, x.price, x.vat, x.stock))
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Veresiyeci', 'CUSTOMER')").run()
  const session = new SessionStore()
  session.start(1, 'elif')
  invoices = new InvoiceService(db, session)
  service = new QuickSaleService(db, session, invoices, new InvoicePaymentService(db, session))
  reports = new ReportService(db, session)
})
afterEach(() => {
  db.close()
})

const snapshot = (): string =>
  JSON.stringify([
    db.prepare('SELECT id, balance FROM CashAccount ORDER BY id').all(),
    db.prepare('SELECT id, stock_quantity FROM Product ORDER BY id').all(),
    db.prepare('SELECT id, borc_bakiye, alacak_bakiye FROM AccountParty ORDER BY id').all(),
    db.prepare('SELECT COUNT(*) n FROM Invoice').get(),
    db.prepare('SELECT COUNT(*) n FROM Payment').get(),
    db.prepare('SELECT COUNT(*) n FROM AccountMovement').get(),
    db.prepare('SELECT COUNT(*) n FROM StockMovement').get()
  ])

function run(seed: number, steps: number): { ok: number; failed: number; methods: Set<string> } {
  const rand = rng(seed)
  const pick = (n: number): number => Math.floor(rand() * n)
  const stock = PRODUCTS.map((p) => p.stock)
  const cash = new Map([
    [CASH, 0],
    [BANK, 0],
    [POS, 0]
  ])
  let creditDebt = 0
  let subtotalSum = 0
  const numbers: string[] = []
  const methods = new Set<string>()
  let ok = 0
  let failed = 0

  for (let i = 0; i < steps; i++) {
    const lines = Array.from({ length: 1 + pick(3) }, () => ({
      productId: 1 + pick(3),
      quantity: 1 + pick(8)
    }))
    // Her 5. adım hatalı satış; türler sırayla döner (0: yanlış hesap türü, 1: veresiyede cari yok,
    // 2: istemci fiyatı, 3: pasif hesap, 4: veresiyede perakende cari). Yöntem türe uygun seçilir.
    const bad = i % 5 === 4 ? Math.floor(i / 5) % 5 : -1
    const anyMethod = (['CASH', 'CARD', 'CREDIT'] as const)[pick(3)] as 'CASH' | 'CARD' | 'CREDIT'
    const method =
      bad === 1 || bad === 4
        ? 'CREDIT'
        : bad === 0 || bad === 3
          ? anyMethod === 'CREDIT'
            ? 'CASH'
            : anyMethod
          : anyMethod
    let accountId: number | null =
      method === 'CASH' ? CASH : method === 'CARD' ? (pick(2) === 0 ? BANK : POS) : null
    let partyId: number | null = method === 'CREDIT' ? CUSTOMER : null
    if (bad === 0 && method !== 'CREDIT') accountId = method === 'CASH' ? BANK : CASH
    if (bad === 1) {
      partyId = null
      if (method === 'CREDIT') accountId = null
    }
    if (bad === 3 && method !== 'CREDIT') accountId = method === 'CASH' ? 4 : 5
    if (bad === 4 && method === 'CREDIT') {
      const r = db.prepare("SELECT id FROM AccountParty WHERE code = 'PERAKENDE'").get() as
        { id: number } | undefined
      partyId = r?.id ?? 999
    }
    const items: Record<string, number>[] = lines.map((l) => ({ ...l }))
    if (bad === 2 && items[0]) items[0].unitPrice = 1

    // Model: aynı ürün birleşir, kalem bazında KDV yuvarlanır.
    const merged = new Map<number, number>()
    for (const l of lines) merged.set(l.productId, (merged.get(l.productId) ?? 0) + l.quantity)
    const short = [...merged].some(([id, q]) => q > (stock[id - 1] ?? 0))
    // Etkili hata: yanlış hesap yalnızca nakit/kartta, perakendeye veresiye yalnızca veresiyede anlamlıdır.
    const effectiveBad =
      (bad === 0 && method !== 'CREDIT') ||
      (bad === 1 && method === 'CREDIT') ||
      bad === 2 ||
      (bad === 3 && method !== 'CREDIT') ||
      (bad === 4 && method === 'CREDIT')
    const mustFail = short || effectiveBad
    const before = snapshot()
    let result
    try {
      result = service.complete({
        items,
        method,
        cashAccountId: accountId,
        accountPartyId: partyId
      } as never)
    } catch {
      result = null
    }
    if (mustFail) {
      expect(result, `adım ${String(i)} reddedilmeli`).toBeNull()
      expect(snapshot()).toBe(before)
      failed += 1
      continue
    }
    expect(result, `adım ${String(i)} başarılı olmalı`).not.toBeNull()
    let sub = 0
    let vat = 0
    for (const [id, q] of merged) {
      const p = PRODUCTS[id - 1]
      if (!p) continue
      const base = p.price * q
      sub += base
      vat += half(base * p.vat, 100)
      stock[id - 1] = (stock[id - 1] ?? 0) - q
    }
    const total = sub + vat
    expect(result?.grandTotal).toBe(total)
    subtotalSum += sub
    if (accountId !== null && method !== 'CREDIT')
      cash.set(accountId, (cash.get(accountId) ?? 0) + total)
    else creditDebt += total
    numbers.push(result?.invoiceNumber ?? '')
    methods.add(method)
    ok += 1
  }

  // Kasa/banka, stok, cari ve numaralar modelle aynı.
  for (const [id, balance] of cash) {
    const row = db.prepare('SELECT balance FROM CashAccount WHERE id = ?').get(id) as {
      balance: number
    }
    expect(row.balance).toBe(balance)
  }
  const rows = db.prepare('SELECT stock_quantity AS s FROM Product ORDER BY id').all() as {
    s: number
  }[]
  expect(rows.map((r) => r.s)).toEqual(stock)
  const party = db
    .prepare('SELECT borc_bakiye - alacak_bakiye AS net FROM AccountParty WHERE id = ?')
    .get(CUSTOMER) as { net: number }
  expect(Math.abs(party.net)).toBe(creditDebt)
  const retail = db
    .prepare("SELECT borc_bakiye - alacak_bakiye AS net FROM AccountParty WHERE code = 'PERAKENDE'")
    .get() as { net: number } | undefined
  if (retail) expect(retail.net).toBe(0)
  expect(new Set(numbers).size).toBe(numbers.length)
  const seq = numbers.map((n) => Number(n.split('-').pop()))
  expect(seq).toEqual(seq.map((_, k) => k + 1))
  const open = (
    db.prepare("SELECT id FROM Invoice WHERE status = 'ISSUED'").all() as { id: number }[]
  )
    .map((r) => invoices.getById({ id: r.id }).remainingAmount ?? 0)
    .reduce((a, b) => a + b, 0)
  expect(open).toBe(creditDebt)
  expect(reports.getPeriodReport(ALL).income.net).toBe(subtotalSum)
  return { ok, failed, methods }
}

describe('hızlı satış: rastgele dizi (model karşılaştırması)', () => {
  it.each([1, 7, 42, 2026, 31415])('tohum %i: 60 satış denemesi', (seed) => {
    const r = run(seed, 60)
    // Dizi başarılı ve hatalı satışları ve üç yöntemi gerçekten çalıştırmış olmalı.
    expect(r.ok).toBeGreaterThan(10)
    expect(r.failed).toBeGreaterThan(0)
    expect(r.methods.size).toBe(3)
  })
})

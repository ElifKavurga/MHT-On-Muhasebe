import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AGING_BUCKETS, type AgingReport, type AgingRow } from '@shared/schemas/aging'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { InvoiceRepository } from '../repositories/invoice-repository'
import { AccountMovementService } from './account-movement-service'
import { AgingService } from './aging-service'
import { CashMovementService } from './cash-movement-service'
import { InvoicePaymentService } from './invoice-payment-service'
import { InvoiceService } from './invoice-service'
import { ReportService } from './report-service'

/**
 * S6-A3.4 / SRS S6-A3 kabul ölçütü: "Yaşlandırma toplamı cari bakiyelerle eşleşir."
 *
 * Tekrarlanabilir rastgele senaryo: 24 cari (müşteri, tedarikçi, ikisi; bazıları pasif), 2026 boyunca
 * tarih sırasıyla satış/alış faturası (vadeli, vadesiz), iptal, faturaya bağlı ödeme, faturaya bağlı
 * olmayan tahsilat/ödeme (fazla ödeme dahil). Her ay sonu ve rastgele günlerde, her cari için
 * yaşlandırmada alacak toplamı − borç toplamı, o güne kadarki cari hareketlerinden bu dosyada satır
 * satır hesaplanan net bakiyeye eşit olmalıdır. Bugün için ayrıca kart bakiyesi, cari detayı ve cari
 * özeti raporu ile karşılaştırılır.
 */

const TODAY = '2026-12-01'
const PARTIES = 24
const KASA = 1

let db: Database.Database
let session: SessionStore
let aging: AgingService

/** Tohumlu, tekrarlanabilir sözde rastgele sayı (mulberry32). */
function rng(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const dayOf = (n: number): string =>
  new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString().slice(0, 10)

/** Cari net bakiyesi (borç − alacak), ham hareket satırlarından, verilen güne kadar (dahil). */
function netsAsOf(asOf: string): Map<number, number> {
  const nets = new Map<number, number>()
  const rows = db
    .prepare(
      'SELECT account_party_id AS id, debit_amount AS d, credit_amount AS c, date FROM AccountMovement'
    )
    .all() as { id: number; d: number; c: number; date: string }[]
  for (const r of rows) if (r.date <= asOf) nets.set(r.id, (nets.get(r.id) ?? 0) + r.d - r.c)
  return nets
}

const sideTotal = (rows: AgingRow[], party: number): number =>
  rows.find((r) => r.accountPartyId === party)?.total ?? 0

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 0)").run()
  db.prepare("INSERT INTO Setting (key, value) VALUES ('allow_negative_stock', '1')").run()
  const party = db.prepare('INSERT INTO AccountParty (name, type, code) VALUES (?, ?, ?)')
  const types = ['CUSTOMER', 'SUPPLIER', 'BOTH'] as const
  for (let i = 1; i <= PARTIES; i++) party.run(`Cari ${String(i)}`, types[i % 3], `C${String(i)}`)
  session = new SessionStore()
  session.start(1, 'elif')
  aging = new AgingService(db, session)

  const invoices = new InvoiceService(db, session)
  const cash = new CashMovementService(db, session)
  const payments = new InvoicePaymentService(db, session)
  const remaining = new InvoiceRepository(db)
  const random = rng(20260601)
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T
  const typeOf = (id: number): (typeof types)[number] => types[id % 3] ?? 'BOTH'
  const issued: { id: number; party: number; type: 'SALES' | 'PURCHASE' }[] = []

  for (let day = 0; day < 334; day++) {
    const date = dayOf(day)
    // Gün ortası Türkiye saati: iptal ve varsayılan tarihli kayıtlar bu güne yazılır.
    vi.setSystemTime(new Date(`${date}T09:00:00Z`))
    const events = Math.floor(random() * 3)
    for (let e = 0; e < events; e++) {
      const p = 1 + Math.floor(random() * PARTIES)
      const kind = typeOf(p)
      const roll = random()
      if (roll < 0.45) {
        const type =
          kind === 'SUPPLIER'
            ? 'PURCHASE'
            : kind === 'CUSTOMER'
              ? 'SALES'
              : pick(['SALES', 'PURCHASE'] as const)
        const due = random() < 0.25 ? null : dayOf(day + pick([0, 7, 15, 30, 45, 60, 90]))
        const id = invoices.create({
          type,
          accountPartyId: p,
          issueDate: date,
          dueDate: due,
          items: [
            {
              productId: 1,
              quantity: 1 + Math.floor(random() * 4),
              unitPrice: 1_000 + Math.floor(random() * 50_000),
              vatRate: pick([0, 10, 20] as const)
            }
          ]
        }).id
        issued.push({ id, party: p, type })
      } else if (roll < 0.55 && issued.length > 0) {
        // Bağlı ödemesi olmayan bir faturayı iptal et.
        const candidate = pick(issued)
        const paid = db
          .prepare('SELECT COUNT(*) AS n FROM Payment WHERE invoice_id = ?')
          .get(candidate.id) as { n: number }
        const status = db.prepare('SELECT status FROM Invoice WHERE id = ?').get(candidate.id) as {
          status: string
        }
        if (paid.n === 0 && status.status === 'ISSUED') invoices.cancel({ id: candidate.id })
      } else if (roll < 0.7 && issued.length > 0) {
        // Faturaya bağlı kısmi/tam ödeme (kalanı aşmadan).
        const candidate = pick(issued)
        const status = db.prepare('SELECT status FROM Invoice WHERE id = ?').get(candidate.id) as {
          status: string
        }
        const left = remaining.remainingByInvoice([candidate.party]).get(candidate.id) ?? 0
        if (status.status === 'ISSUED' && left > 0) {
          payments.payInvoice({
            invoiceId: candidate.id,
            cashAccountId: KASA,
            amount: Math.max(1, Math.floor(left * pick([0.3, 0.5, 1]))),
            date
          })
        }
      } else {
        // Faturaya bağlı olmayan tahsilat/ödeme; bazen fazla (avans).
        const amount = 500 + Math.floor(random() * 40_000)
        if (kind !== 'SUPPLIER' && random() < 0.6) {
          cash.createCollection({ accountPartyId: p, cashAccountId: KASA, amount, date })
        } else if (kind !== 'CUSTOMER') {
          cash.createPayment({ accountPartyId: p, cashAccountId: KASA, amount, date })
        }
      }
    }
  }
  db.prepare('UPDATE AccountParty SET is_active = 0 WHERE id IN (5, 11, 17)').run()
  vi.setSystemTime(new Date(`${TODAY}T09:00:00Z`))
})

afterEach(() => {
  db.close()
  vi.useRealTimers()
})

const asOfDates = (): string[] => {
  const random = rng(7)
  const monthEnds = Array.from({ length: 11 }, (_, m) =>
    new Date(Date.UTC(2026, m + 1, 0)).toISOString().slice(0, 10)
  )
  const randomDays = Array.from({ length: 8 }, () => dayOf(Math.floor(random() * 334)))
  return ['2025-12-31', ...monthEnds, ...randomDays, TODAY]
}

describe('yaşlandırma toplamı = cari bakiyeler', () => {
  it('senaryo yeterince çeşitli (iptal, bağlı ödeme, avans, iki taraflı cari var)', () => {
    const count = (sql: string): number => (db.prepare(sql).get() as { n: number }).n
    expect(count("SELECT COUNT(*) AS n FROM Invoice WHERE status = 'ISSUED'")).toBeGreaterThan(80)
    expect(count("SELECT COUNT(*) AS n FROM Invoice WHERE status = 'CANCELLED'")).toBeGreaterThan(5)
    expect(count('SELECT COUNT(*) AS n FROM Payment')).toBeGreaterThan(10)
    expect(count('SELECT COUNT(*) AS n FROM Invoice WHERE due_date IS NULL')).toBeGreaterThan(5)
    const r = aging.getAging({ asOfDate: TODAY })
    expect(r.receivable.totals.advance + r.payable.totals.advance).toBeGreaterThan(0)
    expect(r.receivable.rows.some((x) => x.buckets.d90plus > 0)).toBe(true)
  })

  it('her rapor tarihinde, her cari için alacak toplamı − borç toplamı = o güne kadarki net bakiye', () => {
    for (const asOfDate of asOfDates()) {
      const r: AgingReport = aging.getAging({ asOfDate })
      const nets = netsAsOf(asOfDate)
      for (let p = 1; p <= PARTIES; p++) {
        const fromAging = sideTotal(r.receivable.rows, p) - sideTotal(r.payable.rows, p)
        expect([asOfDate, p, fromAging]).toEqual([asOfDate, p, nets.get(p) ?? 0])
      }
      // Genel toplam = tüm carilerin net bakiyelerinin toplamı.
      const totalNet = [...nets.values()].reduce((a, b) => a + b, 0)
      expect([asOfDate, r.receivable.totals.total - r.payable.totals.total]).toEqual([
        asOfDate,
        totalNet
      ])
    }
  })

  it('her satırda dilimler − avans = toplam; taraf toplamları satırların toplamı', () => {
    for (const asOfDate of asOfDates()) {
      const r = aging.getAging({ asOfDate })
      for (const side of [r.receivable, r.payable]) {
        for (const row of side.rows) {
          const open = AGING_BUCKETS.reduce((s, b) => s + row.buckets[b], 0)
          expect(row.total).toBe(open - row.advance)
        }
        for (const b of AGING_BUCKETS) {
          expect(side.totals[b]).toBe(side.rows.reduce((s, x) => s + x.buckets[b], 0))
        }
        expect(side.totals.total).toBe(side.rows.reduce((s, x) => s + x.total, 0))
      }
    }
  })

  it('bugün: kart bakiyesi, cari detayı ve cari özeti dönem sonu ile aynı', () => {
    const r = aging.getAging({ asOfDate: TODAY })
    const detail = new AccountMovementService(db, session)
    const summary = new ReportService(db, session).getPartySummary({
      startDate: '2000-01-01',
      endDate: TODAY,
      status: 'all'
    })
    const cards = db
      .prepare('SELECT id, borc_bakiye - alacak_bakiye AS net FROM AccountParty')
      .all() as { id: number; net: number }[]
    for (const card of cards) {
      const fromAging = sideTotal(r.receivable.rows, card.id) - sideTotal(r.payable.rows, card.id)
      expect([card.id, fromAging]).toEqual([card.id, card.net])
      expect(
        detail.getAccountPartyDetailWithSummary({ accountPartyId: card.id }).summary.netBalance
      ).toBe(fromAging)
      expect(summary.rows.find((x) => x.accountPartyId === card.id)?.closing ?? 0).toBe(fromAging)
    }
  })

  it('bugün: açık fatura kalanları fatura listesindeki kalan tutarla aynı', () => {
    const r = aging.getAging({ asOfDate: TODAY })
    const remaining = new InvoiceRepository(db).remainingByInvoice(
      Array.from({ length: PARTIES }, (_, i) => i + 1)
    )
    const invoices = db
      .prepare("SELECT id, account_party_id AS party, type FROM Invoice WHERE status = 'ISSUED'")
      .all() as { id: number; party: number; type: 'SALES' | 'PURCHASE' }[]
    for (const [side, type] of [
      [r.receivable, 'SALES'],
      [r.payable, 'PURCHASE']
    ] as const) {
      for (let p = 1; p <= PARTIES; p++) {
        const listed = invoices
          .filter((i) => i.party === p && i.type === type)
          .reduce((s, i) => s + (remaining.get(i.id) ?? 0), 0)
        const row = side.rows.find((x) => x.accountPartyId === p)
        const open = row ? AGING_BUCKETS.reduce((s, b) => s + row.buckets[b], 0) : 0
        expect([type, p, open]).toEqual([type, p, listed])
      }
    }
  })
})

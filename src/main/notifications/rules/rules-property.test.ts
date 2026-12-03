import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isCriticalStock } from '@shared/schemas/product-summary'
import { addDays, daysBetween } from '@shared/utils/period'
import { SessionStore } from '../../auth/session-store'
import { runMigrations } from '../../db/migration-runner'
import { loadMigrations } from '../../db/migrations-loader'
import { InvoiceRepository } from '../../repositories/invoice-repository'
import { CashMovementService } from '../../services/cash-movement-service'
import { InvoicePaymentService } from '../../services/invoice-payment-service'
import { InvoiceService } from '../../services/invoice-service'
import { NotificationService } from '../../services/notification-service'
import { NotificationEvaluator } from '../evaluator'
import { NOTIFICATION_RULES } from '../rules'

/**
 * S6-A4.5: uyarı kurallarının değişmezleri, tekrarlanabilir rastgele bir yıl boyunca.
 *
 * Gün gün işlem (alış, satış, iptal, faturaya bağlı/bağlı olmayan tahsilat ve ödeme, ürün ve cari
 * pasife alma, kredi limiti değişikliği) yapılır; her ayın 1'inde ve 15'inde bildirimler değerlendirilir.
 * Her değerlendirmede:
 * - açık bildirim kümesi her kural için ham tablolardan bu dosyada ayrıca hesaplanan kümeyle aynıdır;
 * - hemen ikinci değerlendirme hiçbir şey eklemez, güncellemez, kapatmaz (tekrarlanabilirlik);
 * - açık bildirim anahtarları tekildir, her bildirimin başlığı ve gerekçesi doludur, ilgili kayıt vardır;
 * - kapanan bildirim bir daha açılmaz (aynı koşul yeniden oluşursa yeni satır açılır).
 */

const KASA = 1
const PARTIES = 12
const PRODUCTS = 8
const DEFAULTS = { soonDays: 7, overdueDays: 60, warnPct: 150, months: 3 }

let db: Database.Database
let session: SessionStore
let now: Date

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

const all = <T>(sql: string, ...params: unknown[]): T[] => db.prepare(sql).all(...params) as T[]

/** Kuralların beklenen açık anahtar kümesi, ham satırlardan. */
function expected(today: string): Record<string, Set<string>> {
  // Kritik stok: aktif ürün, stok hareket satırlarının toplamı.
  const stock = new Map<number, number>()
  for (const m of all<{ product_id: number; type: string; quantity: number }>(
    'SELECT product_id, type, quantity FROM StockMovement'
  )) {
    stock.set(
      m.product_id,
      (stock.get(m.product_id) ?? 0) + (m.type === 'IN' ? m.quantity : -m.quantity)
    )
  }
  const critical = new Set(
    all<{ id: number; level: number }>(
      'SELECT id, critical_stock_level AS level FROM Product WHERE is_active = 1'
    )
      .filter((p) => isCriticalStock(stock.get(p.id) ?? 0, p.level))
      .map((p) => `CRITICAL_STOCK:${String(p.id)}`)
  )

  // Vade: açık onaylı fatura, kalan > 0 (fatura listesi kuralı), vade (yoksa düzenleme) ≤ bugün + 7.
  const issued = all<{ id: number; party: number; type: string; due: string }>(
    `SELECT id, account_party_id AS party, type, COALESCE(due_date, issue_date) AS due
       FROM Invoice WHERE status = 'ISSUED'`
  )
  const remaining = new InvoiceRepository(db).remainingByInvoice(
    Array.from({ length: PARTIES }, (_, i) => i + 1)
  )
  const due = new Set(
    issued
      .filter((i) => (remaining.get(i.id) ?? 0) > 0 && i.due <= addDays(today, DEFAULTS.soonDays))
      .map((i) => `INVOICE_DUE:${String(i.id)}`)
  )

  // Riskli tahsilat: net borç (ham hareketler) > limit > 0, veya 60 günü aşan kalanı olan satış.
  const net = new Map<number, number>()
  for (const m of all<{ p: number; d: number; c: number }>(
    'SELECT account_party_id AS p, debit_amount AS d, credit_amount AS c FROM AccountMovement'
  )) {
    net.set(m.p, (net.get(m.p) ?? 0) + m.d - m.c)
  }
  const longOverdue = new Set(
    issued
      .filter(
        (i) =>
          i.type === 'SALES' &&
          (remaining.get(i.id) ?? 0) > 0 &&
          -daysBetween(today, i.due) > DEFAULTS.overdueDays
      )
      .map((i) => i.party)
  )
  const risky = new Set(
    all<{ id: number; limit: number }>('SELECT id, credit_limit AS "limit" FROM AccountParty')
      .filter((p) => (p.limit > 0 && (net.get(p.id) ?? 0) > p.limit) || longOverdue.has(p.id))
      .map((p) => `RISKY_COLLECTION:${String(p.id)}`)
  )

  // Sıra dışı gider: bu ay ve önceki 3 tam ay alış (KDV hariç) toplamları.
  const month = today.slice(0, 7)
  const monthsBack = (k: number): string => {
    const d = new Date(`${month}-01T00:00:00Z`)
    d.setUTCMonth(d.getUTCMonth() - k)
    return d.toISOString().slice(0, 7)
  }
  const purchase = (m: string): number =>
    all<{ t: number | null }>(
      `SELECT SUM(subtotal) AS t FROM Invoice
        WHERE type = 'PURCHASE' AND status = 'ISSUED' AND substr(issue_date, 1, 7) = ?`,
      m
    )[0]?.t ?? 0
  const current = purchase(month)
  const previous = [1, 2, 3].reduce((s, k) => s + purchase(monthsBack(k)), 0)
  const unusual = new Set(
    previous > 0 && current > 0 && current * DEFAULTS.months * 100 > previous * DEFAULTS.warnPct
      ? [`UNUSUAL_EXPENSE:${month}`]
      : []
  )

  return {
    CRITICAL_STOCK: critical,
    INVOICE_DUE: due,
    RISKY_COLLECTION: risky,
    UNUSUAL_EXPENSE: unusual
  }
}

interface OpenRow {
  rule_code: string
  dedupe_key: string
  title: string
  reason: string
  entity_type: string | null
  entity_id: number | null
}

const ENTITY_TABLE: Record<string, string> = {
  PRODUCT: 'Product',
  INVOICE: 'Invoice',
  ACCOUNT_PARTY: 'AccountParty',
  CASH_ACCOUNT: 'CashAccount'
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
  db.prepare("INSERT INTO Setting (key, value) VALUES ('allow_negative_stock', '1')").run()
  session = new SessionStore()
  session.start(1, 'elif')
})
afterEach(() => {
  db.close()
  vi.useRealTimers()
})

describe('uyarı kurallarının değişmezleri (rastgele bir yıl)', () => {
  it('her değerlendirmede açık bildirimler beklenen kümeyle aynı; ikinci tur değişiklik yapmaz', () => {
    const random = rng(4242)
    const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T
    const types = ['CUSTOMER', 'SUPPLIER', 'BOTH'] as const
    const party = db.prepare('INSERT INTO AccountParty (name, type, credit_limit) VALUES (?, ?, ?)')
    for (let i = 1; i <= PARTIES; i++) {
      party.run(
        `Cari ${String(i)}`,
        types[i % 3],
        random() < 0.5 ? 0 : 20_000 + Math.floor(random() * 80_000)
      )
    }
    const product = db.prepare('INSERT INTO Product (name, critical_stock_level) VALUES (?, ?)')
    for (let i = 1; i <= PRODUCTS; i++) product.run(`Ürün ${String(i)}`, pick([0, 0, 3, 5, 10]))

    const invoices = new InvoiceService(db, session)
    const cash = new CashMovementService(db, session)
    const payments = new InvoicePaymentService(db, session)
    const notifications = new NotificationService(db, session, {
      rules: NOTIFICATION_RULES,
      now: () => now
    })
    const second = new NotificationEvaluator(db, {
      rules: NOTIFICATION_RULES,
      now: () => now,
      context: () => ({ today: now.toISOString().slice(0, 10), setting: () => null })
    })
    const resolvedSeen = new Set<number>()
    const issued: { id: number; party: number }[] = []
    let evaluations = 0
    const seenRules = new Set<string>()

    for (let day = 0; day < 365; day++) {
      const date = dayOf(day)
      now = new Date(`${date}T09:00:00Z`)
      vi.setSystemTime(now)
      for (let e = Math.floor(random() * 3); e > 0; e--) {
        const p = 1 + Math.floor(random() * PARTIES)
        const kind = types[p % 3] ?? 'BOTH'
        const roll = random()
        const active = all<{ id: number }>('SELECT id FROM Product WHERE is_active = 1').map(
          (r) => r.id
        )
        if (roll < 0.45 && active.length > 0) {
          const type =
            kind === 'SUPPLIER'
              ? 'PURCHASE'
              : kind === 'CUSTOMER'
                ? 'SALES'
                : pick(['SALES', 'PURCHASE'] as const)
          const id = invoices.create({
            type,
            accountPartyId: p,
            issueDate: date,
            dueDate: random() < 0.3 ? null : addDays(date, pick([0, 5, 10, 30, 45, 90])),
            items: [
              {
                productId: pick(active),
                quantity: 1 + Math.floor(random() * (type === 'PURCHASE' ? 12 : 5)),
                unitPrice: 500 + Math.floor(random() * 20_000),
                vatRate: pick([0, 10, 20] as const)
              }
            ]
          }).id
          issued.push({ id, party: p })
        } else if (roll < 0.52 && issued.length > 0) {
          const c = pick(issued)
          const paid =
            all<{ n: number }>('SELECT COUNT(*) AS n FROM Payment WHERE invoice_id = ?', c.id)[0]
              ?.n ?? 0
          const status = all<{ s: string }>('SELECT status AS s FROM Invoice WHERE id = ?', c.id)[0]
            ?.s
          if (paid === 0 && status === 'ISSUED') invoices.cancel({ id: c.id })
        } else if (roll < 0.66 && issued.length > 0) {
          const c = pick(issued)
          const status = all<{ s: string }>('SELECT status AS s FROM Invoice WHERE id = ?', c.id)[0]
            ?.s
          const left = new InvoiceRepository(db).remainingByInvoice([c.party]).get(c.id) ?? 0
          if (status === 'ISSUED' && left > 0) {
            payments.payInvoice({
              invoiceId: c.id,
              cashAccountId: KASA,
              amount: Math.max(1, Math.floor(left * pick([0.4, 1]))),
              date
            })
          }
        } else if (roll < 0.9) {
          const amount = 500 + Math.floor(random() * 30_000)
          if (kind !== 'SUPPLIER')
            cash.createCollection({ accountPartyId: p, cashAccountId: KASA, amount, date })
          else cash.createPayment({ accountPartyId: p, cashAccountId: KASA, amount, date })
        } else if (roll < 0.95) {
          db.prepare('UPDATE Product SET is_active = 1 - is_active WHERE id = ?').run(
            1 + Math.floor(random() * PRODUCTS)
          )
        } else {
          db.prepare('UPDATE AccountParty SET credit_limit = ? WHERE id = ?').run(
            pick([0, 10_000, 50_000]),
            p
          )
        }
      }

      if (!date.endsWith('-01') && !date.endsWith('-15')) continue
      evaluations++
      notifications.unreadCount() // değerlendirir
      expect([date, second.run()]).toEqual([
        date,
        { created: 0, updated: 0, resolved: 0, failedRules: [] }
      ])

      const open = all<OpenRow>('SELECT * FROM Notification WHERE resolved_at IS NULL')
      const keys = open.map((n) => n.dedupe_key)
      expect(new Set(keys).size).toBe(keys.length)
      for (const n of open) {
        seenRules.add(n.rule_code)
        expect(n.title.trim()).not.toBe('')
        expect(n.reason.trim()).not.toBe('')
        if (n.entity_type !== null) {
          const table = ENTITY_TABLE[n.entity_type] ?? ''
          expect(all(`SELECT 1 FROM ${table} WHERE id = ?`, n.entity_id)).toHaveLength(1)
        }
      }
      const want = expected(date)
      for (const [rule, keySet] of Object.entries(want)) {
        const got = new Set(open.filter((n) => n.rule_code === rule).map((n) => n.dedupe_key))
        expect([date, rule, [...got].sort()]).toEqual([date, rule, [...keySet].sort()])
      }
      // Kapanan bildirim yeniden açılmaz.
      for (const r of all<{ id: number }>(
        'SELECT id FROM Notification WHERE resolved_at IS NOT NULL'
      )) {
        resolvedSeen.add(r.id)
      }
      for (const n of all<{ id: number }>(
        'SELECT id FROM Notification WHERE resolved_at IS NULL'
      )) {
        expect(resolvedSeen.has(n.id)).toBe(false)
      }
    }

    // Senaryo yeterince çeşitli: dört kural da en az bir kez bildirim üretti, kapanma oldu.
    expect(evaluations).toBe(24)
    expect([...seenRules].sort()).toEqual([
      'CRITICAL_STOCK',
      'INVOICE_DUE',
      'RISKY_COLLECTION',
      'UNUSUAL_EXPENSE'
    ])
    expect(resolvedSeen.size).toBeGreaterThan(10)
    // Tek başına ~1,5 sn; tüm testler paralel koşarken 5 sn sınırını aşabiliyor.
  }, 30_000)
})

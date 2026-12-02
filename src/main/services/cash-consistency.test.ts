import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type IpcChannel, type IpcRequest, ipcContract } from '@shared/ipc/contract'
import type { CashDayReport } from '@shared/schemas/cash-day'
import { addDays } from '@shared/utils/period'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { createIpcHandler } from '../ipc/handler'
import { InvoiceRepository } from '../repositories/invoice-repository'
import { CashAccountService } from './cash-account-service'
import { CashDayService } from './cash-day-service'
import { CashMovementService } from './cash-movement-service'
import { CashflowService } from './cashflow-service'
import { DashboardService } from './dashboard-service'
import { DemoService } from './demo-service'
import { InvoicePaymentService } from './invoice-payment-service'
import { InvoiceService } from './invoice-service'

/**
 * S6-A5.4: nakit projeksiyonu ve gün sonu kasa raporu tutarlılık testleri.
 *
 * 1) Demo veri: projeksiyonun 0. günü = kasa/banka toplamı = gün sonu raporunun bugünkü kapanışı;
 *    30 günlük planlı giriş/çıkış = vadesi o aralıktaki açık faturaların fatura listesindeki kalanı.
 * 2) Tohumlu rastgele yıl (4 hesap, açılış, tahsilat, ödeme, fatura ödemesi, virman, carisiz hareket):
 *    her gün kapanış = ertesi gün açılış, virman toplamı değiştirmez, kapanış = ham hareketlerden
 *    türeyen bakiye; son gün kapanış = kayıtlı hesap bakiyesi.
 * 3) Kanal: oturumsuz istek, geçersiz tarih ve hesap.
 */

const TODAY = '2026-12-01'
const NOW = new Date(`${TODAY}T09:00:00Z`)

let db: Database.Database
let session: SessionStore

const input = <C extends IpcChannel>(channel: C, raw: unknown): IpcRequest<C> =>
  ipcContract[channel].request.parse(raw) as IpcRequest<C>
const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0)

/** Hesabın verilen güne kadarki (dahil) bakiyesi, ham hareket satırlarından. */
function derived(accountId: number | null, upTo: string): number {
  return (
    db
      .prepare(
        `SELECT COALESCE(SUM(CASE type WHEN 'IN' THEN amount ELSE -amount END), 0) AS n
         FROM CashMovement WHERE date <= ? AND (? IS NULL OR cash_account_id = ?)`
      )
      .get(upTo, accountId, accountId) as { n: number }
  ).n
}

/** Açık onaylı faturalar: fatura listesindeki kalan, vade (yoksa düzenlenme günü). */
function openInvoices(): { id: number; type: string; due: string; left: number }[] {
  const listed = new InvoiceService(db, session).list(
    input('invoice:list', { status: 'ISSUED', pageSize: 100 })
  )
  const pages = Math.ceil(listed.total / 100)
  const items = [...listed.items]
  for (let p = 2; p <= pages; p++) {
    items.push(
      ...new InvoiceService(db, session).list(
        input('invoice:list', { status: 'ISSUED', page: p, pageSize: 100 })
      ).items
    )
  }
  const rows = db
    .prepare("SELECT id, type, issue_date, due_date FROM Invoice WHERE status = 'ISSUED'")
    .all() as { id: number; type: string; issue_date: string; due_date: string | null }[]
  const left = new Map(items.map((i) => [i.id, i.remainingAmount ?? 0]))
  return rows
    .map((r) => ({
      id: r.id,
      type: r.type,
      due: r.due_date ?? r.issue_date,
      left: left.get(r.id) ?? 0
    }))
    .filter((r) => r.left > 0)
}

afterEach(() => {
  db.close()
  vi.useRealTimers()
})

describe('demo veri: projeksiyon ↔ kasa/banka ↔ gün sonu ↔ açık faturalar', () => {
  let cashflow: CashflowService
  let cashDay: CashDayService

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db, loadMigrations())
    session = new SessionStore()
    session.start(1, 'elif')
    new DemoService(db, session, () => true).seedData()
    cashflow = new CashflowService(db, session, () => NOW)
    cashDay = new CashDayService(db, session)
  })

  it('0. gün = kasa/banka toplamı = ana sayfa = gün sonu raporunun bugünkü kapanışı', () => {
    const p = cashflow.getProjection()
    const balances = new CashAccountService(db, session)
      .list(input('cash-account:list', { isActive: 'all', pageSize: 100 }))
      .items.map((a) => a.balance)
    expect(p.opening).toBe(sum(balances))
    expect(p.opening).toBe(derived(null, TODAY))
    expect(p.days[0]?.opening).toBe(p.opening)
    expect(p.opening).toBe(
      new DashboardService(db, session, undefined, () => NOW).getSummaryStats().cashAssets
    )
    expect(cashDay.getDayEnd({ date: TODAY, cashAccountId: null }).totals.closing).toBe(p.opening)
    expect(p.opening).not.toBe(0)
  })

  it('30 günlük planlı giriş/çıkış = vadesi aralıkta olan açık fatura kalanları; gecikmişler ayrı', () => {
    const p = cashflow.getProjection()
    const end = addDays(TODAY, 30)
    const open = openInvoices()
    const inWindow = open.filter((i) => i.due >= TODAY && i.due <= end)
    const late = open.filter((i) => i.due < TODAY)
    expect(p.totals.inflow).toBe(sum(inWindow.filter((i) => i.type === 'SALES').map((i) => i.left)))
    expect(p.totals.outflow).toBe(
      sum(inWindow.filter((i) => i.type === 'PURCHASE').map((i) => i.left))
    )
    expect(p.overdue.receivable).toBe(
      sum(late.filter((i) => i.type === 'SALES').map((i) => i.left))
    )
    expect(p.overdue.payable).toBe(
      sum(late.filter((i) => i.type === 'PURCHASE').map((i) => i.left))
    )
    const items = p.days.flatMap((d) => d.items)
    expect(items.map((i) => i.invoiceId ?? 0).sort((a, b) => a - b)).toEqual(
      inWindow.map((i) => i.id).sort((a, b) => a - b)
    )
    for (const item of items) {
      expect(item.amount).toBe(inWindow.find((i) => i.id === item.invoiceId)?.left)
    }
    expect(
      p.totals.inflow + p.totals.outflow + p.overdue.receivable + p.overdue.payable
    ).toBeGreaterThan(0)
  })

  it('faturaya tahsilat girilince: mevcut artar, planlı tahsilat azalır, son gün değişmez; gün sonu da güncellenir', () => {
    const before = cashflow.getProjection()
    const target = before.days.flatMap((d) => d.items).find((i) => i.type === 'SALES')
    expect(target).toBeDefined()
    if (!target) return
    const amount = Math.min(target.amount, 1_000)
    const dayBefore = cashDay.getDayEnd({ date: TODAY, cashAccountId: null })
    new InvoicePaymentService(db, session).payInvoice({
      invoiceId: target.invoiceId ?? 0,
      cashAccountId: 1,
      amount,
      date: TODAY
    })
    const after = cashflow.getProjection()
    expect(after.opening - before.opening).toBe(amount)
    expect(before.totals.inflow - after.totals.inflow).toBe(amount)
    expect(after.totals.closing).toBe(before.totals.closing)
    const dayAfter = cashDay.getDayEnd({ date: TODAY, cashAccountId: null })
    expect(dayAfter.totals.breakdown.COLLECTION - dayBefore.totals.breakdown.COLLECTION).toBe(
      amount
    )
    expect(dayAfter.totals.closing).toBe(after.opening)
  })
})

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

describe('rastgele yıl: gün sonu zinciri ve projeksiyon', () => {
  const ACCOUNTS = 4
  const DAYS = 334 // 01.01–30.11

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db, loadMigrations())
    session = new SessionStore()
    session.start(1, 'elif')
    db.prepare("INSERT INTO Product (name) VALUES ('Kalem')").run()
    db.prepare("INSERT INTO Setting (key, value) VALUES ('allow_negative_stock', '1')").run()
    const party = db.prepare('INSERT INTO AccountParty (name, type) VALUES (?, ?)')
    for (let i = 1; i <= 8; i++) party.run(`Cari ${String(i)}`, i % 2 ? 'CUSTOMER' : 'SUPPLIER')

    const accounts = new CashAccountService(db, session)
    const cash = new CashMovementService(db, session)
    const invoices = new InvoiceService(db, session)
    const payments = new InvoicePaymentService(db, session)
    const remaining = new InvoiceRepository(db)
    const random = rng(20261201)
    const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T
    const issued: { id: number; party: number }[] = []

    for (let day = 0; day < DAYS; day++) {
      const date = dayOf(day)
      vi.setSystemTime(new Date(`${date}T09:00:00Z`))
      // Hesaplar yıl içinde açılır; biri eksi açılışla.
      if ([0, 40, 120, 200].includes(day)) {
        const n = [0, 40, 120, 200].indexOf(day)
        accounts.create(
          input('cash-account:create', {
            code: '',
            name: `Hesap ${String(n + 1)}`,
            type: pick(['CASH', 'BANK', 'POS'] as const),
            bankName: '',
            iban: '',
            accountNumber: '',
            openingBalance: n === 3 ? -25_000 : 100_000 * (n + 1)
          })
        )
      }
      const open = Math.min(ACCOUNTS, 1 + [40, 120, 200].filter((d) => day >= d).length)
      const acc = (): number => 1 + Math.floor(random() * open)
      const events = Math.floor(random() * 4)
      for (let e = 0; e < events; e++) {
        const p = 1 + Math.floor(random() * 8)
        const customer = p % 2 === 1
        const amount = 100 + Math.floor(random() * 60_000)
        const roll = random()
        if (roll < 0.3) {
          const id = invoices.create({
            type: customer ? 'SALES' : 'PURCHASE',
            accountPartyId: p,
            issueDate: date,
            dueDate: random() < 0.3 ? null : dayOf(day + pick([0, 10, 30, 60])),
            items: [
              { productId: 1, quantity: 1, unitPrice: amount, vatRate: pick([0, 20] as const) }
            ]
          }).id
          issued.push({ id, party: p })
        } else if (roll < 0.45 && issued.length > 0) {
          const c = pick(issued)
          const left = remaining.remainingByInvoice([c.party]).get(c.id) ?? 0
          if (left > 0) {
            payments.payInvoice({
              invoiceId: c.id,
              cashAccountId: acc(),
              amount: Math.max(1, Math.floor(left * pick([0.4, 1]))),
              date
            })
          }
        } else if (roll < 0.65) {
          const request = { accountPartyId: p, cashAccountId: acc(), amount, date }
          if (customer) cash.createCollection(request)
          else cash.createPayment(request)
        } else if (roll < 0.85 && open > 1) {
          const from = acc()
          const to = from === open ? 1 : from + 1
          cash.transferBetweenAccounts({ fromAccountId: from, toAccountId: to, amount, date })
        } else {
          // Carisiz hareket (eski kayıt gibi); bakiye de güncellenir.
          const type = random() < 0.5 ? 'IN' : 'OUT'
          const a = acc()
          db.prepare(
            'INSERT INTO CashMovement (cash_account_id, type, amount, date) VALUES (?, ?, ?, ?)'
          ).run(a, type, amount, date)
          db.prepare('UPDATE CashAccount SET balance = balance + ? WHERE id = ?').run(
            type === 'IN' ? amount : -amount,
            a
          )
        }
      }
    }
    db.prepare('UPDATE CashAccount SET is_active = 0 WHERE id = 2').run()
    vi.setSystemTime(NOW)
  })

  it('her gün: kapanış = ertesi gün açılış, virman nötr, kapanış = ham bakiye, satırlar toplama eşit', () => {
    const service = new CashDayService(db, session)
    let previous: CashDayReport | null = null
    let transfers = 0
    for (let day = -1; day <= DAYS + 1; day++) {
      const date = dayOf(day)
      const r = service.getDayEnd({ date, cashAccountId: null })
      if (previous) {
        expect(r.totals.opening).toBe(previous.totals.closing)
        for (const a of r.accounts) {
          expect(a.opening).toBe(
            previous.accounts.find((x) => x.accountId === a.accountId)?.closing ?? 0
          )
        }
      }
      expect(r.totals.breakdown.TRANSFER_IN).toBe(r.totals.breakdown.TRANSFER_OUT)
      transfers += r.totals.breakdown.TRANSFER_IN
      expect(r.totals.closing).toBe(derived(null, date))
      for (const a of r.accounts) {
        expect(a.closing).toBe(derived(a.accountId, date))
        // Tek hesap seçimi tüm hesaplardaki satırla aynı.
        const single = service.getDayEnd({ date, cashAccountId: a.accountId })
        expect(single.totals).toEqual({
          opening: a.opening,
          inflow: a.inflow,
          outflow: a.outflow,
          closing: a.closing,
          breakdown: a.breakdown,
          movementCount: a.movementCount
        })
        // Son hareketin bakiyesi hesabın gün sonudur.
        const last = single.movements.at(-1)
        if (last) expect(last.runningBalance).toBe(a.closing)
      }
      expect(r.totals.closing).toBe(sum(r.accounts.map((a) => a.closing)))
      expect(r.movements).toHaveLength(r.totals.movementCount)
      previous = r
    }
    expect(transfers).toBeGreaterThan(0)
    // Son gün kapanış = kayıtlı hesap bakiyesi.
    const end = service.getDayEnd({ date: TODAY, cashAccountId: null })
    const stored = db.prepare('SELECT id, balance FROM CashAccount').all() as {
      id: number
      balance: number
    }[]
    for (const s of stored) {
      expect(end.accounts.find((a) => a.accountId === s.id)?.closing).toBe(s.balance)
    }
    expect(end.accounts.some((a) => !a.isActive)).toBe(true)
  })

  it('projeksiyon: 0. gün = gün sonu kapanışı; planlı tutarlar = açık fatura kalanları', () => {
    const p = new CashflowService(db, session, () => NOW).getProjection()
    expect(p.opening).toBe(
      new CashDayService(db, session).getDayEnd({ date: TODAY, cashAccountId: null }).totals.closing
    )
    const end = addDays(TODAY, 30)
    const open = openInvoices()
    const inWindow = open.filter((i) => i.due >= TODAY && i.due <= end)
    expect(p.totals.inflow).toBe(sum(inWindow.filter((i) => i.type === 'SALES').map((i) => i.left)))
    expect(p.totals.outflow).toBe(
      sum(inWindow.filter((i) => i.type === 'PURCHASE').map((i) => i.left))
    )
    const late = open.filter((i) => i.due < TODAY)
    expect(p.overdue.receivableCount + p.overdue.payableCount).toBe(late.length)
    for (const d of p.days) expect(d.closing).toBe(d.opening + d.inflow - d.outflow)
  })
})

describe('kanal: oturum, geçersiz tarih ve hesap', () => {
  beforeEach(() => {
    db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db, loadMigrations())
    session = new SessionStore()
    session.start(1, 'elif')
    db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
  })

  it('gün sonu: geçersiz istekler doğrulama hatası, servise ulaşmaz', async () => {
    const service = new CashDayService(db, session)
    const run = createIpcHandler('report:get-cash-day', (request) => service.getDayEnd(request))
    const invalid: unknown[] = [
      undefined,
      {},
      { date: '2026-11-31', cashAccountId: null },
      { date: '20.11.2026', cashAccountId: null },
      { date: '2026-11-20', cashAccountId: 0 },
      { date: '2026-11-20', cashAccountId: -1 },
      { date: '2026-11-20', cashAccountId: 1.5 },
      { date: '2026-11-20', cashAccountId: '1' },
      { date: '2026-11-20', cashAccountId: null, extra: true }
    ]
    for (const request of invalid) {
      expect(await run(request)).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    }
    expect(await run({ date: '2026-11-20', cashAccountId: 2 })).toMatchObject({
      ok: false,
      code: 'NOT_FOUND'
    })
    expect(await run({ date: '2026-11-20', cashAccountId: 1 })).toMatchObject({ ok: true })
  })

  it('oturum yoksa iki kanal da yetkisiz döner', async () => {
    const day = createIpcHandler('report:get-cash-day', (request) =>
      new CashDayService(db, session).getDayEnd(request)
    )
    const flow = createIpcHandler('cashflow:get-projection', () =>
      new CashflowService(db, session, () => NOW).getProjection()
    )
    session.end()
    expect(await day({ date: '2026-11-20', cashAccountId: null })).toMatchObject({
      ok: false,
      code: 'UNAUTHORIZED'
    })
    expect(await flow(undefined)).toMatchObject({ ok: false, code: 'UNAUTHORIZED' })
  })

  it('dışa aktarma süzgeci de aynı şemayla doğrulanır', () => {
    const schema = ipcContract['export:list'].request
    expect(
      schema.safeParse({
        list: 'cash-day',
        format: 'csv',
        filters: { date: '2026-02-30', cashAccountId: null }
      }).success
    ).toBe(false)
    expect(
      schema.safeParse({
        list: 'cash-day',
        format: 'xlsx',
        filters: { date: '2026-02-28', cashAccountId: 1 }
      }).success
    ).toBe(true)
  })
})

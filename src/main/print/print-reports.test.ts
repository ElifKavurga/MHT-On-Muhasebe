import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { EMPTY_COMPANY_INFO } from '@shared/schemas/company'
import type { PrintDocumentRequest } from '@shared/schemas/print'
import { formatTL } from '@shared/utils/currency'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { createIpcHandler } from '../ipc/handler'
import { AccountMovementService } from '../services/account-movement-service'
import { AccountPartyService } from '../services/account-party-service'
import { AgingService } from '../services/aging-service'
import { CashDayService } from '../services/cash-day-service'
import { CashMovementService } from '../services/cash-movement-service'
import { InvoiceService } from '../services/invoice-service'
import { ReportService } from '../services/report-service'
import { type PrintRenderer, PrintService } from './print-service'

/**
 * S7-A1.3: cari ekstre ve rapor çıktıları ekrandaki servislerle aynı veriyi basar. Senaryo (Kasım
 * 2026): kasa 1.000,00 / banka 5.000,00 açılış; müşteriye iki satış (240,00 vadesi 10.11; 50,00
 * peşin), tedarikçiden alış 144,00; 20.11'de 100,00 tahsilat ve 44,00 ödeme (kasadan).
 */

let db: Database.Database
let session: SessionStore
let openPreview: ReturnType<typeof vi.fn<PrintRenderer['openPreview']>>
let reports: ReportService
let aging: AgingService
let cashDay: CashDayService
let movements: AccountMovementService

const CUSTOMER = 1
const SUPPLIER = 2
const KASA = 1

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO User (id, username, password_hash) VALUES (1, 'elif', 'x')").run()
  db.prepare(
    "INSERT INTO AccountParty (name, type, code, address) VALUES ('Müşteri <A>', 'CUSTOMER', 'C1', 'Moda Cad.')"
  ).run()
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Tedarikçi B', 'SUPPLIER')").run()
  db.prepare("INSERT INTO CashAccount (name, type, balance) VALUES ('Kasa', 'CASH', 100000)").run()
  db.prepare("INSERT INTO CashAccount (name, type, balance) VALUES ('Banka', 'BANK', 500000)").run()
  const opening = db.prepare(
    "INSERT INTO CashMovement (cash_account_id, type, amount, date, is_opening) VALUES (?, 'IN', ?, '2026-11-01', 1)"
  )
  opening.run(1, 100_000)
  opening.run(2, 500_000)
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 100)").run()
  session = new SessionStore()
  session.start(1, 'elif')

  const invoices = new InvoiceService(db, session)
  invoices.create({
    type: 'SALES',
    accountPartyId: CUSTOMER,
    issueDate: '2026-11-05',
    dueDate: '2026-11-10',
    items: [{ productId: 1, quantity: 2, unitPrice: 10_000, vatRate: 20 }]
  })
  invoices.create({
    type: 'SALES',
    accountPartyId: CUSTOMER,
    issueDate: '2026-11-20',
    items: [{ productId: 1, quantity: 1, unitPrice: 5_000, vatRate: 0 }]
  })
  invoices.create({
    type: 'PURCHASE',
    accountPartyId: SUPPLIER,
    issueDate: '2026-11-02',
    items: [{ productId: 1, quantity: 3, unitPrice: 4_000, vatRate: 20 }]
  })
  const cash = new CashMovementService(db, session)
  cash.createCollection({
    accountPartyId: CUSTOMER,
    cashAccountId: KASA,
    amount: 10_000,
    date: '2026-11-20',
    description: 'Elden <nakit>'
  })
  cash.createPayment({
    accountPartyId: SUPPLIER,
    cashAccountId: KASA,
    amount: 4_400,
    date: '2026-11-20'
  })

  openPreview = vi.fn<PrintRenderer['openPreview']>(() => Promise.resolve())
  reports = new ReportService(db, session)
  aging = new AgingService(db, session)
  cashDay = new CashDayService(db, session)
  movements = new AccountMovementService(db, session)
})

afterEach(() => {
  db.close()
})

function service(): PrintService {
  return new PrintService(db, session, {
    renderer: { toPdf: () => Promise.resolve(Buffer.from('%PDF')), openPreview },
    company: { get: () => ({ ...EMPTY_COMPANY_INFO, title: 'Kavurga Ticaret' }) },
    invoices: new InvoiceService(db, session),
    accountParties: new AccountPartyService(db, session),
    accountMovements: movements,
    reports,
    aging,
    cashDay,
    choosePdfPath: () => Promise.resolve(null),
    now: () => new Date(2026, 11, 1, 10, 0)
  })
}

async function preview(request: PrintDocumentRequest): Promise<{ html: string; title: string }> {
  openPreview.mockClear()
  await service().preview(request)
  const call = openPreview.mock.calls[0]
  return { html: call?.[0] ?? '', title: call?.[1] ?? '' }
}

/** Tablonun gövde satırlarını hücre metinleri olarak döndürür (HTML etiketleri atılır). */
function tableRows(html: string, label: string): string[][] {
  const start = html.indexOf(`aria-label="${label}"`)
  const table = html.slice(start, html.indexOf('</table>', start))
  const body = table.slice(table.indexOf('<tbody>'))
  return [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) =>
    [...(m[1] ?? '').matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1] ?? '')
  )
}

describe('cari ekstre', () => {
  it('tüm hareketler eskiden yeniye, yürüyen bakiyeli; toplamlar cari özetiyle aynı', async () => {
    const { html, title } = await preview({
      document: 'account-statement',
      accountPartyId: CUSTOMER
    })
    expect(title).toBe('Cari ekstre Müşteri <A>')
    expect(html).toContain('Müşteri &lt;A&gt;')
    expect(html).toContain('Cari kodu: C1')
    const rows = tableRows(html, 'Ekstre hareketleri')
    const screen = movements.list({ accountPartyId: CUSTOMER, page: 1, pageSize: 100 }).items
    expect(rows).toHaveLength(screen.length)
    expect(rows.map((r) => r[0])).toEqual(['05.11.2026', '20.11.2026', '20.11.2026'])
    // Son satırın bakiyesi = ekrandaki en yeni hareketin yürüyen bakiyesi = net bakiye.
    expect(rows.at(-1)?.[6]).toBe('190,00 ₺ borç')
    expect(rows.find((r) => r[1] === 'Tahsilat')?.[3]).toBe('Elden &lt;nakit&gt;')
    const { summary } = movements.getAccountPartyDetailWithSummary({ accountPartyId: CUSTOMER })
    expect(html).toContain(`Toplam borç</th><td class="num">${formatTL(summary.totalDebit)}`)
    expect(html).toContain(`Toplam alacak</th><td class="num">${formatTL(summary.totalCredit)}`)
    expect(html).toContain('Net bakiye</th><td class="num">190,00 ₺ borç')
  })

  it('tedarikçide bakiye alacak yönünde yazılır', async () => {
    const { html } = await preview({ document: 'account-statement', accountPartyId: SUPPLIER })
    expect(html).toContain('Net bakiye</th><td class="num">100,00 ₺ alacak')
  })

  it('hareketsiz cari için boş metin yazılır', async () => {
    db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Yeni', 'CUSTOMER')").run()
    const { html } = await preview({ document: 'account-statement', accountPartyId: 3 })
    expect(html).toContain('Bu cari için hareket yok.')
  })

  it('olmayan cari NOT_FOUND döner, pencere açılmaz', async () => {
    await expect(
      service().preview({ document: 'account-statement', accountPartyId: 99 })
    ).rejects.toMatchObject({ code: AppErrorCode.NOT_FOUND })
    expect(openPreview).not.toHaveBeenCalled()
  })
})

describe('dönem raporu', () => {
  const filters = { startDate: '2026-11-01', endDate: '2026-11-30' }

  it('gelir, gider, fark, KDV ve kasa satırları servisin raporuyla aynı', async () => {
    const report = reports.getPeriodReport(filters)
    const { html, title } = await preview({ document: 'period-report', filters })
    expect(title).toBe('Dönem raporu 01.11.2026 – 30.11.2026')
    const sides = tableRows(html, 'Gelir ve gider')
    expect(sides[0]).toEqual([
      'Satış (gelir)',
      formatTL(report.income.net),
      formatTL(report.income.vat),
      formatTL(report.income.gross),
      '2'
    ])
    expect(sides[1]?.[1]).toBe('120,00 ₺')
    expect(html).toContain('Gelir−gider farkı (kâr yönünde)</th><td class="num">130,00 ₺')
    expect(html).toContain('Ödenecek KDV</th><td class="num">16,00 ₺')
    const cash = tableRows(html, 'Kasa ve banka')
    // Hesaplar ekrandaki sırayla (servis sırası).
    expect(cash.map((r) => r[0])).toEqual([
      ...report.cash.accounts.map((a) => `${a.type === 'CASH' ? 'Kasa' : 'Banka'}: ${a.name}`),
      'Toplam (virmanlar hariç)'
    ])
    expect(cash[0]?.[7]).toBe(formatTL(report.cash.accounts[0]?.closing ?? -1))
    expect(cash[2]?.[7]).toBe(formatTL(report.cash.closing))
    expect(html).toContain('Satılan malın maliyeti')
  })

  it('verisiz dönemde boş metin yazılır', async () => {
    const { html } = await preview({
      document: 'period-report',
      filters: { startDate: '2025-01-01', endDate: '2025-01-31' }
    })
    expect(html).toContain('Bu dönemde onaylı fatura veya kasa/banka hareketi yok.')
  })
})

describe('yaşlandırma', () => {
  const filters = { asOfDate: '2026-11-30' }

  it('ekranda seçili taraf yazılır; dilimler ve toplam servisle aynı', async () => {
    const report = aging.getAging(filters)
    const { html, title } = await preview({ document: 'aging', filters, side: 'receivable' })
    expect(title).toBe('Alacak yaşlandırma 30.11.2026')
    expect(html).not.toContain('Tedarikçi B')
    const rows = tableRows(html, 'Alacak yaşlandırma')
    // 240,00 vadesi 10.11 (20 gün), 50,00 vadesiz yani 20.11'de vadeli (10 gün); 100,00 tahsilat
    // FIFO ile düşer: 1-30 günde 190,00 = cari ekstre net bakiyesi.
    expect(rows[0]).toEqual([
      'Müşteri &lt;A&gt;',
      '—',
      '190,00 ₺',
      '—',
      '—',
      '—',
      '—',
      '190,00 ₺',
      '20 gün'
    ])
    expect(rows.at(-1)?.[0]).toBe('Toplam')
    expect(rows.at(-1)?.[7]).toBe(formatTL(report.receivable.totals.total))
  })

  it('borç tarafı seçilince yalnızca tedarikçiler yazılır', async () => {
    const { html } = await preview({ document: 'aging', filters, side: 'payable' })
    expect(html).toContain('Borç yaşlandırma')
    expect(html).toContain('Tedarikçi B')
    expect(html).not.toContain('Müşteri &lt;A&gt;')
    expect(tableRows(html, 'Borç yaşlandırma')[0]?.[7]).toBe('100,00 ₺')
  })
})

describe('gün sonu kasa raporu', () => {
  it('tüm hesaplar: özet, toplam, tür kırılımı ve hareketler servisle aynı', async () => {
    const filters = { date: '2026-11-20', cashAccountId: null }
    const report = cashDay.getDayEnd(filters)
    const { html, title } = await preview({ document: 'cash-day', filters })
    expect(title).toBe('Gün sonu kasa raporu 20.11.2026')
    expect(html).toContain('Tüm hesaplar · 2 hareket')
    const accounts = tableRows(html, 'Hesap özeti')
    expect(accounts.map((r) => r[0])).toEqual([...report.accounts.map((a) => a.name), 'Toplam'])
    expect(accounts.find((r) => r[0] === 'Kasa')?.slice(1)).toEqual([
      '1.000,00 ₺',
      '100,00 ₺',
      '44,00 ₺',
      '1.056,00 ₺'
    ])
    expect(accounts[2]?.[4]).toBe(formatTL(report.totals.closing))
    expect(tableRows(html, 'Tür kırılımı')).toEqual([
      ['Tahsilat', '100,00 ₺', '—'],
      ['Ödeme', '—', '44,00 ₺']
    ])
    const moves = tableRows(html, 'Günün hareketleri')
    expect(moves).toHaveLength(report.movements.length)
    expect(moves.map((r) => r[3])).toEqual(['Müşteri &lt;A&gt;', 'Tedarikçi B'])
  })

  it('tek hesap seçilince yalnızca o hesap, toplam satırı olmadan', async () => {
    const { html } = await preview({
      document: 'cash-day',
      filters: { date: '2026-11-20', cashAccountId: 2 }
    })
    expect(html).toContain('Banka · 0 hareket')
    expect(tableRows(html, 'Hesap özeti').map((r) => r[0])).toEqual(['Banka'])
    expect(html).toContain('Bu gün hareket yok.')
  })
})

describe('çıktı isteği doğrulaması', () => {
  it.each([
    [{ document: 'period-report', filters: { startDate: '2026-11-30', endDate: '2026-11-01' } }],
    [{ document: 'period-report', filters: { startDate: '2026-02-30', endDate: '2026-03-01' } }],
    [{ document: 'aging', filters: { asOfDate: '2026-11-30' } }],
    [{ document: 'aging', filters: { asOfDate: '2026-11-30' }, side: 'both' }],
    [{ document: 'cash-day', filters: { date: '2026-11-20' } }],
    [{ document: 'account-statement', accountPartyId: -1 }]
  ])('geçersiz istek reddedilir: %j', async (payload) => {
    const run = createIpcHandler('print:preview', (r) => service().preview(r))
    expect(await run(payload)).toMatchObject({ ok: false, code: AppErrorCode.VALIDATION_ERROR })
    expect(openPreview).not.toHaveBeenCalled()
  })
})

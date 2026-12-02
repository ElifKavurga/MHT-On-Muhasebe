import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { AppErrorCode } from '@shared/constants/error-codes'
import { type CompanyInfo, EMPTY_COMPANY_INFO } from '@shared/schemas/company'
import { formatTL } from '@shared/utils/currency'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AccountPartyService } from '../services/account-party-service'
import { AccountMovementService } from '../services/account-movement-service'
import { AgingService } from '../services/aging-service'
import { CashDayService } from '../services/cash-day-service'
import { ReportService } from '../services/report-service'
import { InvoiceService } from '../services/invoice-service'
import { type ChoosePdfPath, type PrintRenderer, PrintService } from './print-service'

let db: Database.Database
let dir: string
let session: SessionStore
let invoices: InvoiceService
let toPdf: ReturnType<typeof vi.fn<PrintRenderer['toPdf']>>
let openPreview: ReturnType<typeof vi.fn<PrintRenderer['openPreview']>>
let choose: ReturnType<typeof vi.fn<ChoosePdfPath>>
const company: CompanyInfo = { ...EMPTY_COMPANY_INFO, title: 'Kavurga Ticaret' }

const CUSTOMER = 1
const SUPPLIER = 2

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO User (id, username, password_hash) VALUES (1, 'elif', 'x')").run()
  const party = db.prepare(
    'INSERT INTO AccountParty (name, type, tax_office, tax_number, phone, email, address) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
  party.run(
    'Yılmaz <Teknoloji> A.Ş.',
    'CUSTOMER',
    'Kadıköy',
    '1234567890',
    '0532 111 22 33',
    'gizli@ornek.com',
    'Moda Cad. No: 5 Kadıköy'
  )
  party.run('Toptan Elektronik', 'SUPPLIER', null, null, null, null, null)
  const product = db.prepare('INSERT INTO Product (name, stock_quantity) VALUES (?, 100)')
  product.run('Kablosuz fare')
  product.run('Kurulum <hizmeti>')
  dir = mkdtempSync(join(tmpdir(), 'mht-print-inv-'))
  session = new SessionStore()
  session.start(1, 'elif')
  invoices = new InvoiceService(db, session)
  toPdf = vi.fn<PrintRenderer['toPdf']>(() => Promise.resolve(Buffer.from('%PDF-1.4')))
  openPreview = vi.fn<PrintRenderer['openPreview']>(() => Promise.resolve())
  choose = vi.fn<ChoosePdfPath>(() => Promise.resolve(join(dir, 'fatura.pdf')))
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

function service(): PrintService {
  return new PrintService(db, session, {
    renderer: { toPdf, openPreview },
    company: { get: () => company },
    invoices,
    accountParties: new AccountPartyService(db, session),
    accountMovements: new AccountMovementService(db, session),
    reports: new ReportService(db, session),
    aging: new AgingService(db, session),
    cashDay: new CashDayService(db, session),
    choosePdfPath: choose,
    now: () => new Date(2026, 11, 1, 10, 0)
  })
}

type Create = Parameters<InvoiceService['create']>[0]

/**
 * İki KDV oranlı, kalem ve genel iskontolu satış: 2 x 100,00 (%20, kalem iskontosu 10,00) ve
 * 1 x 50,00 (%10); genel iskonto 24,00 kalemlere 19,00 / 5,00 paylaşılır.
 */
const sale: Create = {
  type: 'SALES',
  accountPartyId: CUSTOMER,
  issueDate: '2026-11-20',
  dueDate: '2026-12-20',
  description: 'Kasım siparişi <acil>',
  discountTotal: 2_400,
  items: [
    { productId: 1, quantity: 2, unitPrice: 10_000, vatRate: 20, discountAmount: 1_000 },
    { productId: 2, quantity: 1, unitPrice: 5_000, vatRate: 10 }
  ]
}

async function previewHtml(id: number): Promise<string> {
  openPreview.mockClear()
  await service().preview({ document: 'invoice', id })
  return openPreview.mock.calls[0]?.[0] ?? ''
}

describe('A4 fatura şablonu', () => {
  it('firma, cari, numara, tarih ve vade yazılır; carinin e-postası yazılmaz', async () => {
    const invoice = invoices.create(sale)
    const html = await previewHtml(invoice.id)
    expect(openPreview.mock.calls[0]?.[1]).toBe(`Fatura ${invoice.invoiceNumber ?? ''}`)
    expect(html).toContain('Kavurga Ticaret')
    expect(html).toContain('Satış faturası')
    expect(html).toContain('Alıcı')
    expect(html).toContain('Yılmaz &lt;Teknoloji&gt; A.Ş.')
    expect(html).toContain('Moda Cad. No: 5 Kadıköy')
    expect(html).toContain('Vergi dairesi / no: Kadıköy / 1234567890')
    expect(html).toContain('Telefon: 0532 111 22 33')
    expect(html).not.toContain('gizli@ornek.com')
    expect(html).toContain(invoice.invoiceNumber ?? 'yok')
    expect(html).toContain('20.11.2026')
    expect(html).toContain('20.12.2026')
    expect(html).toContain('Kasım siparişi &lt;acil&gt;')
  })

  it('kalemler, iskontolar, KDV dökümü ve toplamlar kayıtlı faturayla aynıdır', async () => {
    const invoice = invoices.create(sale)
    const html = await previewHtml(invoice.id)
    // Kalemler (ürün adı kaçışlı) ve satır tutarları
    expect(html).toContain('Kablosuz fare')
    expect(html).toContain('Kurulum &lt;hizmeti&gt;')
    for (const item of invoice.items) expect(html).toContain(formatTL(item.lineTotal))
    // İskonto: iskontosuz 250,00; kalem -10,00; genel -24,00
    expect(html).toContain('İskontosuz tutar</th><td class="num">250,00 ₺')
    expect(html).toContain('Kalem iskontosu</th><td class="num">-10,00 ₺')
    expect(html).toContain('Genel iskonto</th><td class="num">-24,00 ₺')
    // KDV dökümü: %10 matrah 45,00 KDV 4,50; %20 matrah 171,00 KDV 34,20
    expect(html).toMatch(/<td>%10<\/td><td class="num">45,00 ₺<\/td><td class="num">4,50 ₺<\/td>/)
    expect(html).toMatch(/<td>%20<\/td><td class="num">171,00 ₺<\/td><td class="num">34,20 ₺<\/td>/)
    // Toplamlar kayıttan
    expect(invoice.grandTotal).toBe(25_470)
    expect(html).toContain(
      `Ara toplam (KDV hariç)</th><td class="num">${formatTL(invoice.subtotal)}`
    )
    expect(html).toContain(`KDV toplamı</th><td class="num">${formatTL(invoice.vatTotal)}`)
    expect(html).toContain(`<strong>${formatTL(invoice.grandTotal)}</strong>`)
  })

  it('iskontosuz faturada iskonto satırları yoktur; onaylıda durum şeridi ve filigran yoktur', async () => {
    const invoice = invoices.create({
      ...sale,
      discountTotal: 0,
      items: [{ productId: 2, quantity: 1, unitPrice: 5_000, vatRate: 10 }]
    })
    const html = await previewHtml(invoice.id)
    expect(html).not.toContain('İskontosuz tutar')
    expect(html).not.toContain('class="watermark')
    expect(html).not.toContain('class="status-band')
  })

  it('iptal edilen fatura belirgin şerit ve İPTAL filigranıyla yazdırılır', async () => {
    const invoice = invoices.create(sale)
    invoices.cancel({ id: invoice.id })
    const html = await previewHtml(invoice.id)
    expect(html).toContain('class="status-band cancelled"')
    expect(html).toContain('İptal edildi: bu fatura geçersizdir')
    expect(html).toContain('class="watermark cancelled"')
    expect(html).toContain('>İPTAL</div>')
    // Numara ve tutarlar yine okunur
    expect(html).toContain(invoice.invoiceNumber ?? 'yok')
    expect(html).toContain(formatTL(invoice.grandTotal))
  })

  it('taslak TASLAK işaretli, numara yerine "onayda verilir" yazılır', async () => {
    const draft = invoices.createDraft(sale)
    const html = await previewHtml(draft.id)
    expect(openPreview.mock.calls[0]?.[1]).toBe('Taslak fatura')
    expect(html).toContain('class="status-band draft"')
    expect(html).toContain('Taslak: onaylanmamıştır, geçerli fatura değildir.')
    expect(html).toContain('>TASLAK</div>')
    expect(html).toContain('Numara onayda verilir')
  })

  it('alış faturasında başlık "Alış faturası", cari "Satıcı"; boş cari alanları atlanır', async () => {
    const invoice = invoices.create({
      type: 'PURCHASE',
      accountPartyId: SUPPLIER,
      issueDate: '2026-11-10',
      items: [{ productId: 1, quantity: 3, unitPrice: 4_000, vatRate: 20 }]
    })
    const html = await previewHtml(invoice.id)
    expect(html).toContain('Alış faturası')
    expect(html).toContain('Satıcı')
    expect(html).toContain('Toptan Elektronik')
    expect(html).not.toContain('Telefon:')
    expect(html).not.toContain('Vergi dairesi / no: <')
    // Vade yoksa tire
    expect(html).toMatch(/Vade tarihi<\/td><td><strong>—/)
  })

  it('betik ve uzak adres içermez', async () => {
    const html = await previewHtml(invoices.create(sale).id)
    expect(html).not.toMatch(/<script/i)
    expect(html).not.toMatch(/(src|href)="https?:/i)
  })
})

describe('fatura PDF ve hata durumları', () => {
  it('PDF önerilen adla kaydedilir, denetim kaydına fatura no yazılır', async () => {
    const invoice = invoices.create(sale)
    const number = invoice.invoiceNumber ?? ''
    expect(await service().savePdf({ document: 'invoice', id: invoice.id })).toEqual({
      status: 'saved',
      fileName: 'fatura.pdf'
    })
    expect(choose).toHaveBeenCalledWith(`Fatura ${number}-2026-12-01.pdf`)
    const row = db
      .prepare('SELECT details FROM AuditLog WHERE action = ?')
      .get(AUDIT_ACTIONS.DOCUMENT_PDF_SAVE) as { details: string }
    expect(JSON.parse(row.details)).toEqual({ belge: `Fatura ${number}` })
  })

  it('olmayan fatura NOT_FOUND döner; pencere açılmaz, PDF üretilmez', async () => {
    await expect(service().preview({ document: 'invoice', id: 999 })).rejects.toMatchObject({
      code: AppErrorCode.NOT_FOUND
    })
    await expect(service().savePdf({ document: 'invoice', id: 999 })).rejects.toMatchObject({
      code: AppErrorCode.NOT_FOUND
    })
    expect(openPreview).not.toHaveBeenCalled()
    expect(toPdf).not.toHaveBeenCalled()
    expect(choose).not.toHaveBeenCalled()
  })
})

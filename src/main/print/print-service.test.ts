import Database from 'better-sqlite3'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { AppErrorCode } from '@shared/constants/error-codes'
import { type CompanyInfo, EMPTY_COMPANY_INFO } from '@shared/schemas/company'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { createIpcHandler } from '../ipc/handler'
import { type Logger, noopLogger } from '../logging/file-logger'
import { AccountPartyService } from '../services/account-party-service'
import { AccountMovementService } from '../services/account-movement-service'
import { AgingService } from '../services/aging-service'
import { CashDayService } from '../services/cash-day-service'
import { ReportService } from '../services/report-service'
import { InvoiceService } from '../services/invoice-service'
import {
  type ChoosePdfPath,
  PDF_RENDER_FAILED_MESSAGE,
  PDF_WRITE_FAILED_MESSAGE,
  type PreviewSavePdf,
  type PrintRenderer,
  PrintService
} from './print-service'

const FAKE_PDF = Buffer.from('%PDF-1.4 sahte')

let db: Database.Database
let dir: string
let session: SessionStore
let chosen: string | null
let choose: ReturnType<typeof vi.fn<ChoosePdfPath>>
let toPdf: ReturnType<typeof vi.fn<PrintRenderer['toPdf']>>
let openPreview: ReturnType<typeof vi.fn<PrintRenderer['openPreview']>>
let company: CompanyInfo

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO User (id, username, password_hash) VALUES (1, 'elif', 'x')").run()
  dir = mkdtempSync(join(tmpdir(), 'mht-print-test-'))
  session = new SessionStore()
  session.start(1, 'elif')
  company = { ...EMPTY_COMPANY_INFO, title: 'Deneme Ticaret' }
  chosen = join(dir, 'Deneme.pdf')
  choose = vi.fn<ChoosePdfPath>(() => Promise.resolve(chosen))
  toPdf = vi.fn<PrintRenderer['toPdf']>(() => Promise.resolve(FAKE_PDF))
  openPreview = vi.fn<PrintRenderer['openPreview']>(() => Promise.resolve())
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

function service(log?: Logger): PrintService {
  return new PrintService(db, session, {
    log,
    renderer: { toPdf, openPreview },
    company: { get: () => company },
    invoices: new InvoiceService(db, session),
    accountParties: new AccountPartyService(db, session),
    accountMovements: new AccountMovementService(db, session),
    reports: new ReportService(db, session),
    aging: new AgingService(db, session),
    cashDay: new CashDayService(db, session),
    choosePdfPath: choose,
    now: () => new Date(2026, 11, 1, 10, 0)
  })
}

function auditRows(): { user_id: number; entity_type: string; details: string }[] {
  return db
    .prepare('SELECT user_id, entity_type, details FROM AuditLog WHERE action = ?')
    .all(AUDIT_ACTIONS.DOCUMENT_PDF_SAVE) as {
    user_id: number
    entity_type: string
    details: string
  }[]
}

describe('PDF kaydetme', () => {
  it("main süreçte üretilen HTML PDF'e çevrilir ve seçilen yere yazılır", async () => {
    const result = await service().savePdf({ document: 'test-page' })

    expect(result).toEqual({ status: 'saved', fileName: 'Deneme.pdf' })
    expect(readFileSync(join(dir, 'Deneme.pdf'))).toEqual(FAKE_PDF)
    expect(choose).toHaveBeenCalledWith('Deneme sayfası-2026-12-01.pdf')
    const html = toPdf.mock.calls[0]?.[0] ?? ''
    expect(html).toContain('Deneme Ticaret')
    expect(html).toContain("default-src 'none'")
    // Geçici dosya kalmaz.
    expect(readdirSync(dir)).toEqual(['Deneme.pdf'])
  })

  it('uzantı silinmişse .pdf eklenir', async () => {
    chosen = join(dir, 'cikti')
    const result = await service().savePdf({ document: 'test-page' })
    expect(result).toEqual({ status: 'saved', fileName: 'cikti.pdf' })
  })

  it('denetim kaydına belge adı yazılır, dosya yolu yazılmaz', async () => {
    await service().savePdf({ document: 'test-page' })
    const rows = auditRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.user_id).toBe(1)
    expect(rows[0]?.entity_type).toBe('Document')
    expect(JSON.parse(rows[0]?.details ?? '{}')).toEqual({ belge: 'Deneme sayfası' })
    expect(rows[0]?.details).not.toContain(dir)
  })

  it('günlüğe cari adı yazılmaz, yalnızca belge türü yazılır (S9-A3.3)', async () => {
    db.prepare(
      "INSERT INTO AccountParty (id, name, type) VALUES (7, 'Kanarya Yılmaz', 'CUSTOMER')"
    ).run()
    const info = vi.fn()
    await service({ ...noopLogger, info }).savePdf({
      document: 'account-statement',
      accountPartyId: 7
    })
    expect(toPdf.mock.calls[0]?.[0]).toContain('Kanarya Yılmaz')
    expect(info.mock.calls).toEqual([['PDF kaydedildi (account-statement)']])
  })

  it('kayıt penceresinden vazgeçilirse dosya ve denetim kaydı oluşmaz', async () => {
    chosen = null
    expect(await service().savePdf({ document: 'test-page' })).toEqual({ status: 'cancelled' })
    expect(readdirSync(dir)).toEqual([])
    expect(auditRows()).toHaveLength(0)
  })

  it('PDF üretilemezse pencere açılmadan anlaşılır hata döner', async () => {
    toPdf.mockRejectedValueOnce(new Error('render çöktü'))
    await expect(service().savePdf({ document: 'test-page' })).rejects.toMatchObject({
      code: AppErrorCode.BUSINESS_RULE,
      message: PDF_RENDER_FAILED_MESSAGE
    })
    expect(choose).not.toHaveBeenCalled()
  })

  it('dosya yazılamazsa geçici dosya kalmaz ve anlaşılır hata döner', async () => {
    // Hedef yol bir klasör: yeniden adlandırma başarısız olur.
    chosen = join(dir, 'klasor.pdf')
    mkdirSync(chosen)
    await expect(service().savePdf({ document: 'test-page' })).rejects.toMatchObject({
      code: AppErrorCode.BUSINESS_RULE,
      message: PDF_WRITE_FAILED_MESSAGE
    })
    expect(readdirSync(dir)).toEqual(['klasor.pdf'])
    expect(auditRows()).toHaveLength(0)
  })

  it('oturum yoksa reddedilir, belge üretilmez', async () => {
    session.end()
    await expect(service().savePdf({ document: 'test-page' })).rejects.toMatchObject({
      code: AppErrorCode.UNAUTHORIZED
    })
    expect(toPdf).not.toHaveBeenCalled()
    expect(choose).not.toHaveBeenCalled()
  })
})

describe('yazdır önizleme', () => {
  it('belgeyi başlığıyla önizleme penceresinde açar', async () => {
    expect(await service().preview({ document: 'test-page' })).toEqual({ status: 'opened' })
    const [html, title] = openPreview.mock.calls[0] ?? []
    expect(title).toBe('Deneme sayfası')
    expect(html).toContain('Deneme Ticaret')
  })

  it('önizlemedeki "PDF olarak kaydet" aynı belgeyi kaydeder ve denetim kaydı yazar', async () => {
    await service().preview({ document: 'test-page' })
    const savePdf = openPreview.mock.calls[0]?.[2] as PreviewSavePdf
    expect(await savePdf()).toEqual({ status: 'saved', fileName: 'Deneme.pdf' })
    expect(auditRows()).toHaveLength(1)
  })

  it('önizleme açıkken oturum kapanırsa PDF kaydı reddedilir', async () => {
    await service().preview({ document: 'test-page' })
    const savePdf = openPreview.mock.calls[0]?.[2] as PreviewSavePdf
    session.end()
    await expect(savePdf()).rejects.toMatchObject({ code: AppErrorCode.UNAUTHORIZED })
  })

  it('oturum yoksa önizleme açılmaz', async () => {
    session.end()
    await expect(service().preview({ document: 'test-page' })).rejects.toMatchObject({
      code: AppErrorCode.UNAUTHORIZED
    })
    expect(openPreview).not.toHaveBeenCalled()
  })
})

describe('IPC doğrulaması', () => {
  it.each([
    [undefined],
    [{}],
    [{ document: 'invoice' }],
    [{ document: 'invoice', id: 0 }],
    [{ document: 'invoice', id: '1' }],
    [{ document: 'test-page', html: '<script>x</script>' }]
  ])('geçersiz istek reddedilir: %j', async (payload) => {
    const run = createIpcHandler('print:save-pdf', (r) => service().savePdf(r))
    expect(await run(payload)).toMatchObject({ ok: false, code: AppErrorCode.VALIDATION_ERROR })
    expect(toPdf).not.toHaveBeenCalled()
  })

  it('geçerli istek standart yanıtla döner', async () => {
    const run = createIpcHandler('print:preview', (r) => service().preview(r))
    expect(await run({ document: 'test-page' })).toEqual({ ok: true, data: { status: 'opened' } })
  })
})

import type Database from 'better-sqlite3'
import { randomBytes } from 'node:crypto'
import { renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import type { IpcResponse } from '@shared/ipc/contract'
import type { CompanyInfo } from '@shared/schemas/company'
import type { PrintDocumentRequest } from '@shared/schemas/print'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { type Logger, noopLogger } from '../logging/file-logger'
import { AuditRecorder } from '../services/audit-recorder'
import { defaultPdfName, type PrintDocument, renderPrintHtml } from './print-html'
import type { InvoiceDetail } from '@shared/schemas/invoice'
import { readAllPages } from '../export/list-exporters'
import type { AccountMovementService } from '../services/account-movement-service'
import type { AgingService } from '../services/aging-service'
import type { CashDayService } from '../services/cash-day-service'
import type { ReportService } from '../services/report-service'
import { renderAccountStatement } from './templates/account-statement'
import { renderAging } from './templates/aging'
import { renderCashDay } from './templates/cash-day'
import { renderReceipt } from './templates/receipt'
import { type InvoiceParty, renderInvoice } from './templates/invoice'
import { renderPeriodReport } from './templates/period-report'
import { renderTestPage } from './templates/test-page'

/** PDF kayıt penceresi (main süreçte): önerilen adla açılır; vazgeçilirse null. */
export type ChoosePdfPath = (defaultName: string) => Promise<string | null>

/** Önizleme penceresindeki "PDF olarak kaydet" komutu; sonucu pencereye bildirilir. */
export type PreviewSavePdf = () => Promise<IpcResponse<'print:save-pdf'>>

/**
 * HTML'i Electron'da işleyen katman (testte sahtesi verilir). İki işlem de betiksiz, ağdan yalıtılmış
 * pencerede yapılır.
 */
export interface PrintRenderer {
  /** HTML'den A4 PDF üretir. */
  toPdf: (html: string) => Promise<Buffer>
  /** Belgeyi önizleme penceresinde açar; pencere menüsünden yazdırılır veya PDF kaydedilir. */
  openPreview: (html: string, title: string, savePdf: PreviewSavePdf) => Promise<void>
}

export const PDF_WRITE_FAILED_MESSAGE =
  'PDF kaydedilemedi. Aynı adlı dosya başka bir programda açıksa kapatıp tekrar deneyin ya da başka bir klasör seçin.'

export const PDF_RENDER_FAILED_MESSAGE =
  'Belge hazırlanamadı. Tekrar deneyin; sorun sürerse uygulamayı kapatıp açın.'

export interface PrintServiceDeps {
  renderer: PrintRenderer
  /** Kayıtlı firma bilgisi (belge başlığı için). */
  company: { get: () => CompanyInfo }
  /** Fatura ayrıntısı (kalemlerle); bulunamazsa NOT_FOUND fırlatır. */
  invoices: { getById: (request: { id: number }) => InvoiceDetail }
  /** Faturanın carisi (adres, vergi bilgisi için). */
  accountParties: { getById: (request: { id: number }) => InvoiceParty }
  /** Cari ekstresi: hareket listesi (sayfalı) ve hareketlerden türeyen özet. */
  accountMovements: Pick<AccountMovementService, 'list' | 'getAccountPartyDetailWithSummary'>
  reports: Pick<ReportService, 'getPeriodReport'>
  aging: Pick<AgingService, 'getAging'>
  cashDay: Pick<CashDayService, 'getDayEnd'>
  choosePdfPath: ChoosePdfPath
  now?: () => Date
  log?: Logger
}

/**
 * Yazdırma ve PDF (S7-A1.1; fatura S7-A1.2; ekstre ve raporlar S7-A1.3). Belge HTML'i main süreçte kayıtlı veriden üretilir; arayüz yalnızca
 * belge türünü gönderir. PDF kullanıcının kayıt penceresinde seçtiği yere yazılır ve denetim kaydına
 * belge adı yazılır (dosya yolu ve belge içeriği yazılmaz). Yazıcıya gönderme kaydedilmez.
 */
export class PrintService {
  private readonly audit: AuditRecorder
  private readonly now: () => Date
  private readonly log: Logger

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly deps: PrintServiceDeps,
    audit = new AuditRecorder(db)
  ) {
    this.audit = audit
    this.now = deps.now ?? (() => new Date())
    this.log = deps.log ?? noopLogger
  }

  async preview(request: PrintDocumentRequest): Promise<IpcResponse<'print:preview'>> {
    this.session.require()
    const doc = this.build(request)
    await this.deps.renderer.openPreview(renderPrintHtml(doc), doc.title, () =>
      this.savePdf(request)
    )
    return { status: 'opened' }
  }

  async savePdf(request: PrintDocumentRequest): Promise<IpcResponse<'print:save-pdf'>> {
    const user = this.session.require()
    // Belge pencere açılmadan üretilir: veri/oturum hatası kullanıcı yer seçmeden çıkar.
    const doc = this.build(request)
    let pdf: Buffer
    try {
      pdf = await this.deps.renderer.toPdf(renderPrintHtml(doc))
    } catch (err) {
      this.log.warn('PDF üretilemedi', { error: err })
      throw AppError.businessRule(PDF_RENDER_FAILED_MESSAGE)
    }

    const chosen = await this.deps.choosePdfPath(defaultPdfName(doc.title, this.now()))
    if (!chosen) return { status: 'cancelled' }
    // Kullanıcı uzantıyı silmiş/değiştirmişse .pdf eklenir.
    const path = extname(chosen).toLowerCase() === '.pdf' ? chosen : `${chosen}.pdf`
    const temp = `${path}.${randomBytes(4).toString('hex')}.tmp`
    try {
      writeFileSync(temp, pdf)
      renameSync(temp, path)
    } catch (err) {
      rmSync(temp, { force: true })
      this.log.warn('PDF dosyası yazılamadı', { error: err })
      throw AppError.businessRule(PDF_WRITE_FAILED_MESSAGE)
    }

    this.audit.recordAction({
      action: AUDIT_ACTIONS.DOCUMENT_PDF_SAVE,
      userId: user.userId,
      entityType: 'Document',
      details: { belge: doc.title }
    })
    // Belge adı cari adı ya da fatura numarası taşıyabilir; günlüğe yalnızca belge türü yazılır.
    this.log.info(`PDF kaydedildi (${request.document})`)
    return { status: 'saved', fileName: basename(path) }
  }

  private build(request: PrintDocumentRequest): PrintDocument {
    const company = this.deps.company.get()
    switch (request.document) {
      case 'test-page':
        return renderTestPage(company, this.now())
      case 'invoice': {
        const invoice = this.deps.invoices.getById({ id: request.id })
        const party = this.deps.accountParties.getById({ id: invoice.accountPartyId })
        return renderInvoice(company, invoice, party, this.now())
      }
      case 'receipt':
        return renderReceipt(company, this.deps.invoices.getById({ id: request.id }))
      case 'account-statement': {
        const { accountPartyId } = request
        // Ekranla aynı servis: önce cari ve özet (yoksa NOT_FOUND), sonra tüm sayfalar.
        const detail = this.deps.accountMovements.getAccountPartyDetailWithSummary({
          accountPartyId
        })
        const movements = readAllPages((page, pageSize) =>
          this.deps.accountMovements.list({ accountPartyId, page, pageSize })
        )
        return renderAccountStatement(company, detail.party, movements, detail.summary, this.now())
      }
      case 'period-report':
        return renderPeriodReport(
          company,
          this.deps.reports.getPeriodReport(request.filters),
          this.now()
        )
      case 'aging':
        return renderAging(
          company,
          this.deps.aging.getAging(request.filters),
          request.side,
          this.now()
        )
      case 'cash-day':
        return renderCashDay(company, this.deps.cashDay.getDayEnd(request.filters), this.now())
    }
  }
}

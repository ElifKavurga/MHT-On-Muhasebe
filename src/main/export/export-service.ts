import type Database from 'better-sqlite3'
import { randomBytes } from 'node:crypto'
import { renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, extname } from 'node:path'
import type { z } from 'zod'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import type { IpcResponse } from '@shared/ipc/contract'
import type { ExportFormat, exportListRequestSchema } from '@shared/schemas/export'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { type Logger, noopLogger } from '../logging/file-logger'
import { AuditRecorder } from '../services/audit-recorder'
import { toCsv, toXlsx } from './export-format'
import type { ListExporter, ListExporters } from './list-exporters'

type ExportRequest = z.output<typeof exportListRequestSchema>

/** Kayıt penceresi (main süreçte): önerilen adla açılır; vazgeçilirse null. */
export type ChooseSavePath = (defaultName: string, format: ExportFormat) => Promise<string | null>

export const EXPORT_WRITE_FAILED_MESSAGE =
  'Dosya kaydedilemedi. Aynı adlı dosya başka bir programda (ör. Excel) açıksa kapatıp tekrar deneyin ya da başka bir klasör seçin.'

/** Okunmuş ve yazılmaya hazır liste; satır türü dışarı sızmaz. */
interface PreparedExport {
  title: string
  rowCount: number
  render: (format: ExportFormat) => Promise<Buffer>
}

function prepare<Row, Filters>(
  exporter: ListExporter<Row, Filters>,
  filters: Filters
): PreparedExport {
  const rows = exporter.fetchAll(filters)
  return {
    title: exporter.title,
    rowCount: rows.length,
    render: (format) =>
      format === 'xlsx'
        ? toXlsx(exporter.columns, rows, exporter.title)
        : Promise.resolve(toCsv(exporter.columns, rows))
  }
}

const pad = (n: number): string => String(n).padStart(2, '0')

/** Önerilen dosya adı: "Cariler-2026-11-30.xlsx". */
export function defaultExportName(title: string, format: ExportFormat, now: Date): string {
  const day = `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  return `${title}-${day}.${format}`
}

export interface ExportServiceDeps {
  exporters: ListExporters
  chooseSavePath: ChooseSavePath
  now?: () => Date
  log?: Logger
}

/**
 * Liste dışa aktarma (S5-A6.4): ekrandaki süzgeçle tüm sayfalar .xlsx veya .csv olarak, kullanıcının
 * kayıt penceresinde seçtiği yere yazılır. Oturum denetlenir; denetim kaydına liste, biçim ve satır
 * sayısı yazılır (dosya yolu ve veri yazılmaz).
 */
export class ExportService {
  private readonly audit: AuditRecorder
  private readonly now: () => Date
  private readonly log: Logger

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly deps: ExportServiceDeps,
    audit = new AuditRecorder(db)
  ) {
    this.audit = audit
    this.now = deps.now ?? (() => new Date())
    this.log = deps.log ?? noopLogger
  }

  async exportList(request: ExportRequest): Promise<IpcResponse<'export:list'>> {
    const user = this.session.require()
    // Satırlar pencere açılmadan okunur: süzgeç/oturum hatası kullanıcı yer seçmeden çıkar.
    const prepared = this.prepare(request)
    const { title, rowCount } = prepared
    const chosen = await this.deps.chooseSavePath(
      defaultExportName(title, request.format, this.now()),
      request.format
    )
    if (!chosen) return { status: 'cancelled' }
    // Kullanıcı uzantıyı silmiş/değiştirmişse biçimin uzantısı eklenir.
    const path =
      extname(chosen).toLowerCase() === `.${request.format}`
        ? chosen
        : `${chosen}.${request.format}`

    const content = await prepared.render(request.format)
    const temp = `${path}.${randomBytes(4).toString('hex')}.tmp`
    try {
      writeFileSync(temp, content)
      renameSync(temp, path)
    } catch (err) {
      rmSync(temp, { force: true })
      this.log.warn('Dışa aktarma dosyası yazılamadı', { error: err })
      throw AppError.businessRule(EXPORT_WRITE_FAILED_MESSAGE)
    }

    this.audit.recordAction({
      action: AUDIT_ACTIONS.LIST_EXPORT,
      userId: user.userId,
      entityType: 'Export',
      details: { liste: title, biçim: request.format, satır: rowCount }
    })
    this.log.info(`${title} dışa aktarıldı (${request.format}, ${String(rowCount)} satır)`)
    return { status: 'saved', fileName: basename(path), rowCount: rowCount }
  }

  private prepare(request: ExportRequest): PreparedExport {
    switch (request.list) {
      case 'account-party':
        return prepare(this.deps.exporters['account-party'], request.filters)
      case 'product':
        return prepare(this.deps.exporters.product, request.filters)
      case 'period-report':
        return prepare(this.deps.exporters['period-report'], request.filters)
      case 'aging':
        return prepare(this.deps.exporters.aging, request.filters)
      case 'party-summary':
        return prepare(this.deps.exporters['party-summary'], request.filters)
      case 'product-summary':
        return prepare(this.deps.exporters['product-summary'], request.filters)
      case 'cashflow':
        return prepare(this.deps.exporters.cashflow, request.filters)
      case 'cash-day':
        return prepare(this.deps.exporters['cash-day'], request.filters)
      case 'audit-log':
        return prepare(this.deps.exporters['audit-log'], request.filters)
    }
  }
}

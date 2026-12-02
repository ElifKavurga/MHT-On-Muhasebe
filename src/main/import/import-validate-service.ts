import type Database from 'better-sqlite3'
import ExcelJS from 'exceljs'
import { randomBytes } from 'node:crypto'
import { renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, extname } from 'node:path'
import type { z } from 'zod'
import { IMPORT_TEMPLATES } from '@shared/constants/import-templates'
import type { IpcResponse } from '@shared/ipc/contract'
import {
  IMPORT_MAX_SHOWN_ERRORS,
  type importErrorReportRequestSchema,
  type importValidateRequestSchema
} from '@shared/schemas/import-validate'
import { mappingProblems } from '@shared/utils/import-mapping'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { EXPORT_WRITE_FAILED_MESSAGE, type ChooseSavePath } from '../export/export-service'
import { type Logger, noopLogger } from '../logging/file-logger'
import type { ImportReadService, ReadImport } from './import-read-service'
import { type ParsedRow, parseRow } from './row-parsers'

type ValidateRequest = z.output<typeof importValidateRequestSchema>
type ReportRequest = z.output<typeof importErrorReportRequestSchema>

export const IMPORT_STALE_MESSAGE =
  'Dosya artık açık değil. İçe aktar düğmesiyle dosyayı yeniden seçin.'

interface RowError {
  row: number
  /** Şablon sütun adı. */
  field: string
  message: string
}

/** Son doğrulama: geçerli satırlar S7-A2.4'te kaydedilir, hatalı satırlar rapora yazılır. */
export interface ValidatedImport {
  token: string
  valid: { row: number; parsed: ParsedRow }[]
  errors: RowError[]
}

export interface ImportValidateServiceDeps {
  chooseSavePath: ChooseSavePath
  log?: Logger
}

/**
 * İçe aktarma doğrulaması (S7-A2.3): eşlenmiş her satır gerçek ürün/cari şemasından geçer; ayrıca
 * dosya içinde ve veritabanında tekrarlanan kod/barkod bulunur. Veritabanına yazmaz. Hatalar satır
 * no, alan ve ne yapılacağıyla raporlanır; tamamı .xlsx olarak indirilebilir.
 */
export class ImportValidateService {
  private last: ValidatedImport | null = null
  private readonly log: Logger
  private readonly codeExists: Record<'product' | 'account-party', Database.Statement>
  private readonly barcodeExists: Database.Statement

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly reader: ImportReadService,
    private readonly deps: ImportValidateServiceDeps
  ) {
    this.log = deps.log ?? noopLogger
    this.codeExists = {
      product: db.prepare('SELECT 1 FROM Product WHERE code = ?'),
      'account-party': db.prepare('SELECT 1 FROM AccountParty WHERE code = ?')
    }
    this.barcodeExists = db.prepare('SELECT 1 FROM Product WHERE barcode = ?')
  }

  validate(request: ValidateRequest): IpcResponse<'import:validate'> {
    this.session.require()
    const file = this.requireFile(request.token)
    const columns = IMPORT_TEMPLATES[file.kind].columns
    if (
      request.mapping.length !== columns.length ||
      request.mapping.some((m) => m !== null && m >= file.headers.length)
    ) {
      throw AppError.businessRule('Sütun eşleştirmesi geçersiz. Dosyayı yeniden seçin.')
    }
    const problems = mappingProblems(file.kind, request.mapping)
    if (problems.length > 0) throw AppError.businessRule(problems.join('. '))

    const valid: ValidatedImport['valid'] = []
    const errors: RowError[] = []
    const seenCodes = new Map<string, number>()
    const seenBarcodes = new Map<string, number>()
    file.rows.forEach((cells, index) => {
      const row = file.rowNumbers[index] ?? index + 2
      const mapped = request.mapping.map((m) => (m === null ? '' : (cells[m] ?? '')))
      const { row: parsed, issues } = parseRow(file.kind, mapped)
      const rowErrors = issues.map((i) => ({
        row,
        field: columns[i.column]?.header ?? '',
        message: i.message
      }))
      if (parsed) {
        const dupes = this.duplicates(file.kind, parsed, row, seenCodes, seenBarcodes)
        rowErrors.push(...dupes)
      }
      if (parsed && rowErrors.length === 0) valid.push({ row, parsed })
      errors.push(...rowErrors)
    })
    this.last = { token: file.token, valid, errors }
    this.log.info(
      `İçe aktarma doğrulandı: ${String(valid.length)} geçerli, ${String(file.rows.length - valid.length)} hatalı satır`
    )
    return {
      totalRows: file.rows.length,
      validRows: valid.length,
      invalidRows: file.rows.length - valid.length,
      errorCount: errors.length,
      errors: errors.slice(0, IMPORT_MAX_SHOWN_ERRORS)
    }
  }

  private duplicates(
    kind: ReadImport['kind'],
    parsed: ParsedRow,
    row: number,
    seenCodes: Map<string, number>,
    seenBarcodes: Map<string, number>
  ): RowError[] {
    const columns = IMPORT_TEMPLATES[kind].columns
    const out: RowError[] = []
    const code = parsed.input.code.toUpperCase()
    if (code !== '') {
      const first = seenCodes.get(code)
      seenCodes.set(code, first ?? row)
      const header = columns[0]?.header ?? ''
      if (first !== undefined) {
        out.push({
          row,
          field: header,
          message: `Bu kod dosyada ${String(first)}. satırda da var; her satırın kodu farklı olmalı`
        })
      } else if (this.codeExists[kind].get(code)) {
        out.push({
          row,
          field: header,
          message: 'Bu kod kayıtlarda zaten var; farklı bir kod girin veya boş bırakın'
        })
      }
    }
    if (parsed.kind === 'product' && parsed.input.barcode !== '') {
      const barcode = parsed.input.barcode
      const first = seenBarcodes.get(barcode)
      seenBarcodes.set(barcode, first ?? row)
      const header = columns[2]?.header ?? ''
      if (first !== undefined) {
        out.push({
          row,
          field: header,
          message: `Bu barkod dosyada ${String(first)}. satırda da var; her ürünün barkodu farklı olmalı`
        })
      } else if (this.barcodeExists.get(barcode)) {
        out.push({
          row,
          field: header,
          message:
            'Bu barkod başka bir üründe kullanılıyor; farklı bir barkod girin veya boş bırakın'
        })
      }
    }
    return out
  }

  /** Hatalı satırları, hata açıklamalarıyla birlikte .xlsx olarak kaydettirir. */
  async saveErrorReport(request: ReportRequest): Promise<IpcResponse<'import:error-report'>> {
    this.session.require()
    const file = this.requireFile(request.token)
    const result = this.last?.token === file.token ? this.last : null
    if (!result) throw AppError.businessRule('Önce dosyayı doğrulayın.')
    if (result.errors.length === 0) throw AppError.businessRule('Hatalı satır yok.')
    const chosen = await this.deps.chooseSavePath('hatali-satirlar.xlsx', 'xlsx')
    if (!chosen) return { status: 'cancelled' }
    const path = extname(chosen).toLowerCase() === '.xlsx' ? chosen : `${chosen}.xlsx`

    const workbook = new ExcelJS.Workbook()
    workbook.creator = 'MHT Ön Muhasebe'
    const sheet = workbook.addWorksheet('Hatalar', { views: [{ state: 'frozen', ySplit: 1 }] })
    sheet.columns = [
      { header: 'Satır', width: 8 },
      { header: 'Alan', width: 18 },
      { header: 'Ne yapılmalı', width: 60 },
      ...file.headers.map((h) => ({ header: h, width: Math.max(14, h.length + 2) }))
    ]
    sheet.getRow(1).font = { bold: true }
    for (const e of result.errors) {
      const cells = file.rows[file.rowNumbers.indexOf(e.row)] ?? []
      sheet.addRow([e.row, e.field, e.message, ...file.headers.map((_, i) => cells[i] ?? '')])
    }
    const content = Buffer.from(await workbook.xlsx.writeBuffer())
    const temp = `${path}.${randomBytes(4).toString('hex')}.tmp`
    try {
      writeFileSync(temp, content)
      renameSync(temp, path)
    } catch (err) {
      rmSync(temp, { force: true })
      this.log.warn('Hata raporu yazılamadı', { error: err })
      throw AppError.businessRule(EXPORT_WRITE_FAILED_MESSAGE)
    }
    return { status: 'saved', fileName: basename(path) }
  }

  /** Kayıttan sonra doğrulama sonucunu bırakır. */
  release(token: string): void {
    if (this.last?.token === token) this.last = null
  }

  /** Son doğrulamanın sonucu (S7-A2.4 kaydetme adımı için). */
  getValidated(token: string): ValidatedImport | null {
    this.session.require()
    return this.last?.token === token ? this.last : null
  }

  private requireFile(token: string): ReadImport {
    const file = this.reader.get(token)
    if (!file) throw AppError.businessRule(IMPORT_STALE_MESSAGE)
    return file
  }
}

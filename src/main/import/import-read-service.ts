import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import type { z } from 'zod'
import type { ImportTemplateKind } from '@shared/constants/import-templates'
import type { IpcResponse } from '@shared/ipc/contract'
import { IMPORT_PREVIEW_ROWS, type importReadRequestSchema } from '@shared/schemas/import-read'
import { suggestMapping } from '@shared/utils/import-mapping'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { type Logger, noopLogger } from '../logging/file-logger'
import { IMPORT_READ_FAILED, parseImportWorkbook, type ParsedWorkbook } from './read-workbook'

type Request = z.output<typeof importReadRequestSchema>

/** Okunmuş dosya; doğrulama ve kayıt adımları (S7-A2.3, 2.4) bunu belirteçle alır. */
export interface ReadImport extends ParsedWorkbook {
  token: string
  kind: ImportTemplateKind
  fileName: string
}

export type ChooseImportFile = (kind: ImportTemplateKind) => Promise<string | null>

export interface ImportReadServiceDeps {
  chooseFile: ChooseImportFile
  log?: Logger
}

/**
 * İçe aktarma dosyasını okur (S7-A2.2): dosyayı main süreçte seçtirir, exceljs ile okur, ilk
 * satırları ve önerilen sütun eşleştirmesini döndürür. Tüm satırlar arayüze gönderilmez; main'de
 * son okunan dosya olarak tutulur. Veritabanına yazmaz.
 */
export class ImportReadService {
  private current: ReadImport | null = null
  private readonly log: Logger

  constructor(
    private readonly session: SessionStore,
    private readonly deps: ImportReadServiceDeps
  ) {
    this.log = deps.log ?? noopLogger
  }

  async read(request: Request): Promise<IpcResponse<'import:read'>> {
    this.session.require()
    const path = await this.deps.chooseFile(request.kind)
    if (!path) return { status: 'cancelled' }
    let buffer: Buffer
    try {
      buffer = readFileSync(path)
    } catch (err) {
      this.log.warn('İçe aktarma dosyası okunamadı', { error: err })
      throw AppError.businessRule(IMPORT_READ_FAILED)
    }
    const parsed = await parseImportWorkbook(buffer)
    const read: ReadImport = {
      ...parsed,
      token: randomUUID(),
      kind: request.kind,
      fileName: basename(path)
    }
    this.current = read
    return {
      status: 'read',
      token: read.token,
      kind: read.kind,
      fileName: read.fileName,
      sheetName: read.sheetName,
      headers: read.headers,
      rowCount: read.rows.length,
      preview: read.rows.slice(0, IMPORT_PREVIEW_ROWS),
      suggestedMapping: suggestMapping(read.kind, read.headers)
    }
  }

  /** Kayıttan sonra dosyayı bırakır: aynı dosya ikinci kez içe aktarılamaz. */
  release(token: string): void {
    if (this.current?.token === token) this.current = null
  }

  /** Son okunan dosya; belirteç uyuşmazsa (yeni dosya okunmuş) null. */
  get(token: string): ReadImport | null {
    this.session.require()
    return this.current?.token === token ? this.current : null
  }
}

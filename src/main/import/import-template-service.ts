import { randomBytes } from 'node:crypto'
import { renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, extname } from 'node:path'
import type { z } from 'zod'
import { importTemplateFileName } from '@shared/constants/import-templates'
import type { IpcResponse } from '@shared/ipc/contract'
import type { importTemplateSaveRequestSchema } from '@shared/schemas/import-template'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { EXPORT_WRITE_FAILED_MESSAGE, type ChooseSavePath } from '../export/export-service'
import { type Logger, noopLogger } from '../logging/file-logger'
import { buildImportTemplate } from './template-workbook'

type Request = z.output<typeof importTemplateSaveRequestSchema>

export interface ImportTemplateServiceDeps {
  chooseSavePath: ChooseSavePath
  log?: Logger
}

/** İçe aktarma şablonunu (.xlsx) kullanıcının seçtiği yere yazar. Oturum denetlenir; veri içermez, denetim kaydı yoktur. */
export class ImportTemplateService {
  private readonly log: Logger

  constructor(
    private readonly session: SessionStore,
    private readonly deps: ImportTemplateServiceDeps
  ) {
    this.log = deps.log ?? noopLogger
  }

  async save(request: Request): Promise<IpcResponse<'import-template:save'>> {
    this.session.require()
    const chosen = await this.deps.chooseSavePath(importTemplateFileName(request.kind), 'xlsx')
    if (!chosen) return { status: 'cancelled' }
    const path = extname(chosen).toLowerCase() === '.xlsx' ? chosen : `${chosen}.xlsx`
    const content = await buildImportTemplate(request.kind)
    const temp = `${path}.${randomBytes(4).toString('hex')}.tmp`
    try {
      writeFileSync(temp, content)
      renameSync(temp, path)
    } catch (err) {
      rmSync(temp, { force: true })
      this.log.warn('Şablon dosyası yazılamadı', { error: err })
      throw AppError.businessRule(EXPORT_WRITE_FAILED_MESSAGE)
    }
    return { status: 'saved', fileName: basename(path) }
  }
}

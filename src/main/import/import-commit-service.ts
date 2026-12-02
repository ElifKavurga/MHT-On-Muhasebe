import type Database from 'better-sqlite3'
import type { z } from 'zod'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import type { IpcResponse } from '@shared/ipc/contract'
import type { importCommitRequestSchema } from '@shared/schemas/import-validate'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { AuditRecorder } from '../services/audit-recorder'
import type { AccountPartyService } from '../services/account-party-service'
import type { ProductService } from '../services/product-service'
import type { ImportReadService } from './import-read-service'
import { IMPORT_STALE_MESSAGE, type ImportValidateService } from './import-validate-service'

type Request = z.output<typeof importCommitRequestSchema>

/**
 * İçe aktarma kaydı (S7-A2.4): son doğrulamadaki geçerli satırlar TEK transaction'da, mevcut ürün/
 * cari servisleriyle (kod üretimi, çakışma denetimi ve kayıt başına denetim dahil) eklenir; biri
 * başarısız olursa tamamı geri alınır. Hatalı satırlar kaydedilmez. Var olan kayıtlar güncellenmez:
 * kodu/barkodu çakışan satır doğrulamada hatalıdır. Başarılıysa dosya bırakılır (ikinci kayıt yok).
 */
export class ImportCommitService {
  private readonly audit: AuditRecorder
  private readonly run: (request: Request) => IpcResponse<'import:commit'>

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly reader: ImportReadService,
    private readonly validator: ImportValidateService,
    private readonly services: { products: ProductService; accountParties: AccountPartyService }
  ) {
    this.audit = new AuditRecorder(db)
    this.run = db.transaction((request: Request) => {
      const user = this.session.require()
      const file = this.reader.get(request.token)
      const checked = this.validator.getValidated(request.token)
      if (!file || !checked) throw AppError.businessRule(IMPORT_STALE_MESSAGE)
      if (checked.valid.length === 0) throw AppError.businessRule('Kaydedilecek geçerli satır yok.')
      for (const { parsed } of checked.valid) {
        if (parsed.kind === 'product') this.services.products.create(parsed.input)
        else this.services.accountParties.create(parsed.input)
      }
      this.audit.recordAction({
        action: AUDIT_ACTIONS.IMPORT_COMMIT,
        userId: user.userId,
        entityType: 'Import',
        details: {
          tür: file.kind === 'product' ? 'Ürün' : 'Cari',
          kaydedilen: checked.valid.length,
          hatalı: file.rows.length - checked.valid.length
        }
      })
      return { kind: file.kind, imported: checked.valid.length }
    })
  }

  commit(request: Request): IpcResponse<'import:commit'> {
    const result = this.run(request)
    this.validator.release(request.token)
    this.reader.release(request.token)
    return result
  }
}

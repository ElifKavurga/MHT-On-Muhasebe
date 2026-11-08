import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import type { UnitInput, UnitRecord } from '@shared/schemas/catalog'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { UnitRepository } from '../repositories/catalog-repository'
import { CatalogService } from './catalog-service'

/** Ölçü birimi kartları (ör. Adet, ADET). */
export class UnitService extends CatalogService<UnitRecord, UnitInput> {
  constructor(db: Database.Database, session: SessionStore) {
    super(
      db,
      session,
      new UnitRepository(db),
      'Unit',
      {
        create: AUDIT_ACTIONS.UNIT_CREATE,
        update: AUDIT_ACTIONS.UNIT_UPDATE,
        archive: AUDIT_ACTIONS.UNIT_ARCHIVE
      },
      'Birim bulunamadı. Listeyi yenileyip tekrar deneyin.'
    )
  }

  protected describe(record: UnitRecord): string {
    return `${record.name} (${record.code})`
  }

  protected duplicateError(): AppError {
    return AppError.alreadyExists('Bu birim adı veya kodu kullanılıyor. Farklı bir değer girin.', {
      name: ['Birim adı veya kodu kullanılıyor; farklı bir değer girin']
    })
  }
}

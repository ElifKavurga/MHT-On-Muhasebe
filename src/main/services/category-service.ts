import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import type { CategoryInput, CategoryRecord } from '@shared/schemas/catalog'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { CategoryRepository } from '../repositories/catalog-repository'
import { CatalogService } from './catalog-service'

/** Ürün kategorisi kartları. */
export class CategoryService extends CatalogService<CategoryRecord, CategoryInput> {
  constructor(db: Database.Database, session: SessionStore) {
    super(
      db,
      session,
      new CategoryRepository(db),
      'Category',
      {
        create: AUDIT_ACTIONS.CATEGORY_CREATE,
        update: AUDIT_ACTIONS.CATEGORY_UPDATE,
        archive: AUDIT_ACTIONS.CATEGORY_ARCHIVE
      },
      'Kategori bulunamadı. Listeyi yenileyip tekrar deneyin.'
    )
  }

  protected describe(record: CategoryRecord): string {
    return record.name
  }

  protected duplicateError(): AppError {
    return AppError.alreadyExists('Bu kategori adı kullanılıyor. Farklı bir ad girin.', {
      name: ['Bu kategori adı kullanılıyor; farklı bir ad girin']
    })
  }
}

import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import type { WarehouseInput, WarehouseRecord } from '@shared/schemas/catalog'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { WarehouseRepository } from '../repositories/catalog-repository'
import { CatalogService } from './catalog-service'

const CODE_PREFIX = 'DEP-'
const CODE_DIGITS = 4

/** Depo kartları. Varsayılan depo ("Ana Depo") pasife alınamaz. */
export class WarehouseService extends CatalogService<WarehouseRecord, WarehouseInput> {
  private readonly warehouses: WarehouseRepository

  constructor(db: Database.Database, session: SessionStore) {
    const repo = new WarehouseRepository(db)
    super(
      db,
      session,
      repo,
      'Warehouse',
      {
        create: AUDIT_ACTIONS.WAREHOUSE_CREATE,
        update: AUDIT_ACTIONS.WAREHOUSE_UPDATE,
        archive: AUDIT_ACTIONS.WAREHOUSE_ARCHIVE
      },
      'Depo bulunamadı. Listeyi yenileyip tekrar deneyin.'
    )
    this.warehouses = repo
  }

  /** Kod boşsa `DEP-0002` gibi sıradaki numara verilir; güncellemede boş kod mevcut kodu korur. */
  protected override prepare(input: WarehouseInput, existing?: WarehouseRecord): WarehouseInput {
    if (input.code !== '') return { ...input, code: input.code.toUpperCase() }
    const code =
      existing?.code ??
      `${CODE_PREFIX}${String(this.warehouses.maxCodeNumber() + 1).padStart(CODE_DIGITS, '0')}`
    return { ...input, code }
  }

  protected override beforeArchive(record: WarehouseRecord): void {
    if (record.isDefault) {
      throw AppError.businessRule('Varsayılan depo pasife alınamaz.')
    }
  }

  protected describe(record: WarehouseRecord): string {
    return `${record.name} (${record.code})`
  }

  protected duplicateError(): AppError {
    return AppError.alreadyExists('Bu depo adı veya kodu kullanılıyor. Farklı bir değer girin.', {
      name: ['Depo adı veya kodu kullanılıyor; farklı bir değer girin']
    })
  }
}

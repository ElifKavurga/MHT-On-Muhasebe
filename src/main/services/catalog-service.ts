import type Database from 'better-sqlite3'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import type { CatalogFilter, CatalogRepo } from '../repositories/catalog-repository'
import { AuditRecorder } from './audit-recorder'

export interface CatalogListRequest {
  search?: string | undefined
  isActive?: boolean | 'all' | undefined
  page?: number | undefined
  pageSize?: number | undefined
}

export interface CatalogListResponse<Rec> {
  items: Rec[]
  total: number
  page: number
  pageSize: number
}

export interface CatalogActions {
  create: string
  update: string
  archive: string
}

/**
 * Depo, kategori ve birim kartlarının ortak iş akışı: oturum denetimi, tek transaction,
 * benzersizlik hatasını alan hatasına çevirme, pasife alma ve denetim kaydı. Kart silinmez.
 */
export abstract class CatalogService<Rec extends { id: number; isActive: boolean }, In> {
  private readonly createTx: (input: In) => Rec
  private readonly updateTx: (id: number, input: In) => Rec
  private readonly archiveTx: (id: number) => Rec

  protected constructor(
    db: Database.Database,
    protected readonly session: SessionStore,
    protected readonly repo: CatalogRepo<Rec, In>,
    private readonly entityType: string,
    private readonly actions: CatalogActions,
    private readonly notFoundMessage: string,
    private readonly audit = new AuditRecorder(db)
  ) {
    this.createTx = db.transaction((input: In) => {
      const created = this.guard(() => this.repo.create(this.prepare(input)))
      this.record(this.actions.create, created)
      return created
    })
    this.updateTx = db.transaction((id: number, input: In) => {
      const existing = this.mustFind(id)
      const updated = this.guard(() => this.repo.update(id, this.prepare(input, existing)))
      if (!updated) throw AppError.notFound(this.notFoundMessage)
      this.record(this.actions.update, updated)
      return updated
    })
    this.archiveTx = db.transaction((id: number) => {
      const before = this.mustFind(id)
      this.beforeArchive(before)
      this.repo.archive(id)
      const after = this.mustFind(id)
      if (before.isActive) this.record(this.actions.archive, after)
      return after
    })
  }

  list(request: CatalogListRequest): CatalogListResponse<Rec> {
    this.session.require()
    const filter: CatalogFilter = {
      search: request.search,
      isActive: request.isActive ?? true,
      page: request.page ?? 1,
      pageSize: request.pageSize ?? 50
    }
    const { items, total } = this.repo.list(filter)
    return { items, total, page: filter.page, pageSize: filter.pageSize }
  }

  create(input: In): Rec {
    this.session.require()
    return this.createTx(input)
  }

  update(id: number, input: In): Rec {
    this.session.require()
    return this.updateTx(id, input)
  }

  /** Silme yerine pasife alır; tekrar çağrılırsa aynı sonucu verir. */
  archive(id: number): Rec {
    this.session.require()
    return this.archiveTx(id)
  }

  /** Yazmadan önce girdiyi tamamlar (ör. otomatik kod). */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected prepare(input: In, existing?: Rec): In {
    return input
  }

  /** Pasife almayı engelleyen kural varsa hata fırlatır. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected beforeArchive(record: Rec): void {}

  protected abstract describe(record: Rec): string

  /** Benzersiz sütun çakışmasında hangi alanın hata alacağını ve iletiyi verir. */
  protected abstract duplicateError(): AppError

  private guard<T>(write: () => T): T {
    try {
      return write()
    } catch (error) {
      if ((error as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE') {
        throw this.duplicateError()
      }
      throw error
    }
  }

  private mustFind(id: number): Rec {
    const record = this.repo.findById(id)
    if (!record) throw AppError.notFound(this.notFoundMessage)
    return record
  }

  private record(action: string, rec: Rec): void {
    this.audit.recordAction({
      action,
      userId: this.session.current()?.userId,
      entityType: this.entityType,
      entityId: rec.id,
      details: this.describe(rec)
    })
  }
}

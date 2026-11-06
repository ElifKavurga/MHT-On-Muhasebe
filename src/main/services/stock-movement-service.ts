import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { SessionStore } from '../auth/session-store'
import { StockMovementRepository } from '../repositories/stock-movement-repository'

/** Stok hareketi sorguları: oturum denetimi ve sayfalama. Hareketler fatura servisinde yazılır. */
export class StockMovementService {
  private readonly repo: StockMovementRepository

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    repo = new StockMovementRepository(db)
  ) {
    this.repo = repo
  }

  list(request: IpcRequest<'stock-movement:list'>): IpcResponse<'stock-movement:list'> {
    this.session.require()
    const filter = {
      productId: request.productId,
      type: request.type,
      dateFrom: request.dateFrom,
      dateTo: request.dateTo,
      page: request.page ?? 1,
      pageSize: request.pageSize ?? 50
    }
    const { items, total } = this.repo.list(filter)
    return { items, total, page: filter.page, pageSize: filter.pageSize }
  }
}

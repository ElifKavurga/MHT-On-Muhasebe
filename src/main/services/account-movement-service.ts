import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { AccountMovementRepository } from '../repositories/account-movement-repository'

/** Cari ekstresi sorguları: oturum denetimi ve sayfalama. Hareketleri fatura servisi yazar. */
export class AccountMovementService {
  private readonly repo: AccountMovementRepository

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    repo = new AccountMovementRepository(db)
  ) {
    this.repo = repo
  }

  list(request: IpcRequest<'account-movement:list'>): IpcResponse<'account-movement:list'> {
    this.session.require()
    if (!this.repo.partyExists(request.accountPartyId)) {
      throw AppError.notFound('Cari bulunamadı. Listeyi yenileyip tekrar deneyin.')
    }
    const page = request.page ?? 1
    const pageSize = request.pageSize ?? 50
    const { items, total } = this.repo.listByAccountParty(request.accountPartyId, page, pageSize)
    return { items, total, page, pageSize }
  }
}

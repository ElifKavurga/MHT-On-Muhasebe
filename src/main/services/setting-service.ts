import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import { SettingRepository } from '../repositories/setting-repository'

/**
 * Servis şablonu: iş kuralı ve transaction burada, SQL repository'dedir.
 * Çok adımlı yazmalar `db.transaction` içinde yapılır; hata olursa tamamı geri alınır.
 */
export class SettingService {
  private readonly repo: SettingRepository
  private readonly setInTransaction: (key: string, value: string) => string

  constructor(db: Database.Database, repo = new SettingRepository(db)) {
    this.repo = repo
    this.setInTransaction = db.transaction((key: string, value: string) => {
      this.repo.set(key, value)
      return this.repo.get(key) ?? value
    })
  }

  get(request: IpcRequest<'setting:get'>): IpcResponse<'setting:get'> {
    return { key: request.key, value: this.repo.get(request.key) }
  }

  set(request: IpcRequest<'setting:set'>): IpcResponse<'setting:set'> {
    return { key: request.key, value: this.setInTransaction(request.key, request.value) }
  }
}

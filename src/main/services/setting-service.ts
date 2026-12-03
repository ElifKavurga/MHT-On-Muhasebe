import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import { ALLOW_NEGATIVE_STOCK_KEY } from '@shared/constants/settings'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { SettingRepository } from '../repositories/setting-repository'

/**
 * Servis şablonu: iş kuralı ve transaction burada, SQL repository'dedir.
 * Çok adımlı yazmalar `db.transaction` içinde yapılır; hata olursa tamamı geri alınır.
 */
export class SettingService {
  private readonly repo: SettingRepository
  private readonly setInTransaction: (key: string, value: string) => string

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    repo = new SettingRepository(db)
  ) {
    this.repo = repo
    this.setInTransaction = db.transaction((key: string, value: string) => {
      this.repo.set(key, value)
      return this.repo.get(key) ?? value
    })
  }

  get(request: IpcRequest<'setting:get'>): IpcResponse<'setting:get'> {
    this.session.require()
    return { key: request.key, value: this.repo.get(request.key) }
  }

  set(request: IpcRequest<'setting:set'>): IpcResponse<'setting:set'> {
    this.session.require()
    if (
      request.key === ALLOW_NEGATIVE_STOCK_KEY &&
      request.value !== '0' &&
      request.value !== '1'
    ) {
      throw AppError.validation('Negatif stok izni 0 (engelle) veya 1 (izin ver) olmalı.', {
        value: ['Geçersiz değer']
      })
    }
    return { key: request.key, value: this.setInTransaction(request.key, request.value) }
  }
}

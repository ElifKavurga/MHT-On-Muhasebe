import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { CashAccountInput } from '@shared/schemas/cash-account'
import { dateToDateOnly } from '@shared/utils/date'
import type { SessionStore } from '../auth/session-store'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { AppError } from '../errors/app-error'
import {
  CashAccountRepository,
  type CashAccountWrite
} from '../repositories/cash-account-repository'
import { CashMovementRepository } from '../repositories/cash-movement-repository'
import { AuditRecorder } from './audit-recorder'

const CODE_PREFIX = 'KSA-'
const CODE_DIGITS = 4
const NOT_FOUND_MESSAGE = 'Hesap bulunamadı. Listeyi yenileyip tekrar deneyin.'

export const OPENING_BALANCE_DESCRIPTION = 'Açılış bakiyesi'

/** Açılış bakiyesi opsiyoneldir; verilmezse 0 sayılır. */
export type CashAccountCreate = CashAccountInput & { openingBalance?: number }

const orNull = (value: string): string | null => (value === '' ? null : value)

/** Kasa/banka/POS hesap işlemleri: oturum denetimi, kod üretimi, benzersizlik ve pasife alma. */
export class CashAccountService {
  private readonly repo: CashAccountRepository
  private readonly createTx: (input: CashAccountCreate) => IpcResponse<'cash-account:create'>
  private readonly updateTx: (
    id: number,
    input: CashAccountInput
  ) => IpcResponse<'cash-account:update'>

  private readonly archiveTx: (id: number) => IpcResponse<'cash-account:archive'>

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    repo = new CashAccountRepository(db),
    private readonly audit = new AuditRecorder(db)
  ) {
    this.repo = repo
    const movements = new CashMovementRepository(db)
    this.createTx = db.transaction((input: CashAccountCreate) => {
      const code = input.code === '' ? this.nextCode() : this.checkedCode(input.code, null)
      const created = this.repo.create(this.toWrite(input, code))
      // Açılış bakiyesi hesabı oluşturan transaction'da hareket olarak yazılır; bakiye elle atanmaz.
      const opening = input.openingBalance ?? 0
      if (opening !== 0) {
        movements.create({
          cashAccountId: created.id,
          accountPartyId: null,
          type: opening > 0 ? 'IN' : 'OUT',
          amount: Math.abs(opening),
          date: dateToDateOnly(new Date()),
          description: OPENING_BALANCE_DESCRIPTION,
          isOpening: true
        })
        movements.adjustCashBalance(created.id, opening)
      }
      this.record(AUDIT_ACTIONS.CASH_ACCOUNT_CREATE, created)
      return this.mustFind(created.id)
    })
    this.updateTx = db.transaction((id: number, input: CashAccountInput) => {
      const existing = this.repo.findById(id)
      if (!existing) throw AppError.notFound(NOT_FOUND_MESSAGE)
      // Kod boş bırakılırsa mevcut kod korunur.
      const code =
        input.code === '' ? (existing.code ?? this.nextCode()) : this.checkedCode(input.code, id)
      const updated = this.repo.update(id, this.toWrite(input, code))
      if (!updated) throw AppError.notFound(NOT_FOUND_MESSAGE)
      this.record(AUDIT_ACTIONS.CASH_ACCOUNT_UPDATE, updated)
      return updated
    })
    this.archiveTx = db.transaction((id: number) => {
      const before = this.repo.findById(id)
      if (!this.repo.softDelete(id)) throw AppError.notFound(NOT_FOUND_MESSAGE)
      const after = this.mustFind(id)
      if (before?.isActive) this.record(AUDIT_ACTIONS.CASH_ACCOUNT_ARCHIVE, after)
      return after
    })
  }

  list(request: IpcRequest<'cash-account:list'>): IpcResponse<'cash-account:list'> {
    this.session.require()
    const filter = {
      search: request.search,
      type: request.type,
      isActive: request.isActive ?? true,
      page: request.page ?? 1,
      pageSize: request.pageSize ?? 50
    }
    const { items, total } = this.repo.list(filter)
    return { items, total, page: filter.page, pageSize: filter.pageSize }
  }

  getById(request: IpcRequest<'cash-account:get-by-id'>): IpcResponse<'cash-account:get-by-id'> {
    this.session.require()
    return this.mustFind(request.id)
  }

  /**
   * Yeni hesap. Bakiye doğrudan yazılmaz; açılış bakiyesi sıfırdan farklıysa aynı transaction'da
   * bir açılış hareketi (pozitif: giriş, negatif: çıkış) yazılır ve bakiye ondan oluşur. Kod boşsa `KSA-0001` biçiminde
   * bir sonraki numara verilir.
   */
  create(request: IpcRequest<'cash-account:create'>): IpcResponse<'cash-account:create'> {
    this.session.require()
    return this.createTx(request as CashAccountCreate)
  }

  update(request: IpcRequest<'cash-account:update'>): IpcResponse<'cash-account:update'> {
    this.session.require()
    const { id, ...input } = request
    return this.updateTx(id, input as CashAccountInput)
  }

  /** Silme yerine pasife alır; tekrar çağrılırsa aynı sonucu verir. */
  archive(request: IpcRequest<'cash-account:archive'>): IpcResponse<'cash-account:archive'> {
    this.session.require()
    return this.archiveTx(request.id)
  }

  /** Denetim kaydı: hesap adı ve kodu ayrıntıya yazılır; IBAN yazılmaz (aynı transaction içinde). */
  private record(action: string, rec: { id: number; name: string; code: string | null }): void {
    this.audit.recordAction({
      action,
      userId: this.session.current()?.userId,
      entityType: 'CashAccount',
      entityId: rec.id,
      details: `${rec.name} (${rec.code ?? 'kodsuz'})`
    })
  }

  private nextCode(): string {
    return `${CODE_PREFIX}${String(this.repo.maxCodeNumber() + 1).padStart(CODE_DIGITS, '0')}`
  }

  /** Kodu büyük harfe çevirir; başka bir hesaba aitse hata verir. */
  private checkedCode(raw: string, ownId: number | null): string {
    const code = raw.toUpperCase()
    const other = this.repo.findByCode(code)
    if (other && other.id !== ownId) {
      throw AppError.alreadyExists('Bu hesap kodu başka bir hesaba ait. Farklı bir kod girin.', {
        code: ['Bu hesap kodu kullanılıyor; farklı bir kod girin veya boş bırakın']
      })
    }
    return code
  }

  private toWrite(input: CashAccountInput, code: string): CashAccountWrite {
    return {
      code,
      name: input.name,
      type: input.type,
      bankName: orNull(input.bankName),
      iban: orNull(input.iban),
      accountNumber: orNull(input.accountNumber)
    }
  }

  private mustFind(id: number): IpcResponse<'cash-account:get-by-id'> {
    const record = this.repo.findById(id)
    if (!record) throw AppError.notFound(NOT_FOUND_MESSAGE)
    return record
  }
}

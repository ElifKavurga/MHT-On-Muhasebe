import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import {
  cashMovementInputSchema,
  cashTransferInputSchema,
  type CashMovementInput,
  type CashTransferInput
} from '@shared/schemas/cash-movement'
import { dateToDateOnly } from '@shared/utils/date'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { AccountMovementRepository } from '../repositories/account-movement-repository'
import { CashMovementRepository } from '../repositories/cash-movement-repository'
import { AuditRecorder } from './audit-recorder'

type Kind = 'COLLECTION' | 'PAYMENT'

const NOT_FOUND_MESSAGE = 'Hareket bulunamadı. Listeyi yenileyip tekrar deneyin.'

/**
 * Tahsilat ve ödeme: tek transaction'da nakit hareketi + kasa/banka bakiyesi + cari hareketi +
 * cari bakiye yazılır. Tahsilat kasaya girer ve cariyi alacaklandırır; ödeme kasadan çıkar ve
 * cariyi borçlandırır (cari tarafında borç/alacak azalır). Hareket silinmez.
 */
export class CashMovementService {
  private readonly repo: CashMovementRepository
  private readonly collectionTx: (
    input: CashMovementInput
  ) => IpcResponse<'cash-movement:create-collection'>
  private readonly paymentTx: (
    input: CashMovementInput
  ) => IpcResponse<'cash-movement:create-payment'>

  private readonly transferTx: (input: CashTransferInput) => IpcResponse<'cash-movement:transfer'>

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    repo = new CashMovementRepository(db),
    private readonly accountMovements = new AccountMovementRepository(db),
    private readonly audit = new AuditRecorder(db)
  ) {
    this.repo = repo
    this.collectionTx = db.transaction((input: CashMovementInput) =>
      this.write('COLLECTION', input)
    )
    this.paymentTx = db.transaction((input: CashMovementInput) => this.write('PAYMENT', input))
    this.transferTx = db.transaction((input: CashTransferInput) => this.writeTransfer(input))
  }

  list(request: IpcRequest<'cash-movement:list'>): IpcResponse<'cash-movement:list'> {
    this.session.require()
    if (!this.repo.findCashAccount(request.cashAccountId)) {
      throw AppError.notFound(
        'Kasa veya banka hesabı bulunamadı. Listeyi yenileyip tekrar deneyin.'
      )
    }
    const page = request.page ?? 1
    const pageSize = request.pageSize ?? 50
    const { items, total } = this.repo.listByCashAccount(request.cashAccountId, page, pageSize)
    return { items, total, page, pageSize }
  }

  /** Tahsilat: kasa/banka girişi, cari borcu düşer (fazlası cari avansı olur). */
  createCollection(
    request: IpcRequest<'cash-movement:create-collection'>
  ): IpcResponse<'cash-movement:create-collection'> {
    this.session.require()
    return this.collectionTx(cashMovementInputSchema.parse(request))
  }

  /** Ödeme: kasa/banka çıkışı, cari alacağı düşer (fazlası cari borcu olur). */
  createPayment(
    request: IpcRequest<'cash-movement:create-payment'>
  ): IpcResponse<'cash-movement:create-payment'> {
    this.session.require()
    return this.paymentTx(cashMovementInputSchema.parse(request))
  }

  /**
   * Virman: tek transaction'da çıkış hesabından OUT, giriş hesabına IN hareketi yazılır ve iki
   * hesap bakiyesi güncellenir. Cari etkilenmez. Hesap bakiyesi eksiye düşebilir (ödeme ile aynı
   * kural). Herhangi bir adım hata verirse hiçbir şey yazılmaz.
   */
  transferBetweenAccounts(
    request: IpcRequest<'cash-movement:transfer'>
  ): IpcResponse<'cash-movement:transfer'> {
    this.session.require()
    return this.transferTx(cashTransferInputSchema.parse(request))
  }

  private writeTransfer(input: CashTransferInput): IpcResponse<'cash-movement:transfer'> {
    const check = (id: number, field: 'fromAccountId' | 'toAccountId'): string => {
      const account = this.repo.findCashAccount(id)
      if (!account) {
        throw AppError.validation(
          'Seçilen kasa veya banka hesabı bulunamadı. Hesabı yeniden seçin.',
          { [field]: ['Kasa veya banka hesabı seçin'] }
        )
      }
      if (!account.isActive) {
        throw AppError.businessRule(
          'Seçilen hesap pasif. Aktif bir kasa veya banka hesabı seçin.',
          { [field]: ['Pasif hesap kullanılamaz'] }
        )
      }
      return account.name
    }
    const fromName = check(input.fromAccountId, 'fromAccountId')
    const toName = check(input.toAccountId, 'toAccountId')

    const date = input.date ?? dateToDateOnly(new Date())
    const description =
      input.description === '' ? `Virman: ${fromName} -> ${toName}` : input.description
    const transferRef = randomUUID()
    const base = { accountPartyId: null, amount: input.amount, date, description, transferRef }
    const outId = this.repo.create({ ...base, cashAccountId: input.fromAccountId, type: 'OUT' })
    this.repo.adjustCashBalance(input.fromAccountId, -input.amount)
    const inId = this.repo.create({ ...base, cashAccountId: input.toAccountId, type: 'IN' })
    this.repo.adjustCashBalance(input.toAccountId, input.amount)

    // Denetim kaydı: tutar ve hesap adı yazılmaz.
    this.audit.recordAction({
      action: AUDIT_ACTIONS.CASH_TRANSFER,
      userId: this.session.current()?.userId,
      entityType: 'CashMovement',
      entityId: outId,
      details: 'virman'
    })
    const out = this.repo.findById(outId)
    const inbound = this.repo.findById(inId)
    if (!out || !inbound) throw AppError.notFound(NOT_FOUND_MESSAGE)
    return { out, in: inbound }
  }

  private write(
    kind: Kind,
    input: CashMovementInput
  ): IpcResponse<'cash-movement:create-collection'> {
    const cash = this.repo.findCashAccount(input.cashAccountId)
    if (!cash) {
      throw AppError.validation(
        'Seçilen kasa veya banka hesabı bulunamadı. Hesabı yeniden seçin.',
        {
          cashAccountId: ['Kasa veya banka hesabı seçin']
        }
      )
    }
    if (!cash.isActive) {
      throw AppError.businessRule('Seçilen hesap pasif. Aktif bir kasa veya banka hesabı seçin.', {
        cashAccountId: ['Pasif hesap kullanılamaz']
      })
    }
    const party = this.repo.findParty(input.accountPartyId)
    if (!party) {
      throw AppError.validation('Seçilen cari bulunamadı. Cariyi yeniden seçin.', {
        accountPartyId: ['Cari seçin']
      })
    }
    if (!party.isActive) {
      throw AppError.businessRule('Seçilen cari pasif. Aktif bir cari seçin.', {
        accountPartyId: ['Pasif cari ile işlem yapılamaz']
      })
    }

    const isCollection = kind === 'COLLECTION'
    const date = input.date ?? dateToDateOnly(new Date())
    const description = input.description === '' ? null : input.description
    const id = this.repo.create({
      cashAccountId: input.cashAccountId,
      accountPartyId: input.accountPartyId,
      type: isCollection ? 'IN' : 'OUT',
      amount: input.amount,
      date,
      description
    })
    this.repo.adjustCashBalance(input.cashAccountId, isCollection ? input.amount : -input.amount)
    this.accountMovements.create({
      accountPartyId: input.accountPartyId,
      invoiceId: null,
      cashAccountId: input.cashAccountId,
      movementType: kind,
      debitAmount: isCollection ? 0 : input.amount,
      creditAmount: isCollection ? input.amount : 0,
      date,
      description: description ?? (isCollection ? 'Tahsilat' : 'Ödeme')
    })
    this.repo.settleParty(input.accountPartyId, kind, input.amount)

    // Denetim kaydı: tutar ve cari adı yazılmaz.
    this.audit.recordAction({
      action: isCollection ? AUDIT_ACTIONS.COLLECTION_CREATE : AUDIT_ACTIONS.PAYMENT_CREATE,
      userId: this.session.current()?.userId,
      entityType: 'CashMovement',
      entityId: id,
      details: isCollection ? 'tahsilat' : 'ödeme'
    })
    const created = this.repo.findById(id)
    if (!created) throw AppError.notFound(NOT_FOUND_MESSAGE)
    return created
  }
}

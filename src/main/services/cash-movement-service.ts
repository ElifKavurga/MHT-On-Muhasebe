import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import { cashMovementInputSchema, type CashMovementInput } from '@shared/schemas/cash-movement'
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

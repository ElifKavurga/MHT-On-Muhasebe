import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { CHEQUE_INITIAL_STATUS, CHEQUE_KIND_LABELS } from '@shared/constants/cheque'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import {
  chequeGetRequestSchema,
  chequeInputSchema,
  chequeListRequestSchema,
  type ChequeInput
} from '@shared/schemas/cheque'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { AccountMovementRepository } from '../repositories/account-movement-repository'
import { CashMovementRepository } from '../repositories/cash-movement-repository'
import { ChequeRepository } from '../repositories/cheque-repository'
import { AuditRecorder } from './audit-recorder'

const NOT_FOUND = 'Çek/senet bulunamadı. Listeyi yenileyip tekrar deneyin.'

/**
 * Çek/senet kaydı (FR-37). Kayıt, tek transaction'da cari hareketi ve cari bakiyeyi de yazar:
 * alınan çek/senet cariyi alacaklandırır (tahsilat gibi borcu düşer, fazlası avans olur), verilen
 * cariyi borçlandırır (ödeme gibi). Para, tahsil/ödeme geçişinde kasaya girer/çıkar (S7-A4.3).
 * Kayıt silinmez.
 */
export class ChequeService {
  private readonly createTx: (input: ChequeInput) => IpcResponse<'cheque:create'>

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly repo = new ChequeRepository(db),
    private readonly cash = new CashMovementRepository(db),
    private readonly accountMovements = new AccountMovementRepository(db),
    private readonly audit = new AuditRecorder(db)
  ) {
    this.createTx = db.transaction((input: ChequeInput) => this.createNow(input))
  }

  list(request: IpcRequest<'cheque:list'>): IpcResponse<'cheque:list'> {
    this.session.require()
    const items = this.repo.list(chequeListRequestSchema.parse(request))
    const total = items.filter((c) => c.status !== 'CANCELLED').reduce((s, c) => s + c.amount, 0)
    return { items, total }
  }

  get(request: IpcRequest<'cheque:get'>): IpcResponse<'cheque:get'> {
    this.session.require()
    const found = this.repo.findById(chequeGetRequestSchema.parse(request).id)
    if (!found) throw AppError.notFound(NOT_FOUND)
    return found
  }

  create(request: IpcRequest<'cheque:create'>): IpcResponse<'cheque:create'> {
    this.session.require()
    return this.createTx(chequeInputSchema.parse(request))
  }

  private createNow(input: ChequeInput): IpcResponse<'cheque:create'> {
    const party = this.cash.findParty(input.accountPartyId)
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
    const write = {
      direction: input.direction,
      kind: input.kind,
      documentNumber: input.documentNumber,
      bankName: input.bankName === '' ? null : input.bankName,
      bankBranch: input.bankBranch === '' ? null : input.bankBranch,
      issueDate: input.issueDate,
      dueDate: input.dueDate,
      amount: input.amount,
      accountPartyId: input.accountPartyId,
      status: CHEQUE_INITIAL_STATUS[input.direction],
      description: input.description === '' ? null : input.description
    }
    if (this.repo.hasDuplicate(write)) {
      throw AppError.alreadyExists(
        `Bu ${CHEQUE_KIND_LABELS[input.kind].toLowerCase()} numarası zaten kayıtlı. Numarayı kontrol edin.`,
        { documentNumber: ['Aynı numaralı kayıt var'] }
      )
    }
    const id = this.repo.create(write)

    const received = input.direction === 'RECEIVED'
    this.accountMovements.create({
      accountPartyId: input.accountPartyId,
      invoiceId: null,
      chequeId: id,
      movementType: received ? 'CHEQUE_RECEIVED' : 'CHEQUE_ISSUED',
      debitAmount: received ? 0 : input.amount,
      creditAmount: received ? input.amount : 0,
      date: input.issueDate,
      description: `${CHEQUE_KIND_LABELS[input.kind]} ${input.documentNumber}`
    })
    this.cash.settleParty(input.accountPartyId, received ? 'COLLECTION' : 'PAYMENT', input.amount)

    // Denetim kaydı: tutar, numara ve cari adı yazılmaz.
    this.audit.recordAction({
      action: AUDIT_ACTIONS.CHEQUE_CREATE,
      userId: this.session.current()?.userId,
      entityType: 'Cheque',
      entityId: id,
      details: received ? 'alınan' : 'verilen'
    })
    const created = this.repo.findById(id)
    if (!created) throw AppError.notFound(NOT_FOUND)
    return created
  }
}

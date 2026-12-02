import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import {
  CHEQUE_INITIAL_STATUS,
  CHEQUE_KIND_LABELS,
  CHEQUE_STATUS_LABELS,
  canTransition
} from '@shared/constants/cheque'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import {
  chequeGetRequestSchema,
  chequeInputSchema,
  chequeListRequestSchema,
  chequeTransitionInputSchema,
  type ChequeInput,
  type ChequeTransitionInput
} from '@shared/schemas/cheque'
import { dateToDateOnly } from '@shared/utils/date'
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
 * cariyi borçlandırır (ödeme gibi).
 *
 * Durum geçişleri (S7-A4.3), her biri tek transaction'da kayıt + hareket + bakiye:
 * - Tahsil edildi: kasa/banka girişi; cari zaten alacaklandırılmıştı, değişmez.
 * - Ödendi: kasa/banka çıkışı; cari değişmez.
 * - Ciro edildi: ciro edilen cari borçlandırılır (ödeme gibi); ilk cari değişmez.
 * - Karşılıksız: kayıtta yapılan cari etkisi geri alınır (ciro edilmişse ciro edilen cari de).
 * - İptal (hatalı kayıt): kayıt anındaki cari etkisi ters hareketle geri alınır.
 * Kayıt ve hareketler silinmez.
 */
export class ChequeService {
  private readonly createTx: (input: ChequeInput) => IpcResponse<'cheque:create'>
  private readonly transitionTx: (input: ChequeTransitionInput) => IpcResponse<'cheque:transition'>

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly repo = new ChequeRepository(db),
    private readonly cash = new CashMovementRepository(db),
    private readonly accountMovements = new AccountMovementRepository(db),
    private readonly audit = new AuditRecorder(db)
  ) {
    this.createTx = db.transaction((input: ChequeInput) => this.createNow(input))
    this.transitionTx = db.transaction((input: ChequeTransitionInput) => this.transitionNow(input))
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

  transition(request: IpcRequest<'cheque:transition'>): IpcResponse<'cheque:transition'> {
    this.session.require()
    return this.transitionTx(chequeTransitionInputSchema.parse(request))
  }

  /** Cari hareketi + cari bakiye: borç hareketi ödeme gibi, alacak hareketi tahsilat gibi işlenir. */
  private partyEffect(
    partyId: number,
    chequeId: number,
    movementType: 'CHEQUE_ENDORSED' | 'CHEQUE_BOUNCED' | 'CANCEL',
    side: 'DEBIT' | 'CREDIT',
    amount: number,
    date: string,
    description: string
  ): void {
    this.accountMovements.create({
      accountPartyId: partyId,
      invoiceId: null,
      chequeId,
      movementType,
      debitAmount: side === 'DEBIT' ? amount : 0,
      creditAmount: side === 'CREDIT' ? amount : 0,
      date,
      description
    })
    this.cash.settleParty(partyId, side === 'DEBIT' ? 'PAYMENT' : 'COLLECTION', amount)
  }

  private activeAccount(id: number | undefined): number {
    const account = id === undefined ? null : this.cash.findCashAccount(id)
    if (!account) {
      throw AppError.validation(
        'Seçilen kasa veya banka hesabı bulunamadı. Hesabı yeniden seçin.',
        {
          cashAccountId: ['Kasa veya banka hesabı seçin']
        }
      )
    }
    if (!account.isActive) {
      throw AppError.businessRule('Seçilen hesap pasif. Aktif bir kasa veya banka hesabı seçin.', {
        cashAccountId: ['Pasif hesap kullanılamaz']
      })
    }
    return account.id
  }

  private transitionNow(input: ChequeTransitionInput): IpcResponse<'cheque:transition'> {
    const c = this.repo.findById(input.id)
    if (!c) throw AppError.notFound(NOT_FOUND)
    if (!canTransition(c.direction, c.status, input.to)) {
      throw AppError.businessRule(
        `Bu kayıt "${CHEQUE_STATUS_LABELS[c.status]}" durumundan "${CHEQUE_STATUS_LABELS[input.to]}" durumuna geçirilemez.`
      )
    }
    const date = input.date ?? dateToDateOnly(new Date())
    const label = `${CHEQUE_KIND_LABELS[c.kind]} ${c.documentNumber}`
    const extra: { cashAccountId?: number; endorsedPartyId?: number } = {}

    if (input.to === 'COLLECTED' || input.to === 'PAID') {
      const accountId = this.activeAccount(input.cashAccountId)
      const inbound = input.to === 'COLLECTED'
      this.cash.create({
        cashAccountId: accountId,
        accountPartyId: null,
        type: inbound ? 'IN' : 'OUT',
        amount: c.amount,
        date,
        description: `${label} ${inbound ? 'tahsili' : 'ödemesi'}`,
        chequeId: c.id
      })
      this.cash.adjustCashBalance(accountId, inbound ? c.amount : -c.amount)
      extra.cashAccountId = accountId
    } else if (input.to === 'ENDORSED') {
      const party = this.cash.findParty(input.endorsedPartyId ?? 0)
      if (!party) {
        throw AppError.validation('Seçilen cari bulunamadı. Cariyi yeniden seçin.', {
          endorsedPartyId: ['Ciro edilen cariyi seçin']
        })
      }
      if (!party.isActive) {
        throw AppError.businessRule('Seçilen cari pasif. Aktif bir cari seçin.', {
          endorsedPartyId: ['Pasif cari ile işlem yapılamaz']
        })
      }
      if (party.id === c.accountPartyId) {
        throw AppError.businessRule(
          'Çek/senet aldığınız cariye ciro edilemez. Başka bir cari seçin.',
          {
            endorsedPartyId: ['Çeki veren cari seçilemez']
          }
        )
      }
      this.partyEffect(party.id, c.id, 'CHEQUE_ENDORSED', 'DEBIT', c.amount, date, `${label} ciro`)
      extra.endorsedPartyId = party.id
    } else if (input.to === 'BOUNCED') {
      const text = `${label} karşılıksız`
      if (c.direction === 'RECEIVED') {
        this.partyEffect(c.accountPartyId, c.id, 'CHEQUE_BOUNCED', 'DEBIT', c.amount, date, text)
        if (c.status === 'ENDORSED' && c.endorsedPartyId !== null) {
          this.partyEffect(
            c.endorsedPartyId,
            c.id,
            'CHEQUE_BOUNCED',
            'CREDIT',
            c.amount,
            date,
            text
          )
        }
      } else {
        this.partyEffect(c.accountPartyId, c.id, 'CHEQUE_BOUNCED', 'CREDIT', c.amount, date, text)
      }
    } else {
      const received = c.direction === 'RECEIVED'
      this.partyEffect(
        c.accountPartyId,
        c.id,
        'CANCEL',
        received ? 'DEBIT' : 'CREDIT',
        c.amount,
        date,
        `${label} iptal`
      )
    }

    this.repo.updateStatus(c.id, input.to, extra)
    // Denetim kaydı: tutar, numara ve cari adı yazılmaz.
    this.audit.recordAction({
      action: AUDIT_ACTIONS.CHEQUE_TRANSITION,
      userId: this.session.current()?.userId,
      entityType: 'Cheque',
      entityId: c.id,
      details: CHEQUE_STATUS_LABELS[input.to]
    })
    const updated = this.repo.findById(c.id)
    if (!updated) throw AppError.notFound(NOT_FOUND)
    return updated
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

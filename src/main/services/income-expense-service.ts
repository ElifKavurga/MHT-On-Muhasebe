import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import {
  incomeExpenseCancelRequestSchema,
  incomeExpenseInputSchema,
  incomeExpenseListRequestSchema,
  type IncomeExpenseInput
} from '@shared/schemas/income-expense'
import { dateToDateOnly } from '@shared/utils/date'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { CashMovementRepository } from '../repositories/cash-movement-repository'
import { IncomeExpenseRepository } from '../repositories/income-expense-repository'
import { AuditRecorder } from './audit-recorder'

const NOT_FOUND = 'Kayıt bulunamadı. Listeyi yenileyip tekrar deneyin.'

/**
 * Fatura dışı gelir/gider (FR-34). Kayıt, nakit hareketi ve kasa/banka bakiyesi tek transaction'da
 * yazılır: gelir hesaba girer (IN), gider hesaptan çıkar (OUT). İptal kaydı silmez; durumu değiştirir
 * ve nakit hareketini ters hareketle düzeltir. Cari etkilenmez.
 */
export class IncomeExpenseService {
  private readonly createTx: (input: IncomeExpenseInput) => IpcResponse<'income-expense:create'>
  private readonly cancelTx: (id: number) => IpcResponse<'income-expense:cancel'>

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly repo = new IncomeExpenseRepository(db),
    private readonly cash = new CashMovementRepository(db),
    private readonly audit = new AuditRecorder(db)
  ) {
    this.createTx = db.transaction((input: IncomeExpenseInput) => this.createNow(input))
    this.cancelTx = db.transaction((id: number) => this.cancelNow(id))
  }

  list(request: IpcRequest<'income-expense:list'>): IpcResponse<'income-expense:list'> {
    this.session.require()
    const items = this.repo.list(incomeExpenseListRequestSchema.parse(request))
    const sum = (type: 'INCOME' | 'EXPENSE'): number =>
      items
        .filter((i) => i.type === type && i.status === 'ISSUED')
        .reduce((total, i) => total + i.amount, 0)
    return { items, incomeTotal: sum('INCOME'), expenseTotal: sum('EXPENSE') }
  }

  create(request: IpcRequest<'income-expense:create'>): IpcResponse<'income-expense:create'> {
    this.session.require()
    return this.createTx(incomeExpenseInputSchema.parse(request))
  }

  cancel(request: IpcRequest<'income-expense:cancel'>): IpcResponse<'income-expense:cancel'> {
    this.session.require()
    return this.cancelTx(incomeExpenseCancelRequestSchema.parse(request).id)
  }

  private createNow(input: IncomeExpenseInput): IpcResponse<'income-expense:create'> {
    const account = this.repo.findCashAccount(input.cashAccountId)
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
    const isIncome = input.type === 'INCOME'
    const date = input.date ?? dateToDateOnly(new Date())
    const description = input.description === '' ? null : input.description
    const id = this.repo.create({
      type: input.type,
      category: input.category,
      amount: input.amount,
      date,
      cashAccountId: input.cashAccountId,
      documentNo: input.documentNo === '' ? null : input.documentNo,
      description
    })
    this.cash.create({
      cashAccountId: input.cashAccountId,
      accountPartyId: null,
      type: isIncome ? 'IN' : 'OUT',
      amount: input.amount,
      date,
      description: description ?? input.category,
      incomeExpenseId: id
    })
    this.cash.adjustCashBalance(input.cashAccountId, isIncome ? input.amount : -input.amount)
    // Denetim kaydı: tutar yazılmaz.
    this.audit.recordAction({
      action: AUDIT_ACTIONS.INCOME_EXPENSE_CREATE,
      userId: this.session.current()?.userId,
      entityType: 'IncomeExpense',
      entityId: id,
      details: isIncome ? 'gelir' : 'gider'
    })
    const created = this.repo.findById(id)
    if (!created) throw AppError.notFound(NOT_FOUND)
    return created
  }

  private cancelNow(id: number): IpcResponse<'income-expense:cancel'> {
    const record = this.repo.findById(id)
    if (!record) throw AppError.notFound(NOT_FOUND)
    if (record.status === 'CANCELLED') {
      throw AppError.businessRule('Bu kayıt zaten iptal edilmiş.')
    }
    const wasIncome = record.type === 'INCOME'
    // Ters hareket: gelir iptalinde hesaptan çıkış, gider iptalinde hesaba giriş; bugünün tarihiyle.
    this.cash.create({
      cashAccountId: record.cashAccountId,
      accountPartyId: null,
      type: wasIncome ? 'OUT' : 'IN',
      amount: record.amount,
      date: dateToDateOnly(new Date()),
      description: `İptal: ${record.category}`,
      incomeExpenseId: id
    })
    this.cash.adjustCashBalance(record.cashAccountId, wasIncome ? -record.amount : record.amount)
    this.repo.markCancelled(id)
    this.audit.recordAction({
      action: AUDIT_ACTIONS.INCOME_EXPENSE_CANCEL,
      userId: this.session.current()?.userId,
      entityType: 'IncomeExpense',
      entityId: id,
      details: wasIncome ? 'gelir iptali' : 'gider iptali'
    })
    const updated = this.repo.findById(id)
    if (!updated) throw AppError.notFound(NOT_FOUND)
    return updated
  }
}

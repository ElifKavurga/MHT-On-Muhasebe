import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import {
  invoicePaymentInputSchema,
  type InvoicePaymentInput
} from '@shared/schemas/invoice-payment'
import { formatTL } from '@shared/utils/currency'
import { dateToDateOnly } from '@shared/utils/date'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { AccountMovementRepository } from '../repositories/account-movement-repository'
import { CashMovementRepository } from '../repositories/cash-movement-repository'
import { InvoiceRepository } from '../repositories/invoice-repository'
import { PaymentRepository } from '../repositories/payment-repository'
import { AuditRecorder } from './audit-recorder'

const INVOICE_NOT_FOUND = 'Fatura bulunamadı. Listeyi yenileyip tekrar deneyin.'

/**
 * Faturaya doğrudan tahsilat (satış) ve ödeme (alış). Tek transaction'da `Payment`, `CashMovement`,
 * `AccountMovement` (invoice_id dolu), kasa/banka bakiyesi ve cari bakiye çifti yazılır. Tutar
 * faturanın kalan tutarını aşamaz. Kayıt silinmez. Fatura durumu değişmez: "ödendi" bilgisi
 * kalan tutardan türetilir (kalan 0).
 */
export class InvoicePaymentService {
  private readonly payTx: (input: InvoicePaymentInput) => IpcResponse<'invoice-payment:create'>

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly payments = new PaymentRepository(db),
    private readonly cash = new CashMovementRepository(db),
    private readonly accountMovements = new AccountMovementRepository(db),
    private readonly invoices = new InvoiceRepository(db),
    private readonly audit = new AuditRecorder(db)
  ) {
    this.payTx = db.transaction((input: InvoicePaymentInput) => this.write(input))
  }

  payInvoice(request: IpcRequest<'invoice-payment:create'>): IpcResponse<'invoice-payment:create'> {
    this.session.require()
    return this.payTx(invoicePaymentInputSchema.parse(request))
  }

  listByInvoice(
    request: IpcRequest<'invoice-payment:list-by-invoice'>
  ): IpcResponse<'invoice-payment:list-by-invoice'> {
    this.session.require()
    if (!this.payments.findInvoice(request.invoiceId)) throw AppError.notFound(INVOICE_NOT_FOUND)
    return { items: this.payments.listByInvoice(request.invoiceId) }
  }

  private remaining(invoiceId: number, partyId: number): number {
    return this.invoices.remainingByInvoice([partyId]).get(invoiceId) ?? 0
  }

  private write(input: InvoicePaymentInput): IpcResponse<'invoice-payment:create'> {
    const invoice = this.payments.findInvoice(input.invoiceId)
    if (!invoice) throw AppError.notFound(INVOICE_NOT_FOUND)
    if (invoice.status !== 'ISSUED') {
      throw AppError.businessRule(
        'Yalnızca onaylı faturaya tahsilat veya ödeme girilebilir. Faturayı onaylayıp tekrar deneyin.'
      )
    }
    const account = this.cash.findCashAccount(input.cashAccountId)
    if (!account) {
      throw AppError.validation(
        'Seçilen kasa veya banka hesabı bulunamadı. Hesabı yeniden seçin.',
        { cashAccountId: ['Kasa veya banka hesabı seçin'] }
      )
    }
    if (!account.isActive) {
      throw AppError.businessRule('Seçilen hesap pasif. Aktif bir kasa veya banka hesabı seçin.', {
        cashAccountId: ['Pasif hesap kullanılamaz']
      })
    }

    const before = this.remaining(invoice.id, invoice.accountPartyId)
    if (before <= 0) {
      throw AppError.businessRule('Bu faturanın kalan tutarı yok. Başka bir fatura seçin.')
    }
    if (input.amount > before) {
      throw AppError.businessRule(
        `Tutar kalan tutarı aşamaz. Kalan tutar ${formatTL(before)}; tutarı bu değere veya altına düşürün.`,
        { amount: [`En fazla ${formatTL(before)} girilebilir`] }
      )
    }

    const isSales = invoice.type === 'SALES'
    const kind = isSales ? 'COLLECTION' : 'PAYMENT'
    const date = input.date ?? dateToDateOnly(new Date())
    const description = input.description === '' ? null : input.description

    const paymentId = this.payments.create({
      invoiceId: invoice.id,
      cashAccountId: input.cashAccountId,
      amount: input.amount,
      type: kind,
      date,
      description
    })
    this.cash.create({
      cashAccountId: input.cashAccountId,
      accountPartyId: invoice.accountPartyId,
      type: isSales ? 'IN' : 'OUT',
      amount: input.amount,
      date,
      description: description ?? invoice.invoiceNumber
    })
    this.cash.adjustCashBalance(input.cashAccountId, isSales ? input.amount : -input.amount)
    this.accountMovements.create({
      accountPartyId: invoice.accountPartyId,
      invoiceId: invoice.id,
      cashAccountId: input.cashAccountId,
      movementType: kind,
      debitAmount: isSales ? 0 : input.amount,
      creditAmount: isSales ? input.amount : 0,
      date,
      description: description ?? (isSales ? 'Fatura tahsilatı' : 'Fatura ödemesi')
    })
    this.cash.settleParty(invoice.accountPartyId, kind, input.amount)

    // Denetim kaydı: tutar ve cari adı yazılmaz.
    this.audit.recordAction({
      action: AUDIT_ACTIONS.INVOICE_PAYMENT_CREATE,
      userId: this.session.current()?.userId,
      entityType: 'Payment',
      entityId: paymentId,
      details: isSales ? 'fatura tahsilatı' : 'fatura ödemesi'
    })

    const payment = this.payments.findById(paymentId)
    if (!payment) throw AppError.notFound('Ödeme kaydı okunamadı. Listeyi yenileyin.')
    const remainingAmount = this.remaining(invoice.id, invoice.accountPartyId)
    return { payment, remainingAmount, isFullyPaid: remainingAmount === 0 }
  }
}

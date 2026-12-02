import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import {
  quickSaleInputSchema,
  RETAIL_PARTY_CODE,
  RETAIL_PARTY_NAME,
  type QuickSaleInput
} from '@shared/schemas/quick-sale'
import { dateToDateOnly } from '@shared/utils/date'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { AccountPartyRepository } from '../repositories/account-party-repository'
import { ProductRepository } from '../repositories/product-repository'
import type { InvoicePaymentService } from './invoice-payment-service'
import type { InvoiceService } from './invoice-service'

const ACCOUNT_RULES = {
  CASH: { types: ['CASH'], label: 'Nakit satış için kasa hesabı seçin' },
  CARD: { types: ['BANK', 'POS'], label: 'Kart satış için banka veya POS hesabı seçin' }
} as const

/**
 * Hızlı satış (S7-A6.2): sepetten tek transaction'da satış faturası ve (nakit/kart ise) tam tahsilat.
 * Fiyat ve KDV ürün kartından okunur. Cari seçilmezse otomatik "Perakende müşteri" kullanılır;
 * veresiyede gerçek bir cari şarttır. Yeni tablo yoktur: mevcut fatura ve tahsilat servisleri çağrılır.
 */
export class QuickSaleService {
  private readonly completeTx: (input: QuickSaleInput) => IpcResponse<'quick-sale:complete'>

  constructor(
    private readonly db: Database.Database,
    private readonly session: SessionStore,
    private readonly invoices: InvoiceService,
    private readonly payments: InvoicePaymentService,
    private readonly parties = new AccountPartyRepository(db),
    private readonly products = new ProductRepository(db),
    private readonly now: () => Date = () => new Date()
  ) {
    this.completeTx = db.transaction((input: QuickSaleInput) => this.write(input))
  }

  complete(request: IpcRequest<'quick-sale:complete'>): IpcResponse<'quick-sale:complete'> {
    this.session.require()
    return this.completeTx(quickSaleInputSchema.parse(request))
  }

  private retailPartyId(): number {
    const existing = this.parties.findByCode(RETAIL_PARTY_CODE)
    if (existing) {
      if (!existing.isActive) {
        throw AppError.businessRule(
          'Perakende müşteri carisi pasif. Cari listesinden aktif edin veya satışta bir cari seçin.'
        )
      }
      return existing.id
    }
    return this.parties.create({
      code: RETAIL_PARTY_CODE,
      name: RETAIL_PARTY_NAME,
      type: 'CUSTOMER',
      taxOffice: null,
      taxNumber: null,
      phone: null,
      email: null,
      address: null,
      paymentTermDays: 0,
      creditLimit: 0
    }).id
  }

  private checkAccount(input: QuickSaleInput): void {
    if (input.method === 'CREDIT' || input.cashAccountId === null) return
    const rule = ACCOUNT_RULES[input.method]
    const row = this.db
      .prepare('SELECT type, is_active FROM CashAccount WHERE id = ?')
      .get(input.cashAccountId) as { type: string; is_active: number } | undefined
    if (!row || row.is_active !== 1 || !(rule.types as readonly string[]).includes(row.type)) {
      throw AppError.validation(rule.label, { cashAccountId: [rule.label] })
    }
  }

  private write(input: QuickSaleInput): IpcResponse<'quick-sale:complete'> {
    this.checkAccount(input)
    let partyId: number
    if (input.method === 'CREDIT') {
      const party =
        input.accountPartyId === null ? null : this.parties.findById(input.accountPartyId)
      if (!party || party.code === RETAIL_PARTY_CODE) {
        throw AppError.validation('Veresiye satış için gerçek bir cari seçin.', {
          accountPartyId: ['Veresiye satış için cari seçin']
        })
      }
      partyId = party.id
    } else {
      partyId = input.accountPartyId ?? this.retailPartyId()
    }

    // Aynı ürün iki kez gelirse tek kalemde toplanır.
    const quantities = new Map<number, number>()
    for (const item of input.items) {
      quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity)
    }
    const items = [...quantities].map(([productId, quantity]) => {
      const product = this.products.findById(productId)
      if (!product?.isActive) {
        throw AppError.businessRule(
          'Sepetteki bir ürün bulunamadı veya pasif. Sepeti kontrol edip tekrar deneyin.'
        )
      }
      return {
        productId,
        quantity,
        unitPrice: product.salePrice,
        discountAmount: 0,
        vatRate: product.vatRate
      }
    })

    const today = dateToDateOnly(this.now())
    const invoice = this.invoices.create({
      invoiceNumber: '',
      type: 'SALES',
      accountPartyId: partyId,
      issueDate: today,
      dueDate: null,
      description: 'Hızlı satış',
      discountTotal: 0,
      items
    })
    if (input.method !== 'CREDIT' && input.cashAccountId !== null && invoice.grandTotal > 0) {
      this.payments.payInvoice({
        invoiceId: invoice.id,
        cashAccountId: input.cashAccountId,
        amount: invoice.grandTotal,
        date: today,
        description: 'Hızlı satış'
      })
    }
    return {
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber ?? '',
      grandTotal: invoice.grandTotal,
      method: input.method
    }
  }
}

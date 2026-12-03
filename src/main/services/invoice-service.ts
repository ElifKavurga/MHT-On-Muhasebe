import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { ALLOW_NEGATIVE_STOCK_KEY, isNegativeStockAllowed } from '@shared/constants/settings'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import {
  invoiceDraftUpdateSchema,
  invoiceInputSchema,
  invoiceReturnInputSchema,
  type InvoiceDraftUpdateInput,
  type InvoiceInput,
  type InvoiceReturnInput
} from '@shared/schemas/invoice'
import { lineUnitCost } from '../domain/average-cost'
import { toDateOnly } from '@shared/utils/date'
import { computeInvoice, vatOf } from '@shared/utils/invoice-calc'
import { INVOICE_TYPE_LABELS, type InvoiceType } from '@shared/types/invoice'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import {
  InvoiceRepository,
  type BalanceColumn,
  type InvoiceItemWrite,
  type InvoiceWrite,
  type ProductRow,
  type StockMovementWrite
} from '../repositories/invoice-repository'
import { AccountMovementRepository } from '../repositories/account-movement-repository'
import { SettingRepository } from '../repositories/setting-repository'
import { AuditRecorder } from './audit-recorder'

const NOT_FOUND_MESSAGE = 'Fatura bulunamadı. Listeyi yenileyip tekrar deneyin.'
const NUMBER_PREFIX: Record<InvoiceType, string> = { SALES: 'SAT', PURCHASE: 'ALS' }
const RETURN_NUMBER_PREFIX: Record<InvoiceType, string> = { SALES: 'SIA', PURCHASE: 'AIA' }
const NUMBER_DIGITS = 4
const NEGATIVE_STOCK_NOTE = 'stok eksiye düşerek satıldı'

/** Kalem toplamının `n` birimlik payı (kuruşa yuvarlı); art arda paylar farkıyla iade toplamı kaynağı aşmaz. */
const share = (total: number, n: number, of: number): number => Math.round((total * n) / of)
export { vatOf }

export interface Totals {
  items: InvoiceItemWrite[]
  subtotal: number
  vatTotal: number
  discountTotal: number
  grandTotal: number
}

const CALC_ERRORS = {
  'line-too-large': 'Kalem tutarı çok büyük. Miktarı veya birim fiyatı kontrol edin.',
  'item-discount': 'Kalem iskontosu kalem tutarını aşamaz. İskonto tutarını düşürün.',
  'general-discount': 'Genel iskonto kalemlerin toplamını aşamaz. İskonto tutarını düşürün.'
} as const

/**
 * Kalem bazında iskontolu matrah üzerinden KDV'yi kuruşa yuvarlar; genel iskonto kalemlere
 * paylaştırılır; genel toplam kalemlerin toplamıdır. Girdideki tutar alanları kullanılmaz:
 * yalnızca miktar, birim fiyat, KDV oranı ve iskonto tutarları.
 */
export function computeTotals(items: InvoiceInput['items'], generalDiscount = 0): Totals {
  const result = computeInvoice(items, generalDiscount)
  if (!result.ok) {
    const { error } = result
    const field =
      error.kind === 'general-discount'
        ? 'discountTotal'
        : `items.${String(error.index)}.${error.kind === 'item-discount' ? 'discountAmount' : 'unitPrice'}`
    throw AppError.validation(CALC_ERRORS[error.kind], { [field]: [CALC_ERRORS[error.kind]] })
  }
  const calc = result.value
  return {
    items: items.map<InvoiceItemWrite>((item, index) => {
      const line = calc.items[index]
      return {
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        vatRate: item.vatRate,
        discountAmount: item.discountAmount,
        vatAmount: line?.vatAmount ?? 0,
        lineTotal: line?.lineTotal ?? 0
      }
    }),
    subtotal: calc.subtotal,
    vatTotal: calc.vatTotal,
    discountTotal: calc.generalDiscount,
    grandTotal: calc.grandTotal
  }
}

/**
 * Fatura işlemleri: oturum denetimi, numara üretimi, sunucu tarafı tutar hesabı ve tek
 * transaction'da fatura + kalem + stok hareketi + stok miktarı + cari bakiye yazımı.
 * Satışta cari borç bakiyesi artar, stok düşer; alışta cari alacak bakiyesi artar, stok artar.
 * İptal aynı etkileri tersine çevirir; kayıtlar silinmez, ters stok hareketi eklenir.
 */
export class InvoiceService {
  private readonly repo: InvoiceRepository
  private readonly createTx: (input: InvoiceInput) => IpcResponse<'invoice:create'>
  private readonly createDraftTx: (input: InvoiceInput) => IpcResponse<'invoice:create-draft'>
  private readonly updateDraftTx: (
    input: InvoiceDraftUpdateInput
  ) => IpcResponse<'invoice:update-draft'>
  private readonly approveTx: (input: InvoiceDraftUpdateInput) => IpcResponse<'invoice:approve'>
  private readonly cancelTx: (id: number) => IpcResponse<'invoice:cancel'>
  private readonly returnTx: (input: InvoiceReturnInput) => IpcResponse<'invoice:create-return'>

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    repo = new InvoiceRepository(db),
    private readonly audit = new AuditRecorder(db),
    private readonly movements = new AccountMovementRepository(db),
    private readonly settings = new SettingRepository(db)
  ) {
    this.repo = repo
    this.createTx = db.transaction((input: InvoiceInput) => {
      const products = this.validateReferences(input)
      const negativeStock = this.enforceSaleStock(input, products)
      const totals = computeTotals(input.items, input.discountTotal)
      const number = this.resolveNumber(input)
      const movements = this.issueStockMovements(input, totals, number)
      const id = this.repo.createWithDetails(
        {
          invoiceNumber: number,
          type: input.type,
          accountPartyId: input.accountPartyId,
          issueDate: input.issueDate,
          dueDate: input.dueDate,
          subtotal: totals.subtotal,
          vatTotal: totals.vatTotal,
          discountTotal: totals.discountTotal,
          grandTotal: totals.grandTotal,
          status: 'ISSUED',
          description: input.description === '' ? null : input.description,
          items: totals.items
        },
        movements
      )
      this.applyIssueEffects(id, input, totals, number)
      this.record(
        AUDIT_ACTIONS.INVOICE_CREATE,
        id,
        number,
        input.type,
        negativeStock ? NEGATIVE_STOCK_NOTE : undefined
      )
      return this.mustFind(id)
    })

    // Taslak: yalnızca Invoice + InvoiceItem yazılır. Stok, stok hareketi, cari bakiye ve cari
    // hareketi taslakta ASLA değişmez; bunlar onayda (create) yazılır.
    this.createDraftTx = db.transaction((input: InvoiceInput) => {
      this.validateReferences(input)
      const totals = computeTotals(input.items, input.discountTotal)
      const id = this.repo.createWithDetails(this.draftWrite(input, totals, null), [])
      this.record(
        AUDIT_ACTIONS.INVOICE_DRAFT_CREATE,
        id,
        this.mustFind(id).invoiceNumber,
        input.type
      )
      return this.mustFind(id)
    })

    this.updateDraftTx = db.transaction((input: InvoiceDraftUpdateInput) => {
      this.mustBeDraft(
        input.id,
        'Yalnızca taslak faturalar güncellenebilir. Onaylanmış veya iptal edilmiş fatura değiştirilemez.'
      )
      this.validateReferences(input)
      const totals = computeTotals(input.items, input.discountTotal)
      this.repo.replaceDraft(input.id, this.draftWrite(input, totals, input.id))
      const updated = this.mustFind(input.id)
      this.record(AUDIT_ACTIONS.INVOICE_DRAFT_UPDATE, input.id, updated.invoiceNumber, input.type)
      return updated
    })

    // Taslak onayı: formdaki son hâl taslağa yazılır, ardından yeni onaylı faturayla aynı etkiler
    // uygulanır. Herhangi bir adım hata verirse taslak olduğu gibi kalır.
    this.approveTx = db.transaction((input: InvoiceDraftUpdateInput) => {
      this.mustBeDraft(input.id, 'Yalnızca taslak faturalar onaylanabilir.')
      const products = this.validateReferences(input)
      const negativeStock = this.enforceSaleStock(input, products)
      const totals = computeTotals(input.items, input.discountTotal)
      const draft = this.draftWrite(input, totals, input.id)
      // Önce taslak yazılır: numara boşaltıldıysa sıradaki numara eski değeri saymadan bulunur.
      this.repo.replaceDraft(input.id, draft)
      const number = draft.invoiceNumber ?? this.nextNumber(input)
      const movements = this.issueStockMovements(input, totals, number)
      this.repo.issueDraft(input.id, number)
      for (const movement of movements) {
        this.repo.addStockMovement({ ...movement, invoiceId: input.id })
      }
      this.applyIssueEffects(input.id, input, totals, number)
      this.record(
        AUDIT_ACTIONS.INVOICE_APPROVE,
        input.id,
        number,
        input.type,
        negativeStock ? NEGATIVE_STOCK_NOTE : undefined
      )
      return this.mustFind(input.id)
    })

    this.cancelTx = db.transaction((id: number) => {
      const invoice = this.repo.findByIdWithItems(id)
      if (!invoice) throw AppError.notFound(NOT_FOUND_MESSAGE)
      if (invoice.status === 'CANCELLED') {
        throw AppError.businessRule('Bu fatura zaten iptal edilmiş.')
      }
      if (!invoice.isReturn && this.repo.hasActiveReturns(id)) {
        throw AppError.businessRule(
          'Bu faturaya kesilmiş iade faturası var. Önce iade faturasını iptal edin.'
        )
      }
      // Taslak stok ve bakiyeyi etkilemediği için ters kayıt gerekmez.
      if (invoice.status === 'ISSUED' && invoice.isReturn) {
        this.reverseReturn(invoice)
      } else if (invoice.status === 'ISSUED') {
        const isSales = invoice.type === 'SALES'
        // İptal günü Türkiye saatine göre (UTC değil): gece 00:00–03:00 iptali önceki güne düşmesin.
        const today = toDateOnly(new Date().toISOString())
        for (const item of invoice.items) {
          // Satış iptali stoğu satışın çıktığı maliyetle geri alır; alış iptali ortalamayı değiştirmez.
          const cost = isSales
            ? (this.repo.movementCost(id, item.productId, 'OUT') ??
              this.repo.averageCost(item.productId))
            : this.repo.averageCost(item.productId)
          this.stockMove(item.productId, isSales ? 'IN' : 'OUT', item.quantity, cost)
          this.repo.addStockMovement({
            productId: item.productId,
            invoiceId: id,
            type: isSales ? 'IN' : 'OUT',
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            unitCost: cost,
            date: today,
            description: `Fatura iptali ${invoice.invoiceNumber ?? ''}`.trim()
          })
        }
        this.repo.adjustPartyBalance(
          invoice.accountPartyId,
          balanceColumn(invoice.type),
          -invoice.grandTotal
        )
        // İptal, fatura hareketinin ters kaydıdır: satış iptali alacak, alış iptali borç yazar.
        this.movements.create({
          accountPartyId: invoice.accountPartyId,
          invoiceId: id,
          movementType: 'CANCEL',
          debitAmount: isSales ? 0 : invoice.grandTotal,
          creditAmount: isSales ? invoice.grandTotal : 0,
          date: today,
          description: `Fatura iptali ${invoice.invoiceNumber ?? ''}`.trim()
        })
      }
      this.repo.updateStatus(id, 'CANCELLED')
      this.record(
        AUDIT_ACTIONS.INVOICE_CANCEL,
        id,
        invoice.invoiceNumber,
        invoice.type,
        invoice.isReturn ? 'iade' : undefined
      )
      return this.mustFind(id)
    })

    this.returnTx = db.transaction((input: InvoiceReturnInput) => this.createReturnNow(input))
  }

  list(request: IpcRequest<'invoice:list'>): IpcResponse<'invoice:list'> {
    this.session.require()
    const filter = {
      search: request.search,
      type: request.type,
      status: request.status,
      accountPartyId: request.accountPartyId,
      dateFrom: request.dateFrom,
      dateTo: request.dateTo,
      page: request.page ?? 1,
      pageSize: request.pageSize ?? 50
    }
    const { items, total } = this.repo.list(filter)
    return { items: this.withRemaining(items), total, page: filter.page, pageSize: filter.pageSize }
  }

  getById(request: IpcRequest<'invoice:get-by-id'>): IpcResponse<'invoice:get-by-id'> {
    this.session.require()
    return this.mustFind(request.id)
  }

  /**
   * Faturayı onaylı (ISSUED) olarak kaydeder; stok ve cari bakiye aynı transaction'da güncellenir.
   * Toplamlar girdiden değil kalemlerden hesaplanır. Numara boşsa `SAT-2026-0001` / `ALS-2026-0001`.
   */
  create(request: IpcRequest<'invoice:create'>): IpcResponse<'invoice:create'> {
    this.session.require()
    return this.createTx(invoiceInputSchema.parse(request))
  }

  /**
   * Taslak fatura kaydeder (DRAFT). Stok ve cari bakiyeyi etkilemez; stok/cari hareketi yazmaz ve
   * stok yeterliliği denetlenmez. Numara girilmediyse boş kalır; onayda verilir.
   */
  createDraft(request: IpcRequest<'invoice:create-draft'>): IpcResponse<'invoice:create-draft'> {
    this.session.require()
    return this.createDraftTx(invoiceInputSchema.parse(request))
  }

  /** Taslağı günceller (kalemler yeniden yazılır). Taslak olmayan fatura değiştirilemez. */
  updateDraft(request: IpcRequest<'invoice:update-draft'>): IpcResponse<'invoice:update-draft'> {
    this.session.require()
    return this.updateDraftTx(invoiceDraftUpdateSchema.parse(request))
  }

  /**
   * Taslağı formdaki son hâliyle onaylar: numara (girilmediyse sıradaki), stok, stok hareketi, cari
   * bakiye, cari hareketi ve denetim kaydı tek transaction'da yazılır. Stok kuralı yeni onaylı
   * faturayla aynıdır. Taslak olmayan fatura onaylanamaz.
   */
  approve(request: IpcRequest<'invoice:approve'>): IpcResponse<'invoice:approve'> {
    this.session.require()
    return this.approveTx(invoiceDraftUpdateSchema.parse(request))
  }

  /**
   * Onaylı faturaya iade faturası keser: kalem başına iade miktarı kaynağın kalan iade hakkını
   * aşamaz; fiyat/KDV/iskonto kaynaktan, tutarlar kaynak kalem tutarından orantılı türetilir. Satış
   * iadesi stoğa girer ve cariyi alacaklandırır; alış iadesi stoktan çıkar ve cariyi borçlandırır.
   * Hepsi tek transaction'da; kendi numara serisi (SIA-/AIA-) vardır.
   */
  createReturn(request: IpcRequest<'invoice:create-return'>): IpcResponse<'invoice:create-return'> {
    this.session.require()
    return this.returnTx(invoiceReturnInputSchema.parse(request))
  }

  /** Onaylı faturayı iptal eder; stok ve cari bakiye etkisi geri alınır. Numara yeniden kullanılmaz. */
  cancel(request: IpcRequest<'invoice:cancel'>): IpcResponse<'invoice:cancel'> {
    this.session.require()
    return this.cancelTx(request.id)
  }

  private createReturnNow(input: InvoiceReturnInput): IpcResponse<'invoice:create-return'> {
    const source = this.repo.findByIdWithItems(input.sourceInvoiceId)
    if (!source) throw AppError.notFound(NOT_FOUND_MESSAGE)
    if (source.isReturn) throw AppError.businessRule('İade faturasına iade kesilemez.')
    if (source.status !== 'ISSUED') {
      throw AppError.businessRule('Yalnızca onaylı faturaya iade kesilebilir.')
    }
    if (input.issueDate < source.issueDate) {
      throw AppError.validation('İade tarihi fatura tarihinden önce olamaz.', {
        issueDate: ['İade tarihi fatura tarihinden önce olamaz']
      })
    }
    const isSales = source.type === 'SALES'
    const seen = new Set<number>()
    const lines = input.items.map((item, index) => {
      const src = source.items.find((i) => i.id === item.sourceItemId)
      const field = `items.${String(index)}.quantity`
      if (!src || seen.has(src.id)) {
        throw AppError.validation('Kalem kaynak faturada yok veya tekrarlanmış.', {
          [`items.${String(index)}.sourceItemId`]: ['Kaynak kalem geçersiz']
        })
      }
      seen.add(src.id)
      const left = src.quantity - src.returnedQuantity
      if (item.quantity > left) {
        throw AppError.validation(
          `İade miktarı en fazla ${String(left)} olabilir (faturada ${String(src.quantity)}, daha önce iade ${String(src.returnedQuantity)}).`,
          { [field]: [`En fazla ${String(left)} adet iade edilebilir`] }
        )
      }
      const before = src.returnedQuantity
      const after = before + item.quantity
      const part = (total: number): number =>
        share(total, after, src.quantity) - share(total, before, src.quantity)
      return {
        src,
        write: {
          productId: src.productId,
          quantity: item.quantity,
          unitPrice: src.unitPrice,
          vatRate: src.vatRate,
          discountAmount: part(src.discountAmount),
          vatAmount: part(src.vatAmount),
          lineTotal: part(src.lineTotal),
          sourceItemId: src.id
        }
      }
    })
    const items = lines.map((l) => l.write)
    const grandTotal = items.reduce((sum, i) => sum + i.lineTotal, 0)
    const vatTotal = items.reduce((sum, i) => sum + i.vatAmount, 0)

    // Alış iadesi stoktan çıkar: satıştaki stok kuralı geçerlidir (ayar izin vermedikçe eksiye düşmez).
    if (!isSales && !isNegativeStockAllowed(this.settings.get(ALLOW_NEGATIVE_STOCK_KEY))) {
      const products = this.repo.findProducts(items.map((i) => i.productId))
      this.checkStock(items, products)
    }

    // Satış iadesi stoğa satışın çıktığı maliyetle girer; alış iadesi ortalamayı değiştirmeden çıkar.
    const costed = items.map((item) => ({
      item,
      cost: isSales
        ? (this.repo.movementCost(source.id, item.productId, 'OUT') ??
          this.repo.averageCost(item.productId))
        : this.repo.averageCost(item.productId)
    }))

    const prefix = `${RETURN_NUMBER_PREFIX[source.type]}-${input.issueDate.slice(0, 4)}-`
    const number = `${prefix}${String(this.repo.maxSequence(prefix) + 1).padStart(NUMBER_DIGITS, '0')}`
    const id = this.repo.createWithDetails(
      {
        invoiceNumber: number,
        type: source.type,
        accountPartyId: source.accountPartyId,
        issueDate: input.issueDate,
        dueDate: null,
        subtotal: grandTotal - vatTotal,
        vatTotal,
        discountTotal: 0,
        grandTotal,
        status: 'ISSUED',
        description: input.description === '' ? null : input.description,
        items,
        isReturn: true,
        sourceInvoiceId: source.id
      },
      costed.map(({ item, cost }) => ({
        productId: item.productId,
        type: isSales ? 'IN' : 'OUT',
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        unitCost: cost,
        date: input.issueDate,
        description: `İade ${number}`
      }))
    )
    for (const { item, cost } of costed) {
      this.stockMove(item.productId, isSales ? 'IN' : 'OUT', item.quantity, cost)
    }
    this.repo.adjustPartyBalance(source.accountPartyId, balanceColumn(source.type), -grandTotal)
    // Satış iadesi cariyi alacaklandırır (borç düşer); alış iadesi borçlandırır.
    this.movements.create({
      accountPartyId: source.accountPartyId,
      invoiceId: id,
      movementType: isSales ? 'RETURN_SALES' : 'RETURN_PURCHASE',
      debitAmount: isSales ? 0 : grandTotal,
      creditAmount: isSales ? grandTotal : 0,
      date: input.issueDate,
      description: `İade ${number} (fatura ${source.invoiceNumber ?? ''})`.replace(' ()', '')
    })
    this.record(
      AUDIT_ACTIONS.INVOICE_RETURN_CREATE,
      id,
      number,
      source.type,
      `kaynak ${source.invoiceNumber ?? 'numarasız'}`
    )
    return this.mustFind(id)
  }

  private mustBeDraft(id: number, message: string): void {
    const existing = this.repo.findByIdWithItems(id)
    if (!existing) throw AppError.notFound(NOT_FOUND_MESSAGE)
    if (existing.status !== 'DRAFT') throw AppError.businessRule(message)
  }

  /**
   * Onayda satış stoğu: stok yetersizliği ayara bağlıdır; varsayılan engeller, izin verilirse stok
   * eksiye düşer ve `true` döner (durum denetim kaydına işlenir). Alışta denetim yoktur.
   */
  private enforceSaleStock(input: InvoiceInput, products: Map<number, ProductRow>): boolean {
    if (input.type !== 'SALES') return false
    if (!isNegativeStockAllowed(this.settings.get(ALLOW_NEGATIVE_STOCK_KEY))) {
      this.checkStock(input.items, products)
      return false
    }
    return Object.keys(this.stockShortages(input.items, products)).length > 0
  }

  /** Onaylanan faturanın stok hareketleri. Stok güncellenmeden önce çağrılır (maliyet o anki değerdir). */
  private issueStockMovements(
    input: InvoiceInput,
    totals: Totals,
    number: string
  ): Omit<StockMovementWrite, 'invoiceId'>[] {
    const isSales = input.type === 'SALES'
    return totals.items.map((item) => ({
      productId: item.productId,
      type: isSales ? 'OUT' : 'IN',
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      // Satışta o anki ortalama maliyet, alışta kalemin KDV hariç (indirimli) birim maliyeti.
      unitCost: isSales
        ? this.repo.averageCost(item.productId)
        : lineUnitCost(item.lineTotal, item.vatAmount, item.quantity),
      date: input.issueDate,
      description: `Fatura ${number}`
    }))
  }

  /** Onayın stok miktarı, cari bakiye ve cari hareketi etkileri. Transaction içinde çağrılır. */
  private applyIssueEffects(id: number, input: InvoiceInput, totals: Totals, number: string): void {
    const isSales = input.type === 'SALES'
    for (const item of totals.items) {
      if (isSales) this.repo.adjustStock(item.productId, -item.quantity)
      else
        this.repo.stockIn(
          item.productId,
          item.quantity,
          lineUnitCost(item.lineTotal, item.vatAmount, item.quantity)
        )
    }
    this.repo.adjustPartyBalance(input.accountPartyId, balanceColumn(input.type), totals.grandTotal)
    // Satış cariyi borçlandırır, alış alacaklandırır; bakiye alanlarıyla aynı transaction'da.
    this.movements.create({
      accountPartyId: input.accountPartyId,
      invoiceId: id,
      movementType: isSales ? 'INVOICE_SALES' : 'INVOICE_PURCHASE',
      debitAmount: isSales ? totals.grandTotal : 0,
      creditAmount: isSales ? 0 : totals.grandTotal,
      date: input.issueDate,
      description: `Fatura ${number}`
    })
  }

  /** Stok hareketi: giriş ortalama maliyeti günceller, çıkış yalnızca miktarı düşürür. */
  private stockMove(productId: number, type: 'IN' | 'OUT', quantity: number, cost: number): void {
    if (type === 'IN') this.repo.stockIn(productId, quantity, cost)
    else this.repo.adjustStock(productId, -quantity)
  }

  /** Onaylı iade faturasının iptali: stok ve cari etkisi ters kayıtla geri alınır. */
  private reverseReturn(invoice: IpcResponse<'invoice:get-by-id'>): void {
    const isSales = invoice.type === 'SALES'
    const today = toDateOnly(new Date().toISOString())
    // Satış iadesi stoğa girmişti: iptalde stoktan çıkar (ayar izin vermedikçe eksiye düşmez).
    if (isSales && !isNegativeStockAllowed(this.settings.get(ALLOW_NEGATIVE_STOCK_KEY))) {
      const products = this.repo.findProducts(invoice.items.map((i) => i.productId))
      this.checkStock(invoice.items, products)
    }
    for (const item of invoice.items) {
      // Alış iadesinin iptali stoğu iadenin çıktığı maliyetle geri alır; satış iadesinin iptali ortalamayı değiştirmez.
      const cost = isSales
        ? this.repo.averageCost(item.productId)
        : (this.repo.movementCost(invoice.id, item.productId, 'OUT') ??
          this.repo.averageCost(item.productId))
      this.stockMove(item.productId, isSales ? 'OUT' : 'IN', item.quantity, cost)
      this.repo.addStockMovement({
        productId: item.productId,
        invoiceId: invoice.id,
        type: isSales ? 'OUT' : 'IN',
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        unitCost: cost,
        date: today,
        description: `İade iptali ${invoice.invoiceNumber ?? ''}`.trim()
      })
    }
    this.repo.adjustPartyBalance(
      invoice.accountPartyId,
      balanceColumn(invoice.type),
      invoice.grandTotal
    )
    this.movements.create({
      accountPartyId: invoice.accountPartyId,
      invoiceId: invoice.id,
      movementType: 'CANCEL',
      debitAmount: isSales ? invoice.grandTotal : 0,
      creditAmount: isSales ? 0 : invoice.grandTotal,
      date: today,
      description: `İade iptali ${invoice.invoiceNumber ?? ''}`.trim()
    })
  }

  /**
   * Satışta negatif stok engellenir: aynı ürünün satırları toplanır, toplam istenen miktar mevcut
   * stoku aşıyorsa o ürünün her satırına alan hatası verilir. Hiçbir şey yazılmadan önce çağrılır.
   * Alış faturası ve iptal stok girişi/iadesi olduğu için denetlenmez.
   */
  private checkStock(items: InvoiceInput['items'], products: Map<number, ProductRow>): void {
    const fieldErrors = this.stockShortages(items, products)
    if (Object.keys(fieldErrors).length > 0) {
      throw AppError.validation(
        'Stok yetersiz. Kalem miktarlarını azaltın, önce alış faturası girin veya Ayarlar > Stok bölümünden negatif stoka izin verin.',
        fieldErrors
      )
    }
  }

  /** Aynı ürünün satırları toplanır; stoku aşan ürünün her satırı için `items.N.quantity` hatası döner. */
  private stockShortages(
    items: InvoiceInput['items'],
    products: Map<number, ProductRow>
  ): Record<string, string[]> {
    const requested = new Map<number, number>()
    for (const item of items) {
      requested.set(item.productId, (requested.get(item.productId) ?? 0) + item.quantity)
    }
    const fieldErrors: Record<string, string[]> = {}
    items.forEach((item, index) => {
      const product = products.get(item.productId)
      const total = requested.get(item.productId) ?? 0
      if (product && total > product.stockQuantity) {
        fieldErrors[`items.${String(index)}.quantity`] = [
          `Stok yetersiz. Mevcut stok: ${String(product.stockQuantity)} ${product.unit}, istenen: ${String(total)} ${product.unit}.`
        ]
      }
    })
    return fieldErrors
  }

  /** Cari ve ürünlerin varlığını, aktifliğini ve cari türünün fatura türüne uygunluğunu denetler. */
  private validateReferences(input: InvoiceInput): Map<number, ProductRow> {
    const party = this.repo.findParty(input.accountPartyId)
    if (!party) {
      throw AppError.validation('Seçilen cari bulunamadı. Cariyi yeniden seçin.', {
        accountPartyId: ['Cari seçin']
      })
    }
    if (!party.isActive) {
      throw AppError.businessRule('Seçilen cari pasif. Aktif bir cari seçin.', {
        accountPartyId: ['Pasif cariye fatura kesilemez']
      })
    }
    const wanted = input.type === 'SALES' ? 'CUSTOMER' : 'SUPPLIER'
    if (party.type !== wanted && party.type !== 'BOTH') {
      throw AppError.businessRule(
        input.type === 'SALES'
          ? 'Satış faturası için müşteri olan bir cari seçin.'
          : 'Alış faturası için tedarikçi olan bir cari seçin.',
        { accountPartyId: ['Cari türü bu fatura türüne uygun değil'] }
      )
    }
    const products = this.repo.findProducts(input.items.map((i) => i.productId))
    input.items.forEach((item, index) => {
      const product = products.get(item.productId)
      if (!product) {
        throw AppError.validation('Ürün bulunamadı. Kalemdeki ürünü yeniden seçin.', {
          [`items.${index}.productId`]: ['Ürün seçin']
        })
      }
      if (!product.isActive) {
        throw AppError.businessRule('Pasif ürün faturaya eklenemez. Aktif bir ürün seçin.', {
          [`items.${index}.productId`]: ['Ürün pasif']
        })
      }
    })
    return products
  }

  /** Taslak başlık verisi: girilen numara benzersiz olmalı (kendisi hariç), girilmediyse boş. */
  private draftWrite(input: InvoiceInput, totals: Totals, selfId: number | null): InvoiceWrite {
    let number: string | null = null
    if (input.invoiceNumber !== '') {
      number = input.invoiceNumber.toUpperCase()
      const owner = this.repo.findIdByNumber(number)
      if (owner !== null && owner !== selfId) {
        throw AppError.alreadyExists('Bu fatura numarası kullanılıyor. Farklı bir numara girin.', {
          invoiceNumber: [
            'Bu fatura numarası kullanılıyor; farklı bir numara girin veya boş bırakın'
          ]
        })
      }
    }
    return {
      invoiceNumber: number,
      type: input.type,
      accountPartyId: input.accountPartyId,
      issueDate: input.issueDate,
      dueDate: input.dueDate,
      subtotal: totals.subtotal,
      vatTotal: totals.vatTotal,
      discountTotal: totals.discountTotal,
      grandTotal: totals.grandTotal,
      status: 'DRAFT',
      description: input.description === '' ? null : input.description,
      items: totals.items
    }
  }

  /** Girilen numara benzersiz olmalı; boşsa türe ve yıla göre sıradaki numara verilir. */
  private resolveNumber(input: InvoiceInput): string {
    if (input.invoiceNumber !== '') {
      const number = input.invoiceNumber.toUpperCase()
      if (this.repo.findIdByNumber(number) !== null) {
        throw AppError.alreadyExists('Bu fatura numarası kullanılıyor. Farklı bir numara girin.', {
          invoiceNumber: [
            'Bu fatura numarası kullanılıyor; farklı bir numara girin veya boş bırakın'
          ]
        })
      }
      return number
    }
    return this.nextNumber(input)
  }

  private nextNumber(input: InvoiceInput): string {
    const prefix = `${NUMBER_PREFIX[input.type]}-${input.issueDate.slice(0, 4)}-`
    return `${prefix}${String(this.repo.maxSequence(prefix) + 1).padStart(NUMBER_DIGITS, '0')}`
  }

  /** Denetim kaydı: yalnızca numara ve tür yazılır; tutar ve cari bilgisi yazılmaz. */
  private record(
    action: string,
    id: number,
    number: string | null,
    type: InvoiceType,
    note?: string
  ): void {
    this.audit.recordAction({
      action,
      userId: this.session.current()?.userId,
      entityType: 'Invoice',
      entityId: id,
      details: `${number ?? 'numarasız'} (${INVOICE_TYPE_LABELS[type].toLowerCase()})${note ? ` - ${note}` : ''}`
    })
  }

  private mustFind(id: number): IpcResponse<'invoice:get-by-id'> {
    const record = this.repo.findByIdWithItems(id)
    if (!record) throw AppError.notFound(NOT_FOUND_MESSAGE)
    return this.withRemaining([record])[0] ?? record
  }

  /**
   * Onaylı faturalara kalan (tahsil/ödenmemiş) tutarı yazar: faturaya doğrudan bağlı ödemeler
   * düşülür, carinin bağlı olmayan tahsilat/ödeme toplamı kalanlara en eskiden başlayarak dağıtılır.
   * Taslak ve iptal edilmiş faturada `null` kalır.
   */
  private withRemaining<T extends { id: number; accountPartyId: number; status: string }>(
    records: T[]
  ): (T & { remainingAmount: number | null })[] {
    const partyIds = [
      ...new Set(records.filter((r) => r.status === 'ISSUED').map((r) => r.accountPartyId))
    ]
    const remaining = this.repo.remainingByInvoice(partyIds)
    return records.map((r) => ({ ...r, remainingAmount: remaining.get(r.id) ?? null }))
  }
}

function balanceColumn(type: InvoiceType): BalanceColumn {
  return type === 'SALES' ? 'borc_bakiye' : 'alacak_bakiye'
}

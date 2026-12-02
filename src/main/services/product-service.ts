import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import { productLookupRequestSchema, type ProductInput } from '@shared/schemas/product'
import type { SessionStore } from '../auth/session-store'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { AppError } from '../errors/app-error'
import { ProductRepository, type ProductWrite } from '../repositories/product-repository'
import { AuditRecorder } from './audit-recorder'

const CODE_PREFIX = 'STK-'
const CODE_DIGITS = 4
const NOT_FOUND_MESSAGE = 'Ürün bulunamadı. Listeyi yenileyip tekrar deneyin.'

const orNull = (value: string): string | null => (value === '' ? null : value)

/** Ürün işlemleri: oturum denetimi, kod üretimi, kod/barkod benzersizliği ve pasife alma. */
export class ProductService {
  private readonly repo: ProductRepository
  private readonly createTx: (input: ProductInput) => IpcResponse<'product:create'>
  private readonly updateTx: (id: number, input: ProductInput) => IpcResponse<'product:update'>

  private readonly archiveTx: (id: number) => IpcResponse<'product:archive'>

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    repo = new ProductRepository(db),
    private readonly audit = new AuditRecorder(db)
  ) {
    this.repo = repo
    this.createTx = db.transaction((input: ProductInput) => {
      const code = input.code === '' ? this.nextCode() : this.checkedCode(input.code, null)
      this.checkBarcode(input.barcode, null)
      const created = this.repo.create(this.toWrite(input, code))
      this.record(AUDIT_ACTIONS.PRODUCT_CREATE, created)
      return created
    })
    this.updateTx = db.transaction((id: number, input: ProductInput) => {
      const existing = this.repo.findById(id)
      if (!existing) throw AppError.notFound(NOT_FOUND_MESSAGE)
      // Kod boş bırakılırsa mevcut kod korunur.
      const code =
        input.code === '' ? (existing.code ?? this.nextCode()) : this.checkedCode(input.code, id)
      this.checkBarcode(input.barcode, id)
      const updated = this.repo.update(id, this.toWrite(input, code))
      if (!updated) throw AppError.notFound(NOT_FOUND_MESSAGE)
      this.record(AUDIT_ACTIONS.PRODUCT_UPDATE, updated)
      return updated
    })
    this.archiveTx = db.transaction((id: number) => {
      const before = this.repo.findById(id)
      if (!this.repo.softDelete(id)) throw AppError.notFound(NOT_FOUND_MESSAGE)
      const after = this.mustFind(id)
      if (before?.isActive) this.record(AUDIT_ACTIONS.PRODUCT_ARCHIVE, after)
      return after
    })
  }

  list(request: IpcRequest<'product:list'>): IpcResponse<'product:list'> {
    this.session.require()
    const filter = {
      search: request.search,
      unit: request.unit,
      isActive: request.isActive ?? true,
      page: request.page ?? 1,
      pageSize: request.pageSize ?? 50
    }
    const { items, total } = this.repo.list(filter)
    return { items, total, page: filter.page, pageSize: filter.pageSize }
  }

  getById(request: IpcRequest<'product:get-by-id'>): IpcResponse<'product:get-by-id'> {
    this.session.require()
    return this.mustFind(request.id)
  }

  /**
   * Yeni ürün. Stok miktarı girdiden okunmaz; her zaman 0 başlar. Kod boşsa `STK-0001`
   * biçiminde bir sonraki numara verilir.
   */
  create(request: IpcRequest<'product:create'>): IpcResponse<'product:create'> {
    this.session.require()
    return this.createTx(request as ProductInput)
  }

  update(request: IpcRequest<'product:update'>): IpcResponse<'product:update'> {
    this.session.require()
    const { id, ...input } = request
    return this.updateTx(id, input as ProductInput)
  }

  /**
   * Hızlı satış araması: önce barkod, sonra stok kodu (büyük/küçük harf fark etmez) tam eşleşmesi.
   * Bulunamazsa `null`; pasif ürün satılamaz (kart pasife alınmıştır).
   */
  findForSale(request: IpcRequest<'product:find-for-sale'>): IpcResponse<'product:find-for-sale'> {
    this.session.require()
    const { code } = productLookupRequestSchema.parse(request)
    const found = this.repo.findByBarcode(code) ?? this.repo.findByCode(code.toUpperCase())
    if (!found) return null
    if (!found.isActive) {
      throw AppError.businessRule('Bu ürün pasif. Ürünü aktif yapın veya başka ürün seçin.')
    }
    return found
  }

  /** Silme yerine pasife alır; tekrar çağrılırsa aynı sonucu verir. */
  archive(request: IpcRequest<'product:archive'>): IpcResponse<'product:archive'> {
    this.session.require()
    return this.archiveTx(request.id)
  }

  /** Denetim kaydı: ürün adı ve stok kodu ayrıntıya yazılır (aynı transaction içinde). */
  private record(action: string, rec: { id: number; name: string; code: string | null }): void {
    this.audit.recordAction({
      action,
      userId: this.session.current()?.userId,
      entityType: 'Product',
      entityId: rec.id,
      details: `${rec.name} (${rec.code ?? 'kodsuz'})`
    })
  }

  private nextCode(): string {
    return `${CODE_PREFIX}${String(this.repo.maxCodeNumber() + 1).padStart(CODE_DIGITS, '0')}`
  }

  /** Kodu büyük harfe çevirir; başka bir ürüne aitse hata verir. */
  private checkedCode(raw: string, ownId: number | null): string {
    const code = raw.toUpperCase()
    const other = this.repo.findByCode(code)
    if (other && other.id !== ownId) {
      throw AppError.alreadyExists('Bu stok kodu başka bir ürüne ait. Farklı bir kod girin.', {
        code: ['Bu stok kodu kullanılıyor; farklı bir kod girin veya boş bırakın']
      })
    }
    return code
  }

  /** Barkod doluysa ve başka üründe varsa ALREADY_EXISTS verir. */
  private checkBarcode(barcode: string, ownId: number | null): void {
    if (barcode === '') return
    const other = this.repo.findByBarcode(barcode)
    if (other && other.id !== ownId) {
      throw AppError.alreadyExists('Bu barkod başka bir üründe kayıtlı. Barkodu kontrol edin.', {
        barcode: ['Bu barkod başka bir üründe kullanılıyor']
      })
    }
  }

  private toWrite(input: ProductInput, code: string): ProductWrite {
    return {
      code,
      name: input.name,
      barcode: orNull(input.barcode),
      unit: input.unit,
      vatRate: input.vatRate,
      purchasePrice: input.purchasePrice,
      salePrice: input.salePrice,
      criticalStockLevel: input.criticalStockLevel
    }
  }

  private mustFind(id: number): IpcResponse<'product:get-by-id'> {
    const record = this.repo.findById(id)
    if (!record) throw AppError.notFound(NOT_FOUND_MESSAGE)
    return record
  }
}

import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { RETAIL_PARTY_CODE } from '@shared/schemas/quick-sale'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import type { AppError } from '../errors/app-error'
import { AccountPartyService } from './account-party-service'
import { AuthService } from './auth-service'
import { CashAccountService } from './cash-account-service'
import { CategoryService } from './category-service'
import { ChequeService } from './cheque-service'
import { IncomeExpenseService } from './income-expense-service'
import { InvoicePaymentService } from './invoice-payment-service'
import { InvoiceService } from './invoice-service'
import { PriceListService } from './price-list-service'
import { ProductService } from './product-service'
import { QuickSaleService } from './quick-sale-service'
import { UnitService } from './unit-service'
import { WarehouseService } from './warehouse-service'

/**
 * S9-A4.1: olmayan ya da artık kullanılamayan kayda yapılan işlemler anlaşılır hata verir ve hiçbir
 * şey yazmaz (başka ekranda değişmiş liste, elle bozulmuş istek).
 */

const MISSING = 9999
const CUSTOMER = 1
const PRODUCT = 1
const CASH = 1

let db: Database.Database
let session: SessionStore

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri', 'CUSTOMER')").run()
  db.prepare(
    "INSERT INTO Product (name, sale_price, stock_quantity) VALUES ('Kalem', 100, 50)"
  ).run()
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
  session = new SessionStore()
  session.start(1, 'elif')
})
afterEach(() => {
  db.close()
})

const totalChanges = (): unknown => db.prepare('SELECT total_changes()').pluck().get()

/** İşlem beklenen kodla reddedilir ve veritabanına tek satır yazılmaz. */
function rejects(fn: () => unknown, code: AppErrorCode, message?: RegExp): AppError {
  const before = totalChanges()
  let error: AppError | undefined
  try {
    fn()
  } catch (err) {
    error = err as AppError
  }
  expect(error?.code).toBe(code)
  if (message) expect(error?.message).toMatch(message)
  expect(totalChanges()).toBe(before)
  return error as AppError
}

const party = {
  code: '',
  name: 'Yeni Ad',
  type: 'CUSTOMER' as const,
  taxOffice: '',
  taxNumber: '',
  phone: '',
  email: '',
  address: '',
  paymentTermDays: 0,
  creditLimit: 0
}

describe('olmayan kart', () => {
  it('cari: güncelleme, pasife alma, yeniden açma', () => {
    const service = new AccountPartyService(db, session)
    rejects(() => service.update({ id: MISSING, ...party }), AppErrorCode.NOT_FOUND, /Cari/)
    rejects(() => service.archive({ id: MISSING }), AppErrorCode.NOT_FOUND)
    rejects(() => service.activate({ id: MISSING }), AppErrorCode.NOT_FOUND)
  })

  it('ürün: güncelleme ve pasife alma', () => {
    const service = new ProductService(db, session)
    const input = {
      code: '',
      name: 'Ürün',
      barcode: '',
      unit: 'adet',
      vatRate: 20 as const,
      purchasePrice: 0,
      salePrice: 0,
      criticalStockLevel: 0
    }
    rejects(() => service.update({ id: MISSING, ...input }), AppErrorCode.NOT_FOUND, /Ürün/)
    rejects(() => service.archive({ id: MISSING }), AppErrorCode.NOT_FOUND)
  })

  it('kasa/banka hesabı: güncelleme ve pasife alma', () => {
    const service = new CashAccountService(db, session)
    const input = { name: 'Hesap', type: 'CASH' as const, bankName: '', iban: '' }
    rejects(() => service.update({ id: MISSING, ...input }), AppErrorCode.NOT_FOUND, /Hesap/)
    rejects(() => service.archive({ id: MISSING }), AppErrorCode.NOT_FOUND)
  })

  it('kategori, birim ve depo: güncelleme ve pasife alma', () => {
    const categories = new CategoryService(db, session)
    const units = new UnitService(db, session)
    const warehouses = new WarehouseService(db, session)
    rejects(() => categories.update(MISSING, { name: 'Kategori' }), AppErrorCode.NOT_FOUND)
    rejects(() => categories.archive(MISSING), AppErrorCode.NOT_FOUND)
    rejects(() => units.update(MISSING, { name: 'Birim', code: 'BR' }), AppErrorCode.NOT_FOUND)
    rejects(() => units.archive(MISSING), AppErrorCode.NOT_FOUND)
    rejects(() => warehouses.update(MISSING, { code: '', name: 'Depo' }), AppErrorCode.NOT_FOUND)
    rejects(() => warehouses.archive(MISSING), AppErrorCode.NOT_FOUND)
  })

  it('fiyat listesi: açma, güncelleme, toplu fiyat hedefi', () => {
    const service = new PriceListService(db, session)
    const list = { name: 'Toptan', isActive: true, items: [], partyIds: [] }
    rejects(() => service.get({ id: MISSING }), AppErrorCode.NOT_FOUND, /Fiyat listesi/)
    rejects(() => service.save({ id: MISSING, ...list }), AppErrorCode.NOT_FOUND)
    rejects(
      () =>
        service.bulkUpdate({
          productIds: [PRODUCT],
          target: { kind: 'list', priceListId: MISSING },
          mode: 'percent',
          value: 10,
          rounding: 'kurus',
          apply: true
        }),
      AppErrorCode.NOT_FOUND
    )
  })

  it('fiyat listesine olmayan ürün ya da cari yazılmaz, liste de oluşmaz', () => {
    const service = new PriceListService(db, session)
    const list = { name: 'Toptan', isActive: true }
    const attempt = (items: number[], partyIds: number[]) => (): unknown =>
      service.save({
        ...list,
        items: items.map((productId) => ({ productId, price: 1 })),
        partyIds
      })
    expect(attempt([MISSING], [])).toThrow(/ürünlerden biri bulunamadı/)
    expect(attempt([], [MISSING])).toThrow(/carilerden biri bulunamadı/)
    expect(service.list().items).toEqual([])
  })
})

describe('olmayan finansal kayıt', () => {
  it('çek: açma ve durum değiştirme', () => {
    const service = new ChequeService(db, session)
    rejects(() => service.get({ id: MISSING }), AppErrorCode.NOT_FOUND)
    rejects(() => service.transition({ id: MISSING, to: 'BOUNCED' }), AppErrorCode.NOT_FOUND)
  })

  it('çek olmayan cariye ciro edilemez', () => {
    const service = new ChequeService(db, session)
    const cheque = service.create({
      direction: 'RECEIVED',
      kind: 'CHEQUE',
      documentNumber: 'C-1',
      bankName: 'Ziraat',
      bankBranch: '',
      issueDate: '2026-03-01',
      dueDate: '2026-05-01',
      amount: 1_000,
      accountPartyId: CUSTOMER,
      description: ''
    })
    const error = rejects(
      () => service.transition({ id: cheque.id, to: 'ENDORSED', endorsedPartyId: MISSING }),
      AppErrorCode.VALIDATION_ERROR
    )
    expect(error.fieldErrors).toHaveProperty('endorsedPartyId')
    expect(service.get({ id: cheque.id }).status).toBe(cheque.status)
  })

  it('gelir/gider iptali', () => {
    const service = new IncomeExpenseService(db, session)
    rejects(() => service.cancel({ id: MISSING }), AppErrorCode.NOT_FOUND)
  })

  it('fatura ödemeleri: listeleme ve ödeme girme', () => {
    const service = new InvoicePaymentService(db, session)
    rejects(() => service.listByInvoice({ invoiceId: MISSING }), AppErrorCode.NOT_FOUND)
    rejects(
      () =>
        service.payInvoice({
          invoiceId: MISSING,
          cashAccountId: CASH,
          amount: 1,
          date: '2026-03-01',
          description: ''
        }),
      AppErrorCode.NOT_FOUND
    )
  })

  it('iade: olmayan fatura, iadenin iadesi, faturada olmayan ya da iki kez yazılan kalem', () => {
    const service = new InvoiceService(db, session)
    const invoice = service.create({
      type: 'SALES',
      accountPartyId: CUSTOMER,
      issueDate: '2026-03-01',
      items: [{ productId: PRODUCT, quantity: 4, unitPrice: 100, vatRate: 20 }]
    })
    const itemId = invoice.items[0]?.id ?? 0
    const back = (sourceInvoiceId: number, ids: number[]) => ({
      sourceInvoiceId,
      issueDate: '2026-03-02',
      description: '',
      items: ids.map((sourceItemId) => ({ sourceItemId, quantity: 1 }))
    })
    rejects(() => service.createReturn(back(MISSING, [itemId])), AppErrorCode.NOT_FOUND)
    for (const ids of [[MISSING], [itemId, itemId]]) {
      rejects(
        () => service.createReturn(back(invoice.id, ids)),
        AppErrorCode.VALIDATION_ERROR,
        /yok veya tekrarlanmış/
      )
    }
    const returned = service.createReturn(back(invoice.id, [itemId]))
    rejects(
      () => service.createReturn(back(returned.id, [returned.items[0]?.id ?? 0])),
      AppErrorCode.BUSINESS_RULE,
      /İade faturasına/
    )
  })
})

describe('kullanılamayan kayıt', () => {
  it('perakende müşteri pasifse hızlı satış yazılmaz', () => {
    db.prepare(
      "INSERT INTO AccountParty (code, name, type, is_active) VALUES (?, 'Perakende', 'CUSTOMER', 0)"
    ).run(RETAIL_PARTY_CODE)
    const service = new QuickSaleService(
      db,
      session,
      new InvoiceService(db, session),
      new InvoicePaymentService(db, session)
    )
    rejects(
      () =>
        service.complete({
          method: 'CASH',
          cashAccountId: CASH,
          accountPartyId: null,
          items: [{ productId: PRODUCT, quantity: 1 }]
        }),
      AppErrorCode.BUSINESS_RULE,
      /Perakende müşteri carisi pasif/
    )
  })

  it('oturumdaki kullanıcı veritabanında yoksa parola değiştirilemez', async () => {
    session.start(MISSING, 'silinmis')
    const auth = new AuthService(db, session)
    await expect(
      auth.changePassword({
        currentPassword: 'eski-parola-1',
        newPassword: 'yeni-parola-2'
      })
    ).rejects.toMatchObject({ code: AppErrorCode.UNAUTHORIZED })
  })
})

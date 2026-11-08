import type Database from 'better-sqlite3'
import type { IpcResponse } from '@shared/ipc/contract'
import { accountPartyInputSchema } from '@shared/schemas/account-party'
import { cashAccountCreateSchema } from '@shared/schemas/cash-account'
import { productInputSchema } from '@shared/schemas/product'
import { dateToDateOnly } from '@shared/utils/date'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { AccountPartyService } from './account-party-service'
import { CashAccountService } from './cash-account-service'
import { CashMovementService } from './cash-movement-service'
import { InvoicePaymentService } from './invoice-payment-service'
import { InvoiceService } from './invoice-service'
import { ProductService } from './product-service'

/** Demo verisi yalnızca bu ortam değişkeni '1' ise yüklenir; normal kurulumda kapalıdır. */
export const DEMO_ENV_FLAG = 'MHT_ENABLE_DEMO_SEED'

/** Çocuk tablolardan ana tablolara doğru silme sırası. Kullanıcı, ayar, denetim günlüğü ve depo/kategori/birim kartlarına dokunulmaz. */
const WIPE_ORDER = [
  'Payment',
  'StockMovement',
  'AccountMovement',
  'CashMovement',
  'InvoiceItem',
  'Invoice',
  'Product',
  'CashAccount',
  'AccountParty'
] as const

const TABLES = ['AccountParty', 'Product', 'CashAccount', 'Invoice', 'CashMovement'] as const

interface ProductSeed {
  code: string
  name: string
  purchasePrice: number
  salePrice: number
  vatRate: number
  criticalStockLevel: number
}

interface PartySeed {
  name: string
  type: 'CUSTOMER' | 'SUPPLIER' | 'BOTH'
  taxOffice?: string
  taxNumber?: string
  phone?: string
  email?: string
  address?: string
  paymentTermDays?: number
  creditLimit?: number
}

/** Gün farkı kadar öncesinin tarihi (YYYY-AA-GG). */
function daysAgo(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return dateToDateOnly(d)
}

/**
 * Vize gösterimi için örnek veri. Gerçek işletme verisinin üzerine yazılmasın diye iki koruma
 * vardır: ortam değişkeni açık olmalı ve cari, ürün, hesap, fatura, nakit hareketi tabloları boş
 * olmalıdır. Veriler servisler üzerinden yazılır; stok, cari bakiye ve kasa bakiyesi hareketlerle
 * tutarlıdır. Tamamı tek transaction'dır: hata olursa hiçbir şey kalmaz.
 */
export class DemoService {
  private readonly seedTx: () => IpcResponse<'demo:seed-data'>
  private readonly resetTx: () => IpcResponse<'demo:reset-and-seed'>

  constructor(
    private readonly db: Database.Database,
    private readonly session: SessionStore,
    private readonly enabled: () => boolean = () => process.env[DEMO_ENV_FLAG] === '1'
  ) {
    this.seedTx = db.transaction(() => this.write())
    this.resetTx = db.transaction(() => {
      this.wipe()
      return this.write()
    })
  }

  /**
   * Mevcut cari, ürün, hesap, fatura ve hareket kayıtlarını siler, örnek veriyi yeniden yükler;
   * hepsi tek transaction'dır. Yıkıcı olduğundan yalnızca ortam değişkeni açıkken çalışır.
   */
  resetAndSeed(): IpcResponse<'demo:reset-and-seed'> {
    this.session.require()
    this.assertEnabled()
    return this.resetTx()
  }

  private assertEnabled(): void {
    if (!this.enabled()) {
      throw AppError.businessRule('Örnek veri yükleme bu kurulumda kapalı.')
    }
  }

  private wipe(): void {
    for (const table of WIPE_ORDER) this.db.exec(`DELETE FROM ${table}`)
    // Kimlikler yeniden 1'den başlasın.
    const names = WIPE_ORDER.map((t) => `'${t}'`).join(', ')
    this.db.exec(`DELETE FROM sqlite_sequence WHERE name IN (${names})`)
  }

  seedData(): IpcResponse<'demo:seed-data'> {
    this.session.require()
    this.assertEnabled()
    for (const table of TABLES) {
      const row = this.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }
      if (row.n > 0) {
        throw AppError.businessRule(
          'Örnek veri yalnızca boş veritabanına yüklenir. Mevcut kayıtlar korunur.'
        )
      }
    }
    return this.seedTx()
  }

  private write(): IpcResponse<'demo:seed-data'> {
    const parties = new AccountPartyService(this.db, this.session)
    const products = new ProductService(this.db, this.session)
    const cashAccounts = new CashAccountService(this.db, this.session)
    const invoices = new InvoiceService(this.db, this.session)
    const cash = new CashMovementService(this.db, this.session)
    const invoicePayments = new InvoicePaymentService(this.db, this.session)

    const party = (p: PartySeed) =>
      parties.create(
        accountPartyInputSchema.parse({
          code: '',
          taxOffice: '',
          taxNumber: '',
          phone: '',
          email: '',
          address: '',
          paymentTermDays: 0,
          creditLimit: 0,
          ...p
        })
      )
    const product = (p: ProductSeed) => products.create(productInputSchema.parse(p))

    const yilmaz = party({
      name: 'Yılmaz Teknoloji A.Ş.',
      type: 'CUSTOMER',
      taxOffice: 'Kadıköy',
      taxNumber: '1234567890',
      phone: '0532 111 22 33',
      email: 'info@yilmazteknoloji.example',
      address: 'Kadıköy, İstanbul',
      paymentTermDays: 30,
      creditLimit: 15_000_000
    })
    const kaya = party({
      name: 'Kaya Lojistik ve Ticaret Ltd. Şti.',
      type: 'CUSTOMER',
      taxOffice: 'Ümraniye',
      taxNumber: '9876543210',
      phone: '0533 444 55 66',
      paymentTermDays: 15,
      creditLimit: 7_500_000
    })
    const supplier = party({
      name: 'Anadolu Elektronik Sanayi A.Ş.',
      type: 'SUPPLIER',
      taxOffice: 'Bayrampaşa',
      taxNumber: '5555555555',
      phone: '0212 555 00 11',
      paymentTermDays: 45
    })

    const laptop = product({
      code: 'PRD-001',
      name: 'Dizüstü Bilgisayar (Pro 15 inc)',
      purchasePrice: 2_200_000,
      salePrice: 3_200_000,
      vatRate: 20,
      criticalStockLevel: 5
    })
    const keyboard = product({
      code: 'PRD-002',
      name: 'Mekanik Klavye (RGB)',
      purchasePrice: 120_000,
      salePrice: 210_000,
      vatRate: 20,
      criticalStockLevel: 10
    })
    const mouse = product({
      code: 'PRD-003',
      name: 'Kablosuz Optik Fare',
      purchasePrice: 35_000,
      salePrice: 65_000,
      vatRate: 20,
      criticalStockLevel: 15
    })

    // Açılış bakiyeleri hesabı oluşturan servis çağrısında hareket olarak yazılır.
    const till = cashAccounts.create(
      cashAccountCreateSchema.parse({
        name: 'Merkez TL Kasası',
        type: 'CASH',
        openingBalance: 2_500_000
      })
    )
    const bank = cashAccounts.create(
      cashAccountCreateSchema.parse({
        name: 'İş Bankası Ticari Hesap',
        type: 'BANK',
        bankName: 'İş Bankası',
        openingBalance: 12_000_000
      })
    )

    // Alış (onaylı): stok girişi.
    invoices.create({
      type: 'PURCHASE',
      accountPartyId: supplier.id,
      issueDate: daysAgo(30),
      items: [
        { productId: laptop.id, quantity: 10, unitPrice: laptop.purchasePrice, vatRate: 20 },
        { productId: keyboard.id, quantity: 20, unitPrice: keyboard.purchasePrice, vatRate: 20 },
        { productId: mouse.id, quantity: 30, unitPrice: mouse.purchasePrice, vatRate: 20 }
      ]
    })

    // Satış (onaylı, kısmi ödenmiş): stok çıkışı ve İş Bankası'na 20.000 TL tahsilat.
    const sale = invoices.create({
      type: 'SALES',
      accountPartyId: yilmaz.id,
      issueDate: daysAgo(10),
      dueDate: daysAgo(-20),
      items: [
        { productId: laptop.id, quantity: 2, unitPrice: laptop.salePrice, vatRate: 20 },
        { productId: keyboard.id, quantity: 5, unitPrice: keyboard.salePrice, vatRate: 20 }
      ]
    })
    invoicePayments.payInvoice({
      invoiceId: sale.id,
      cashAccountId: bank.id,
      amount: 2_000_000,
      date: daysAgo(5),
      description: 'Kısmi tahsilat'
    })

    // Satış (taslak): stok ve cari etkilenmez.
    invoices.createDraft({
      type: 'SALES',
      accountPartyId: kaya.id,
      issueDate: daysAgo(1),
      items: [{ productId: mouse.id, quantity: 3, unitPrice: mouse.salePrice, vatRate: 20 }]
    })

    // Virman: Merkez TL Kasası -> İş Bankası, 5.000 TL nakit yatırma.
    cash.transferBetweenAccounts({
      fromAccountId: till.id,
      toAccountId: bank.id,
      amount: 500_000,
      date: daysAgo(2),
      description: 'Nakit yatırma'
    })

    const n = (sql: string): number => (this.db.prepare(sql).get() as { n: number }).n
    return {
      accountParties: n('SELECT COUNT(*) AS n FROM AccountParty'),
      products: n('SELECT COUNT(*) AS n FROM Product'),
      cashAccounts: n('SELECT COUNT(*) AS n FROM CashAccount'),
      issuedInvoices: n("SELECT COUNT(*) AS n FROM Invoice WHERE status = 'ISSUED'"),
      draftInvoices: n("SELECT COUNT(*) AS n FROM Invoice WHERE status = 'DRAFT'"),
      cashMovements: n('SELECT COUNT(*) AS n FROM CashMovement WHERE is_opening = 0')
    }
  }
}

import type Database from 'better-sqlite3'
import type { IpcResponse } from '@shared/ipc/contract'
import { accountPartyInputSchema } from '@shared/schemas/account-party'
import { cashAccountInputSchema } from '@shared/schemas/cash-account'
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

const TABLES = ['AccountParty', 'Product', 'CashAccount', 'Invoice', 'CashMovement'] as const

interface ProductSeed {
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

  constructor(
    private readonly db: Database.Database,
    private readonly session: SessionStore,
    private readonly enabled: () => boolean = () => process.env[DEMO_ENV_FLAG] === '1'
  ) {
    this.seedTx = db.transaction(() => this.write())
  }

  seedData(): IpcResponse<'demo:seed-data'> {
    this.session.require()
    if (!this.enabled()) {
      throw AppError.businessRule('Örnek veri yükleme bu kurulumda kapalı.')
    }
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

    const ahmet = party({
      name: 'Ahmet Yılmaz - Teknoloji A.Ş.',
      type: 'CUSTOMER',
      taxOffice: 'Kadıköy',
      taxNumber: '1234567890',
      phone: '0532 111 22 33',
      email: 'ahmet@teknoloji.example',
      address: 'Kadıköy, İstanbul',
      paymentTermDays: 30,
      creditLimit: 5_000_000
    })
    const mehmet = party({
      name: 'Mehmet Kaya - Lojistik Ltd.',
      type: 'CUSTOMER',
      taxOffice: 'Ümraniye',
      taxNumber: '9876543210',
      phone: '0533 444 55 66',
      paymentTermDays: 15,
      creditLimit: 2_000_000
    })
    const supplier = party({
      name: 'Toptan Elektronik Sanayi A.Ş.',
      type: 'SUPPLIER',
      taxOffice: 'Bayrampaşa',
      taxNumber: '5555555555',
      phone: '0212 555 00 11',
      paymentTermDays: 45
    })

    const laptop = product({
      name: 'Dizüstü Bilgisayar',
      purchasePrice: 2_500_000,
      salePrice: 3_200_000,
      vatRate: 20,
      criticalStockLevel: 3
    })
    const mouse = product({
      name: 'Kablosuz Fare',
      purchasePrice: 40_000,
      salePrice: 65_000,
      vatRate: 20,
      criticalStockLevel: 10
    })
    const keyboard = product({
      name: 'Mekanik Klavye',
      purchasePrice: 90_000,
      salePrice: 150_000,
      vatRate: 20,
      criticalStockLevel: 8
    })

    const till = cashAccounts.create(
      cashAccountInputSchema.parse({ name: 'Merkez TL Kasası', type: 'CASH' })
    )
    const bank = cashAccounts.create(
      cashAccountInputSchema.parse({
        name: 'İş Bankası Ticari Hesap',
        type: 'BANK',
        bankName: 'İş Bankası'
      })
    )

    // Alış: stok girişi. Klavye 20 gelir, satıştan sonra 5 kalır (kritik seviye 8'in altında).
    invoices.create({
      type: 'PURCHASE',
      accountPartyId: supplier.id,
      issueDate: daysAgo(30),
      items: [
        { productId: laptop.id, quantity: 10, unitPrice: laptop.purchasePrice, vatRate: 20 },
        { productId: mouse.id, quantity: 50, unitPrice: mouse.purchasePrice, vatRate: 20 },
        { productId: keyboard.id, quantity: 20, unitPrice: keyboard.purchasePrice, vatRate: 20 }
      ]
    })

    // Satış: stok çıkışı.
    const saleAhmet = invoices.create({
      type: 'SALES',
      accountPartyId: ahmet.id,
      issueDate: daysAgo(20),
      dueDate: daysAgo(-10),
      items: [
        { productId: laptop.id, quantity: 3, unitPrice: laptop.salePrice, vatRate: 20 },
        { productId: mouse.id, quantity: 10, unitPrice: mouse.salePrice, vatRate: 20 }
      ]
    })
    invoices.create({
      type: 'SALES',
      accountPartyId: mehmet.id,
      issueDate: daysAgo(12),
      dueDate: daysAgo(-3),
      items: [{ productId: keyboard.id, quantity: 15, unitPrice: keyboard.salePrice, vatRate: 20 }]
    })
    invoices.createDraft({
      type: 'SALES',
      accountPartyId: ahmet.id,
      issueDate: daysAgo(1),
      items: [{ productId: mouse.id, quantity: 5, unitPrice: mouse.salePrice, vatRate: 20 }]
    })

    // Tahsilat ve ödeme: faturaya bağlı kısmi tahsilat, genel tahsilat, tedarikçiye ödeme.
    invoicePayments.payInvoice({
      invoiceId: saleAhmet.id,
      cashAccountId: till.id,
      amount: 5_000_000,
      date: daysAgo(10),
      description: 'Peşinat'
    })
    cash.createCollection({
      accountPartyId: mehmet.id,
      cashAccountId: bank.id,
      amount: 1_000_000,
      date: daysAgo(5),
      description: 'Havale'
    })
    cash.createPayment({
      accountPartyId: supplier.id,
      cashAccountId: bank.id,
      amount: 500_000,
      date: daysAgo(3),
      description: 'Kısmi ödeme'
    })

    return {
      accountParties: 3,
      products: 3,
      cashAccounts: 2,
      issuedInvoices: 3,
      draftInvoices: 1,
      cashMovements: 3
    }
  }
}

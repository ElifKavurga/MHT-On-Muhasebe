import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { IpcChannel, IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { IpcResult } from '@shared/types/ipc'
import { createDemoDatabase, type DemoDatabase } from '../license/demo-database'
import type { PrintRenderer } from '../print/print-service'
import { setAppSource } from '../security/electron-hardening'
import { type IpcDependencies, registerIpcHandlers } from './index'

/**
 * S9-A4.1: gerçek kanal kaydı, gerçek Zod doğrulaması ve örnek veriyle uçtan uca bağlantı. Servis
 * testleri iş kurallarını, bu test her kanalın doğru servise bağlı olduğunu ve yanıtın IPC'den
 * geçtiğini sınar.
 */

const handlers = vi.hoisted(() => new Map<string, unknown>())

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, fn: unknown) => handlers.set(channel, fn) },
  app: { getVersion: () => '0.0.0', getPath: () => '', isPackaged: false }
}))

const INDEX = resolve('out/renderer/index.html')
const EVENT = { senderFrame: { url: pathToFileURL(INDEX).href, parent: null } }

let demo: DemoDatabase
let dir: string

async function raw<C extends IpcChannel>(
  channel: C,
  request?: unknown
): Promise<IpcResult<IpcResponse<C>>> {
  const handler = handlers.get(channel) as (e: unknown, p: unknown) => Promise<unknown>
  return (await handler(EVENT, request)) as IpcResult<IpcResponse<C>>
}

/** Başarılı yanıtın verisi; hata dönerse test kanal adıyla düşer. */
async function call<C extends IpcChannel>(
  channel: C,
  request?: IpcRequest<C>
): Promise<IpcResponse<C>> {
  const result = await raw(channel, request)
  if (!result.ok) throw new Error(`${channel}: ${result.code} ${result.message}`)
  return result.data
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mht-kanal-'))
  demo = await createDemoDatabase(dir, { bcryptCost: 4 })
  setAppSource({ kind: 'file', path: INDEX })
  const nothing = (): Promise<null> => Promise.resolve(null)
  const deps: IpcDependencies = {
    backupScheduler: null,
    backupService: null,
    chooseBackupFolder: nothing,
    chooseRestoreFile: nothing,
    database: null,
    google: { enabled: false } as IpcDependencies['google'],
    openExternal: () => Promise.resolve(),
    chooseExportPath: nothing,
    chooseImportFile: nothing,
    choosePdfPath: nothing,
    chooseReportPath: nothing,
    printRenderer: {} as PrintRenderer,
    downloadDir: join(dir, 'indirilenler'),
    googleTokens: {
      isAvailable: () => Promise.resolve(true),
      load: () => Promise.resolve('none')
    } as unknown as IpcDependencies['googleTokens'],
    autoSession: { userId: demo.userId, username: demo.username }
  }
  registerIpcHandlers(demo.db, deps)
})

afterAll(() => {
  demo.db.close()
  rmSync(dir, { recursive: true, force: true })
})

const YEAR = { startDate: '2000-01-01', endDate: '2100-12-31' }

describe('okuma kanalları örnek veriyle yanıt verir', () => {
  const reads: [IpcChannel, unknown?][] = [
    ['app:get-info'],
    ['app:ping', { message: 'a' }],
    ['auth:get-status'],
    ['auth:check-setup-status'],
    ['company:get'],
    ['audit-log:list', {}],
    ['account-party:list', {}],
    ['product:list', {}],
    ['cash-account:list', {}],
    ['category:list', {}],
    ['unit:list', {}],
    ['warehouse:list', {}],
    ['invoice:list', {}],
    ['stock-movement:list', {}],
    ['cheque:list', {}],
    ['price-list:list'],
    ['income-expense:list', {}],
    ['report:get-period', YEAR],
    ['report:get-aging', { asOfDate: '2026-03-31' }],
    ['report:get-cash-day', { date: '2026-03-31', cashAccountId: null }],
    ['report:get-party-summary', YEAR],
    ['report:get-product-summary', YEAR],
    ['cashflow:get-projection'],
    ['notification:list', {}],
    ['notification:unread-count'],
    ['notification:mark-all-read'],
    ['dashboard:get-summary'],
    ['dashboard:get-recent-activities'],
    ['dashboard:get-charts'],
    ['dashboard:get-upcoming-dues'],
    ['dashboard:get-critical-stock'],
    ['error-report:get-context'],
    ['google:get-status'],
    ['backup:list', {}],
    ['backup:get-status'],
    ['backup:get-indicator']
  ]

  it.each(reads)('%s', async (channel, request) => {
    expect(await raw(channel, request)).toMatchObject({ ok: true })
  })
})

describe('kart ve işlem kanalları', () => {
  it('kategori, birim ve depo: ekle, güncelle, pasife al', async () => {
    const category = await call('category:create', { name: 'Deneme kategorisi' })
    expect(await call('category:update', { id: category.id, name: 'Yeni kategori' })).toMatchObject(
      { name: 'Yeni kategori' }
    )
    expect(await call('category:archive', { id: category.id })).toMatchObject({ isActive: false })

    const unit = await call('unit:create', { name: 'Deneme birimi', code: 'DNM' })
    expect(
      await call('unit:update', { id: unit.id, name: 'Yeni birim', code: 'YNB' })
    ).toMatchObject({ name: 'Yeni birim' })
    expect(await call('unit:archive', { id: unit.id })).toMatchObject({ isActive: false })

    const warehouse = await call('warehouse:create', { code: '', name: 'Deneme deposu' })
    expect(
      await call('warehouse:update', { id: warehouse.id, code: warehouse.code, name: 'Yeni depo' })
    ).toMatchObject({ name: 'Yeni depo' })
    expect(await call('warehouse:archive', { id: warehouse.id })).toMatchObject({
      isActive: false
    })
  })

  it('cari, ürün, hesap, fatura, tahsilat: yazılanlar kimliğiyle geri okunur', async () => {
    const party = await call('account-party:create', {
      code: '',
      name: 'Kanal Carisi',
      type: 'BOTH',
      taxOffice: '',
      taxNumber: '',
      phone: '',
      email: '',
      address: '',
      paymentTermDays: 0,
      creditLimit: 0
    })
    const product = await call('product:create', {
      code: '',
      name: 'Kanal ürünü',
      barcode: '',
      unit: 'adet',
      vatRate: 20,
      purchasePrice: 500,
      salePrice: 1_000,
      criticalStockLevel: 0
    })
    const cash = await call('cash-account:create', {
      name: 'Kanal kasası',
      type: 'CASH',
      bankName: '',
      iban: '',
      openingBalance: 0
    })
    await call('invoice:create', {
      invoiceNumber: '',
      type: 'PURCHASE',
      accountPartyId: party.id,
      issueDate: '2026-03-01',
      dueDate: null,
      description: '',
      discountTotal: 0,
      items: [
        { productId: product.id, quantity: 5, unitPrice: 500, discountAmount: 0, vatRate: 20 }
      ]
    })
    const sale = await call('invoice:create', {
      invoiceNumber: '',
      type: 'SALES',
      accountPartyId: party.id,
      issueDate: '2026-03-02',
      dueDate: null,
      description: '',
      discountTotal: 0,
      items: [
        { productId: product.id, quantity: 2, unitPrice: 1_000, discountAmount: 0, vatRate: 20 }
      ]
    })
    await call('invoice-payment:create', {
      invoiceId: sale.id,
      cashAccountId: cash.id,
      amount: 400,
      date: '2026-03-03',
      description: ''
    })

    expect(await call('account-party:get-by-id', { id: party.id })).toMatchObject({
      name: 'Kanal Carisi'
    })
    expect(await call('product:get-by-id', { id: product.id })).toMatchObject({ stockQuantity: 3 })
    expect(await call('cash-account:get-by-id', { id: cash.id })).toMatchObject({ balance: 400 })
    expect(await call('invoice:get-by-id', { id: sale.id })).toMatchObject({ grandTotal: 2_400 })
    expect(
      (await call('invoice-payment:list-by-invoice', { invoiceId: sale.id })).items
    ).toHaveLength(1)
    expect((await call('cash-movement:list', { cashAccountId: cash.id })).total).toBe(1)
    expect(
      (await call('account-movement:list', { accountPartyId: party.id })).items.length
    ).toBeGreaterThan(0)
    await call('account-party:get-detail', { accountPartyId: party.id })
    await call('price-list:party-prices', { accountPartyId: party.id })
    expect(await call('account-party:archive', { id: party.id })).toMatchObject({ isActive: false })
    expect(await call('account-party:activate', { id: party.id })).toMatchObject({ isActive: true })
  })

  it('geçersiz istek alan hatasıyla döner, servise ulaşmaz', async () => {
    const result = await raw('category:create', { name: '' })
    expect(result).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(result.ok ? {} : result.fieldErrors).toHaveProperty('name')
  })
})

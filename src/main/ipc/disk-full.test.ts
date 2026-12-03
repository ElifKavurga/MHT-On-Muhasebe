import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { IpcChannel, IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { IpcResult } from '@shared/types/ipc'
import { DISK_FULL_MESSAGE, isDiskFullError } from '../errors/disk-full'
import { createDemoDatabase, type DemoDatabase } from '../license/demo-database'
import type { PrintRenderer } from '../print/print-service'
import { setAppSource } from '../security/electron-hardening'
import { type IpcDependencies, registerIpcHandlers } from './index'

/**
 * S9-A4.3: disk dolu. SQLite'a sayfa sınırı konarak gerçek SQLITE_FULL üretilir; fatura, stok, cari
 * ve numara sayacı tek transaction'da geri alınmalı, kullanıcıya neden söylenmeli.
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
  request?: IpcRequest<C>
): Promise<IpcResult<IpcResponse<C>>> {
  const handler = handlers.get(channel) as (e: unknown, p: unknown) => Promise<unknown>
  return (await handler(EVENT, request)) as IpcResult<IpcResponse<C>>
}

async function call<C extends IpcChannel>(
  channel: C,
  request?: IpcRequest<C>
): Promise<IpcResponse<C>> {
  const result = await raw(channel, request)
  if (!result.ok) throw new Error(`${channel}: ${result.code} ${result.message}`)
  return result.data
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mht-disk-dolu-'))
  demo = await createDemoDatabase(dir, { bcryptCost: 4 })
  setAppSource({ kind: 'file', path: INDEX })
  const nothing = (): Promise<null> => Promise.resolve(null)
  registerIpcHandlers(demo.db, {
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
  })
})

afterAll(() => {
  demo.db.close()
  rmSync(dir, { recursive: true, force: true })
})

const TABLES = ['Invoice', 'InvoiceItem', 'StockMovement', 'AccountMovement', 'AuditLog'] as const

const counts = (): number[] =>
  TABLES.map((t) => demo.db.prepare(`SELECT COUNT(*) FROM ${t}`).pluck().get() as number)

const sequence = (invoiceNumber: string | null): number =>
  Number(/\d+$/.exec(invoiceNumber ?? '')?.[0])

describe('disk dolu', () => {
  it('fatura kaydedilemez: hiçbir tablo değişmez, neden söylenir, numara atlanmaz', async () => {
    const party = await call('account-party:create', {
      code: '',
      name: 'Disk Carisi',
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
      name: 'Disk ürünü',
      barcode: '',
      unit: 'adet',
      vatRate: 20,
      purchasePrice: 500,
      salePrice: 1_000,
      criticalStockLevel: 0
    })
    const invoice = (rows: number): IpcRequest<'invoice:create'> => ({
      invoiceNumber: '',
      type: 'PURCHASE',
      accountPartyId: party.id,
      issueDate: '2026-03-01',
      dueDate: null,
      description: '',
      discountTotal: 0,
      items: Array.from({ length: rows }, () => ({
        productId: product.id,
        quantity: 1,
        unitPrice: 500,
        discountAmount: 0,
        vatRate: 20
      }))
    })
    const first = await call('invoice:create', invoice(1))
    const before = counts()

    const pages = demo.db.pragma('page_count', { simple: true }) as number
    demo.db.pragma(`max_page_count = ${String(pages)}`)
    const failed = await raw('invoice:create', invoice(100))
    demo.db.pragma('max_page_count = 1000000')

    expect(failed).toEqual({ ok: false, code: 'INTERNAL_ERROR', message: DISK_FULL_MESSAGE })
    expect(demo.db.inTransaction).toBe(false)
    expect(counts()).toEqual(before)
    expect(await call('product:get-by-id', { id: product.id })).toMatchObject({ stockQuantity: 1 })

    const next = await call('invoice:create', invoice(100))
    expect(sequence(next.invoiceNumber) - sequence(first.invoiceNumber)).toBe(1)
    expect(demo.db.pragma('integrity_check', { simple: true })).toBe('ok')
  })

  it('disk dolu hatası sarmalanmış olsa da tanınır, başka hata sayılmaz', () => {
    expect(isDiskFullError({ code: 'ENOSPC' })).toBe(true)
    expect(isDiskFullError(new Error('migration', { cause: { code: 'SQLITE_FULL' } }))).toBe(true)
    expect(isDiskFullError({ code: 'SQLITE_CONSTRAINT' })).toBe(false)
    expect(isDiskFullError(null)).toBe(false)
  })
})

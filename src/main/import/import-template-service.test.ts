import ExcelJS from 'exceljs'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { IMPORT_TEMPLATES } from '@shared/constants/import-templates'
import { ACCOUNT_PARTY_TYPES } from '@shared/types/account-party'
import { accountPartyInputSchema } from '@shared/schemas/account-party'
import { importTemplateSaveRequestSchema } from '@shared/schemas/import-template'
import { productInputSchema } from '@shared/schemas/product'
import { SessionStore } from '../auth/session-store'
import { EXPORT_WRITE_FAILED_MESSAGE, type ChooseSavePath } from '../export/export-service'
import { ImportTemplateService } from './import-template-service'

let dir: string
let session: SessionStore
let chosen: string | null
let choose: ReturnType<typeof vi.fn<ChooseSavePath>>

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-template-'))
  session = new SessionStore()
  session.start(1, 'elif')
  chosen = join(dir, 'sablon.xlsx')
  choose = vi.fn<ChooseSavePath>(() => Promise.resolve(chosen))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

const service = (): ImportTemplateService =>
  new ImportTemplateService(session, { chooseSavePath: choose })

async function read(path: string): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(path)
  return wb
}

function sheet(wb: ExcelJS.Workbook, name: string): ExcelJS.Worksheet {
  const ws = wb.getWorksheet(name)
  if (!ws) throw new Error(`Sayfa yok: ${name}`)
  return ws
}

describe('ImportTemplateService', () => {
  it.each(['product', 'account-party'] as const)(
    '%s: üç sayfa, başlıklar ve açıklama',
    async (kind) => {
      const spec = IMPORT_TEMPLATES[kind]
      expect(await service().save({ kind })).toEqual({ status: 'saved', fileName: 'sablon.xlsx' })
      const wb = await read(chosen as string)
      expect(wb.worksheets.map((w) => w.name)).toEqual(['Şablon', 'Örnek', 'Açıklama'])
      const headers = spec.columns.map((c) => c.header)
      const template = sheet(wb, 'Şablon')
      expect(template.getRow(1).values).toEqual([undefined, ...headers])
      // Şablon sayfası yalnızca başlık içerir: örnek satırlar yanlışlıkla içe aktarılmasın.
      expect(template.rowCount).toBe(1)
      const sample = sheet(wb, 'Örnek')
      expect(sample.rowCount).toBe(3)
      expect(sample.getRow(2).getCell(2).value).toBe(spec.columns[1]?.examples[0])
      const help = sheet(wb, 'Açıklama')
      expect(help.getRow(2).getCell(1).value).toBe(headers[0])
      const required = spec.columns.filter((c) => c.required).map((c) => c.header)
      const marked = Array.from({ length: spec.columns.length }, (_, i) => help.getRow(i + 2))
        .filter((r) => r.getCell(2).value === 'Evet')
        .map((r) => r.getCell(1).value)
      expect(marked).toEqual(required)
    }
  )

  it('örnek satırlar gerçek doğrulama şemalarından geçer (kurallar şemayla eşleşir)', () => {
    const typeByLabel: Record<string, string> = {
      Müşteri: 'CUSTOMER',
      Tedarikçi: 'SUPPLIER',
      'Müşteri ve tedarikçi': 'BOTH'
    }
    expect(Object.values(typeByLabel).sort()).toEqual([...ACCOUNT_PARTY_TYPES].sort())
    for (const n of [0, 1] as const) {
      const p = IMPORT_TEMPLATES.product.columns.map((c) => c.examples[n])
      expect(
        productInputSchema.safeParse({
          code: String(p[0]),
          name: String(p[1]),
          barcode: String(p[2]),
          unit: String(p[3]),
          vatRate: Number(p[4]),
          purchasePrice: Math.round(Number(p[5]) * 100),
          salePrice: Math.round(Number(p[6]) * 100),
          criticalStockLevel: Number(p[7])
        }).success
      ).toBe(true)
      const a = IMPORT_TEMPLATES['account-party'].columns.map((c) => c.examples[n])
      expect(
        accountPartyInputSchema.safeParse({
          code: String(a[0]),
          name: String(a[1]),
          type: typeByLabel[String(a[2])],
          taxOffice: String(a[3]),
          taxNumber: String(a[4]),
          phone: String(a[5]),
          email: String(a[6]),
          address: String(a[7]),
          paymentTermDays: Number(a[8]),
          creditLimit: Math.round(Number(a[9]) * 100)
        }).success
      ).toBe(true)
    }
  })

  it('vazgeçilirse dosya yazılmaz', async () => {
    chosen = null
    expect(await service().save({ kind: 'product' })).toEqual({ status: 'cancelled' })
    expect(readdirSync(dir)).toEqual([])
  })

  it('uzantı yoksa .xlsx eklenir', async () => {
    chosen = join(dir, 'cari')
    const r = await service().save({ kind: 'account-party' })
    expect(r).toEqual({ status: 'saved', fileName: 'cari.xlsx' })
    expect(existsSync(join(dir, 'cari.xlsx'))).toBe(true)
  })

  it('oturum yoksa pencere açılmaz', async () => {
    session.end()
    await expect(service().save({ kind: 'product' })).rejects.toMatchObject({
      code: AppErrorCode.UNAUTHORIZED
    })
    expect(choose).not.toHaveBeenCalled()
  })

  it('yazılamazsa anlaşılır hata, geçici dosya kalmaz', async () => {
    chosen = join(dir, 'yok', 'sablon.xlsx')
    await expect(service().save({ kind: 'product' })).rejects.toMatchObject({
      message: EXPORT_WRITE_FAILED_MESSAGE
    })
    expect(readdirSync(dir)).toEqual([])
  })

  it('istek şeması bilinmeyen türü ve fazla alanı reddeder', () => {
    expect(importTemplateSaveRequestSchema.safeParse({ kind: 'invoice' }).success).toBe(false)
    expect(importTemplateSaveRequestSchema.safeParse({ kind: 'product', x: 1 }).success).toBe(false)
  })
})

import ExcelJS from 'exceljs'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { importReadRequestSchema } from '@shared/schemas/import-read'
import { mappingProblems, suggestMapping } from '@shared/utils/import-mapping'
import { SessionStore } from '../auth/session-store'
import { type ChooseImportFile, ImportReadService } from './import-read-service'
import { buildImportTemplate } from './template-workbook'

let dir: string
let session: SessionStore
let file: string | null
let choose: ReturnType<typeof vi.fn<ChooseImportFile>>

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-import-'))
  session = new SessionStore()
  session.start(1, 'elif')
  file = null
  choose = vi.fn<ChooseImportFile>(() => Promise.resolve(file))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

const service = (): ImportReadService => new ImportReadService(session, { chooseFile: choose })

async function write(name: string, build: (ws: ExcelJS.Worksheet) => void): Promise<string> {
  const wb = new ExcelJS.Workbook()
  build(wb.addWorksheet('Sayfa1'))
  const path = join(dir, name)
  writeFileSync(path, Buffer.from(await wb.xlsx.writeBuffer()))
  return path
}

describe('ImportReadService', () => {
  it('başlıkları farklı yazılmış dosyayı eşler, önizleme ve satır sayısı verir', async () => {
    file = await write('urunler.xlsx', (ws) => {
      ws.addRow(['URUN ADI', 'satış fiyatı', 'Barkod', 'Not'])
      for (let i = 1; i <= 12; i++)
        ws.addRow([`Ürün ${String(i)}`, 10.5 * i, `1000${String(i)}`, ''])
      ws.addRow([null, null, null, null]) // boş satır atlanır
    })
    const r = await service().read({ kind: 'product' })
    if (r.status !== 'read') throw new Error('okunmalıydı')
    expect(r.fileName).toBe('urunler.xlsx')
    expect(r.rowCount).toBe(12)
    expect(r.preview).toHaveLength(10)
    expect(r.preview[0]).toEqual(['Ürün 1', '10.5', '10001', ''])
    // Şablon sırası: Stok kodu, Ürün adı, Barkod, Birim, KDV, Alış, Satış, Kritik
    expect(r.suggestedMapping).toEqual([null, 0, 2, null, null, null, 1, null])
  })

  it('gerçek şablonu okur: örnek sayfa yok sayılır, veri yoksa hata', async () => {
    file = join(dir, 'sablon.xlsx')
    writeFileSync(file, await buildImportTemplate('account-party'))
    await expect(service().read({ kind: 'account-party' })).rejects.toThrow(/veri yok/)
  })

  it('hücre türleri metne çevrilir: tarih, formül, zengin metin', async () => {
    file = await write('turler.xlsx', (ws) => {
      ws.addRow(['Cari adı', 'Cari türü', 'Adres'])
      ws.addRow([
        { formula: 'A1', result: 'Formül Ltd.' },
        { richText: [{ text: 'Müşteri' }] },
        new Date(Date.UTC(2026, 11, 2))
      ])
    })
    const r = await service().read({ kind: 'account-party' })
    if (r.status !== 'read') throw new Error('okunmalıydı')
    expect(r.preview[0]).toEqual(['Formül Ltd.', 'Müşteri', '2026-12-02'])
  })

  it('vazgeçilirse okunmaz; oturum yoksa pencere açılmaz', async () => {
    expect(await service().read({ kind: 'product' })).toEqual({ status: 'cancelled' })
    session.end()
    await expect(service().read({ kind: 'product' })).rejects.toMatchObject({
      code: AppErrorCode.UNAUTHORIZED
    })
    expect(choose).toHaveBeenCalledTimes(1)
  })

  it('bozuk dosya, boş başlık ve satır sınırı anlaşılır hata verir', async () => {
    file = join(dir, 'bozuk.xlsx')
    writeFileSync(file, 'xlsx değil')
    await expect(service().read({ kind: 'product' })).rejects.toThrow(/Dosya okunamadı/)
    file = join(dir, 'yok.xlsx')
    await expect(service().read({ kind: 'product' })).rejects.toThrow(/Dosya okunamadı/)
    file = await write('bos.xlsx', (ws) => ws.addRow([]))
    await expect(service().read({ kind: 'product' })).rejects.toThrow(/başlıkları bulunamadı/)
    file = await write('cok.xlsx', (ws) => {
      ws.addRow(['Ürün adı'])
      for (let i = 0; i < 5001; i++) ws.addRow(['Ürün'])
    })
    await expect(service().read({ kind: 'product' })).rejects.toThrow(/en fazla 5000/)
  })

  it('belirteç yalnızca son okunan dosyayı verir', async () => {
    file = await write('a.xlsx', (ws) => {
      ws.addRow(['Ürün adı']).commit()
    })
    file = await write('b.xlsx', (ws) => {
      ws.addRow(['Ürün adı'])
      ws.addRow(['X ürünü'])
    })
    const s = service()
    const r = await s.read({ kind: 'product' })
    if (r.status !== 'read') throw new Error('okunmalıydı')
    expect(s.get(r.token)?.rows).toEqual([['X ürünü']])
    expect(s.get('başka')).toBeNull()
  })

  it('istek şeması bilinmeyen türü reddeder', () => {
    expect(importReadRequestSchema.safeParse({ kind: 'invoice' }).success).toBe(false)
  })
})

describe('sütun eşleştirme', () => {
  it('Türkçe harf, büyük/küçük harf ve boşluk önemsiz; yinelenen başlıkta ilki', () => {
    expect(suggestMapping('product', ['ÜRÜN  ADI', 'Ürün adı'])).toEqual([
      null,
      0,
      null,
      null,
      null,
      null,
      null,
      null
    ])
  })
  it('zorunlu alan eşlenmemişse ve çift seçimde sorun bildirir', () => {
    expect(mappingProblems('product', [null, null, null, null, null, null, null, null])[0]).toMatch(
      /Ürün adı/
    )
    expect(mappingProblems('product', [1, 1, null, null, null, null, null, null])[0]).toMatch(
      /yalnızca bir alana/
    )
    expect(mappingProblems('product', [null, 0, null, null, null, null, null, null])).toEqual([])
  })
})

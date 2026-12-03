import Database from 'better-sqlite3'
import ExcelJS from 'exceljs'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_ACCOUNT_PARTY_FORM } from '@shared/schemas/account-party'
import { EMPTY_PRODUCT_FORM } from '@shared/schemas/product'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AccountPartyService } from '../services/account-party-service'
import { ProductService } from '../services/product-service'
import { type ChooseSavePath, EXPORT_WRITE_FAILED_MESSAGE } from '../export/export-service'
import { ImportReadService } from './import-read-service'
import { ImportValidateService } from './import-validate-service'
import { parseLiraToKurus, parseWhole } from './row-parsers'

let db: Database.Database
let dir: string
let session: SessionStore
let file: string
let saveTo: string | null
let reader: ImportReadService
let validator: ImportValidateService

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO User (id, username, password_hash) VALUES (1, 'elif', 'x')").run()
  dir = mkdtempSync(join(tmpdir(), 'mht-validate-'))
  session = new SessionStore()
  session.start(1, 'elif')
  file = join(dir, 'dosya.xlsx')
  saveTo = join(dir, 'rapor.xlsx')
  reader = new ImportReadService(session, { chooseFile: () => Promise.resolve(file) })
  validator = new ImportValidateService(db, session, reader, {
    chooseSavePath: vi.fn<ChooseSavePath>(() => Promise.resolve(saveTo))
  })
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

async function open(kind: 'product' | 'account-party', rows: (string | number | null)[][]) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Şablon')
  for (const r of rows) ws.addRow(r)
  writeFileSync(file, Buffer.from(await wb.xlsx.writeBuffer()))
  const r = await reader.read({ kind })
  if (r.status !== 'read') throw new Error('okunmalıydı')
  return r
}

const PRODUCT_HEAD = [
  'Stok kodu',
  'Ürün adı',
  'Barkod',
  'Birim',
  'KDV oranı',
  'Alış fiyatı',
  'Satış fiyatı',
  'Kritik stok'
]
const PARTY_HEAD = [
  'Cari kodu',
  'Cari adı',
  'Cari türü',
  'Vergi dairesi',
  'Vergi numarası',
  'Telefon',
  'E-posta',
  'Adres',
  'Vade günü',
  'Kredi limiti'
]

describe('ürün doğrulaması', () => {
  it('geçerli satırı kuruşa çevirir; hatalı satırlar satır no, alan ve açıklamayla raporlanır', async () => {
    const r = await open('product', [
      PRODUCT_HEAD,
      ['URN-1', 'Fare', '1111', 'ADET', 20, '1.250,50', 1500.5, 5],
      [null, null, null, null, null, null, null, null], // boş: atlanır, satır no kayar
      ['', 'K', '12', '', 15, '-3', 'abc', 1.5],
      ['URN-1', 'Kulaklık', '1111', '', '', '', '', '']
    ])
    const res = validator.validate({ token: r.token, mapping: r.suggestedMapping })
    expect(res).toMatchObject({ totalRows: 3, validRows: 1, invalidRows: 2 })
    const byRow = (n: number) => res.errors.filter((e) => e.row === n).map((e) => e.field)
    // 4. satır: ad kısa, barkod kısa, KDV 15 geçersiz, alış negatif, satış sayı değil, kritik ondalıklı
    expect(byRow(4)).toEqual(
      expect.arrayContaining([
        'Ürün adı',
        'Barkod',
        'KDV oranı',
        'Alış fiyatı',
        'Satış fiyatı',
        'Kritik stok'
      ])
    )
    // 5. satır: dosya içinde tekrar eden kod ve barkod (1. veri satırı = Excel 2. satır)
    expect(res.errors.filter((e) => e.row === 5).map((e) => e.message)).toEqual([
      expect.stringContaining('dosyada 2. satırda'),
      expect.stringContaining('dosyada 2. satırda')
    ])
    const ok = validator.getValidated(r.token)?.valid[0]?.parsed.input
    expect(ok).toMatchObject({
      name: 'Fare',
      purchasePrice: 125050,
      salePrice: 150050,
      vatRate: 20
    })
  })

  it('kayıtlı kod ve barkodla çakışmayı yakalar', async () => {
    new ProductService(db, session).create({
      ...EMPTY_PRODUCT_FORM,
      code: 'URN-9',
      name: 'Eski ürün',
      barcode: '9999'
    })
    const r = await open('product', [PRODUCT_HEAD, ['urn-9', 'Yeni', '9999', '', '', '', '', '']])
    const res = validator.validate({ token: r.token, mapping: r.suggestedMapping })
    expect(res.errors.map((e) => e.field)).toEqual(['Stok kodu', 'Barkod'])
    expect(res.validRows).toBe(0)
  })

  it('varsayılanlar: yalnızca ad dolu satır geçerlidir', async () => {
    const r = await open('product', [['Ürün adı'], ['Sadece ad']])
    const res = validator.validate({ token: r.token, mapping: r.suggestedMapping })
    expect(res.validRows).toBe(1)
    expect(validator.getValidated(r.token)?.valid[0]?.parsed.input).toMatchObject({
      unit: 'ADET',
      vatRate: 20,
      purchasePrice: 0
    })
  })
})

describe('cari doğrulaması', () => {
  it('tür etiketlerini çevirir, geçersiz alanları raporlar', async () => {
    new AccountPartyService(db, session).create({
      ...EMPTY_ACCOUNT_PARTY_FORM,
      code: 'CARI-7',
      name: 'Var olan',
      type: 'CUSTOMER'
    })
    const r = await open('account-party', [
      PARTY_HEAD,
      [
        '',
        'Ayşe Demir',
        'tedarikçi',
        '',
        '1234567890',
        '0532 123 45 67',
        'a@b.com',
        '',
        30,
        '5.000,00'
      ],
      ['', 'X', 'Bilinmez', '', '123', '12', 'yanlış', '', 400, ''],
      ['CARI-7', 'Çakışan', 'Müşteri', '', '', '', '', '', '', '']
    ])
    const res = validator.validate({ token: r.token, mapping: r.suggestedMapping })
    expect(res.validRows).toBe(1)
    expect(validator.getValidated(r.token)?.valid[0]?.parsed.input).toMatchObject({
      type: 'SUPPLIER',
      paymentTermDays: 30,
      creditLimit: 500000
    })
    expect(res.errors.filter((e) => e.row === 3).map((e) => e.field)).toEqual(
      expect.arrayContaining([
        'Cari adı',
        'Cari türü',
        'Vergi numarası',
        'Telefon',
        'E-posta',
        'Vade günü'
      ])
    )
    expect(res.errors.find((e) => e.row === 4)).toMatchObject({ field: 'Cari kodu' })
  })
})

describe('doğrulama kuralları', () => {
  it('zorunlu alan eşlenmemişse, eski belirteçte ve oturumsuz reddeder', async () => {
    const r = await open('product', [['Ürün adı'], ['A ürünü']])
    expect(() =>
      validator.validate({
        token: r.token,
        mapping: [null, null, null, null, null, null, null, null]
      })
    ).toThrow(/Ürün adı/)
    expect(() => validator.validate({ token: r.token, mapping: [null] })).toThrow(/geçersiz/)
    expect(() => validator.validate({ token: 'eski', mapping: r.suggestedMapping })).toThrow(
      /yeniden seçin/
    )
    session.end()
    expect(() => validator.validate({ token: r.token, mapping: r.suggestedMapping })).toThrow()
  })

  it('para ve tam sayı ayrıştırma: kayan nokta yok', () => {
    expect(parseLiraToKurus('1.250,50')).toBe(125050)
    expect(parseLiraToKurus('1250.5')).toBe(125050)
    expect(parseLiraToKurus('1.250')).toBe(125000)
    expect(parseLiraToKurus('₺ 10 TL')).toBe(1000)
    expect(parseLiraToKurus('0,29')).toBe(29)
    expect(parseLiraToKurus('1,234')).toBeNull()
    expect(parseLiraToKurus('abc')).toBeNull()
    expect(parseWhole('%20')).toBe(20)
    expect(parseWhole('20,0')).toBe(20)
    expect(parseWhole('2,5')).toBeNull()
  })
})

describe('hata raporu', () => {
  it('hatalı satırları açıklamayla .xlsx yazar; hata yoksa veya doğrulanmadan reddeder', async () => {
    const r = await open('product', [
      ['Ürün adı', 'Not'],
      ['Ab', 'x'],
      ['', 'boş adlı']
    ])
    await expect(validator.saveErrorReport({ token: r.token })).rejects.toThrow(
      /Önce dosyayı doğrulayın/
    )
    validator.validate({ token: r.token, mapping: r.suggestedMapping })
    expect(await validator.saveErrorReport({ token: r.token })).toEqual({
      status: 'saved',
      fileName: 'rapor.xlsx'
    })
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.readFile(join(dir, 'rapor.xlsx'))
    const ws = wb.getWorksheet('Hatalar')
    expect(ws?.getRow(1).values).toEqual([
      undefined,
      'Satır',
      'Alan',
      'Ne yapılmalı',
      'Ürün adı',
      'Not'
    ])
    expect(ws?.getRow(2).getCell(1).value).toBe(3)
    expect(ws?.getRow(2).getCell(2).value).toBe('Ürün adı')
    expect(ws?.getRow(2).getCell(5).value).toBe('boş adlı')
    saveTo = null
    expect(await validator.saveErrorReport({ token: r.token })).toEqual({ status: 'cancelled' })

    const ok = await open('product', [['Ürün adı'], ['Temiz']])
    validator.validate({ token: ok.token, mapping: ok.suggestedMapping })
    await expect(validator.saveErrorReport({ token: ok.token })).rejects.toThrow(/Hatalı satır yok/)
  })
})

describe('hata raporu yazılamazsa (S9-A4.3)', () => {
  it('ne yapılacağını söyler', async () => {
    const r = await open('product', [PRODUCT_HEAD, ['S1', '', '', 'adet', 20, '1', '2', 0]])
    validator.validate({ token: r.token, mapping: r.suggestedMapping })
    saveTo = join(dir, 'olmayan-klasor', 'rapor.xlsx')
    await expect(validator.saveErrorReport({ token: r.token })).rejects.toMatchObject({
      message: EXPORT_WRITE_FAILED_MESSAGE
    })
  })
})

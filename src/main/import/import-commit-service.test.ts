import Database from 'better-sqlite3'
import ExcelJS from 'exceljs'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AccountPartyService } from '../services/account-party-service'
import { ProductService } from '../services/product-service'
import { ImportCommitService } from './import-commit-service'
import { ImportReadService } from './import-read-service'
import { ImportValidateService } from './import-validate-service'

let db: Database.Database
let dir: string
let session: SessionStore
let file: string
let reader: ImportReadService
let validator: ImportValidateService
let products: ProductService
let parties: AccountPartyService
let committer: ImportCommitService

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO User (id, username, password_hash) VALUES (1, 'elif', 'x')").run()
  dir = mkdtempSync(join(tmpdir(), 'mht-commit-'))
  session = new SessionStore()
  session.start(1, 'elif')
  file = join(dir, 'dosya.xlsx')
  reader = new ImportReadService(session, { chooseFile: () => Promise.resolve(file) })
  validator = new ImportValidateService(db, session, reader, {
    chooseSavePath: () => Promise.resolve(null)
  })
  products = new ProductService(db, session)
  parties = new AccountPartyService(db, session)
  committer = new ImportCommitService(db, session, reader, validator, {
    products,
    accountParties: parties
  })
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

async function prepare(kind: 'product' | 'account-party', rows: (string | number)[][]) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Şablon')
  for (const r of rows) ws.addRow(r)
  writeFileSync(file, Buffer.from(await wb.xlsx.writeBuffer()))
  const r = await reader.read({ kind })
  if (r.status !== 'read') throw new Error('okunmalıydı')
  const v = validator.validate({ token: r.token, mapping: r.suggestedMapping })
  return { token: r.token, v }
}

const count = (table: string): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

describe('ImportCommitService', () => {
  it('geçerli ürünleri kuruş ve otomatik kodla kaydeder, hatalıyı atlar, denetim yazar', async () => {
    const { token } = await prepare('product', [
      ['Ürün adı', 'Satış fiyatı', 'Stok kodu'],
      ['Mouse pad', '120,50', ''],
      ['Kulaklık', 800, 'KLK-1'],
      ['K', 5, ''] // hatalı: ad kısa
    ])
    expect(committer.commit({ token })).toEqual({ kind: 'product', imported: 2 })
    const rows = db.prepare('SELECT name, code, sale_price AS p FROM Product ORDER BY id').all()
    expect(rows).toEqual([
      { name: 'Mouse pad', code: 'STK-0001', p: 12050 },
      { name: 'Kulaklık', code: 'KLK-1', p: 80000 }
    ])
    const audit = db
      .prepare('SELECT details FROM AuditLog WHERE action = ?')
      .get(AUDIT_ACTIONS.IMPORT_COMMIT) as { details: string }
    expect(audit.details).toContain('2')
    // Yeni stok hareketi/bakiye oluşmaz: ürünler sıfır stokla eklenir.
    expect(count('StockMovement')).toBe(0)
  })

  it('carileri ekler; aynı dosya ikinci kez kaydedilemez', async () => {
    const { token } = await prepare('account-party', [
      ['Cari adı', 'Cari türü', 'Vade günü'],
      ['Ayşe Demir', 'Müşteri', 30],
      ['Toptan Ltd.', 'Tedarikçi', '']
    ])
    expect(committer.commit({ token }).imported).toBe(2)
    expect(count('AccountParty')).toBe(2)
    expect(() => committer.commit({ token })).toThrow(/yeniden seçin/)
    expect(count('AccountParty')).toBe(2)
  })

  it('aradan kod çakışması çıkarsa tamamı geri alınır', async () => {
    const { token } = await prepare('product', [
      ['Ürün adı', 'Stok kodu'],
      ['Birinci', 'AAA'],
      ['İkinci', 'BBB']
    ])
    // Doğrulamadan sonra başka yolla aynı kod eklenir.
    products.create({
      code: 'BBB',
      name: 'Araya giren',
      barcode: '',
      unit: 'ADET',
      vatRate: 20,
      purchasePrice: 0,
      salePrice: 0,
      criticalStockLevel: 0
    })
    expect(() => committer.commit({ token })).toThrow(/stok kodu|kod/i)
    expect(count('Product')).toBe(1) // yalnızca araya giren; "Birinci" geri alındı
    expect(
      db.prepare('SELECT 1 FROM AuditLog WHERE action = ?').get(AUDIT_ACTIONS.IMPORT_COMMIT)
    ).toBeUndefined()
  })

  it('geçerli satır yoksa, doğrulanmamışsa ve oturum yoksa kaydetmez', async () => {
    const { token } = await prepare('product', [['Ürün adı'], ['K']])
    expect(() => committer.commit({ token })).toThrow(/geçerli satır yok/)
    const r = await reader.read({ kind: 'product' })
    if (r.status !== 'read') throw new Error('okunmalıydı')
    expect(() => committer.commit({ token: r.token })).toThrow(/yeniden seçin/)
    session.end()
    expect(() => committer.commit({ token })).toThrow()
    expect(count('Product')).toBe(0)
  })
})

import Database from 'better-sqlite3'
import ExcelJS from 'exceljs'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AccountPartyService } from '../services/account-party-service'
import { ProductService } from '../services/product-service'
import { ImportCommitService } from './import-commit-service'
import { ImportReadService } from './import-read-service'
import { ImportValidateService } from './import-validate-service'

/** S7-A2 kabul ölçütü: hatalı satırlı örnek cari dosyası yüklenir, hatalar açıkça gösterilir, doğru satırlar kaydedilir. */
const dir = mkdtempSync(join(tmpdir(), 'mht-accept-'))
afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('S7-A2 kabul: hatalı satırlı cari dosyası', () => {
  it('gerçekçi dosya: doğru satırlar kaydedilir, hatalar satır/alan/açıklamayla bildirilir', async () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db, loadMigrations())
    db.prepare("INSERT INTO User (id, username, password_hash) VALUES (1, 'elif', 'x')").run()
    const session = new SessionStore()
    session.start(1, 'elif')
    const file = join(dir, 'cariler.xlsx')
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('Liste1') // şablon sayfası değil, başlıklar küçük harf/boşluklu
    ws.addRow([
      'cari adı',
      'CARİ TÜRÜ',
      'Vergi No',
      'telefon',
      'E-posta',
      'Vade günü',
      'Kredi limiti'
    ])
    ws.addRow([
      'Güneş Market',
      'müşteri',
      '1234567890',
      '0532 123 45 67',
      'gunes@market.com',
      30,
      '25.000,00'
    ])
    ws.addRow(['Işık Toptan', 'TEDARİKÇİ', '', '(0212) 555 11 22', '', '', ''])
    ws.addRow(['Ç', 'müşteri', '', '', '', '', ''])
    ws.addRow(['Hatalı Vergi', 'müşteri', '12345', '', '', '', ''])
    ws.addRow(['Hatalı Tür', 'bayi', '', '', '', '', ''])
    ws.addRow(['Hatalı Mail', 'ikisi', '', '', 'mail-degil', 400, ''])
    ws.addRow([
      'Özlem Gıda',
      'Müşteri ve tedarikçi',
      '12345678901',
      '+90 532 000 00 00',
      '',
      0,
      '1.000'
    ])
    writeFileSync(file, Buffer.from(await wb.xlsx.writeBuffer()))

    const reader = new ImportReadService(session, { chooseFile: () => Promise.resolve(file) })
    const validator = new ImportValidateService(db, session, reader, {
      chooseSavePath: () => Promise.resolve(null)
    })
    const committer = new ImportCommitService(db, session, reader, validator, {
      products: new ProductService(db, session),
      accountParties: new AccountPartyService(db, session)
    })
    const r = await reader.read({ kind: 'account-party' })
    if (r.status !== 'read') throw new Error('okunmalıydı')
    const v = validator.validate({ token: r.token, mapping: r.suggestedMapping })
    expect(v).toMatchObject({ totalRows: 7, validRows: 3, invalidRows: 4 })
    expect(v.errors.map((e) => `${String(e.row)}:${e.field}`)).toEqual([
      '4:Cari adı',
      '5:Vergi numarası',
      '6:Cari türü',
      '7:E-posta',
      '7:Vade günü'
    ])
    expect(committer.commit({ token: r.token }).imported).toBe(3)
    const rows = db
      .prepare(
        'SELECT code, name, type, credit_limit AS lim, payment_term_days AS term FROM AccountParty ORDER BY id'
      )
      .all()
    expect(rows).toEqual([
      { code: 'CARI-0001', name: 'Güneş Market', type: 'CUSTOMER', lim: 2500000, term: 30 },
      { code: 'CARI-0002', name: 'Işık Toptan', type: 'SUPPLIER', lim: 0, term: 0 },
      { code: 'CARI-0003', name: 'Özlem Gıda', type: 'BOTH', lim: 100000, term: 0 }
    ])
  })
})

import Database from 'better-sqlite3'
import ExcelJS from 'exceljs'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { createIpcHandler } from '../ipc/handler'
import { AccountPartyService } from '../services/account-party-service'
import { AgingService } from '../services/aging-service'
import { AuditLogService } from '../services/audit-log-service'
import { CashflowService } from '../services/cashflow-service'
import { CashDayService } from '../services/cash-day-service'
import { ProductService } from '../services/product-service'
import { ReportService } from '../services/report-service'
import {
  type ChooseSavePath,
  defaultExportName,
  EXPORT_WRITE_FAILED_MESSAGE,
  ExportService
} from './export-service'
import { createListExporters } from './list-exporters'
import { EMPTY_ACCOUNT_PARTY_FORM } from '@shared/schemas/account-party'
import { EMPTY_PRODUCT_FORM } from '@shared/schemas/product'

let db: Database.Database
let dir: string
let session: SessionStore
let parties: AccountPartyService
let products: ProductService
let reports: ReportService
let chosen: string | null
let choose: ReturnType<typeof vi.fn<ChooseSavePath>>

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO User (id, username, password_hash) VALUES (1, 'elif', 'x')").run()
  dir = mkdtempSync(join(tmpdir(), 'mht-export-'))
  session = new SessionStore()
  session.start(1, 'elif')
  parties = new AccountPartyService(db, session)
  products = new ProductService(db, session)
  reports = new ReportService(db, session)
  chosen = join(dir, 'Cariler.xlsx')
  choose = vi.fn<ChooseSavePath>(() => Promise.resolve(chosen))
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

function service(): ExportService {
  return new ExportService(db, session, {
    exporters: createListExporters({
      accountParties: parties,
      products,
      reports,
      aging: new AgingService(db, session),
      cashflow: new CashflowService(db, session, () => new Date('2026-12-01T09:00:00Z')),
      cashDay: new CashDayService(db, session),
      auditLog: new AuditLogService(db, session)
    }),
    chooseSavePath: choose,
    now: () => new Date(2026, 10, 30, 10, 0)
  })
}

function addParty(i: number, over: { name?: string; isActive?: boolean } = {}) {
  const created = parties.create({
    ...EMPTY_ACCOUNT_PARTY_FORM,
    name: over.name ?? `Cari ${String(i).padStart(3, '0')}`,
    paymentTermDays: 30,
    creditLimit: 150050
  })
  if (over.isActive === false) parties.archive({ id: created.id })
  return created
}

async function readSheet(path: string): Promise<ExcelJS.Worksheet> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(path)
  const sheet = wb.worksheets[0]
  if (!sheet) throw new Error('sayfa yok')
  return sheet
}

const audit = () =>
  db
    .prepare('SELECT user_id, action, entity_type, details FROM AuditLog WHERE action = ?')
    .all(AUDIT_ACTIONS.LIST_EXPORT)

describe('ExportService', () => {
  it('ekrandaki süzgeçle tüm sayfaları (200’den fazla) .xlsx olarak yazar; para TL sayı', async () => {
    for (let i = 1; i <= 205; i++) addParty(i)
    addParty(999, { name: 'Pasif Cari', isActive: false })

    const result = await service().exportList({
      list: 'account-party',
      format: 'xlsx',
      filters: { isActive: true }
    })
    expect(result).toEqual({ status: 'saved', fileName: 'Cariler.xlsx', rowCount: 205 })
    expect(choose).toHaveBeenCalledWith('Cariler-2026-11-30.xlsx', 'xlsx')

    const sheet = await readSheet(join(dir, 'Cariler.xlsx'))
    expect(sheet.rowCount).toBe(206)
    const headers = (sheet.getRow(1).values as unknown[]).slice(1)
    expect(headers).toContain('Kredi limiti')
    const limitCol = headers.indexOf('Kredi limiti') + 1
    expect(sheet.getRow(2).getCell(limitCol).value).toBe(1500.5)
    const names = new Set<unknown>()
    sheet.eachRow((row, n) => {
      if (n > 1) names.add(row.getCell(headers.indexOf('Ad') + 1).value)
    })
    expect(names.size).toBe(205)
    expect(names.has('Pasif Cari')).toBe(false)
  })

  it('arama süzgeci uygulanır; ürün listesi de aynı altyapıyla CSV', async () => {
    addParty(1, { name: 'Ahmet Gıda' })
    addParty(2, { name: 'Mehmet Yapı' })
    chosen = join(dir, 'liste.csv')
    const r1 = await service().exportList({
      list: 'account-party',
      format: 'csv',
      filters: { search: 'Gıda', isActive: true }
    })
    expect(r1).toMatchObject({ status: 'saved', rowCount: 1 })
    const csv = readFileSync(join(dir, 'liste.csv')).subarray(3).toString('utf8')
    expect(csv).toContain('Ahmet Gıda')
    expect(csv).not.toContain('Mehmet')

    products.create({ ...EMPTY_PRODUCT_FORM, name: 'Kalem', purchasePrice: 1000, salePrice: 1550 })
    chosen = join(dir, 'urun.csv')
    const r2 = await service().exportList({
      list: 'product',
      format: 'csv',
      filters: { isActive: true }
    })
    expect(r2).toMatchObject({ status: 'saved', rowCount: 1 })
    const lines = readFileSync(join(dir, 'urun.csv')).subarray(3).toString('utf8').split('\r\n')
    expect(lines[0]).toContain('Satış fiyatı')
    expect(lines[1]).toContain('15,50')
  })

  it('dönem raporu: bölüm/kalem/tutar satırları; tutarlar ekrandaki raporla aynı (.xlsx ve CSV)', async () => {
    db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Ana kasa', 'CASH')").run()
    db.prepare(
      "INSERT INTO CashMovement (cash_account_id, type, amount, date, is_opening) VALUES (1, 'IN', 150000, '2026-11-02', 0)"
    ).run()
    const range = { startDate: '2026-11-01', endDate: '2026-11-30' }
    const report = reports.getPeriodReport(range)
    chosen = join(dir, 'rapor.xlsx')
    const r = await service().exportList({ list: 'period-report', format: 'xlsx', filters: range })
    expect(r).toMatchObject({ status: 'saved', fileName: 'rapor.xlsx' })
    expect(choose).toHaveBeenCalledWith('Dönem raporu-2026-11-30.xlsx', 'xlsx')
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(readFileSync(join(dir, 'rapor.xlsx')) as unknown as ArrayBuffer)
    const sheet = wb.getWorksheet('Dönem raporu')
    const values = (sheet?.getSheetValues() ?? []) as unknown[][]
    const rows = values.filter(Boolean).map((v) => [v[1], v[2], v[3], v[4]])
    expect(rows[0]).toEqual(['Bölüm', 'Kalem', 'Tutar', 'Adet'])
    expect(rows).toContainEqual(['Dönem', '01.11.2026 – 30.11.2026', undefined, undefined])
    expect(rows).toContainEqual(['Nakit (toplam)', 'Giriş', report.cash.inflow / 100, undefined])
    expect(rows).toContainEqual(['Kasa: Ana kasa', 'Dönem sonu', 1500, undefined])

    chosen = join(dir, 'rapor.csv')
    await service().exportList({ list: 'period-report', format: 'csv', filters: range })
    const csv = readFileSync(join(dir, 'rapor.csv')).subarray(3).toString('utf8')
    expect(csv).toContain('Nakit (toplam);Giriş;1500,00;')
    expect(csv).toContain('Gelir;Satış (KDV hariç);0,00;0')
  })

  it('yaşlandırma: iki taraf tek dosyada, taraf ve dilim sütunlarıyla; satırlar ekrandakiyle aynı', async () => {
    const aging = new AgingService(db, session)
    db.prepare(
      "INSERT INTO AccountParty (name, type, code) VALUES ('Yaşlı Müşteri', 'CUSTOMER', 'Y1')"
    ).run()
    const party = (
      db.prepare("SELECT id FROM AccountParty WHERE code = 'Y1'").get() as { id: number }
    ).id
    db.prepare(
      "INSERT INTO Invoice (invoice_number, type, account_party_id, issue_date, due_date, subtotal, vat_total, grand_total, status) VALUES ('Y-1', 'SALES', ?, '2026-08-01', '2026-08-15', 10000, 0, 10000, 'ISSUED')"
    ).run(party)
    db.prepare(
      "INSERT INTO AccountMovement (account_party_id, invoice_id, movement_type, debit_amount, credit_amount, date) VALUES (?, (SELECT id FROM Invoice WHERE invoice_number = 'Y-1'), 'INVOICE_SALES', 10000, 0, '2026-08-01')"
    ).run(party)
    const filters = { asOfDate: '2026-11-30' }
    const screen = aging.getAging(filters)
    chosen = join(dir, 'yas.csv')
    const r = await service().exportList({ list: 'aging', format: 'csv', filters })
    expect(r).toMatchObject({
      status: 'saved',
      rowCount: screen.receivable.rows.length + screen.payable.rows.length
    })
    expect(choose).toHaveBeenCalledWith('Yaşlandırma-2026-11-30.csv', 'csv')
    const lines = readFileSync(join(dir, 'yas.csv')).subarray(3).toString('utf8').split('\r\n')
    expect(lines[0]).toBe(
      'Taraf;Rapor tarihi;Cari kodu;Cari;Durum;Vadesi gelmemiş;1-30 gün;31-60 gün;61-90 gün;90+ gün;Avans;Toplam;Açık fatura;En eski gecikme (gün)'
    )
    // 15 Ağustos vadeli fatura 30 Kasım'da 107 gün gecikmiş: 90+ dilimi.
    expect(lines[1]).toBe(
      'Alacak;30.11.2026;Y1;Yaşlı Müşteri;Aktif;0,00;0,00;0,00;0,00;100,00;0,00;100,00;1;107'
    )
  })

  it('cari özeti: süzgeçteki dönem ve türle, ekrandaki satırlar', async () => {
    db.prepare(
      "INSERT INTO AccountParty (name, type, code) VALUES ('Özet Müşteri', 'CUSTOMER', 'O1')"
    ).run()
    const id = (db.prepare("SELECT id FROM AccountParty WHERE code = 'O1'").get() as { id: number })
      .id
    db.prepare(
      "INSERT INTO AccountMovement (account_party_id, movement_type, debit_amount, credit_amount, date) VALUES (?, 'INVOICE_SALES', 12000, 0, '2026-11-10')"
    ).run(id)
    const filters = {
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      type: 'CUSTOMER' as const,
      status: 'all' as const
    }
    const screen = reports.getPartySummary(filters)
    chosen = join(dir, 'cari.csv')
    const r = await service().exportList({ list: 'party-summary', format: 'csv', filters })
    expect(r).toMatchObject({ status: 'saved', rowCount: screen.rows.length })
    expect(choose).toHaveBeenCalledWith('Cari özeti-2026-11-30.csv', 'csv')
    const lines = readFileSync(join(dir, 'cari.csv')).subarray(3).toString('utf8').split('\r\n')
    expect(lines[0]).toBe(
      'Cari kodu;Cari;Tür;Durum;Dönem başı bakiye;Borç;Alacak;Dönem sonu bakiye;Satış faturası;Satış adedi;Alış faturası;Alış adedi;Tahsilat;Ödeme'
    )
    expect(lines).toContain(
      'O1;Özet Müşteri;Müşteri;Aktif;0,00;120,00;0,00;120,00;0,00;0;0,00;0;0,00;0,00'
    )
  })

  it('ürün özeti: dönem ve durum süzgeciyle, ekrandaki satırlar', async () => {
    db.prepare(
      "INSERT INTO Product (name, code, unit, critical_stock_level) VALUES ('Özet Kalem', 'OK1', 'ADET', 5)"
    ).run()
    const id = (db.prepare("SELECT id FROM Product WHERE code = 'OK1'").get() as { id: number }).id
    db.prepare(
      "INSERT INTO StockMovement (product_id, type, quantity, unit_price, date) VALUES (?, 'IN', 4, 100, '2026-11-10')"
    ).run(id)
    const filters = { startDate: '2026-11-01', endDate: '2026-11-30', status: 'active' as const }
    const screen = reports.getProductSummary(filters)
    chosen = join(dir, 'urun-ozet.csv')
    const r = await service().exportList({ list: 'product-summary', format: 'csv', filters })
    expect(r).toMatchObject({ status: 'saved', rowCount: screen.rows.length })
    expect(choose).toHaveBeenCalledWith('Ürün özeti-2026-11-30.csv', 'csv')
    const lines = readFileSync(join(dir, 'urun-ozet.csv'))
      .subarray(3)
      .toString('utf8')
      .split('\r\n')
    expect(lines[0]).toBe(
      'Stok kodu;Ürün;Birim;Durum;Dönem başı stok;Giriş;Çıkış;Dönem sonu stok;Kritik seviye;Stok durumu;Satış miktarı;Satış (KDV hariç);Alış miktarı;Alış (KDV hariç);Satış maliyeti;Brüt kâr;Maliyeti kayıtlı olmayan satış'
    )
    expect(lines).toContain('OK1;Özet Kalem;ADET;Aktif;0;4;0;4;5;Kritik;0;0,00;0;0,00;0,00;0,00;0,00')
  })

  it('dönem raporu ters aralıkla dışa aktarılamaz', async () => {
    const run = createIpcHandler('export:list', (r) => service().exportList(r))
    const result = await run({
      list: 'period-report',
      format: 'csv',
      filters: { startDate: '2026-11-30', endDate: '2026-11-01' }
    })
    expect(result).toMatchObject({ ok: false, code: AppErrorCode.VALIDATION_ERROR })
    expect(choose).not.toHaveBeenCalled()
  })

  it('denetim kaydı: liste, biçim, satır sayısı; dosya yolu ve veri yazılmaz', async () => {
    addParty(1, { name: 'Gizli Müşteri' })
    await service().exportList({
      list: 'account-party',
      format: 'xlsx',
      filters: { isActive: true }
    })
    const rows = audit() as { user_id: number; details: string }[]
    expect(rows).toHaveLength(1)
    expect(rows[0]?.user_id).toBe(1)
    expect(JSON.parse(rows[0]?.details ?? '{}')).toEqual({
      liste: 'Cariler',
      biçim: 'xlsx',
      satır: 1
    })
    expect(rows[0]?.details).not.toContain(dir.slice(3))
    expect(rows[0]?.details).not.toContain('Gizli')
  })

  it('kayıt penceresinden vazgeçilirse dosya yazılmaz, denetim kaydı yok', async () => {
    chosen = null
    expect(
      await service().exportList({
        list: 'account-party',
        format: 'xlsx',
        filters: { isActive: true }
      })
    ).toEqual({ status: 'cancelled' })
    expect(readdirSync(dir)).toEqual([])
    expect(audit()).toEqual([])
  })

  it('uzantı yoksa biçimin uzantısı eklenir', async () => {
    chosen = join(dir, 'raporum')
    const r = await service().exportList({
      list: 'account-party',
      format: 'csv',
      filters: { isActive: true }
    })
    expect(r).toMatchObject({ fileName: 'raporum.csv' })
    expect(existsSync(join(dir, 'raporum.csv'))).toBe(true)
  })

  it('yazılamazsa ne yapılacağını söyler, yarım dosya kalmaz', async () => {
    chosen = join(dir, 'olmayan-klasor', 'Cariler.xlsx')
    await expect(
      service().exportList({ list: 'account-party', format: 'xlsx', filters: { isActive: true } })
    ).rejects.toMatchObject({
      code: AppErrorCode.BUSINESS_RULE,
      message: EXPORT_WRITE_FAILED_MESSAGE
    })
    expect(readdirSync(dir)).toEqual([])
    expect(audit()).toEqual([])
  })

  it('oturum yoksa pencere açılmaz', async () => {
    session.end()
    await expect(
      service().exportList({ list: 'account-party', format: 'xlsx', filters: { isActive: true } })
    ).rejects.toMatchObject({ code: AppErrorCode.UNAUTHORIZED })
    expect(choose).not.toHaveBeenCalled()
  })

  it.each([
    [{ list: 'invoice', format: 'xlsx', filters: { isActive: true } }],
    [{ list: 'account-party', format: 'pdf', filters: { isActive: true } }],
    [{ list: 'account-party', format: 'xlsx', filters: { page: 2 } }],
    [{ list: 'account-party', format: 'xlsx', filters: {}, path: 'C:\\x.xlsx' }],
    [{ list: 'product', format: 'csv', filters: { type: 'CUSTOMER' } }]
  ])('Zod: geçersiz istek reddedilir %j', async (payload) => {
    const handler = createIpcHandler('export:list', (r) => service().exportList(r))
    expect(await handler(payload)).toMatchObject({ ok: false, code: AppErrorCode.VALIDATION_ERROR })
    expect(choose).not.toHaveBeenCalled()
  })

  it('nakit akışı: gün satırları, altında faturalar, en altta gecikmişler; süzgeç kabul etmez', async () => {
    db.prepare(
      "INSERT INTO AccountParty (name, type, code) VALUES ('Nakit Müşteri', 'CUSTOMER', 'N1')"
    ).run()
    const party = (
      db.prepare("SELECT id FROM AccountParty WHERE code = 'N1'").get() as { id: number }
    ).id
    db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
    db.prepare(
      "INSERT INTO CashMovement (cash_account_id, type, amount, date, is_opening) VALUES (1, 'IN', 10000, '2026-11-01', 1)"
    ).run()
    const sale = (no: string, due: string, total: number): void => {
      db.prepare(
        "INSERT INTO Invoice (invoice_number, type, account_party_id, issue_date, due_date, subtotal, vat_total, grand_total, status) VALUES (?, 'SALES', ?, '2026-11-01', ?, ?, 0, ?, 'ISSUED')"
      ).run(no, party, due, total, total)
      db.prepare(
        "INSERT INTO AccountMovement (account_party_id, invoice_id, movement_type, debit_amount, credit_amount, date) VALUES (?, (SELECT id FROM Invoice WHERE invoice_number = ?), 'INVOICE_SALES', ?, 0, '2026-11-01')"
      ).run(party, no, total)
    }
    sale('N-1', '2026-12-03', 2500)
    sale('N-2', '2026-11-20', 700) // vadesi geçmiş
    const screen = new CashflowService(
      db,
      session,
      () => new Date('2026-12-01T09:00:00Z')
    ).getProjection()
    chosen = join(dir, 'nakit.csv')
    const r = await service().exportList({ list: 'cashflow', format: 'csv', filters: {} })
    // 31 gün + 1 fatura + gecikmiş tahsilat + "gerçekleşirse"
    expect(r).toMatchObject({ status: 'saved', rowCount: screen.days.length + 3 })
    const lines = readFileSync(chosen).subarray(3).toString('utf8').split('\r\n')
    expect(lines[0]).toBe(
      'Tarih;Satır;Belge no;Cari;Gün başı;Planlı tahsilat;Planlı ödeme;Gün sonu'
    )
    expect(lines[1]).toBe('01.12.2026;Gün;;;100,00;0,00;0,00;100,00')
    expect(lines).toContain('03.12.2026;Gün;;;100,00;25,00;0,00;125,00')
    expect(lines).toContain('03.12.2026;Tahsilat;N-1;Nakit Müşteri;;25,00;;')
    expect(lines).toContain(';Vadesi geçmiş tahsilat (1 fatura);;;;7,00;;')
    expect(lines).toContain('31.12.2026;Gecikmişler gerçekleşirse;;;;;;132,00')

    const run = createIpcHandler('export:list', (request) => service().exportList(request))
    expect(
      await run({ list: 'cashflow', format: 'csv', filters: { asOfDate: '2026-12-01' } })
    ).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
  })

  it('gün sonu kasa: hesap, toplam, tür ve hareket satırları; ekrandaki rapordan', async () => {
    db.prepare(
      "INSERT INTO AccountParty (name, type, code) VALUES ('Gün Müşteri', 'CUSTOMER', 'G1')"
    ).run()
    db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
    db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Banka', 'BANK')").run()
    const move = db.prepare(
      'INSERT INTO CashMovement (cash_account_id, account_party_id, type, amount, date, transfer_ref, is_opening, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    move.run(1, null, 'IN', 10000, '2026-11-01', null, 1, null)
    move.run(1, 1, 'IN', 2500, '2026-11-20', null, 0, 'Peşin')
    move.run(1, null, 'OUT', 4000, '2026-11-20', 'v1', 0, null)
    move.run(2, null, 'IN', 4000, '2026-11-20', 'v1', 0, null)
    const filters = { date: '2026-11-20', cashAccountId: 1 }
    chosen = join(dir, 'gun.csv')
    const r = await service().exportList({ list: 'cash-day', format: 'csv', filters })
    // 1 hesap + toplam + 2 tür + 2 hareket
    expect(r).toMatchObject({ status: 'saved', rowCount: 6 })
    const lines = readFileSync(chosen).subarray(3).toString('utf8').split('\r\n')
    expect(lines[0]).toBe(
      'Bölüm;Tarih;Hesap;Tür;Cari / karşı hesap;Açıklama;Gün başı;Giriş;Çıkış;Gün sonu / bakiye'
    )
    expect(lines[1]).toBe('Hesap;20.11.2026;Kasa;;;;100,00;25,00;40,00;85,00')
    expect(lines[2]).toBe('Toplam;20.11.2026;;;;;100,00;25,00;40,00;85,00')
    expect(lines[3]).toBe('Tür;20.11.2026;;Tahsilat;;;;25,00;;')
    expect(lines[4]).toBe('Tür;20.11.2026;;Virman çıkışı;;;;;40,00;')
    expect(lines[5]).toBe('Hareket;20.11.2026;Kasa;Tahsilat;Gün Müşteri;Peşin;;25,00;;125,00')
    expect(lines[6]).toBe('Hareket;20.11.2026;Kasa;Virman çıkışı;Banka;;;;40,00;85,00')
  })

  it('denetim kaydı: süzgeçle, okunur işlem/varlık adı, Türkiye saati, ayrıntı anahtar-değer', async () => {
    db.prepare(
      "INSERT INTO AuditLog (user_id, action, entity_type, entity_id, details, created_at) VALUES (1, 'INVOICE_CANCEL', 'Invoice', '7', NULL, '2026-11-20T09:30:00.000Z')"
    ).run()
    db.prepare(
      "INSERT INTO AuditLog (user_id, action, entity_type, entity_id, details, created_at) VALUES (1, 'LIST_EXPORT', 'Export', NULL, '{\"liste\":\"Cariler\",\"satır\":4}', '2026-11-21T09:30:00.000Z')"
    ).run()
    chosen = join(dir, 'denetim.csv')
    const filters = { dateFrom: '2026-11-20', dateTo: '2026-11-20' }
    const r = await service().exportList({ list: 'audit-log', format: 'csv', filters })
    expect(r).toMatchObject({ status: 'saved', rowCount: 1 })
    const lines = readFileSync(chosen).subarray(3).toString('utf8').split('\r\n')
    expect(lines[0]).toBe('Tarih ve saat;İşlem;İşlem kodu;Varlık;Kayıt no;Kullanıcı;Ayrıntı')
    expect(lines[1]).toBe('20.11.2026 12:30;Fatura iptal edildi;INVOICE_CANCEL;Fatura;7;elif;')
    chosen = join(dir, 'denetim2.csv')
    await service().exportList({
      list: 'audit-log',
      format: 'csv',
      filters: { action: 'LIST_EXPORT' }
    })
    expect(readFileSync(chosen).subarray(3).toString('utf8')).toContain(
      ';Liste dışa aktarıldı;LIST_EXPORT;Dışa aktarma;;elif;liste: Cariler · satır: 4'
    )
  })

  it('önerilen dosya adı', () => {
    expect(defaultExportName('Ürünler', 'csv', new Date(2026, 0, 5))).toBe('Ürünler-2026-01-05.csv')
  })
})

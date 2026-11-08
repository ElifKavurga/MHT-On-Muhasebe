import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { cashAccountCreateSchema } from '@shared/schemas/cash-account'
import { categoryInputSchema, unitInputSchema, warehouseInputSchema } from '@shared/schemas/catalog'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { CashAccountService } from './cash-account-service'
import { CashMovementService } from './cash-movement-service'
import { CategoryService } from './category-service'
import { DashboardService } from './dashboard-service'
import { ReportService } from './report-service'
import { UnitService } from './unit-service'
import { WarehouseService } from './warehouse-service'

let db: Database.Database
let session: SessionStore
let warehouses: WarehouseService
let categories: CategoryService
let units: UnitService
let cashAccounts: CashAccountService

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  session = new SessionStore()
  session.start(1, 'elif')
  warehouses = new WarehouseService(db, session)
  categories = new CategoryService(db, session)
  units = new UnitService(db, session)
  cashAccounts = new CashAccountService(db, session)
})
afterEach(() => {
  db.close()
})

const thrown = (fn: () => unknown): AppError => {
  try {
    fn()
  } catch (e) {
    return e as AppError
  }
  throw new Error('hata beklendi')
}
const audit = (type: string): string[] =>
  (
    db.prepare('SELECT action FROM AuditLog WHERE entity_type = ? ORDER BY id').all(type) as {
      action: string
    }[]
  ).map((r) => r.action)

describe('migration 011', () => {
  it('tabloları ve varsayılan Ana Depo kaydını oluşturur', () => {
    const tables = (
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (?, ?, ?)")
        .all('Warehouse', 'Category', 'Unit') as { name: string }[]
    )
      .map((r) => r.name)
      .sort()
    expect(tables).toEqual(['Category', 'Unit', 'Warehouse'])
    expect(db.prepare('SELECT code, name, is_default, is_active FROM Warehouse').all()).toEqual([
      { code: 'DEP-0001', name: 'Ana Depo', is_default: 1, is_active: 1 }
    ])
  })

  it('en fazla bir varsayılan depoya izin verir', () => {
    expect(() =>
      db.prepare("INSERT INTO Warehouse (code, name, is_default) VALUES ('X', 'Yedek', 1)").run()
    ).toThrow()
  })

  it('CashMovement.is_opening sütunu varsayılan 0 gelir', () => {
    db.prepare("INSERT INTO CashAccount (name) VALUES ('K')").run()
    db.prepare(
      "INSERT INTO CashMovement (cash_account_id, type, amount, date) VALUES (1, 'IN', 5, '2026-01-01')"
    ).run()
    expect(db.prepare('SELECT is_opening AS o FROM CashMovement').get()).toEqual({ o: 0 })
  })
})

describe('depo kartı', () => {
  it('Ana Depo listede gelir; yeni depoya sıradaki kod verilir', () => {
    expect(warehouses.list({}).items.map((w) => w.name)).toEqual(['Ana Depo'])
    const created = warehouses.create(warehouseInputSchema.parse({ name: 'Şube deposu' }))
    expect(created).toMatchObject({ code: 'DEP-0002', isDefault: false, isActive: true })
    expect(audit('Warehouse')).toEqual([AUDIT_ACTIONS.WAREHOUSE_CREATE])
  })

  it('kod büyük harfe çevrilir; ad veya kod tekrarında alan hatası verilir', () => {
    warehouses.create(warehouseInputSchema.parse({ code: 'sb-1', name: 'Şube' }))
    expect(warehouses.list({}).items.find((w) => w.name === 'Şube')?.code).toBe('SB-1')
    const dupName = thrown(() => warehouses.create({ code: '', name: 'ana depo' }))
    expect(dupName.code).toBe(AppErrorCode.ALREADY_EXISTS)
    const dupCode = thrown(() => warehouses.create({ code: 'SB-1', name: 'Başka' }))
    expect(dupCode.code).toBe(AppErrorCode.ALREADY_EXISTS)
    expect(warehouses.list({ isActive: 'all' }).total).toBe(2)
  })

  it('günceller; boş kod mevcut kodu korur', () => {
    const w = warehouses.create({ code: '', name: 'Şube' })
    const updated = warehouses.update(w.id, { code: '', name: 'Şube 2' })
    expect(updated).toMatchObject({ name: 'Şube 2', code: w.code })
    expect(audit('Warehouse')).toEqual([
      AUDIT_ACTIONS.WAREHOUSE_CREATE,
      AUDIT_ACTIONS.WAREHOUSE_UPDATE
    ])
  })

  it('varsayılan depo pasife alınamaz, diğerleri alınır ve tekrar çağrı aynı sonucu verir', () => {
    expect(thrown(() => warehouses.archive(1)).code).toBe(AppErrorCode.BUSINESS_RULE)
    expect(warehouses.list({}).items.map((w) => w.name)).toEqual(['Ana Depo'])
    const w = warehouses.create({ code: '', name: 'Şube' })
    expect(warehouses.archive(w.id).isActive).toBe(false)
    expect(warehouses.archive(w.id).isActive).toBe(false)
    expect(audit('Warehouse').filter((a) => a === AUDIT_ACTIONS.WAREHOUSE_ARCHIVE)).toHaveLength(1)
    expect(warehouses.list({}).items.map((x) => x.name)).toEqual(['Ana Depo'])
    expect(warehouses.list({ isActive: false }).items.map((x) => x.name)).toEqual(['Şube'])
  })

  it('olmayan depo bulunamadı hatası verir', () => {
    expect(thrown(() => warehouses.update(99, { code: '', name: 'X1' })).code).toBe(
      AppErrorCode.NOT_FOUND
    )
    expect(thrown(() => warehouses.archive(99)).code).toBe(AppErrorCode.NOT_FOUND)
  })
})

describe('kategori kartı', () => {
  it('ekler, listeler, arar, günceller ve pasife alır', () => {
    const a = categories.create(categoryInputSchema.parse({ name: ' Elektronik ' }))
    categories.create({ name: 'Kırtasiye' })
    expect(a.name).toBe('Elektronik')
    expect(categories.list({}).items.map((c) => c.name)).toEqual(['Elektronik', 'Kırtasiye'])
    expect(categories.list({ search: 'kırt' }).items).toHaveLength(1)
    expect(categories.update(a.id, { name: 'Elektronik ürün' }).name).toBe('Elektronik ürün')
    expect(categories.archive(a.id).isActive).toBe(false)
    expect(categories.list({}).total).toBe(1)
    expect(audit('Category')).toEqual([
      AUDIT_ACTIONS.CATEGORY_CREATE,
      AUDIT_ACTIONS.CATEGORY_CREATE,
      AUDIT_ACTIONS.CATEGORY_UPDATE,
      AUDIT_ACTIONS.CATEGORY_ARCHIVE
    ])
  })

  it('aynı ad (büyük/küçük harf fark etmez) tekrar eklenemez', () => {
    categories.create({ name: 'Gıda' })
    expect(thrown(() => categories.create({ name: 'gıda' })).code).toBe(AppErrorCode.ALREADY_EXISTS)
  })

  it('kısa ad şema hatası verir', () => {
    expect(categoryInputSchema.safeParse({ name: 'A' }).success).toBe(false)
  })
})

describe('birim kartı', () => {
  it('kodu büyük harfe çevirir; ad veya kod tekrarında hata verir', () => {
    const u = units.create(unitInputSchema.parse({ name: 'Adet', code: 'ad' }))
    expect(u).toMatchObject({ name: 'Adet', code: 'AD' })
    expect(thrown(() => units.create({ name: 'Başka', code: 'AD' })).code).toBe(
      AppErrorCode.ALREADY_EXISTS
    )
    expect(thrown(() => units.create({ name: 'adet', code: 'XX' })).code).toBe(
      AppErrorCode.ALREADY_EXISTS
    )
    expect(units.list({ search: 'ad' }).items).toHaveLength(1)
  })

  it('günceller ve pasife alır; denetim kaydı yazılır', () => {
    const u = units.create({ name: 'Kilogram', code: 'KG' })
    expect(units.update(u.id, { name: 'Kilogram', code: 'KGM' }).code).toBe('KGM')
    expect(units.archive(u.id).isActive).toBe(false)
    expect(audit('Unit')).toEqual([
      AUDIT_ACTIONS.UNIT_CREATE,
      AUDIT_ACTIONS.UNIT_UPDATE,
      AUDIT_ACTIONS.UNIT_ARCHIVE
    ])
  })

  it('kod boş olamaz', () => {
    expect(unitInputSchema.safeParse({ name: 'Adet', code: '  ' }).success).toBe(false)
  })
})

describe('oturum ve kanallar', () => {
  it('oturum yoksa üç servis de reddeder', () => {
    session.end()
    expect(() => warehouses.list({})).toThrow(AppError)
    expect(() => categories.create({ name: 'Gıda' })).toThrow(AppError)
    expect(() => units.archive(1)).toThrow(AppError)
  })

  it('kanal geçersiz isteği reddeder ve geçerli isteği işler', async () => {
    const create = createIpcHandler('category:create', (r) => categories.create(r))
    expect(await create({ name: 'A' })).toMatchObject({
      ok: false,
      code: AppErrorCode.VALIDATION_ERROR
    })
    expect(await create({ name: 'Gıda', fazla: 1 })).toMatchObject({ ok: false })
    expect(await create({ name: 'Gıda' })).toMatchObject({ ok: true, data: { name: 'Gıda' } })
    const list = createIpcHandler('warehouse:list', (r) => warehouses.list(r))
    expect(await list({})).toMatchObject({ ok: true, data: { total: 1 } })
  })
})

describe('kasa/banka açılış bakiyesi', () => {
  const create = (input: Record<string, unknown>) =>
    cashAccounts.create(cashAccountCreateSchema.parse({ type: 'CASH', ...input }))
  const movements = (id: number) =>
    db
      .prepare(
        'SELECT type, amount, description, is_opening AS opening, account_party_id AS party FROM CashMovement WHERE cash_account_id = ? ORDER BY id'
      )
      .all(id)

  it('pozitif tutar IN hareketi yazar ve bakiyeyi oluşturur', () => {
    const acc = create({ name: 'Kasa', openingBalance: 150_000 })
    expect(acc.balance).toBe(150_000)
    expect(movements(acc.id)).toEqual([
      { type: 'IN', amount: 150_000, description: 'Açılış bakiyesi', opening: 1, party: null }
    ])
  })

  it('negatif tutar OUT hareketi yazar ve bakiye eksi olur', () => {
    const acc = create({ name: 'Banka', type: 'BANK', openingBalance: -40_000 })
    expect(acc.balance).toBe(-40_000)
    expect(movements(acc.id)).toEqual([
      { type: 'OUT', amount: 40_000, description: 'Açılış bakiyesi', opening: 1, party: null }
    ])
  })

  it('sıfır veya verilmeyen açılış bakiyesi hareket yazmaz', () => {
    const a = create({ name: 'A1' })
    const b = create({ name: 'B1', openingBalance: 0 })
    expect(a.balance).toBe(0)
    expect(b.balance).toBe(0)
    expect(movements(a.id)).toEqual([])
    expect(movements(b.id)).toEqual([])
  })

  it('bakiye hareket toplamına eşit kalır, sonraki tahsilatlar üstüne eklenir', () => {
    db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri', 'CUSTOMER')").run()
    const acc = create({ name: 'Kasa', openingBalance: 100_000 })
    new CashMovementService(db, session).createCollection({
      accountPartyId: 1,
      cashAccountId: acc.id,
      amount: 25_000,
      date: '2026-03-01',
      description: ''
    })
    const sum = (
      db
        .prepare(
          "SELECT SUM(CASE type WHEN 'IN' THEN amount ELSE -amount END) AS s FROM CashMovement WHERE cash_account_id = ?"
        )
        .get(acc.id) as { s: number }
    ).s
    expect(cashAccounts.getById({ id: acc.id }).balance).toBe(sum)
    expect(sum).toBe(125_000)
  })

  it('açılış hareketi rapordaki tahsilat/ödeme toplamına ve son işlemlere girmez', () => {
    create({ name: 'Kasa', openingBalance: 500_000 })
    create({ name: 'Banka', type: 'BANK', openingBalance: -200_000 })
    const report = new ReportService(db, session).getProfitLossReport({
      startDate: '2000-01-01',
      endDate: '2099-12-31'
    })
    expect(report).toMatchObject({ totalCollections: 0, totalPayments: 0, cashMovementCount: 0 })
    expect(new DashboardService(db, session).getRecentActivities()).toEqual({ items: [] })
  })

  it('hareket yazılırken hata olursa hesap da oluşmaz (tek transaction)', () => {
    db.exec(
      "CREATE TRIGGER fail_open BEFORE INSERT ON CashMovement BEGIN SELECT RAISE(ABORT, 'zorlanmış'); END"
    )
    expect(() => create({ name: 'Kasa', openingBalance: 1_000 })).toThrow()
    expect(db.prepare('SELECT COUNT(*) AS n FROM CashAccount').get()).toEqual({ n: 0 })
    expect(audit('CashAccount')).toEqual([])
  })

  it('şema geçersiz veya çok büyük tutarı reddeder', () => {
    expect(
      cashAccountCreateSchema.safeParse({ name: 'Kasa', type: 'CASH', openingBalance: 1.5 }).success
    ).toBe(false)
    expect(
      cashAccountCreateSchema.safeParse({ name: 'Kasa', type: 'CASH', openingBalance: 1e15 })
        .success
    ).toBe(false)
    expect(cashAccountCreateSchema.parse({ name: 'Kasa', type: 'CASH' }).openingBalance).toBe(0)
  })
})

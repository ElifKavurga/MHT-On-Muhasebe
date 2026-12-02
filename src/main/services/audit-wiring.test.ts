import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { EMPTY_ACCOUNT_PARTY_FORM } from '@shared/schemas/account-party'
import { EMPTY_CASH_ACCOUNT_FORM } from '@shared/schemas/cash-account'
import { EMPTY_COMPANY_INFO } from '@shared/schemas/company'
import { EMPTY_PRODUCT_FORM } from '@shared/schemas/product'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AccountPartyService } from './account-party-service'
import { CashAccountService } from './cash-account-service'
import { CompanyService } from './company-service'
import { ProductService } from './product-service'

let db: Database.Database
let session: SessionStore

interface Row {
  user_id: number | null
  action: string
  entity_type: string | null
  entity_id: string | null
  details: string | null
}
const rows = (): Row[] => db.prepare('SELECT * FROM AuditLog ORDER BY id').all() as Row[]
const actions = (): string[] => rows().map((r) => r.action)

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  session = new SessionStore()
  session.start(1, 'elif')
})
afterEach(() => {
  db.close()
})

describe('Cari', () => {
  const make = (): AccountPartyService => new AccountPartyService(db, session)
  const input = (
    patch: Record<string, unknown> = {}
  ): Parameters<AccountPartyService['create']>[0] => ({
    ...EMPTY_ACCOUNT_PARTY_FORM,
    name: 'Örnek Ticaret',
    ...patch
  })

  it('oluşturma, güncelleme ve pasife alma kayıt yazar; ayrıntıda ad ve kod vardır', () => {
    const s = make()
    const created = s.create(input())
    s.update({ ...input({ name: 'Yeni Ad' }), id: created.id })
    s.archive({ id: created.id })
    expect(actions()).toEqual([
      AUDIT_ACTIONS.ACCOUNT_PARTY_CREATE,
      AUDIT_ACTIONS.ACCOUNT_PARTY_UPDATE,
      AUDIT_ACTIONS.ACCOUNT_PARTY_ARCHIVE
    ])
    expect(rows()[0]).toMatchObject({
      user_id: 1,
      entity_type: 'AccountParty',
      entity_id: String(created.id),
      details: 'Örnek Ticaret (CARI-0001)'
    })
    expect(rows()[1]?.details).toBe('Yeni Ad (CARI-0001)')
  })

  it('zaten pasif kart tekrar pasife alınırsa ikinci kayıt yazılmaz', () => {
    const s = make()
    const created = s.create(input())
    s.archive({ id: created.id })
    s.archive({ id: created.id })
    expect(actions().filter((a) => a === AUDIT_ACTIONS.ACCOUNT_PARTY_ARCHIVE)).toHaveLength(1)
  })

  it('yeniden aktif etme tek kayıt yazar; zaten aktif kartta yazmaz', () => {
    const s = make()
    const created = s.create(input())
    s.archive({ id: created.id })
    s.activate({ id: created.id })
    s.activate({ id: created.id })
    expect(actions().filter((a) => a === AUDIT_ACTIONS.ACCOUNT_PARTY_ACTIVATE)).toHaveLength(1)
  })

  it('başarısız işlemler (çakışan kod, bulunamayan kayıt) kayıt yazmaz', () => {
    const s = make()
    s.create(input({ code: 'A1' }))
    expect(() => s.create(input({ name: 'Başka', code: 'A1' }))).toThrow()
    expect(() => s.update({ ...input(), id: 999 })).toThrow()
    expect(() => s.archive({ id: 999 })).toThrow()
    expect(actions()).toEqual([AUDIT_ACTIONS.ACCOUNT_PARTY_CREATE])
  })

  it('okuma işlemleri kayıt yazmaz; kayıt yazılamazsa kart da oluşmaz', () => {
    const s = make()
    s.create(input())
    s.list({ isActive: true, page: 1, pageSize: 10 })
    s.getById({ id: 1 })
    expect(rows()).toHaveLength(1)
    db.exec(`CREATE TRIGGER fail_audit BEFORE INSERT ON AuditLog
      BEGIN SELECT RAISE(ABORT, 'yazma hatası'); END;`)
    expect(() => s.create(input({ name: 'İkinci' }))).toThrow()
    expect(db.prepare('SELECT COUNT(*) AS n FROM AccountParty').get()).toEqual({ n: 1 })
  })
})

describe('Ürün', () => {
  const make = (): ProductService => new ProductService(db, session)
  const input = (): Parameters<ProductService['create']>[0] => ({
    ...EMPTY_PRODUCT_FORM,
    name: 'Kalem'
  })

  it('oluşturma, güncelleme ve pasife alma kayıt yazar; ayrıntıda ad ve stok kodu vardır', () => {
    const s = make()
    const created = s.create(input())
    s.update({ ...input(), name: 'Kurşun kalem', id: created.id })
    s.archive({ id: created.id })
    expect(actions()).toEqual([
      AUDIT_ACTIONS.PRODUCT_CREATE,
      AUDIT_ACTIONS.PRODUCT_UPDATE,
      AUDIT_ACTIONS.PRODUCT_ARCHIVE
    ])
    expect(rows()[0]).toMatchObject({
      entity_type: 'Product',
      entity_id: String(created.id),
      details: 'Kalem (STK-0001)'
    })
    expect(rows()[1]?.details).toBe('Kurşun kalem (STK-0001)')
  })

  it('başarısız işlem ve tekrar pasife alma kayıt yazmaz', () => {
    const s = make()
    const created = s.create(input())
    expect(() => s.archive({ id: 999 })).toThrow()
    s.archive({ id: created.id })
    s.archive({ id: created.id })
    expect(actions()).toEqual([AUDIT_ACTIONS.PRODUCT_CREATE, AUDIT_ACTIONS.PRODUCT_ARCHIVE])
  })
})

describe('Kasa/banka', () => {
  const make = (): CashAccountService => new CashAccountService(db, session)
  const input = (): Parameters<CashAccountService['create']>[0] => ({
    ...EMPTY_CASH_ACCOUNT_FORM,
    name: 'Ana kasa'
  })

  it('oluşturma, güncelleme ve pasife alma kayıt yazar; IBAN ayrıntıya girmez', () => {
    const s = make()
    const created = s.create(input())
    s.update({ ...input(), name: 'Merkez kasa', id: created.id })
    s.archive({ id: created.id })
    expect(actions()).toEqual([
      AUDIT_ACTIONS.CASH_ACCOUNT_CREATE,
      AUDIT_ACTIONS.CASH_ACCOUNT_UPDATE,
      AUDIT_ACTIONS.CASH_ACCOUNT_ARCHIVE
    ])
    expect(rows()[0]).toMatchObject({
      entity_type: 'CashAccount',
      details: 'Ana kasa (KSA-0001)'
    })
    expect(rows()[1]?.details).toBe('Merkez kasa (KSA-0001)')
  })

  it('başarısız işlem ve tekrar pasife alma kayıt yazmaz', () => {
    const s = make()
    const created = s.create(input())
    expect(() => s.update({ ...input(), id: 999 })).toThrow()
    s.archive({ id: created.id })
    s.archive({ id: created.id })
    expect(actions()).toEqual([
      AUDIT_ACTIONS.CASH_ACCOUNT_CREATE,
      AUDIT_ACTIONS.CASH_ACCOUNT_ARCHIVE
    ])
  })
})

describe('Firma bilgileri', () => {
  const info = { ...EMPTY_COMPANY_INFO, title: 'MHT Ticaret', phone: '0532 123 45 67' }

  it('güncelleme kayıt yazar; ayrıntıda yalnızca değişen alan adları vardır, değerler yoktur', () => {
    const s = new CompanyService(db, session)
    s.update(info)
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({
      user_id: 1,
      action: AUDIT_ACTIONS.COMPANY_INFO_UPDATE,
      entity_type: 'Company',
      details: 'Değişen alanlar: unvan, telefon'
    })
    expect(rows()[0]?.details).not.toContain('MHT Ticaret')
    expect(rows()[0]?.details).not.toContain('0532')
  })

  it('değişiklik yoksa bunu belirtir; logo değeri kayda girmez', () => {
    const s = new CompanyService(db, session)
    const withLogo = { ...info, logo: 'data:image/png;base64,iVBORw0KGgo=' }
    s.update(withLogo)
    s.update(withLogo)
    expect(rows()[1]?.details).toBe('Değişiklik yok')
    expect(JSON.stringify(rows())).not.toContain('iVBOR')
  })

  it('okuma kayıt yazmaz; kayıt yazılamazsa firma bilgisi de değişmez', () => {
    const s = new CompanyService(db, session)
    s.get()
    expect(rows()).toHaveLength(0)
    db.exec(`CREATE TRIGGER fail_audit BEFORE INSERT ON AuditLog
      BEGIN SELECT RAISE(ABORT, 'yazma hatası'); END;`)
    expect(() => s.update(info)).toThrow()
    expect(s.get()).toEqual(EMPTY_COMPANY_INFO)
  })
})

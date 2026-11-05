import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AccountPartyRepository, type AccountPartyWrite } from './account-party-repository'

let db: Database.Database
let repo: AccountPartyRepository

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  repo = new AccountPartyRepository(db)
})
afterEach(() => {
  db.close()
})

const make = (patch: Partial<AccountPartyWrite> = {}): AccountPartyWrite => ({
  code: 'CARI-0001',
  name: 'Örnek Ticaret',
  type: 'CUSTOMER',
  taxOffice: null,
  taxNumber: null,
  phone: null,
  email: null,
  address: null,
  paymentTermDays: 0,
  creditLimit: 0,
  ...patch
})
const all = { isActive: 'all', page: 1, pageSize: 50 } as const

describe('AccountPartyRepository', () => {
  it('oluşturur; bakiyeleri 0, kaydı aktif başlatır', () => {
    const record = repo.create(make({ phone: '05321234567', creditLimit: 500_000 }))
    expect(record).toMatchObject({
      code: 'CARI-0001',
      alacakBakiye: 0,
      borcBakiye: 0,
      isActive: true,
      phone: '05321234567',
      creditLimit: 500_000
    })
    expect(record.createdAt).toBe(record.updatedAt)
  })

  it('findById ve findByCode kaydı bulur, yoksa null döner', () => {
    const { id } = repo.create(make())
    expect(repo.findById(id)?.name).toBe('Örnek Ticaret')
    expect(repo.findByCode('CARI-0001')?.id).toBe(id)
    expect(repo.findById(999)).toBeNull()
    expect(repo.findByCode('YOK')).toBeNull()
  })

  it('günceller, bakiye sütunlarına dokunmaz', () => {
    const { id } = repo.create(make())
    db.prepare('UPDATE AccountParty SET alacak_bakiye = 700 WHERE id = ?').run(id)
    const updated = repo.update(id, make({ name: 'Yeni Ad', type: 'BOTH' }))
    expect(updated).toMatchObject({ name: 'Yeni Ad', type: 'BOTH', alacakBakiye: 700 })
    expect(repo.update(999, make())).toBeNull()
  })

  it('kod benzersizliği veritabanında da korunur', () => {
    repo.create(make())
    expect(() => repo.create(make({ name: 'Başka' }))).toThrow(/UNIQUE/)
  })

  it('maxCodeNumber yalnızca CARI-sayı kodlarına bakar', () => {
    expect(repo.maxCodeNumber()).toBe(0)
    repo.create(make({ code: 'CARI-0007' }))
    repo.create(make({ code: 'CARI-12', name: 'B' }))
    repo.create(make({ code: 'CARI-X1', name: 'C' }))
    repo.create(make({ code: 'ELLE', name: 'D' }))
    expect(repo.maxCodeNumber()).toBe(12)
  })

  it('softDelete pasife alır, kaydı silmez', () => {
    const { id } = repo.create(make())
    expect(repo.softDelete(id)).toBe(true)
    expect(repo.findById(id)?.isActive).toBe(false)
    expect(db.prepare('SELECT COUNT(*) AS n FROM AccountParty').get()).toEqual({ n: 1 })
    expect(repo.softDelete(999)).toBe(false)
  })

  describe('list', () => {
    beforeEach(() => {
      repo.create(make({ code: 'CARI-0001', name: 'Çelik Market', type: 'CUSTOMER' }))
      repo.create(
        make({ code: 'CARI-0002', name: 'Anadolu Tedarik', type: 'SUPPLIER', phone: '05551112233' })
      )
      repo.create(
        make({ code: 'CARI-0003', name: 'Beta Ltd', type: 'BOTH', taxNumber: '1234567890' })
      )
      const passive = repo.create(make({ code: 'CARI-0004', name: 'Eski Cari' }))
      repo.softDelete(passive.id)
    })

    it('ada göre sıralar; isActive true ise pasifleri gizler', () => {
      const result = repo.list({ isActive: true, page: 1, pageSize: 50 })
      expect(result.items.map((i) => i.name)).toEqual([
        'Anadolu Tedarik',
        'Beta Ltd',
        'Çelik Market'
      ])
      expect(result.total).toBe(3)
    })

    it('pasifleri yalnızca isteyince getirir', () => {
      expect(repo.list(all).total).toBe(4)
      expect(repo.list({ ...all, isActive: false }).items.map((i) => i.name)).toEqual(['Eski Cari'])
    })

    it('türe göre süzer', () => {
      expect(repo.list({ ...all, type: 'SUPPLIER' }).items.map((i) => i.code)).toEqual([
        'CARI-0002'
      ])
    })

    it('ad, kod, vergi no ve telefonda arar', () => {
      expect(repo.list({ ...all, search: 'beta' }).total).toBe(1)
      expect(repo.list({ ...all, search: 'CARI-0002' }).total).toBe(1)
      expect(repo.list({ ...all, search: '12345' }).total).toBe(1)
      expect(repo.list({ ...all, search: '0555' }).total).toBe(1)
      expect(repo.list({ ...all, search: 'yokyok' }).total).toBe(0)
    })

    it('LIKE özel karakterlerini düz metin sayar', () => {
      expect(repo.list({ ...all, search: '%' }).total).toBe(0)
      expect(repo.list({ ...all, search: '_' }).total).toBe(0)
    })

    it('sayfalar ve toplamı bütün kayıtlar üzerinden verir', () => {
      const page2 = repo.list({ isActive: 'all', page: 2, pageSize: 3 })
      expect(page2.total).toBe(4)
      expect(page2.items).toHaveLength(1)
    })
  })
})

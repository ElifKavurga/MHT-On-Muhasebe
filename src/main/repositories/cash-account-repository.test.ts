import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { CashAccountRepository, type CashAccountWrite } from './cash-account-repository'

const IBAN = 'TR330006100519786457841326'

let db: Database.Database
let repo: CashAccountRepository

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  repo = new CashAccountRepository(db)
})
afterEach(() => {
  db.close()
})

const make = (patch: Partial<CashAccountWrite> = {}): CashAccountWrite => ({
  code: 'KSA-0001',
  name: 'Ana kasa',
  type: 'CASH',
  bankName: null,
  iban: null,
  accountNumber: null,
  ...patch
})
const all = { isActive: 'all', page: 1, pageSize: 50 } as const

describe('CashAccountRepository', () => {
  it('oluşturur; bakiye 0, kayıt aktif başlar', () => {
    const record = repo.create(
      make({ type: 'BANK', bankName: 'Örnek Bankası', iban: IBAN, accountNumber: '123' })
    )
    expect(record).toMatchObject({
      code: 'KSA-0001',
      type: 'BANK',
      bankName: 'Örnek Bankası',
      iban: IBAN,
      balance: 0,
      isActive: true
    })
    expect(record.createdAt).toBe(record.updatedAt)
  })

  it('findById ve findByCode kaydı bulur, yoksa null döner', () => {
    const { id } = repo.create(make())
    expect(repo.findById(id)?.name).toBe('Ana kasa')
    expect(repo.findByCode('KSA-0001')?.id).toBe(id)
    expect(repo.findById(999)).toBeNull()
    expect(repo.findByCode('YOK')).toBeNull()
  })

  it('günceller, bakiyeye dokunmaz', () => {
    const { id } = repo.create(make())
    db.prepare('UPDATE CashAccount SET balance = 70000 WHERE id = ?').run(id)
    const updated = repo.update(id, make({ name: 'Yeni Ad', type: 'POS', bankName: 'X Bankası' }))
    expect(updated).toMatchObject({ name: 'Yeni Ad', type: 'POS', balance: 70000 })
    expect(repo.update(999, make())).toBeNull()
  })

  it('kod benzersizliği veritabanında da korunur', () => {
    repo.create(make())
    expect(() => repo.create(make({ name: 'Başka' }))).toThrow(/UNIQUE/)
  })

  it('maxCodeNumber yalnızca KSA-sayı kodlarına bakar', () => {
    expect(repo.maxCodeNumber()).toBe(0)
    repo.create(make({ code: 'KSA-0007' }))
    repo.create(make({ code: 'KSA-12', name: 'B2' }))
    repo.create(make({ code: 'KSA-X1', name: 'C2' }))
    repo.create(make({ code: 'ELLE', name: 'D2' }))
    expect(repo.maxCodeNumber()).toBe(12)
  })

  it('softDelete pasife alır, kaydı silmez', () => {
    const { id } = repo.create(make())
    expect(repo.softDelete(id)).toBe(true)
    expect(repo.findById(id)?.isActive).toBe(false)
    expect(db.prepare('SELECT COUNT(*) AS n FROM CashAccount').get()).toEqual({ n: 1 })
    expect(repo.softDelete(999)).toBe(false)
  })

  describe('list', () => {
    beforeEach(() => {
      repo.create(make({ code: 'KSA-0001', name: 'Çelik kasa' }))
      repo.create(
        make({
          code: 'KSA-0002',
          name: 'Anadolu vadesiz',
          type: 'BANK',
          bankName: 'Örnek Bankası',
          iban: IBAN
        })
      )
      repo.create(
        make({ code: 'KSA-0003', name: 'Beta POS', type: 'POS', bankName: 'Deneme Bank' })
      )
      const passive = repo.create(make({ code: 'KSA-0004', name: 'Eski hesap' }))
      repo.softDelete(passive.id)
    })

    it('ada göre sıralar; isActive true ise pasifleri gizler', () => {
      const result = repo.list({ isActive: true, page: 1, pageSize: 50 })
      expect(result.items.map((i) => i.name)).toEqual(['Anadolu vadesiz', 'Beta POS', 'Çelik kasa'])
      expect(result.total).toBe(3)
    })

    it('pasifleri yalnızca isteyince getirir', () => {
      expect(repo.list(all).total).toBe(4)
      expect(repo.list({ ...all, isActive: false }).items.map((i) => i.name)).toEqual([
        'Eski hesap'
      ])
    })

    it('türe göre süzer', () => {
      expect(repo.list({ ...all, type: 'POS' }).items.map((i) => i.code)).toEqual(['KSA-0003'])
    })

    it('ad, kod, banka adı ve IBAN da arar', () => {
      expect(repo.list({ ...all, search: 'beta' }).total).toBe(1)
      expect(repo.list({ ...all, search: 'KSA-0002' }).total).toBe(1)
      expect(repo.list({ ...all, search: 'deneme' }).total).toBe(1)
      expect(repo.list({ ...all, search: '0006100519' }).total).toBe(1)
      expect(repo.list({ ...all, search: 'yokyok' }).total).toBe(0)
    })

    it('boşluklu veya küçük harfli IBAN aramasını da bulur', () => {
      expect(repo.list({ ...all, search: 'tr33 0006 1005' }).total).toBe(1)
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

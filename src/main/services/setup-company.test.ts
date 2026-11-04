import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { COMPANY_SETTING_KEYS, type CompanyInfo } from '@shared/schemas/company'
import { loadMigrations } from '../db/migrations-loader'
import { runMigrations } from '../db/migration-runner'
import { createIpcHandler } from '../ipc/handler'
import { SettingRepository } from '../repositories/setting-repository'
import { UserRepository } from '../repositories/user-repository'
import { SetupService } from './setup-service'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
})

afterEach(() => {
  db.close()
})

const company: CompanyInfo = {
  title: 'MHT Ticaret',
  taxNo: '1234567890',
  taxOffice: 'Kadıköy',
  address: 'Moda Cad. 1, Kadıköy',
  phone: '0532 123 45 67',
  email: 'info@mht.com',
  logo: 'data:image/png;base64,iVBORw0KGgo='
}

const stored = (): Record<string, string> =>
  Object.fromEntries(
    (db.prepare('SELECT key, value FROM Setting').all() as { key: string; value: string }[]).map(
      (r) => [r.key, r.value]
    )
  )

const addUser = (): void => {
  db.prepare('INSERT INTO User (username, password_hash) VALUES (?, ?)').run('elif', 'test-hash')
}

describe('SetupService.saveCompanyInfo', () => {
  it('tüm firma alanlarını Setting tablosuna yazar', () => {
    const result = new SetupService(db).saveCompanyInfo(company)
    expect(result).toEqual(company)
    expect(stored()).toEqual({
      'company.title': 'MHT Ticaret',
      'company.tax_no': '1234567890',
      'company.tax_office': 'Kadıköy',
      'company.address': 'Moda Cad. 1, Kadıköy',
      'company.phone': '0532 123 45 67',
      'company.email': 'info@mht.com',
      'company.logo': 'data:image/png;base64,iVBORw0KGgo='
    })
  })

  it('boş isteğe bağlı alanları boş metin olarak yazar', () => {
    new SetupService(db).saveCompanyInfo({
      title: 'MHT',
      taxNo: '',
      taxOffice: '',
      address: '',
      phone: '',
      email: '',
      logo: ''
    })
    const rows = stored()
    expect(Object.keys(rows)).toHaveLength(Object.keys(COMPANY_SETTING_KEYS).length)
    expect(rows['company.title']).toBe('MHT')
    expect(rows['company.phone']).toBe('')
  })

  it('tekrar kaydedilince üzerine yazar, satır sayısı artmaz', () => {
    const service = new SetupService(db)
    service.saveCompanyInfo(company)
    service.saveCompanyInfo({ ...company, title: 'Yeni Unvan', logo: '' })
    const rows = stored()
    expect(Object.keys(rows)).toHaveLength(7)
    expect(rows['company.title']).toBe('Yeni Unvan')
    expect(rows['company.logo']).toBe('')
  })

  it('updated_at alanını UTC ISO olarak yazar', () => {
    new SetupService(db).saveCompanyInfo(company)
    const row = db.prepare("SELECT updated_at FROM Setting WHERE key = 'company.title'").get() as {
      updated_at: string
    }
    expect(row.updated_at).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/)
  })

  it('bir alan yazılamazsa hiçbirini kaydetmez (tek transaction)', () => {
    const real = new SettingRepository(db)
    let calls = 0
    const failing = {
      get: (key: string) => real.get(key),
      set: (key: string, value: string) => {
        calls += 1
        if (calls === 4) throw new Error('disk dolu')
        real.set(key, value)
      }
    } as unknown as SettingRepository
    const service = new SetupService(db, new UserRepository(db), failing)
    expect(() => service.saveCompanyInfo(company)).toThrow('disk dolu')
    expect(calls).toBe(4)
    expect(stored()).toEqual({})
  })

  it('kurulum tamamlandıktan sonra (kullanıcı varken) reddeder ve yazmaz', () => {
    addUser()
    expect(() => new SetupService(db).saveCompanyInfo(company)).toThrow(/Kurulum tamamlandı/)
    expect(stored()).toEqual({})
  })
})

describe('setup:save-company-info kanalı (IPC doğrulaması ile)', () => {
  const channel = () => {
    const service = new SetupService(db)
    return createIpcHandler('setup:save-company-info', (r) => service.saveCompanyInfo(r))
  }

  it('geçerli isteği kaydeder ve standart yanıt döner', async () => {
    expect(await channel()(company)).toEqual({ ok: true, data: company })
    expect(stored()['company.title']).toBe('MHT Ticaret')
  })

  it('değerleri kırpıp kaydeder', async () => {
    const result = await channel()({ ...company, title: '  MHT Ticaret  ' })
    expect(result).toMatchObject({ ok: true, data: { title: 'MHT Ticaret' } })
    expect(stored()['company.title']).toBe('MHT Ticaret')
  })

  it('geçersiz alanları Türkçe alan hatalarıyla reddeder, hiçbir şey yazmaz', async () => {
    const result = await channel()({
      ...company,
      title: 'A',
      taxNo: '123',
      phone: 'abc',
      email: 'bozuk'
    })
    expect(result).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    if (result.ok) throw new Error('beklenmeyen başarı')
    expect(result.fieldErrors).toEqual({
      title: ['Unvan en az 2 karakter olmalı'],
      taxNo: [expect.stringContaining('10 haneli')],
      phone: [expect.stringContaining('Telefon numarası geçerli değil')],
      email: [expect.stringContaining('E-posta adresi geçerli değil')]
    })
    expect(stored()).toEqual({})
  })

  it('eksik veya fazla alanı reddeder', async () => {
    expect(await channel()({ title: 'MHT' })).toMatchObject({ ok: false })
    expect(await channel()({ ...company, ekstra: 1 })).toMatchObject({ ok: false })
    expect(await channel()(undefined)).toMatchObject({ ok: false })
  })

  it('kurulum tamamlandıysa BUSINESS_RULE hatası döner', async () => {
    addUser()
    const result = await channel()(company)
    expect(result).toMatchObject({ ok: false, code: 'BUSINESS_RULE' })
    expect(!result.ok && result.message).toContain('Kurulum tamamlandı')
  })
})

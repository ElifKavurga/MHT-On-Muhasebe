import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EMPTY_ACCOUNT_PARTY_FORM } from '@shared/schemas/account-party'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AccountPartyService } from './account-party-service'

let db: Database.Database
let service: AccountPartyService

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  const session = new SessionStore()
  session.start(1, 'elif')
  service = new AccountPartyService(db, session)
})
afterEach(() => {
  db.close()
})

type CreateRequest = Parameters<AccountPartyService['create']>[0]
const input = (patch: Record<string, unknown>): CreateRequest => ({
  ...EMPTY_ACCOUNT_PARTY_FORM,
  ...patch
})

function seed(): void {
  service.create(input({ name: 'Müşteri Market', type: 'CUSTOMER' }))
  service.create(input({ name: 'Anadolu Tedarik', type: 'SUPPLIER', paymentTermDays: 45 }))
  service.create(input({ name: 'Beta Hem Hem', type: 'BOTH', paymentTermDays: 30 }))
}

describe('tedarikçi ve müşteri-tedarikçi carileri', () => {
  it('tür süzgeci üç türü doğru ayırır', () => {
    seed()
    const names = (type: 'CUSTOMER' | 'SUPPLIER' | 'BOTH'): string[] =>
      service.list({ type }).items.map((i) => i.name)
    expect(names('SUPPLIER')).toEqual(['Anadolu Tedarik'])
    expect(names('BOTH')).toEqual(['Beta Hem Hem'])
    expect(names('CUSTOMER')).toEqual(['Müşteri Market'])
    expect(service.list({}).total).toBe(3)
  })

  it('ödeme vadesi (paymentTermDays) kaydedilir, güncellenir ve okunur', () => {
    const supplier = service.create(
      input({ name: 'Anadolu Tedarik', type: 'SUPPLIER', paymentTermDays: 45 })
    )
    expect(service.getById({ id: supplier.id }).paymentTermDays).toBe(45)
    const updated = service.update({
      ...input({ name: 'Anadolu Tedarik', type: 'SUPPLIER', paymentTermDays: 60 }),
      id: supplier.id
    })
    expect(updated.paymentTermDays).toBe(60)
    expect(service.list({ type: 'SUPPLIER' }).items[0]?.paymentTermDays).toBe(60)
  })

  it('borç bakiyesi listede ve kayıtta görünür, alacak bakiyesinden ayrıdır', () => {
    const supplier = service.create(input({ name: 'Anadolu Tedarik', type: 'SUPPLIER' }))
    // Bakiyeler ileride hareketlerden türetilecek; burada okuma yolu doğrulanır.
    db.prepare('UPDATE AccountParty SET borc_bakiye = 1250050 WHERE id = ?').run(supplier.id)
    const row = service.list({ type: 'SUPPLIER' }).items[0]
    expect(row).toMatchObject({ borcBakiye: 1_250_050, alacakBakiye: 0 })
    expect(Number.isSafeInteger(row?.borcBakiye)).toBe(true)
  })

  it('türü müşteriden tedarikçiye değiştirmek bakiye ve vadeyi bozmaz', () => {
    const { id } = service.create(input({ name: 'Beta', type: 'CUSTOMER', paymentTermDays: 15 }))
    db.prepare('UPDATE AccountParty SET alacak_bakiye = 500, borc_bakiye = 700 WHERE id = ?').run(
      id
    )
    const updated = service.update({
      ...input({ name: 'Beta', type: 'SUPPLIER', paymentTermDays: 15 }),
      id
    })
    expect(updated).toMatchObject({
      type: 'SUPPLIER',
      paymentTermDays: 15,
      alacakBakiye: 500,
      borcBakiye: 700
    })
  })

  it('pasife alınan tedarikçi varsayılan listeden düşer, tür süzgecinde pasif seçilince görünür', () => {
    const { id } = service.create(input({ name: 'Eski Tedarik', type: 'SUPPLIER' }))
    service.archive({ id })
    expect(service.list({ type: 'SUPPLIER' }).total).toBe(0)
    expect(service.list({ type: 'SUPPLIER', isActive: false }).total).toBe(1)
  })
})

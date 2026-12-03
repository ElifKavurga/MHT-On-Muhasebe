import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ipcContract } from '@shared/ipc/contract'
import { ALLOW_NEGATIVE_STOCK_KEY } from '@shared/constants/settings'
import type { InvoiceFormInput } from '@shared/schemas/invoice'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { SettingRepository } from '../repositories/setting-repository'
import { InvoiceService } from './invoice-service'

let db: Database.Database
let session: SessionStore
let service: InvoiceService

const CUSTOMER = 1
const SUPPLIER = 2

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const party = db.prepare('INSERT INTO AccountParty (name, type) VALUES (?, ?)')
  party.run('Müşteri', 'CUSTOMER')
  party.run('Tedarikçi', 'SUPPLIER')
  const product = db.prepare('INSERT INTO Product (name, stock_quantity) VALUES (?, ?)')
  product.run('Kalem', 5)
  product.run('Defter', 50)
  session = new SessionStore()
  session.start(1, 'elif')
  service = new InvoiceService(db, session)
})
afterEach(() => {
  db.close()
})

const input = (patch: Partial<InvoiceFormInput> = {}): InvoiceFormInput => ({
  type: 'SALES',
  accountPartyId: CUSTOMER,
  issueDate: '2026-02-01',
  items: [{ productId: 1, quantity: 2, unitPrice: 10_000, vatRate: 20 }],
  ...patch
})

const count = (table: string): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

/** Stok, cari bakiye ve hareket tablolarının anlık görüntüsü. */
const snapshot = (): unknown => ({
  stock: db.prepare('SELECT id, stock_quantity FROM Product ORDER BY id').all(),
  parties: db.prepare('SELECT id, borc_bakiye, alacak_bakiye FROM AccountParty ORDER BY id').all(),
  stockMovements: count('StockMovement'),
  accountMovements: count('AccountMovement')
})

describe('createDraft', () => {
  it('DRAFT olarak yazılır; numara boş kalır, toplamlar kalemlerden hesaplanır', () => {
    const draft = service.createDraft(input())
    expect(draft).toMatchObject({
      status: 'DRAFT',
      invoiceNumber: null,
      subtotal: 20_000,
      vatTotal: 4_000,
      grandTotal: 24_000
    })
    expect(draft.items).toHaveLength(1)
  })

  it('satış taslağı stok, cari bakiye, stok hareketi ve cari hareketini hiç değiştirmez', () => {
    const before = snapshot()
    service.createDraft(input())
    expect(snapshot()).toEqual(before)
  })

  it('alış taslağı da stok ve cariyi değiştirmez', () => {
    const before = snapshot()
    service.createDraft(input({ type: 'PURCHASE', accountPartyId: SUPPLIER }))
    expect(snapshot()).toEqual(before)
  })

  it('stok yetersiz olsa da taslak kaydedilir (stok denetimi onayda)', () => {
    const draft = service.createDraft(
      input({ items: [{ productId: 1, quantity: 999, unitPrice: 100, vatRate: 20 }] })
    )
    expect(draft.status).toBe('DRAFT')
  })

  it('girilen numara saklanır ve benzersizdir; büyük harfe çevrilir', () => {
    expect(service.createDraft(input({ invoiceNumber: 'tas-1' })).invoiceNumber).toBe('TAS-1')
    expect(() => service.createDraft(input({ invoiceNumber: 'TAS-1' }))).toThrow(AppError)
  })

  it('birden çok numarasız taslak olabilir', () => {
    service.createDraft(input())
    service.createDraft(input())
    expect(count('Invoice')).toBe(2)
  })

  it('numarasız taslak, onaylı faturanın otomatik numarasını tüketmez', () => {
    service.createDraft(input())
    const issued = service.create(
      input({ items: [{ productId: 2, quantity: 1, unitPrice: 100, vatRate: 20 }] })
    )
    expect(issued.invoiceNumber).toBe('SAT-2026-0001')
  })

  it('pasif cari, uygunsuz cari türü ve pasif ürün reddedilir; hiçbir şey yazılmaz', () => {
    expect(() => service.createDraft(input({ accountPartyId: SUPPLIER }))).toThrow(/müşteri olan/)
    expect(() => service.createDraft(input({ accountPartyId: 99 }))).toThrow(/cari bulunamadı/)
    db.prepare('UPDATE Product SET is_active = 0 WHERE id = 1').run()
    expect(() => service.createDraft(input())).toThrow(/Pasif ürün/)
    expect(count('Invoice')).toBe(0)
    expect(count('InvoiceItem')).toBe(0)
  })

  it('oturum yoksa reddedilir', () => {
    session.end()
    expect(() => service.createDraft(input())).toThrow()
  })

  it('denetim kaydı tutar ve cari adı içermez', () => {
    service.createDraft(input({ invoiceNumber: 'TAS-9' }))
    const row = db
      .prepare(
        "SELECT action, entity_type, details FROM AuditLog WHERE action = 'INVOICE_DRAFT_CREATE'"
      )
      .get() as { action: string; entity_type: string; details: string }
    expect(row.entity_type).toBe('Invoice')
    expect(row.details).not.toMatch(/Müşteri|20000|24000/)
  })
})

describe('updateDraft', () => {
  it('kalemleri ve başlığı değiştirir; toplamlar yeniden hesaplanır; stok/cari sabit kalır', () => {
    const draft = service.createDraft(input())
    const before = snapshot()
    const updated = service.updateDraft({
      ...input({
        description: 'Güncel',
        items: [
          { productId: 2, quantity: 3, unitPrice: 5_000, vatRate: 10 },
          { productId: 1, quantity: 1, unitPrice: 1_000, vatRate: 0 }
        ]
      }),
      id: draft.id
    })
    expect(updated).toMatchObject({
      id: draft.id,
      status: 'DRAFT',
      description: 'Güncel',
      subtotal: 16_000,
      vatTotal: 1_500,
      grandTotal: 17_500
    })
    expect(updated.items.map((i) => i.productId)).toEqual([2, 1])
    expect(count('InvoiceItem')).toBe(2)
    expect(snapshot()).toEqual(before)
  })

  it('cari ve tür değişebilir; bakiyeler yine değişmez', () => {
    const draft = service.createDraft(input())
    const before = snapshot()
    const updated = service.updateDraft({
      ...input({ type: 'PURCHASE', accountPartyId: SUPPLIER }),
      id: draft.id
    })
    expect(updated).toMatchObject({ type: 'PURCHASE', accountPartyId: SUPPLIER })
    expect(snapshot()).toEqual(before)
  })

  it('kendi numarasıyla güncellenebilir, başkasının numarası reddedilir', () => {
    const a = service.createDraft(input({ invoiceNumber: 'TAS-1' }))
    service.createDraft(input({ invoiceNumber: 'TAS-2' }))
    expect(
      service.updateDraft({ ...input({ invoiceNumber: 'TAS-1' }), id: a.id }).invoiceNumber
    ).toBe('TAS-1')
    expect(() => service.updateDraft({ ...input({ invoiceNumber: 'TAS-2' }), id: a.id })).toThrow(
      /kullanılıyor/
    )
  })

  it('onaylı ve iptal edilmiş fatura değiştirilemez', () => {
    const issued = service.create(input())
    const before = snapshot()
    expect(() => service.updateDraft({ ...input(), id: issued.id })).toThrow(/Yalnızca taslak/)
    service.cancel({ id: issued.id })
    expect(() => service.updateDraft({ ...input(), id: issued.id })).toThrow(/Yalnızca taslak/)
    expect(snapshot()).not.toEqual(before)
  })

  it('olmayan taslak NOT_FOUND döner', () => {
    expect(() => service.updateDraft({ ...input(), id: 99 })).toThrow(/Fatura bulunamadı/)
  })

  it('doğrulama hatasında eski kalemler korunur (geri alma)', () => {
    const draft = service.createDraft(input())
    expect(() =>
      service.updateDraft({
        ...input({ items: [{ productId: 99, quantity: 1, unitPrice: 100, vatRate: 20 }] }),
        id: draft.id
      })
    ).toThrow(AppError)
    expect(service.getById({ id: draft.id }).items).toHaveLength(1)
    expect(service.getById({ id: draft.id }).items[0]?.productId).toBe(1)
  })

  it('taslak iptal edilirse stok ve cari yine değişmez', () => {
    const draft = service.createDraft(input())
    const before = snapshot()
    expect(service.cancel({ id: draft.id }).status).toBe('CANCELLED')
    expect(snapshot()).toEqual(before)
  })
})

describe('approve', () => {
  const ledger = (): unknown => ({
    ...(snapshot() as object),
    cost: db.prepare('SELECT id, average_cost FROM Product ORDER BY id').all(),
    stockRows: db
      .prepare(
        'SELECT product_id, type, quantity, unit_price, unit_cost, date, description FROM StockMovement ORDER BY id'
      )
      .all(),
    accountRows: db
      .prepare(
        'SELECT account_party_id, movement_type, debit_amount, credit_amount, date, description FROM AccountMovement ORDER BY id'
      )
      .all()
  })

  it.each([
    ['satış', input()],
    ['alış', input({ type: 'PURCHASE', accountPartyId: SUPPLIER })]
  ])('%s taslağının onayı yeni onaylı faturayla aynı etkiyi yapar', (_, request) => {
    db.prepare('UPDATE Product SET average_cost = 7000').run()
    let expected: unknown
    let direct: unknown
    // Doğrudan onayın etkisi ölçülür ve geri alınır.
    expect(() =>
      db.transaction(() => {
        direct = service.create(request)
        expected = ledger()
        throw new Error('geri al')
      })()
    ).toThrow('geri al')
    const draft = service.createDraft(request)
    const approved = service.approve({ ...request, id: draft.id })
    expect(approved).toMatchObject({
      id: draft.id,
      status: 'ISSUED',
      invoiceNumber: (direct as { invoiceNumber: string }).invoiceNumber,
      grandTotal: 24_000,
      remainingAmount: 24_000
    })
    expect(ledger()).toEqual(expected)
    expect(count('Invoice')).toBe(1)
  })

  it('formdaki son hâl onaylanır', () => {
    const draft = service.createDraft(input())
    const approved = service.approve({
      ...input({ items: [{ productId: 2, quantity: 4, unitPrice: 1_000, vatRate: 10 }] }),
      id: draft.id
    })
    expect(approved.grandTotal).toBe(4_400)
    expect(approved.items.map((i) => i.productId)).toEqual([2])
    expect(db.prepare('SELECT stock_quantity AS q FROM Product WHERE id = 2').get()).toEqual({
      q: 46
    })
  })

  it('numara sırayı sürdürür; elle girilen korunur, silinen numara boşluk bırakmaz', () => {
    service.create(input({ items: [{ productId: 2, quantity: 1, unitPrice: 100, vatRate: 20 }] }))
    const manual = service.createDraft(input({ invoiceNumber: 'tas-1' }))
    expect(service.approve({ ...input({ invoiceNumber: 'TAS-1' }), id: manual.id })).toMatchObject({
      invoiceNumber: 'TAS-1'
    })
    const cleared = service.createDraft(input({ invoiceNumber: 'SAT-2026-0009' }))
    expect(service.approve({ ...input(), id: cleared.id }).invoiceNumber).toBe('SAT-2026-0002')
  })

  it('stok yetersizse onaylanmaz; taslak ve tüm kayıtlar olduğu gibi kalır', () => {
    const draft = service.createDraft(input())
    const before = ledger()
    expect(() =>
      service.approve({
        ...input({ items: [{ productId: 1, quantity: 6, unitPrice: 100, vatRate: 20 }] }),
        id: draft.id
      })
    ).toThrow(/Stok yetersiz/)
    expect(ledger()).toEqual(before)
    expect(service.getById({ id: draft.id })).toEqual(draft)
  })

  it('negatif stoka izin verilirse onaylanır ve denetim kaydına işlenir', () => {
    new SettingRepository(db).set(ALLOW_NEGATIVE_STOCK_KEY, '1')
    const request = input({ items: [{ productId: 1, quantity: 6, unitPrice: 100, vatRate: 20 }] })
    const draft = service.createDraft(request)
    service.approve({ ...request, id: draft.id })
    expect(db.prepare('SELECT stock_quantity AS q FROM Product WHERE id = 1').get()).toEqual({
      q: -1
    })
    const row = db
      .prepare("SELECT details FROM AuditLog WHERE action = 'INVOICE_APPROVE'")
      .get() as { details: string }
    expect(row.details).toBe('SAT-2026-0001 (satış) - stok eksiye düşerek satıldı')
  })

  it('yazma ortasında hata olursa her şey geri alınır', () => {
    const draft = service.createDraft(input())
    const before = ledger()
    db.exec(
      "CREATE TRIGGER fail BEFORE INSERT ON AccountMovement BEGIN SELECT RAISE(ABORT, 'disk'); END"
    )
    expect(() => service.approve({ ...input(), id: draft.id })).toThrow('disk')
    expect(ledger()).toEqual(before)
    expect(service.getById({ id: draft.id })).toEqual(draft)
  })

  it('onaylı, iptal edilmiş ve olmayan fatura onaylanamaz; iki kez onay etkiyi ikilemez', () => {
    const draft = service.createDraft(input())
    service.approve({ ...input(), id: draft.id })
    const before = ledger()
    expect(() => service.approve({ ...input(), id: draft.id })).toThrow(/Yalnızca taslak/)
    service.cancel({ id: draft.id })
    expect(() => service.approve({ ...input(), id: draft.id })).toThrow(/Yalnızca taslak/)
    expect(() => service.approve({ ...input(), id: 999 })).toThrow(/Fatura bulunamadı/)
    expect(ledger()).not.toEqual(before)
  })

  it('oturum yoksa reddedilir', () => {
    const draft = service.createDraft(input())
    session.end()
    expect(() => service.approve({ ...input(), id: draft.id })).toThrow()
  })

  it('kanal sözleşmede tanımlıdır, doğrulanır ve yanıt verir', async () => {
    expect(ipcContract).toHaveProperty('invoice:approve')
    const approve = createIpcHandler('invoice:approve', (r) => service.approve(r))
    const draft = service.createDraft(input())
    expect((await approve(input())).ok).toBe(false)
    expect((await approve({ ...input(), id: draft.id, status: 'ISSUED' })).ok).toBe(false)
    const result = await approve({ ...input(), id: draft.id })
    expect(result.ok && result.data.status).toBe('ISSUED')
  })
})

describe('IPC kanalları', () => {
  it('sözleşmede tanımlıdır', () => {
    expect(ipcContract).toHaveProperty('invoice:create-draft')
    expect(ipcContract).toHaveProperty('invoice:update-draft')
  })

  it('create-draft ve update-draft doğrulanır ve yanıt verir', async () => {
    const create = createIpcHandler('invoice:create-draft', (r) => service.createDraft(r))
    const update = createIpcHandler('invoice:update-draft', (r) => service.updateDraft(r))
    const created = await create(input())
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const ok = await update({ ...input({ description: 'x' }), id: created.data.id })
    expect(ok.ok && ok.data.description).toBe('x')
    // id eksik, boş kalem ve fazladan alan reddedilir.
    expect((await update(input())).ok).toBe(false)
    expect((await create(input({ items: [] }))).ok).toBe(false)
    expect((await create({ ...input(), grandTotal: 1 })).ok).toBe(false)
    const missing = await update({ ...input(), id: 999 })
    expect(missing.ok).toBe(false)
  })
})

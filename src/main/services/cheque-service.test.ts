import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import type { AppError } from '../errors/app-error'
import { ChequeService } from './cheque-service'

let db: Database.Database
let session: SessionStore
let service: ChequeService

const CUSTOMER = 1
const SUPPLIER = 2

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const party = db.prepare('INSERT INTO AccountParty (name, type, is_active) VALUES (?, ?, ?)')
  party.run('Müşteri', 'CUSTOMER', 1)
  party.run('Tedarikçi', 'SUPPLIER', 1)
  party.run('Pasif', 'CUSTOMER', 0)
  session = new SessionStore()
  session.start(1, 'elif')
  service = new ChequeService(db, session)
})
afterEach(() => {
  db.close()
})

type Input = Parameters<ChequeService['create']>[0]
const cheque = (over: Partial<Input> = {}): Input => ({
  direction: 'RECEIVED',
  kind: 'CHEQUE',
  documentNumber: 'C-001',
  bankName: 'Ziraat',
  bankBranch: 'Kadıköy',
  issueDate: '2026-03-01',
  dueDate: '2026-05-01',
  amount: 25_000,
  accountPartyId: CUSTOMER,
  description: '',
  ...over
})
const thrown = (fn: () => unknown): AppError => {
  try {
    fn()
  } catch (e) {
    return e as AppError
  }
  throw new Error('hata bekleniyordu')
}
const balance = (id: number): number =>
  (
    db
      .prepare('SELECT borc_bakiye - alacak_bakiye AS v FROM AccountParty WHERE id = ?')
      .get(id) as { v: number }
  ).v
const count = (table: string): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

describe('kayıt', () => {
  it('alınan çek portföyde başlar; cariyi alacaklandırır ve cari hareketi yazar', () => {
    db.prepare('UPDATE AccountParty SET borc_bakiye = 40000 WHERE id = 1').run()
    const r = service.create(cheque())
    expect(r).toMatchObject({
      status: 'PORTFOLIO',
      direction: 'RECEIVED',
      amount: 25_000,
      partyName: 'Müşteri',
      description: null
    })
    expect(balance(CUSTOMER)).toBe(15_000)
    expect(
      db
        .prepare(
          'SELECT movement_type AS t, credit_amount AS c, debit_amount AS d, cheque_id AS id FROM AccountMovement'
        )
        .all()
    ).toEqual([{ t: 'CHEQUE_RECEIVED', c: 25_000, d: 0, id: r.id }])
    expect(count('CashMovement')).toBe(0) // para tahsilde kasaya girer
  })

  it('çek tutarı borcu aşarsa fazlası cari avansı olur', () => {
    service.create(cheque({ amount: 5_000 }))
    expect(balance(CUSTOMER)).toBe(-5_000)
  })

  it('verilen çek "verildi" başlar ve cariyi borçlandırır', () => {
    const r = service.create(
      cheque({ direction: 'ISSUED', accountPartyId: SUPPLIER, amount: 7_000 })
    )
    expect(r.status).toBe('ISSUED')
    expect(balance(SUPPLIER)).toBe(7_000)
    expect(
      db.prepare('SELECT movement_type AS t, debit_amount AS d FROM AccountMovement').get() as {
        t: string
        d: number
      }
    ).toEqual({ t: 'CHEQUE_ISSUED', d: 7_000 })
  })

  it('senet: banka bilgisi olmadan kaydedilir, bankalı senet reddedilir', () => {
    const note = service.create(cheque({ kind: 'NOTE', bankName: '', bankBranch: '' }))
    expect(note).toMatchObject({ kind: 'NOTE', bankName: null })
    expect(() => service.create(cheque({ kind: 'NOTE', documentNumber: 'S-2' }))).toThrow()
  })

  it('vade düzenlemeden önce olamaz; tutar pozitif kuruş olmalı; hiçbir şey yazılmaz', () => {
    expect(() => service.create(cheque({ dueDate: '2026-02-01' }))).toThrow()
    expect(() => service.create(cheque({ amount: 0 }))).toThrow()
    expect(() => service.create(cheque({ amount: 10.5 }))).toThrow()
    expect(count('Cheque') + count('AccountMovement')).toBe(0)
    expect(balance(CUSTOMER)).toBe(0)
  })

  it('bilinmeyen/pasif cari reddedilir; aynı numaralı kayıt tekrar girilemez', () => {
    expect(thrown(() => service.create(cheque({ accountPartyId: 99 }))).message).toMatch(
      /bulunamadı/
    )
    expect(thrown(() => service.create(cheque({ accountPartyId: 3 }))).message).toMatch(/pasif/)
    service.create(cheque())
    expect(thrown(() => service.create(cheque())).message).toMatch(/zaten kayıtlı/)
    // Başka bankanın aynı numarası ayrı çektir.
    expect(() => service.create(cheque({ bankName: 'Akbank' }))).not.toThrow()
    expect(count('Cheque')).toBe(2)
    expect(balance(CUSTOMER)).toBe(-50_000)
  })

  it('oturum yoksa reddedilir; denetim kaydı tutar ve numara içermez', () => {
    service.create(cheque())
    const a = db.prepare("SELECT details FROM AuditLog WHERE action = 'CHEQUE_CREATE'").get() as {
      details: string
    }
    expect(a.details).toBe('alınan')
    session.end()
    expect(thrown(() => service.create(cheque({ documentNumber: 'X' }))).code).toBe(
      AppErrorCode.UNAUTHORIZED
    )
    expect(thrown(() => service.list({})).code).toBe(AppErrorCode.UNAUTHORIZED)
  })
})

describe('liste ve ayrıntı', () => {
  it('vadeye göre sıralar, süzer; toplam iptal edilenleri saymaz', () => {
    const late = service.create(cheque({ documentNumber: 'A', dueDate: '2026-09-01' }))
    service.create(cheque({ documentNumber: 'B', dueDate: '2026-05-01' }))
    service.create(
      cheque({
        documentNumber: 'C',
        direction: 'ISSUED',
        accountPartyId: SUPPLIER,
        dueDate: '2026-06-01'
      })
    )
    db.prepare("UPDATE Cheque SET status = 'CANCELLED' WHERE id = ?").run(late.id)
    const all = service.list({})
    expect(all.items.map((c) => c.documentNumber)).toEqual(['B', 'C', 'A'])
    expect(all.total).toBe(50_000)
    expect(service.list({ direction: 'ISSUED' }).items.map((c) => c.documentNumber)).toEqual(['C'])
    expect(service.list({ dueFrom: '2026-05-15', dueTo: '2026-12-31' }).items).toHaveLength(2)
    expect(service.list({ status: 'CANCELLED' }).items).toHaveLength(1)
    expect(service.get({ id: late.id }).documentNumber).toBe('A')
    expect(thrown(() => service.get({ id: 99 })).message).toMatch(/bulunamadı/)
  })
})

describe('durum geçişleri (S7-A4.3)', () => {
  const CASH = 1
  const BANK = 2
  beforeEach(() => {
    const acc = db.prepare(
      'INSERT INTO CashAccount (name, type, balance, is_active) VALUES (?, ?, 0, ?)'
    )
    acc.run('Kasa', 'CASH', 1)
    acc.run('Banka', 'BANK', 1)
    acc.run('Eski', 'CASH', 0)
  })
  const cash = (id: number): number =>
    (db.prepare('SELECT balance AS v FROM CashAccount WHERE id = ?').get(id) as { v: number }).v
  const movementTypes = (): string[] =>
    (
      db.prepare('SELECT movement_type AS t FROM AccountMovement ORDER BY id').all() as {
        t: string
      }[]
    ).map((r) => r.t)

  it('tahsil: kasaya girer, cari değişmez, hareket çeke bağlanır', () => {
    const c = service.create(cheque())
    const before = balance(CUSTOMER)
    const r = service.transition({
      id: c.id,
      to: 'COLLECTED',
      cashAccountId: BANK,
      date: '2026-05-02'
    })
    expect(r).toMatchObject({ status: 'COLLECTED', cashAccountId: BANK })
    expect(cash(BANK)).toBe(25_000)
    expect(balance(CUSTOMER)).toBe(before)
    expect(
      db
        .prepare(
          'SELECT type, amount, date, cheque_id AS id, account_party_id AS p FROM CashMovement'
        )
        .all()
    ).toEqual([{ type: 'IN', amount: 25_000, date: '2026-05-02', id: c.id, p: null }])
    expect(movementTypes()).toEqual(['CHEQUE_RECEIVED'])
  })

  it('ödendi: verilen çek kasadan çıkar, cari değişmez', () => {
    const c = service.create(
      cheque({ direction: 'ISSUED', accountPartyId: SUPPLIER, amount: 4_000 })
    )
    service.transition({ id: c.id, to: 'PAID', cashAccountId: CASH })
    expect(cash(CASH)).toBe(-4_000)
    expect(balance(SUPPLIER)).toBe(4_000)
  })

  it('ciro: ciro edilen cari borçlandırılır, ilk cari değişmez; karşılıksızda ikisi de geri alınır', () => {
    db.prepare('UPDATE AccountParty SET alacak_bakiye = 30000 WHERE id = 2').run() // tedarikçiye borcumuz
    const c = service.create(cheque())
    const first = balance(CUSTOMER)
    service.transition({ id: c.id, to: 'ENDORSED', endorsedPartyId: SUPPLIER })
    expect(balance(SUPPLIER)).toBe(-5_000) // 30.000 borcumuz 25.000 azaldı
    expect(balance(CUSTOMER)).toBe(first)
    expect(service.get({ id: c.id })).toMatchObject({
      status: 'ENDORSED',
      endorsedPartyName: 'Tedarikçi'
    })

    service.transition({ id: c.id, to: 'BOUNCED' })
    expect(balance(SUPPLIER)).toBe(-30_000)
    expect(balance(CUSTOMER)).toBe(first + 25_000)
    expect(movementTypes()).toEqual([
      'CHEQUE_RECEIVED',
      'CHEQUE_ENDORSED',
      'CHEQUE_BOUNCED',
      'CHEQUE_BOUNCED'
    ])
    expect(count('CashMovement')).toBe(0)
  })

  it('portföydeki çek karşılıksız çıkınca cari borcu geri döner; verilen çekte alacak geri döner', () => {
    const r = service.create(cheque())
    service.transition({ id: r.id, to: 'BOUNCED' })
    expect(balance(CUSTOMER)).toBe(0)
    const i = service.create(
      cheque({ direction: 'ISSUED', accountPartyId: SUPPLIER, documentNumber: 'V-1' })
    )
    expect(balance(SUPPLIER)).toBe(25_000)
    service.transition({ id: i.id, to: 'BOUNCED' })
    expect(balance(SUPPLIER)).toBe(0)
  })

  it('iptal: kayıt anındaki cari etkisi ters hareketle geri alınır; kayıt silinmez', () => {
    const c = service.create(cheque())
    service.transition({ id: c.id, to: 'CANCELLED' })
    expect(balance(CUSTOMER)).toBe(0)
    expect(movementTypes()).toEqual(['CHEQUE_RECEIVED', 'CANCEL'])
    expect(service.get({ id: c.id }).status).toBe('CANCELLED')
    const i = service.create(
      cheque({ direction: 'ISSUED', accountPartyId: SUPPLIER, documentNumber: 'V-1' })
    )
    service.transition({ id: i.id, to: 'CANCELLED' })
    expect(balance(SUPPLIER)).toBe(0)
  })

  it('izinsiz geçiş, eksik/pasif hesap ve geçersiz ciro reddedilir; hiçbir şey yazılmaz', () => {
    const c = service.create(cheque())
    const movesBefore = count('AccountMovement')
    expect(
      thrown(() => service.transition({ id: c.id, to: 'PAID', cashAccountId: CASH })).message
    ).toMatch(/geçirilemez/)
    expect(() => service.transition({ id: c.id, to: 'COLLECTED' })).toThrow() // hesap şart
    expect(
      thrown(() => service.transition({ id: c.id, to: 'COLLECTED', cashAccountId: 3 })).message
    ).toMatch(/pasif/)
    expect(
      thrown(() => service.transition({ id: c.id, to: 'COLLECTED', cashAccountId: 99 })).message
    ).toMatch(/bulunamadı/)
    expect(() => service.transition({ id: c.id, to: 'ENDORSED' })).toThrow() // cari şart
    expect(
      thrown(() => service.transition({ id: c.id, to: 'ENDORSED', endorsedPartyId: CUSTOMER }))
        .message
    ).toMatch(/ciro edilemez/)
    expect(
      thrown(() => service.transition({ id: c.id, to: 'ENDORSED', endorsedPartyId: 3 })).message
    ).toMatch(/pasif/)
    expect(count('AccountMovement')).toBe(movesBefore)
    expect(count('CashMovement')).toBe(0)
    expect(service.get({ id: c.id }).status).toBe('PORTFOLIO')

    service.transition({ id: c.id, to: 'COLLECTED', cashAccountId: CASH })
    expect(thrown(() => service.transition({ id: c.id, to: 'BOUNCED' })).message).toMatch(
      /geçirilemez/
    )
    expect(thrown(() => service.transition({ id: 99, to: 'CANCELLED' })).message).toMatch(
      /bulunamadı/
    )
  })

  it('denetim kaydı yeni durumu yazar, tutarı yazmaz', () => {
    const c = service.create(cheque())
    service.transition({ id: c.id, to: 'CANCELLED' })
    const a = db
      .prepare("SELECT details FROM AuditLog WHERE action = 'CHEQUE_TRANSITION'")
      .get() as { details: string }
    expect(a.details).toBe('İptal')
  })
})

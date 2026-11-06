import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadMigrations } from './migrations-loader'
import { runMigrations } from './migration-runner'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name) VALUES ('Müşteri')").run()
})
afterEach(() => {
  db.close()
})

const insert = (fields: Record<string, unknown>): void => {
  const base = { account_party_id: 1, movement_type: 'INVOICE_SALES', date: '2026-11-06' }
  const all = { ...base, ...fields }
  const keys = Object.keys(all)
  db.prepare(
    `INSERT INTO AccountMovement (${keys.join(', ')}) VALUES (${keys.map((k) => '@' + k).join(', ')})`
  ).run(all)
}

describe('migration 007 (AccountMovement)', () => {
  it('001–007 sırayla uygulanır', () => {
    expect(
      loadMigrations()
        .map((m) => m.version)
        .slice(0, 7)
    ).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('varsayılanlar: tutarlar 0, UTC zaman damgası', () => {
    insert({})
    const row = db.prepare('SELECT * FROM AccountMovement').get() as Record<string, unknown>
    expect(row).toMatchObject({
      debit_amount: 0,
      credit_amount: 0,
      invoice_id: null,
      cash_account_id: null,
      description: null
    })
    expect(row.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/)
  })

  it('hareket türü yalnızca tanımlı değerleri kabul eder', () => {
    for (const t of ['INVOICE_SALES', 'INVOICE_PURCHASE', 'COLLECTION', 'PAYMENT', 'CANCEL']) {
      insert({ movement_type: t })
    }
    expect(() => {
      insert({ movement_type: 'REFUND' })
    }).toThrow(/CHECK/)
  })

  it('cari, tür ve tarih zorunlu; negatif tutar ve olmayan bağlantılar reddedilir', () => {
    expect(() => {
      db.prepare(
        "INSERT INTO AccountMovement (movement_type, date) VALUES ('CANCEL', '2026-01-01')"
      ).run()
    }).toThrow(/NOT NULL/)
    expect(() => {
      insert({ debit_amount: -1 })
    }).toThrow(/CHECK/)
    expect(() => {
      insert({ credit_amount: -1 })
    }).toThrow(/CHECK/)
    expect(() => {
      insert({ account_party_id: 99 })
    }).toThrow(/FOREIGN KEY/)
    expect(() => {
      insert({ invoice_id: 99 })
    }).toThrow(/FOREIGN KEY/)
    expect(() => {
      insert({ cash_account_id: 99 })
    }).toThrow(/FOREIGN KEY/)
  })

  it('indeksler tanımlıdır', () => {
    const names = (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all() as { name: string }[]
    ).map((r) => r.name)
    expect(names).toEqual(
      expect.arrayContaining([
        'idx_account_movement_party',
        'idx_account_movement_invoice',
        'idx_account_movement_date'
      ])
    )
  })

  describe('006 dan yükseltme', () => {
    const upTo6 = (): Database.Database => {
      const old = new Database(':memory:')
      old.pragma('foreign_keys = ON')
      runMigrations(
        old,
        loadMigrations().filter((m) => m.version <= 6)
      )
      old.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri', 'CUSTOMER')").run()
      old.prepare("INSERT INTO AccountParty (name, type) VALUES ('Tedarikçi', 'SUPPLIER')").run()
      const inv = old.prepare(
        `INSERT INTO Invoice (invoice_number, type, account_party_id, issue_date, grand_total, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      inv.run(
        'SAT-1',
        'SALES',
        1,
        '2026-01-10',
        12_000,
        'ISSUED',
        '2026-01-10T08:00:00.000Z',
        '2026-01-10T08:00:00.000Z'
      )
      inv.run(
        'SAT-2',
        'SALES',
        1,
        '2026-01-15',
        5_000,
        'CANCELLED',
        '2026-01-15T08:00:00.000Z',
        '2026-01-16T09:00:00.000Z'
      )
      inv.run(
        'ALS-1',
        'PURCHASE',
        2,
        '2026-02-01',
        8_000,
        'ISSUED',
        '2026-02-01T08:00:00.000Z',
        '2026-02-01T08:00:00.000Z'
      )
      inv.run(
        'ALS-2',
        'PURCHASE',
        2,
        '2026-02-05',
        1_000,
        'CANCELLED',
        '2026-02-05T08:00:00.000Z',
        '2026-02-06T09:00:00.000Z'
      )
      inv.run(
        'TASLAK',
        'SALES',
        1,
        '2026-03-01',
        999,
        'DRAFT',
        '2026-03-01T08:00:00.000Z',
        '2026-03-01T08:00:00.000Z'
      )
      // Bakiyeler mevcut sürümde faturalardan oluşmuştu.
      old.prepare('UPDATE AccountParty SET borc_bakiye = 12000 WHERE id = 1').run()
      old.prepare('UPDATE AccountParty SET alacak_bakiye = 8000 WHERE id = 2').run()
      return old
    }

    it('mevcut faturalar için hareketler geriye dönük yazılır, taslak atlanır', () => {
      const old = upTo6()
      runMigrations(old, loadMigrations())
      const rows = old
        .prepare(
          'SELECT account_party_id AS p, movement_type AS t, debit_amount AS d, credit_amount AS c, date FROM AccountMovement ORDER BY id'
        )
        .all()
      expect(rows).toEqual([
        { p: 1, t: 'INVOICE_SALES', d: 12_000, c: 0, date: '2026-01-10' },
        { p: 1, t: 'INVOICE_SALES', d: 5_000, c: 0, date: '2026-01-15' },
        { p: 2, t: 'INVOICE_PURCHASE', d: 0, c: 8_000, date: '2026-02-01' },
        { p: 2, t: 'INVOICE_PURCHASE', d: 0, c: 1_000, date: '2026-02-05' },
        { p: 1, t: 'CANCEL', d: 0, c: 5_000, date: '2026-01-16' },
        { p: 2, t: 'CANCEL', d: 1_000, c: 0, date: '2026-02-06' }
      ])
      old.close()
    })

    it('geriye dönük hareketler mevcut bakiyelerle tutarlıdır', () => {
      const old = upTo6()
      runMigrations(old, loadMigrations())
      const net = (id: number): number =>
        (
          old
            .prepare(
              'SELECT SUM(debit_amount - credit_amount) AS n FROM AccountMovement WHERE account_party_id = ?'
            )
            .get(id) as { n: number }
        ).n
      expect(net(1)).toBe(12_000)
      expect(net(2)).toBe(-8_000)
      old.close()
    })

    it('mevcut veri korunur ve yeniden çalıştırmak hareketleri çoğaltmaz', () => {
      const old = upTo6()
      runMigrations(old, loadMigrations())
      runMigrations(old, loadMigrations())
      expect(old.prepare('SELECT COUNT(*) AS n FROM Invoice').get()).toEqual({ n: 5 })
      expect(old.prepare('SELECT COUNT(*) AS n FROM AccountMovement').get()).toEqual({ n: 6 })
      old.close()
    })
  })
})

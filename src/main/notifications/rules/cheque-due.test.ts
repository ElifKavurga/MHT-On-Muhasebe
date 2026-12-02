import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { NotificationRecord } from '@shared/schemas/notification'
import { SessionStore } from '../../auth/session-store'
import { runMigrations } from '../../db/migration-runner'
import { loadMigrations } from '../../db/migrations-loader'
import { ChequeService } from '../../services/cheque-service'
import { NotificationService } from '../../services/notification-service'
import { NOTIFICATION_RULES } from '../rules'
import { type DueCheque, chequeDueFindings } from './cheque-due'

/** S7-A4.4: çek/senet vade kuralı, saf `evaluate` ve gerçek veriyle. */

const cheque = (over: Partial<DueCheque>): DueCheque => ({
  id: 7,
  kind: 'CHEQUE',
  direction: 'RECEIVED',
  documentNumber: 'C-1',
  accountPartyId: 4,
  partyName: 'Yılmaz',
  dueDate: '2026-12-10',
  amount: 250_000,
  daysLeft: 3,
  ...over
})
const run = (c: DueCheque, soonDays = 7) => chequeDueFindings({ soonDays, cheques: [c] })

describe('çek/senet vade kuralı (saf)', () => {
  it.each([
    [8, null],
    [7, 'INFO'],
    [0, 'INFO'],
    [-1, 'WARNING'],
    [-30, 'WARNING'],
    [-31, 'CRITICAL']
  ] as const)('kalan gün %i -> %s', (daysLeft, severity) => {
    expect(run(cheque({ daysLeft }))[0]?.severity ?? null).toBe(severity)
  })

  it('gerekçe ve ilgili kayıt (cari); verilen çek ödeme olarak adlandırılır', () => {
    expect(run(cheque({}))).toEqual([
      {
        severity: 'INFO',
        entityType: 'ACCOUNT_PARTY',
        entityId: 4,
        key: '7',
        title: 'Yaklaşan çek/senet tahsili: Çek C-1 · Yılmaz',
        reason:
          'Vade 10.12.2026, 3 gün kaldı (yaklaşan vade penceresi 7 gün). Tutar 2.500,00 ₺; portföyde.'
      }
    ])
    const issued = run(cheque({ direction: 'ISSUED', kind: 'NOTE', daysLeft: -40 }))[0]
    expect(issued?.title).toBe('Vadesi geçen çek/senet ödemesi: Senet C-1 · Yılmaz')
    expect(issued?.reason).toContain('40 gün gecikti')
    expect(issued?.reason).toContain('kritik sayılır')
  })
})

describe('çek/senet vade bildirimi (gerçek veri)', () => {
  let db: Database.Database
  let now: Date
  let cheques: ChequeService
  let notifications: NotificationService

  beforeEach(() => {
    db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db, loadMigrations())
    db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri', 'CUSTOMER')").run()
    db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Tedarikçi', 'SUPPLIER')").run()
    db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
    const session = new SessionStore()
    session.start(1, 'elif')
    now = new Date('2026-12-01T09:00:00Z')
    cheques = new ChequeService(db, session)
    notifications = new NotificationService(db, session, {
      rules: NOTIFICATION_RULES,
      now: () => now
    })
  })
  afterEach(() => {
    db.close()
  })

  const open = (): NotificationRecord[] =>
    notifications.list({ filter: 'open' }).items.filter((n) => n.ruleCode === 'CHEQUE_DUE')
  const add = (dueDate: string, direction: 'RECEIVED' | 'ISSUED', no: string): number =>
    cheques.create({
      direction,
      kind: 'CHEQUE',
      documentNumber: no,
      bankName: 'Ziraat',
      bankBranch: '',
      issueDate: '2026-11-01',
      dueDate,
      amount: 100_000,
      accountPartyId: direction === 'RECEIVED' ? 1 : 2,
      description: ''
    }).id

  it('yaklaşan açılır; uzak vade yok; gün ilerleyince önem artar', () => {
    const id = add('2026-12-05', 'RECEIVED', 'A1')
    add('2027-03-01', 'RECEIVED', 'A2')
    expect(open()).toHaveLength(1)
    expect(open()[0]).toMatchObject({ severity: 'INFO', entityType: 'ACCOUNT_PARTY', entityId: 1 })
    now = new Date('2026-12-10T09:00:00Z')
    expect(open()).toMatchObject([{ severity: 'WARNING' }])
    now = new Date('2027-01-15T09:00:00Z')
    expect(open().find((n) => n.title.includes('A1'))).toMatchObject({ severity: 'CRITICAL' })
    expect(id).toBeGreaterThan(0)
  })

  it('tahsil, ödeme, ciro, karşılıksız ve iptalde kapanır', () => {
    const a = add('2026-12-03', 'RECEIVED', 'T1')
    const b = add('2026-12-03', 'ISSUED', 'T2')
    const c = add('2026-12-03', 'RECEIVED', 'T3')
    const d = add('2026-12-03', 'RECEIVED', 'T4')
    const e = add('2026-12-03', 'RECEIVED', 'T5')
    expect(open()).toHaveLength(5)
    cheques.transition({ id: a, to: 'COLLECTED', cashAccountId: 1 })
    cheques.transition({ id: b, to: 'PAID', cashAccountId: 1 })
    cheques.transition({ id: c, to: 'ENDORSED', endorsedPartyId: 2 })
    cheques.transition({ id: d, to: 'BOUNCED' })
    expect(open()).toHaveLength(1)
    cheques.transition({ id: e, to: 'CANCELLED' })
    expect(open()).toEqual([])
  })
})

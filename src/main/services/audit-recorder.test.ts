import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AuditLogWriter } from '../repositories/audit-log-writer'
import {
  AuditRecorder,
  MAX_DETAILS_LENGTH,
  REDACTED,
  sanitizeDetails,
  sanitizeText
} from './audit-recorder'

let db: Database.Database
let recorder: AuditRecorder

interface Row {
  user_id: number | null
  action: string
  entity_type: string | null
  entity_id: string | null
  details: string | null
  created_at: string
}

const rows = (): Row[] => db.prepare('SELECT * FROM AuditLog ORDER BY id').all() as Row[]

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  recorder = new AuditRecorder(db)
})
afterEach(() => {
  db.close()
})

describe('recordAction', () => {
  it('kaydı tüm alanlarıyla ve UTC ISO zamanıyla yazar', () => {
    recorder.recordAction({
      userId: null,
      action: 'LOGIN',
      entityType: 'User',
      entityId: 5,
      details: 'Oturum açıldı'
    })
    const [row] = rows()
    expect(row).toMatchObject({
      user_id: null,
      action: 'LOGIN',
      entity_type: 'User',
      entity_id: '5',
      details: 'Oturum açıldı'
    })
    expect(row?.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/)
  })

  it('isteğe bağlı alanlar verilmezse null yazar', () => {
    recorder.recordAction({ action: 'LOGOUT' })
    expect(rows()[0]).toMatchObject({
      user_id: null,
      entity_type: null,
      entity_id: null,
      details: null
    })
  })

  it('ayrıntıdaki ham parola, kurtarma kodu ve hash yazılmaz', () => {
    recorder.recordAction({
      action: 'X',
      details: 'parola: gizli123 kod MHT-2345-6789-ABCD hash $2b$11$' + 'a'.repeat(53)
    })
    const details = rows()[0]?.details ?? ''
    expect(details).not.toContain('gizli123')
    expect(details).not.toContain('2345-6789')
    expect(details).not.toContain('$2b$')
    expect(details).toContain(REDACTED)
  })
})

describe('sanitizeDetails', () => {
  it('boş veya verilmemiş ayrıntı null olur', () => {
    expect(sanitizeDetails(undefined)).toBeNull()
    expect(sanitizeDetails(null)).toBeNull()
    expect(sanitizeDetails('')).toBeNull()
  })

  it('zararsız metne dokunmaz', () => {
    expect(sanitizeDetails('Yeni cari eklendi')).toBe('Yeni cari eklendi')
  })

  it('nesnede hassas anahtarların değerini gizler, diğerlerini korur', () => {
    const out = sanitizeDetails({
      username: 'elif',
      password: 'gizli123',
      newPassword: 'yeni456',
      currentPassword: 'eski',
      recoveryCode: 'MHT-2345-6789-ABCD',
      passwordHash: '$2b$x',
      adet: 3
    })
    const parsed = JSON.parse(out ?? '{}') as Record<string, unknown>
    expect(parsed).toEqual({
      username: 'elif',
      password: REDACTED,
      newPassword: REDACTED,
      currentPassword: REDACTED,
      recoveryCode: REDACTED,
      passwordHash: REDACTED,
      adet: 3
    })
  })

  it('iç içe nesneleri de temizler', () => {
    const out = sanitizeDetails({ icerik: { parola: 'x', ad: 'Ali' } })
    expect(JSON.parse(out ?? '{}')).toEqual({ icerik: { parola: REDACTED, ad: 'Ali' } })
  })

  it('metindeki anahtar=değer biçimlerini gizler', () => {
    const out = sanitizeText('password=abc123 ve Parola: "çok gizli" ve token=xyz')
    expect(out).not.toContain('abc123')
    expect(out).not.toContain('çok gizli')
    expect(out).not.toContain('xyz')
  })

  it('küçük harfli ve tiresiz kurtarma kodunu da gizler', () => {
    expect(sanitizeText('kod mht 2345 6789 abcd girildi')).not.toContain('2345')
    expect(sanitizeText('kod MHT234567 89ABCD')).toContain('MHT234567')
  })

  it('uzun ayrıntıyı sınırlar', () => {
    const out = sanitizeDetails('a'.repeat(MAX_DETAILS_LENGTH + 100)) ?? ''
    expect(out).toHaveLength(MAX_DETAILS_LENGTH)
    expect(out.endsWith('…')).toBe(true)
  })
})

describe('yalnızca ekleme', () => {
  it('yazıcı insert dışında yöntem sunmaz', () => {
    const methods = Object.getOwnPropertyNames(AuditLogWriter.prototype).filter(
      (m) => m !== 'constructor'
    )
    expect(methods).toEqual(['insert'])
  })

  it('kayıtlar eklenir, mevcut kayıtlar değişmez', () => {
    recorder.recordAction({ action: 'A', details: 'ilk' })
    recorder.recordAction({ action: 'B', details: 'ikinci' })
    expect(rows().map((r) => r.details)).toEqual(['ilk', 'ikinci'])
  })
})

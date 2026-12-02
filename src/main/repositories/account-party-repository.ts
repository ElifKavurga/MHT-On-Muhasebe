import type Database from 'better-sqlite3'
import type { AccountPartyRecord, AccountPartyType } from '@shared/types/account-party'

/** Repository'ye giren yazma verisi: boş metinler servis katmanında null'a çevrilmiş olmalıdır. */
export interface AccountPartyWrite {
  code: string
  name: string
  type: AccountPartyType
  taxOffice: string | null
  taxNumber: string | null
  phone: string | null
  email: string | null
  address: string | null
  paymentTermDays: number
  creditLimit: number
}

export interface AccountPartyListFilter {
  search?: string | undefined
  type?: AccountPartyType | undefined
  /** `'all'` pasifleri de getirir. */
  isActive: boolean | 'all'
  page: number
  pageSize: number
}

interface Row {
  id: number
  code: string | null
  name: string
  type: AccountPartyType
  tax_office: string | null
  tax_number: string | null
  phone: string | null
  email: string | null
  address: string | null
  payment_term_days: number
  credit_limit: number
  alacak_bakiye: number
  borc_bakiye: number
  is_active: number
  created_at: string
  updated_at: string
}

const COLUMNS = `id, code, name, type, tax_office, tax_number, phone, email, address,
  payment_term_days, credit_limit, alacak_bakiye, borc_bakiye, is_active, created_at, updated_at`

function toRecord(row: Row): AccountPartyRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    type: row.type,
    taxOffice: row.tax_office,
    taxNumber: row.tax_number,
    phone: row.phone,
    email: row.email,
    address: row.address,
    paymentTermDays: row.payment_term_days,
    creditLimit: row.credit_limit,
    alacakBakiye: row.alacak_bakiye,
    borcBakiye: row.borc_bakiye,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

/** LIKE özel karakterlerini kaçırır (kullanıcı % veya _ yazabilir). */
function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}

/**
 * `AccountParty` tablosuna yalnızca SQL erişimi. Bakiye sütunları burada yazılmaz;
 * bunlar yalnızca hareketlerden türetilir. Fiziksel silme yoktur.
 */
export class AccountPartyRepository {
  private readonly insertStmt: Database.Statement
  private readonly updateStmt: Database.Statement
  private readonly findByIdStmt: Database.Statement<[number], Row>
  private readonly findByCodeStmt: Database.Statement<[string], Row>
  private readonly maxCodeStmt: Database.Statement<[], { n: number | null }>
  private readonly archiveStmt: Database.Statement<[string, number]>
  private readonly activateStmt: Database.Statement<[string, number]>

  constructor(private readonly db: Database.Database) {
    this.insertStmt = db.prepare(
      `INSERT INTO AccountParty
        (code, name, type, tax_office, tax_number, phone, email, address,
         payment_term_days, credit_limit, created_at, updated_at)
       VALUES (@code, @name, @type, @taxOffice, @taxNumber, @phone, @email, @address,
         @paymentTermDays, @creditLimit, @now, @now)`
    )
    this.updateStmt = db.prepare(
      `UPDATE AccountParty SET code = @code, name = @name, type = @type,
         tax_office = @taxOffice, tax_number = @taxNumber, phone = @phone, email = @email,
         address = @address, payment_term_days = @paymentTermDays,
         credit_limit = @creditLimit, updated_at = @now
       WHERE id = @id`
    )
    this.findByIdStmt = db.prepare(`SELECT ${COLUMNS} FROM AccountParty WHERE id = ?`)
    this.findByCodeStmt = db.prepare(`SELECT ${COLUMNS} FROM AccountParty WHERE code = ?`)
    this.maxCodeStmt = db.prepare(
      `SELECT MAX(CAST(SUBSTR(code, 6) AS INTEGER)) AS n FROM AccountParty
       WHERE code GLOB 'CARI-[0-9]*' AND code NOT GLOB 'CARI-*[^0-9]*'`
    )
    this.archiveStmt = db.prepare(
      'UPDATE AccountParty SET is_active = 0, updated_at = ? WHERE id = ?'
    )
    this.activateStmt = db.prepare(
      'UPDATE AccountParty SET is_active = 1, updated_at = ? WHERE id = ?'
    )
  }

  /** Mevcut en büyük `CARI-NNNN` numarası; yoksa 0. */
  maxCodeNumber(): number {
    return this.maxCodeStmt.get()?.n ?? 0
  }

  create(data: AccountPartyWrite): AccountPartyRecord {
    const result = this.insertStmt.run({ ...data, now: new Date().toISOString() })
    return this.mustFind(Number(result.lastInsertRowid))
  }

  update(id: number, data: AccountPartyWrite): AccountPartyRecord | null {
    const result = this.updateStmt.run({ ...data, id, now: new Date().toISOString() })
    return result.changes === 0 ? null : this.mustFind(id)
  }

  findById(id: number): AccountPartyRecord | null {
    const row = this.findByIdStmt.get(id)
    return row ? toRecord(row) : null
  }

  findByCode(code: string): AccountPartyRecord | null {
    const row = this.findByCodeStmt.get(code)
    return row ? toRecord(row) : null
  }

  list(filter: AccountPartyListFilter): { items: AccountPartyRecord[]; total: number } {
    const where: string[] = []
    const params: Record<string, unknown> = {}
    if (filter.isActive !== 'all') {
      where.push('is_active = @isActive')
      params.isActive = filter.isActive ? 1 : 0
    }
    if (filter.type) {
      where.push('type = @type')
      params.type = filter.type
    }
    const search = filter.search?.trim()
    if (search) {
      where.push(
        `(name LIKE @like ESCAPE '\\' OR code LIKE @like ESCAPE '\\'
          OR tax_number LIKE @like ESCAPE '\\' OR phone LIKE @like ESCAPE '\\')`
      )
      params.like = likePattern(search)
    }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
    const total = (
      this.db.prepare(`SELECT COUNT(*) AS n FROM AccountParty ${clause}`).get(params) as {
        n: number
      }
    ).n
    const rows = this.db
      .prepare(
        `SELECT ${COLUMNS} FROM AccountParty ${clause}
         ORDER BY name COLLATE NOCASE, id LIMIT @limit OFFSET @offset`
      )
      .all({
        ...params,
        limit: filter.pageSize,
        offset: (filter.page - 1) * filter.pageSize
      }) as Row[]
    return { items: rows.map(toRecord), total }
  }

  /** Pasife alır (`is_active = 0`); kayıt silinmez. Kayıt yoksa `false`. */
  softDelete(id: number): boolean {
    return this.archiveStmt.run(new Date().toISOString(), id).changes > 0
  }

  /** Pasif kartı yeniden aktif eder (`is_active = 1`). Kayıt yoksa `false`. */
  reactivate(id: number): boolean {
    return this.activateStmt.run(new Date().toISOString(), id).changes > 0
  }

  private mustFind(id: number): AccountPartyRecord {
    const record = this.findById(id)
    if (!record) throw new Error('Cari kaydı okunamadı')
    return record
  }
}

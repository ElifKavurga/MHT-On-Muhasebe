import type Database from 'better-sqlite3'
import type { CashAccountRecord, CashAccountType } from '@shared/types/cash-account'

/** Repository'ye giren yazma verisi: boş metinler servis katmanında null'a çevrilmiş olmalıdır. */
export interface CashAccountWrite {
  code: string
  name: string
  type: CashAccountType
  bankName: string | null
  iban: string | null
  accountNumber: string | null
}

export interface CashAccountListFilter {
  search?: string | undefined
  type?: CashAccountType | undefined
  /** `'all'` pasifleri de getirir. */
  isActive: boolean | 'all'
  page: number
  pageSize: number
}

interface Row {
  id: number
  code: string | null
  name: string
  type: CashAccountType
  bank_name: string | null
  iban: string | null
  account_number: string | null
  balance: number
  is_active: number
  created_at: string
  updated_at: string
}

const COLUMNS = `id, code, name, type, bank_name, iban, account_number, balance, is_active,
  created_at, updated_at`

function toRecord(row: Row): CashAccountRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    type: row.type,
    bankName: row.bank_name,
    iban: row.iban,
    accountNumber: row.account_number,
    balance: row.balance,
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
 * `CashAccount` tablosuna yalnızca SQL erişimi. `balance` burada yazılmaz; bakiye yalnızca
 * hareketlerden türetilir. Fiziksel silme yoktur.
 */
export class CashAccountRepository {
  private readonly insertStmt: Database.Statement
  private readonly updateStmt: Database.Statement
  private readonly findByIdStmt: Database.Statement<[number], Row>
  private readonly findByCodeStmt: Database.Statement<[string], Row>
  private readonly maxCodeStmt: Database.Statement<[], { n: number | null }>
  private readonly archiveStmt: Database.Statement<[string, number]>

  constructor(private readonly db: Database.Database) {
    this.insertStmt = db.prepare(
      `INSERT INTO CashAccount
        (code, name, type, bank_name, iban, account_number, created_at, updated_at)
       VALUES (@code, @name, @type, @bankName, @iban, @accountNumber, @now, @now)`
    )
    this.updateStmt = db.prepare(
      `UPDATE CashAccount SET code = @code, name = @name, type = @type, bank_name = @bankName,
         iban = @iban, account_number = @accountNumber, updated_at = @now
       WHERE id = @id`
    )
    this.findByIdStmt = db.prepare(`SELECT ${COLUMNS} FROM CashAccount WHERE id = ?`)
    this.findByCodeStmt = db.prepare(`SELECT ${COLUMNS} FROM CashAccount WHERE code = ?`)
    this.maxCodeStmt = db.prepare(
      `SELECT MAX(CAST(SUBSTR(code, 5) AS INTEGER)) AS n FROM CashAccount
       WHERE code GLOB 'KSA-[0-9]*' AND code NOT GLOB 'KSA-*[^0-9]*'`
    )
    this.archiveStmt = db.prepare(
      'UPDATE CashAccount SET is_active = 0, updated_at = ? WHERE id = ?'
    )
  }

  /** Mevcut en büyük `KSA-NNNN` numarası; yoksa 0. */
  maxCodeNumber(): number {
    return this.maxCodeStmt.get()?.n ?? 0
  }

  create(data: CashAccountWrite): CashAccountRecord {
    const result = this.insertStmt.run({ ...data, now: new Date().toISOString() })
    return this.mustFind(Number(result.lastInsertRowid))
  }

  update(id: number, data: CashAccountWrite): CashAccountRecord | null {
    const result = this.updateStmt.run({ ...data, id, now: new Date().toISOString() })
    return result.changes === 0 ? null : this.mustFind(id)
  }

  findById(id: number): CashAccountRecord | null {
    const row = this.findByIdStmt.get(id)
    return row ? toRecord(row) : null
  }

  findByCode(code: string): CashAccountRecord | null {
    const row = this.findByCodeStmt.get(code)
    return row ? toRecord(row) : null
  }

  list(filter: CashAccountListFilter): { items: CashAccountRecord[]; total: number } {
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
      // IBAN genellikle boşluklu yazılır/yapıştırılır; arama için boşluksuz büyük harfle da denenir.
      where.push(
        `(name LIKE @like ESCAPE '\\' OR code LIKE @like ESCAPE '\\'
          OR bank_name LIKE @like ESCAPE '\\' OR iban LIKE @ibanLike ESCAPE '\\')`
      )
      params.like = likePattern(search)
      params.ibanLike = likePattern(search.replace(/\s+/g, '').toUpperCase())
    }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
    const total = (
      this.db.prepare(`SELECT COUNT(*) AS n FROM CashAccount ${clause}`).get(params) as {
        n: number
      }
    ).n
    const rows = this.db
      .prepare(
        `SELECT ${COLUMNS} FROM CashAccount ${clause}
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

  private mustFind(id: number): CashAccountRecord {
    const record = this.findById(id)
    if (!record) throw new Error('Hesap kaydı okunamadı')
    return record
  }
}

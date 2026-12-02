import type Database from 'better-sqlite3'
import type { IncomeExpenseType } from '@shared/constants/income-expense'
import type { IncomeExpenseListRequest, IncomeExpenseRecord } from '@shared/schemas/income-expense'

interface Row {
  id: number
  type: IncomeExpenseType
  category: string
  amount: number
  date: string
  cash_account_id: number
  cash_account_name: string
  document_no: string | null
  description: string | null
  status: 'ISSUED' | 'CANCELLED'
  created_at: string
}

const SELECT = `SELECT e.id, e.type, e.category, e.amount, e.date, e.cash_account_id,
    a.name AS cash_account_name, e.document_no, e.description, e.status, e.created_at
  FROM IncomeExpense e JOIN CashAccount a ON a.id = e.cash_account_id`

function toRecord(r: Row): IncomeExpenseRecord {
  return {
    id: r.id,
    type: r.type,
    category: r.category,
    amount: r.amount,
    date: r.date,
    cashAccountId: r.cash_account_id,
    cashAccountName: r.cash_account_name,
    documentNo: r.document_no,
    description: r.description,
    status: r.status,
    createdAt: r.created_at
  }
}

export interface IncomeExpenseWrite {
  type: IncomeExpenseType
  category: string
  amount: number
  date: string
  cashAccountId: number
  documentNo: string | null
  description: string | null
}

export class IncomeExpenseRepository {
  constructor(private readonly db: Database.Database) {}

  create(data: IncomeExpenseWrite): number {
    const result = this.db
      .prepare(
        `INSERT INTO IncomeExpense
          (type, category, amount, date, cash_account_id, document_no, description, created_at)
         VALUES (@type, @category, @amount, @date, @cashAccountId, @documentNo, @description, @now)`
      )
      .run({ ...data, now: new Date().toISOString() })
    return Number(result.lastInsertRowid)
  }

  findById(id: number): IncomeExpenseRecord | null {
    const row = this.db.prepare(`${SELECT} WHERE e.id = ?`).get(id) as Row | undefined
    return row ? toRecord(row) : null
  }

  markCancelled(id: number): void {
    this.db
      .prepare(`UPDATE IncomeExpense SET status = 'CANCELLED', cancelled_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), id)
  }

  /** En yeni önce; iptal edilenler de görünür (silinmez). */
  list({ startDate, endDate, type }: IncomeExpenseListRequest): IncomeExpenseRecord[] {
    const rows = this.db
      .prepare(
        `${SELECT}
          WHERE (@start IS NULL OR e.date >= @start) AND (@end IS NULL OR e.date <= @end)
            AND (@type IS NULL OR e.type = @type)
          ORDER BY e.date DESC, e.id DESC`
      )
      .all({ start: startDate ?? null, end: endDate ?? null, type: type ?? null }) as Row[]
    return rows.map(toRecord)
  }

  /** Dönemin geçerli kayıtları: tür bazında toplam ve adet (rapor ve uyarı kuralı kullanır). */
  sideTotal(
    type: IncomeExpenseType,
    startDate: string,
    endDate: string
  ): { total: number; count: number } {
    return this.db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count FROM IncomeExpense
          WHERE type = ? AND status = 'ISSUED' AND date BETWEEN ? AND ?`
      )
      .get(type, startDate, endDate) as { total: number; count: number }
  }

  findCashAccount(id: number): { name: string; isActive: boolean } | null {
    const row = this.db.prepare('SELECT name, is_active FROM CashAccount WHERE id = ?').get(id) as
      { name: string; is_active: number } | undefined
    return row ? { name: row.name, isActive: row.is_active === 1 } : null
  }
}

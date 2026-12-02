import type Database from 'better-sqlite3'
import type { AccountMovementItem } from '@shared/schemas/account-movement'
import type { AccountMovementType } from '@shared/types/account-movement'

export interface AccountMovementWrite {
  accountPartyId: number
  invoiceId: number | null
  cashAccountId?: number | null
  /** Çek/senet hareketlerinde ilgili çek. */
  chequeId?: number | null
  movementType: AccountMovementType
  debitAmount: number
  creditAmount: number
  date: string
  description: string | null
}

export interface IssuedInvoiceRow {
  id: number
  invoiceNumber: string | null
  type: 'SALES' | 'PURCHASE'
  issueDate: string
  dueDate: string | null
  grandTotal: number
}

interface Row {
  id: number
  account_party_id: number
  invoice_id: number | null
  invoice_number: string | null
  cash_account_id: number | null
  movement_type: AccountMovementType
  debit_amount: number
  credit_amount: number
  running_balance: number
  date: string
  description: string | null
  created_at: string
}

function toItem(row: Row): AccountMovementItem {
  return {
    id: row.id,
    accountPartyId: row.account_party_id,
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice_number,
    cashAccountId: row.cash_account_id,
    movementType: row.movement_type,
    debitAmount: row.debit_amount,
    creditAmount: row.credit_amount,
    runningBalance: row.running_balance,
    date: row.date,
    description: row.description,
    createdAt: row.created_at
  }
}

/**
 * `AccountMovement` tablosuna SQL erişimi. Yazma, çağıran servisin açtığı transaction içinde
 * yapılır. Hareket silinmez ve güncellenmez; düzeltme ters hareketle yapılır.
 */
export class AccountMovementRepository {
  constructor(private readonly db: Database.Database) {}

  create(data: AccountMovementWrite): number {
    const result = this.db
      .prepare(
        `INSERT INTO AccountMovement
          (account_party_id, invoice_id, cash_account_id, cheque_id, movement_type, debit_amount,
           credit_amount, date, description, created_at)
         VALUES (@accountPartyId, @invoiceId, @cashAccountId, @chequeId, @movementType, @debitAmount,
           @creditAmount, @date, @description, @now)`
      )
      .run({
        ...data,
        cashAccountId: data.cashAccountId ?? null,
        chequeId: data.chequeId ?? null,
        now: new Date().toISOString()
      })
    return Number(result.lastInsertRowid)
  }

  partyExists(accountPartyId: number): boolean {
    return (
      this.db.prepare('SELECT 1 AS n FROM AccountParty WHERE id = ?').get(accountPartyId) !==
      undefined
    )
  }

  /** Carinin hareketlerindeki borç - alacak toplamı (yürüyen bakiyenin son değeri). */
  netBalance(accountPartyId: number): number {
    const row = this.db
      .prepare(
        'SELECT COALESCE(SUM(debit_amount - credit_amount), 0) AS n FROM AccountMovement WHERE account_party_id = ?'
      )
      .get(accountPartyId) as { n: number }
    return row.n
  }

  /** Carinin hareketlerindeki toplam borç ve toplam alacak. */
  totals(accountPartyId: number): { totalDebit: number; totalCredit: number } {
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(debit_amount), 0) AS d, COALESCE(SUM(credit_amount), 0) AS c
         FROM AccountMovement WHERE account_party_id = ?`
      )
      .get(accountPartyId) as { d: number; c: number }
    return { totalDebit: row.d, totalCredit: row.c }
  }

  /** Carinin onaylı faturaları, en eski önce. */
  issuedInvoices(accountPartyId: number): IssuedInvoiceRow[] {
    return this.db
      .prepare(
        `SELECT id, invoice_number AS invoiceNumber, type, issue_date AS issueDate,
           due_date AS dueDate, grand_total AS grandTotal
         FROM Invoice WHERE status = 'ISSUED' AND account_party_id = ?
         ORDER BY issue_date, id`
      )
      .all(accountPartyId) as IssuedInvoiceRow[]
  }

  /**
   * Carinin ekstresi: en yeni hareket önce. Yürüyen bakiye tüm geçmiş üzerinden (tarih, kimlik
   * sırasıyla) hesaplanır, sayfalama bakiyeyi etkilemez.
   */
  listByAccountParty(
    accountPartyId: number,
    page: number,
    pageSize: number
  ): { items: AccountMovementItem[]; total: number } {
    const total = (
      this.db
        .prepare('SELECT COUNT(*) AS n FROM AccountMovement WHERE account_party_id = ?')
        .get(accountPartyId) as { n: number }
    ).n
    const rows = this.db
      .prepare(
        `SELECT * FROM (
           SELECT m.id, m.account_party_id, m.invoice_id, i.invoice_number AS invoice_number,
             m.cash_account_id, m.movement_type, m.debit_amount, m.credit_amount, m.date,
             m.description, m.created_at,
             SUM(m.debit_amount - m.credit_amount)
               OVER (ORDER BY m.date, m.id ROWS UNBOUNDED PRECEDING) AS running_balance
           FROM AccountMovement m
           LEFT JOIN Invoice i ON i.id = m.invoice_id
           WHERE m.account_party_id = @partyId
         ) ORDER BY date DESC, id DESC LIMIT @limit OFFSET @offset`
      )
      .all({
        partyId: accountPartyId,
        limit: pageSize,
        offset: (page - 1) * pageSize
      }) as Row[]
    return { items: rows.map(toItem), total }
  }
}

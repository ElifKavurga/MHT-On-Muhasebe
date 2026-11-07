import type Database from 'better-sqlite3'
import type { InvoicePaymentRecord } from '@shared/schemas/invoice-payment'

export interface PaymentWrite {
  invoiceId: number
  cashAccountId: number
  amount: number
  type: 'COLLECTION' | 'PAYMENT'
  date: string
  description: string | null
}

export interface PayableInvoice {
  id: number
  type: 'SALES' | 'PURCHASE'
  status: 'DRAFT' | 'ISSUED' | 'CANCELLED'
  accountPartyId: number
  invoiceNumber: string | null
}

interface Row {
  id: number
  invoice_id: number
  cash_account_id: number
  cash_account_name: string
  type: 'COLLECTION' | 'PAYMENT'
  amount: number
  date: string
  description: string | null
  created_at: string
}

function toRecord(row: Row): InvoicePaymentRecord {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    cashAccountId: row.cash_account_id,
    cashAccountName: row.cash_account_name,
    type: row.type,
    amount: row.amount,
    date: row.date,
    description: row.description,
    createdAt: row.created_at
  }
}

const SELECT = `SELECT p.id, p.invoice_id, p.cash_account_id, a.name AS cash_account_name, p.type,
    p.amount, p.date, p.description, p.created_at
  FROM Payment p JOIN CashAccount a ON a.id = p.cash_account_id`

/** `Payment` tablosuna SQL erişimi. Çok tablolu yazmada transaction'ı çağıran servis açar. */
export class PaymentRepository {
  constructor(private readonly db: Database.Database) {}

  create(data: PaymentWrite): number {
    const result = this.db
      .prepare(
        `INSERT INTO Payment (invoice_id, cash_account_id, amount, type, date, description, created_at)
         VALUES (@invoiceId, @cashAccountId, @amount, @type, @date, @description, @now)`
      )
      .run({ ...data, now: new Date().toISOString() })
    return Number(result.lastInsertRowid)
  }

  findById(id: number): InvoicePaymentRecord | null {
    const row = this.db.prepare(`${SELECT} WHERE p.id = ?`).get(id) as Row | undefined
    return row ? toRecord(row) : null
  }

  /** Faturanın ödemeleri, en yeni önce. */
  listByInvoice(invoiceId: number): InvoicePaymentRecord[] {
    const rows = this.db
      .prepare(`${SELECT} WHERE p.invoice_id = ? ORDER BY p.date DESC, p.id DESC`)
      .all(invoiceId) as Row[]
    return rows.map(toRecord)
  }

  findInvoice(id: number): PayableInvoice | null {
    const row = this.db
      .prepare(
        'SELECT id, type, status, account_party_id, invoice_number FROM Invoice WHERE id = ?'
      )
      .get(id) as
      | {
          id: number
          type: PayableInvoice['type']
          status: PayableInvoice['status']
          account_party_id: number
          invoice_number: string | null
        }
      | undefined
    return row
      ? {
          id: row.id,
          type: row.type,
          status: row.status,
          accountPartyId: row.account_party_id,
          invoiceNumber: row.invoice_number
        }
      : null
  }
}

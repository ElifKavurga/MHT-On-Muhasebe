import type Database from 'better-sqlite3'
import type { ChequeDirection, ChequeKind, ChequeStatus } from '@shared/constants/cheque'
import type { ChequeListRequest, ChequeRecord } from '@shared/schemas/cheque'

interface Row {
  id: number
  direction: ChequeDirection
  kind: ChequeKind
  document_number: string
  bank_name: string | null
  bank_branch: string | null
  issue_date: string
  due_date: string
  amount: number
  account_party_id: number
  party_name: string
  status: ChequeStatus
  endorsed_party_id: number | null
  endorsed_party_name: string | null
  cash_account_id: number | null
  description: string | null
  created_at: string
}

const SELECT = `SELECT c.id, c.direction, c.kind, c.document_number, c.bank_name, c.bank_branch,
    c.issue_date, c.due_date, c.amount, c.account_party_id, p.name AS party_name, c.status,
    c.endorsed_party_id, e.name AS endorsed_party_name, c.cash_account_id, c.description, c.created_at
  FROM Cheque c
  JOIN AccountParty p ON p.id = c.account_party_id
  LEFT JOIN AccountParty e ON e.id = c.endorsed_party_id`

function toRecord(r: Row): ChequeRecord {
  return {
    id: r.id,
    direction: r.direction,
    kind: r.kind,
    documentNumber: r.document_number,
    bankName: r.bank_name,
    bankBranch: r.bank_branch,
    issueDate: r.issue_date,
    dueDate: r.due_date,
    amount: r.amount,
    accountPartyId: r.account_party_id,
    partyName: r.party_name,
    status: r.status,
    endorsedPartyId: r.endorsed_party_id,
    endorsedPartyName: r.endorsed_party_name,
    cashAccountId: r.cash_account_id,
    description: r.description,
    createdAt: r.created_at
  }
}

export interface ChequeWrite {
  direction: ChequeDirection
  kind: ChequeKind
  documentNumber: string
  bankName: string | null
  bankBranch: string | null
  issueDate: string
  dueDate: string
  amount: number
  accountPartyId: number
  status: ChequeStatus
  description: string | null
}

export class ChequeRepository {
  constructor(private readonly db: Database.Database) {}

  create(data: ChequeWrite): number {
    const result = this.db
      .prepare(
        `INSERT INTO Cheque
          (direction, kind, document_number, bank_name, bank_branch, issue_date, due_date, amount,
           account_party_id, status, description, created_at, updated_at)
         VALUES (@direction, @kind, @documentNumber, @bankName, @bankBranch, @issueDate, @dueDate,
           @amount, @accountPartyId, @status, @description, @now, @now)`
      )
      .run({ ...data, now: new Date().toISOString() })
    return Number(result.lastInsertRowid)
  }

  /** Durumu değiştirir; tahsil/ödeme hesabı ve ciro edilen cari verilmişse yazılır. */
  updateStatus(
    id: number,
    status: ChequeStatus,
    extra: { cashAccountId?: number; endorsedPartyId?: number } = {}
  ): void {
    this.db
      .prepare(
        `UPDATE Cheque SET status = @status, updated_at = @now,
           cash_account_id = COALESCE(@cashAccountId, cash_account_id),
           endorsed_party_id = COALESCE(@endorsedPartyId, endorsed_party_id)
         WHERE id = @id`
      )
      .run({
        id,
        status,
        now: new Date().toISOString(),
        cashAccountId: extra.cashAccountId ?? null,
        endorsedPartyId: extra.endorsedPartyId ?? null
      })
  }

  findById(id: number): ChequeRecord | null {
    const row = this.db.prepare(`${SELECT} WHERE c.id = ?`).get(id) as Row | undefined
    return row ? toRecord(row) : null
  }

  /** Aynı yön, tür, numara ve bankada iptal edilmemiş kayıt var mı (çifte kayıt önleme). */
  hasDuplicate(
    data: Pick<ChequeWrite, 'direction' | 'kind' | 'documentNumber' | 'bankName'>
  ): boolean {
    return (
      this.db
        .prepare(
          `SELECT 1 AS n FROM Cheque
            WHERE direction = ? AND kind = ? AND document_number = ? AND COALESCE(bank_name, '') = ?
              AND status <> 'CANCELLED' LIMIT 1`
        )
        .get(data.direction, data.kind, data.documentNumber, data.bankName ?? '') !== undefined
    )
  }

  /** Vadesi yakın olan önce; vade eşitse kayıt sırası. */
  list(f: ChequeListRequest): ChequeRecord[] {
    const rows = this.db
      .prepare(
        `${SELECT}
          WHERE (@direction IS NULL OR c.direction = @direction)
            AND (@status IS NULL OR c.status = @status)
            AND (@party IS NULL OR c.account_party_id = @party)
            AND (@from IS NULL OR c.due_date >= @from) AND (@to IS NULL OR c.due_date <= @to)
          ORDER BY c.due_date, c.id`
      )
      .all({
        direction: f.direction ?? null,
        status: f.status ?? null,
        party: f.accountPartyId ?? null,
        from: f.dueFrom ?? null,
        to: f.dueTo ?? null
      }) as Row[]
    return rows.map(toRecord)
  }
}

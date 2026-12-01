import type Database from 'better-sqlite3'
import type { CashDayKind } from '@shared/schemas/cash-day'

export interface CashDayAccountRow {
  accountId: number
  code: string | null
  name: string
  type: 'CASH' | 'BANK' | 'POS'
  isActive: boolean
  /** Seçilen günden önceki tüm hareketlerin toplamı. */
  opening: number
}

export interface CashDayMovementRow {
  id: number
  accountId: number
  accountName: string
  kind: CashDayKind
  type: 'IN' | 'OUT'
  amount: number
  accountPartyId: number | null
  partyName: string | null
  counterpartAccountName: string | null
  description: string | null
  createdAt: string
}

/** Gün sonu kasa raporu için `CashAccount` ve `CashMovement` okumaları. Yazma yok. */
export class CashDayRepository {
  constructor(private readonly db: Database.Database) {}

  /** Hesaplar ve gün başı bakiyeleri (seçilen günden önceki hareketlerden). */
  accounts(date: string, cashAccountId: number | null): CashDayAccountRow[] {
    const rows = this.db
      .prepare(
        `SELECT a.id AS accountId, a.code, a.name, a.type, a.is_active AS active,
           COALESCE(SUM(CASE WHEN m.date < @date
                             THEN CASE m.type WHEN 'IN' THEN m.amount ELSE -m.amount END END), 0) AS opening
         FROM CashAccount a
         LEFT JOIN CashMovement m ON m.cash_account_id = a.id
         WHERE @id IS NULL OR a.id = @id
         GROUP BY a.id
         ORDER BY a.type, a.name, a.id`
      )
      .all({ date, id: cashAccountId }) as (Omit<CashDayAccountRow, 'isActive'> & {
      active: 0 | 1
    })[]
    return rows.map(({ active, ...r }) => ({ ...r, isActive: active === 1 }))
  }

  /** Günün hareketleri, kayıt sırasıyla; tür tablodaki alanlardan türetilir. */
  movements(date: string, cashAccountId: number | null): CashDayMovementRow[] {
    return this.db
      .prepare(
        `SELECT m.id, m.cash_account_id AS accountId, a.name AS accountName, m.type, m.amount,
           m.account_party_id AS accountPartyId, p.name AS partyName,
           (SELECT ca.name FROM CashMovement o JOIN CashAccount ca ON ca.id = o.cash_account_id
             WHERE o.transfer_ref = m.transfer_ref AND o.id <> m.id LIMIT 1) AS counterpartAccountName,
           m.description, m.created_at AS createdAt,
           CASE
             WHEN m.transfer_ref IS NOT NULL THEN CASE m.type WHEN 'IN' THEN 'TRANSFER_IN' ELSE 'TRANSFER_OUT' END
             WHEN m.is_opening = 1 THEN CASE m.type WHEN 'IN' THEN 'OPENING_IN' ELSE 'OPENING_OUT' END
             WHEN m.account_party_id IS NOT NULL THEN CASE m.type WHEN 'IN' THEN 'COLLECTION' ELSE 'PAYMENT' END
             ELSE CASE m.type WHEN 'IN' THEN 'OTHER_IN' ELSE 'OTHER_OUT' END
           END AS kind
         FROM CashMovement m
         JOIN CashAccount a ON a.id = m.cash_account_id
         LEFT JOIN AccountParty p ON p.id = m.account_party_id
         WHERE m.date = @date AND (@id IS NULL OR m.cash_account_id = @id)
         ORDER BY m.id`
      )
      .all({ date, id: cashAccountId }) as CashDayMovementRow[]
  }
}

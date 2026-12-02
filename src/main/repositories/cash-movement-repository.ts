import type Database from 'better-sqlite3'
import type { CashMovementItem } from '@shared/schemas/cash-movement'
import type { CashMovementType } from '@shared/types/cash-movement'

export interface CashMovementWrite {
  cashAccountId: number
  accountPartyId: number | null
  type: CashMovementType
  amount: number
  date: string
  description: string | null
  /** Virmanda iki satırı eşleyen ortak değer; tahsilat ve ödemede boş. */
  transferRef?: string | null
  /** Hesap açılış bakiyesi satırı; rapor ve son işlemlerde tahsilat/ödeme sayılmaz. */
  isOpening?: boolean
  /** Fatura dışı gelir/gider kaydının (ve iptal ters kaydının) bağı. */
  incomeExpenseId?: number | null
  /** Çek/senet tahsil veya ödemesinin bağı. */
  chequeId?: number | null
}

export interface LookupRow {
  id: number
  name: string
  isActive: boolean
}

interface Row {
  id: number
  cash_account_id: number
  account_party_id: number | null
  account_party_name: string | null
  type: CashMovementType
  amount: number
  running_balance: number
  date: string
  description: string | null
  created_at: string
}

function toItem(row: Row): CashMovementItem {
  return {
    id: row.id,
    cashAccountId: row.cash_account_id,
    accountPartyId: row.account_party_id,
    accountPartyName: row.account_party_name,
    type: row.type,
    amount: row.amount,
    runningBalance: row.running_balance,
    date: row.date,
    description: row.description,
    createdAt: row.created_at
  }
}

/**
 * `CashMovement` tablosuna, kasa/banka bakiyesine ve cari bakiye çiftine SQL erişimi.
 * Çok tablolu yazmalarda transaction'ı çağıran servis açar. Hareket silinmez ve güncellenmez.
 */
export class CashMovementRepository {
  constructor(private readonly db: Database.Database) {}

  create(data: CashMovementWrite): number {
    const result = this.db
      .prepare(
        `INSERT INTO CashMovement
          (cash_account_id, account_party_id, type, amount, date, description, transfer_ref, is_opening, income_expense_id, cheque_id, created_at)
         VALUES (@cashAccountId, @accountPartyId, @type, @amount, @date, @description, @transferRef, @isOpening, @incomeExpenseId, @chequeId, @now)`
      )
      .run({
        ...data,
        transferRef: data.transferRef ?? null,
        isOpening: data.isOpening ? 1 : 0,
        incomeExpenseId: data.incomeExpenseId ?? null,
        chequeId: data.chequeId ?? null,
        now: new Date().toISOString()
      })
    return Number(result.lastInsertRowid)
  }

  /** Kasa/banka bakiyesini `delta` kadar değiştirir (negatif düşürür). */
  adjustCashBalance(cashAccountId: number, delta: number): void {
    this.db
      .prepare('UPDATE CashAccount SET balance = balance + ?, updated_at = ? WHERE id = ?')
      .run(delta, new Date().toISOString(), cashAccountId)
  }

  /**
   * Tahsilat cariyi alacaklandırır: önce borç bakiyesinden düşülür, tutar borcu aşıyorsa fazlası
   * alacak bakiyesine (cari avansı) yazılır. Ödeme aynı şekilde alacak bakiyesinden düşer, fazlası
   * borç bakiyesine yazılır. İki durumda da borç - alacak farkı tam olarak `amount` kadar değişir.
   */
  settleParty(accountPartyId: number, kind: 'COLLECTION' | 'PAYMENT', amount: number): void {
    const row = this.db
      .prepare('SELECT borc_bakiye AS borc, alacak_bakiye AS alacak FROM AccountParty WHERE id = ?')
      .get(accountPartyId) as { borc: number; alacak: number } | undefined
    if (!row) throw new Error('Cari kaydı okunamadı')
    const [reduce, other] = kind === 'COLLECTION' ? [row.borc, row.alacak] : [row.alacak, row.borc]
    const reduced = Math.max(reduce - amount, 0)
    const overflow = Math.max(amount - reduce, 0)
    const [borc, alacak] =
      kind === 'COLLECTION' ? [reduced, other + overflow] : [other + overflow, reduced]
    this.db
      .prepare(
        'UPDATE AccountParty SET borc_bakiye = ?, alacak_bakiye = ?, updated_at = ? WHERE id = ?'
      )
      .run(borc, alacak, new Date().toISOString(), accountPartyId)
  }

  findCashAccount(id: number): LookupRow | null {
    const row = this.db
      .prepare('SELECT id, name, is_active FROM CashAccount WHERE id = ?')
      .get(id) as { id: number; name: string; is_active: number } | undefined
    return row ? { id: row.id, name: row.name, isActive: row.is_active === 1 } : null
  }

  findParty(id: number): LookupRow | null {
    const row = this.db
      .prepare('SELECT id, name, is_active FROM AccountParty WHERE id = ?')
      .get(id) as { id: number; name: string; is_active: number } | undefined
    return row ? { id: row.id, name: row.name, isActive: row.is_active === 1 } : null
  }

  /** Hareketlerdeki giriş - çıkış toplamı. */
  netMovement(cashAccountId: number): number {
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(CASE type WHEN 'IN' THEN amount ELSE -amount END), 0) AS n
         FROM CashMovement WHERE cash_account_id = ?`
      )
      .get(cashAccountId) as { n: number }
    return row.n
  }

  /**
   * Hesabın hareketleri, en yeni önce. Yürüyen bakiye hesabın açılış bakiyesinden (şu anki bakiye -
   * hareket toplamı) başlayıp tarih ve kimlik sırasıyla birikir; sayfalama bakiyeyi etkilemez.
   */
  listByCashAccount(
    cashAccountId: number,
    page: number,
    pageSize: number
  ): { items: CashMovementItem[]; total: number } {
    const total = (
      this.db
        .prepare('SELECT COUNT(*) AS n FROM CashMovement WHERE cash_account_id = ?')
        .get(cashAccountId) as { n: number }
    ).n
    return {
      items: this.window(cashAccountId, { limit: pageSize, offset: (page - 1) * pageSize }),
      total
    }
  }

  findById(id: number): CashMovementItem | null {
    const owner = this.db
      .prepare('SELECT cash_account_id AS a FROM CashMovement WHERE id = ?')
      .get(id) as { a: number } | undefined
    if (!owner) return null
    return this.window(owner.a, { id })[0] ?? null
  }

  private window(
    cashAccountId: number,
    opts: { limit?: number; offset?: number; id?: number }
  ): CashMovementItem[] {
    const balance = (
      this.db.prepare('SELECT balance FROM CashAccount WHERE id = ?').get(cashAccountId) as
        { balance: number } | undefined
    )?.balance
    const opening = (balance ?? 0) - this.netMovement(cashAccountId)
    const rows = this.db
      .prepare(
        `SELECT * FROM (
           SELECT m.id, m.cash_account_id, m.account_party_id, a.name AS account_party_name,
             m.type, m.amount, m.date, m.description, m.created_at,
             @opening + SUM(CASE m.type WHEN 'IN' THEN m.amount ELSE -m.amount END)
               OVER (ORDER BY m.date, m.id ROWS UNBOUNDED PRECEDING) AS running_balance
           FROM CashMovement m
           LEFT JOIN AccountParty a ON a.id = m.account_party_id
           WHERE m.cash_account_id = @accountId
         )
         WHERE (@id IS NULL OR id = @id)
         ORDER BY date DESC, id DESC LIMIT @limit OFFSET @offset`
      )
      .all({
        opening,
        accountId: cashAccountId,
        id: opts.id ?? null,
        limit: opts.limit ?? -1,
        offset: opts.offset ?? 0
      }) as Row[]
    return rows.map(toItem)
  }
}

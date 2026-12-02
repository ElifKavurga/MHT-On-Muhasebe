import type Database from 'better-sqlite3'

/** Rapor tarihinde açık sayılan onaylı fatura (sonradan iptal edilmiş olsa da o gün açıktır). */
export interface AgingInvoiceRow {
  id: number
  partyId: number
  type: 'SALES' | 'PURCHASE'
  grandTotal: number
  /** Vade; yazılmamışsa düzenleme tarihi. */
  dueDate: string
}

export interface AgingPartyRow {
  id: number
  code: string | null
  name: string
  isActive: 0 | 1
}

/**
 * Yaşlandırma sorguları; yalnızca okur. Her sorgu rapor tarihine kadar (dahil) olan kayıtları alır,
 * böylece geçmiş bir tarih için o günkü durum hesaplanır. Kalan tutar kuralı fatura listesiyle aynıdır
 * (`InvoiceRepository.remainingByInvoice`): önce faturaya bağlı ödemeler düşülür, bağlı olmayan
 * tahsilat/ödemeler en eski faturadan başlayarak dağıtılır.
 */
export class AgingRepository {
  constructor(private readonly db: Database.Database) {}

  /** Rapor tarihine kadar düzenlenmiş ve o tarihte iptal edilmemiş faturalar, en eski önce. */
  invoicesAsOf(asOf: string): AgingInvoiceRow[] {
    return this.db
      .prepare(
        `SELECT i.id, i.account_party_id AS partyId, i.type, i.grand_total AS grandTotal,
                COALESCE(i.due_date, i.issue_date) AS dueDate
           FROM Invoice i
          WHERE i.status IN ('ISSUED', 'CANCELLED') AND i.is_return = 0 AND i.issue_date <= @asOf
            AND NOT EXISTS (
              SELECT 1 FROM AccountMovement c
               WHERE c.invoice_id = i.id AND c.movement_type = 'CANCEL' AND c.date <= @asOf)
          ORDER BY i.issue_date, i.id`
      )
      .all({ asOf }) as AgingInvoiceRow[]
  }

  /** Rapor tarihine kadar düzenlenmiş ve o tarihte iptal edilmemiş iadelerin kaynak fatura başına toplamı. */
  returnsAsOf(asOf: string): Map<number, number> {
    const rows = this.db
      .prepare(
        `SELECT i.source_invoice_id AS id, SUM(i.grand_total) AS total
           FROM Invoice i
          WHERE i.is_return = 1 AND i.status IN ('ISSUED', 'CANCELLED') AND i.issue_date <= @asOf
            AND NOT EXISTS (
              SELECT 1 FROM AccountMovement c
               WHERE c.invoice_id = i.id AND c.movement_type = 'CANCEL' AND c.date <= @asOf)
          GROUP BY i.source_invoice_id`
      )
      .all({ asOf }) as { id: number; total: number }[]
    return new Map(rows.map((r) => [r.id, r.total]))
  }

  /** Faturaya doğrudan bağlı ödemeler (fatura başına), rapor tarihine kadar. */
  directPaidAsOf(asOf: string): Map<number, number> {
    const rows = this.db
      .prepare(
        `SELECT invoice_id AS id, SUM(amount) AS paid FROM Payment WHERE date <= ? GROUP BY invoice_id`
      )
      .all(asOf) as { id: number; paid: number }[]
    return new Map(rows.map((r) => [r.id, r.paid]))
  }

  /** Faturaya bağlı olmayan tahsilat (satışlara) ve ödeme (alışlara) toplamları, rapor tarihine kadar. */
  unlinkedPaidAsOf(asOf: string): { partyId: number; type: 'SALES' | 'PURCHASE'; paid: number }[] {
    const rows = this.db
      .prepare(
        `SELECT account_party_id AS partyId, movement_type AS kind,
                SUM(CASE movement_type WHEN 'COLLECTION' THEN credit_amount ELSE debit_amount END) AS paid
           FROM AccountMovement
          WHERE movement_type IN ('COLLECTION', 'PAYMENT') AND invoice_id IS NULL AND date <= ?
          GROUP BY account_party_id, movement_type`
      )
      .all(asOf) as { partyId: number; kind: 'COLLECTION' | 'PAYMENT'; paid: number }[]
    return rows.map((r) => ({
      partyId: r.partyId,
      type: r.kind === 'COLLECTION' ? 'SALES' : 'PURCHASE',
      paid: r.paid
    }))
  }

  /** Cari net bakiyesi (borç − alacak) rapor tarihine kadarki hareketlerden; tutarlılık için. */
  partyNetAsOf(asOf: string): Map<number, number> {
    const rows = this.db
      .prepare(
        `SELECT account_party_id AS id, SUM(debit_amount - credit_amount) AS net
           FROM AccountMovement WHERE date <= ? GROUP BY account_party_id`
      )
      .all(asOf) as { id: number; net: number }[]
    return new Map(rows.map((r) => [r.id, r.net]))
  }

  parties(ids: number[]): AgingPartyRow[] {
    if (ids.length === 0) return []
    const marks = ids.map(() => '?').join(',')
    return this.db
      .prepare(
        `SELECT id, code, name, is_active AS isActive FROM AccountParty WHERE id IN (${marks})`
      )
      .all(...ids) as AgingPartyRow[]
  }
}

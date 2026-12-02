import type Database from 'better-sqlite3'

export interface UnlinkedPaid {
  partyId: number
  type: 'SALES' | 'PURCHASE'
  paid: number
}

/**
 * Faturaya bağlı olmayan tahsilat (satış tarafı) ve ödeme (alış tarafı) toplamları. Çek/senet
 * hareketleri de sayılır (S7-A4.3), böylece cari bakiye ile yaşlandırma/kalan tutar aynı kalır:
 * - satış tarafı: tahsilat + alınan çek (alacak) − karşılıksız ve iptal geri almaları (borç)
 * - alış tarafı: ödeme + verilen çek + ciro (borç) − karşılıksız ve iptal geri almaları (alacak)
 * Çek tahsili ve ödemesi cariyi değiştirmediği için burada hareketi yoktur. `extraWhere` ve
 * `params`, `m` takma adıyla ek süzgeç verir (ör. cari kümesi, rapor tarihi).
 */
export function unlinkedPaid(
  db: Database.Database,
  extraWhere: string,
  params: unknown[]
): UnlinkedPaid[] {
  const reversal = `(m.movement_type = 'CHEQUE_BOUNCED' OR (m.movement_type = 'CANCEL' AND m.cheque_id IS NOT NULL))`
  const rows = db
    .prepare(
      `SELECT m.account_party_id AS partyId,
         SUM(CASE WHEN m.movement_type IN ('COLLECTION', 'CHEQUE_RECEIVED') THEN m.credit_amount ELSE 0 END)
           - SUM(CASE WHEN ${reversal} THEN m.debit_amount ELSE 0 END) AS sales,
         SUM(CASE WHEN m.movement_type IN ('PAYMENT', 'CHEQUE_ISSUED', 'CHEQUE_ENDORSED') THEN m.debit_amount ELSE 0 END)
           - SUM(CASE WHEN ${reversal} THEN m.credit_amount ELSE 0 END) AS purchase
         FROM AccountMovement m
        WHERE m.invoice_id IS NULL
          AND m.movement_type IN ('COLLECTION', 'PAYMENT', 'CHEQUE_RECEIVED', 'CHEQUE_ISSUED',
                                  'CHEQUE_ENDORSED', 'CHEQUE_BOUNCED', 'CANCEL')
          ${extraWhere}
        GROUP BY m.account_party_id`
    )
    .all(...params) as { partyId: number; sales: number; purchase: number }[]
  const out: UnlinkedPaid[] = []
  for (const r of rows) {
    if (r.sales > 0) out.push({ partyId: r.partyId, type: 'SALES', paid: r.sales })
    if (r.purchase > 0) out.push({ partyId: r.partyId, type: 'PURCHASE', paid: r.purchase })
  }
  return out
}

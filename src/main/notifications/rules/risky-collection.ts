import { DEFAULT_RISKY_OVERDUE_DAYS, RISKY_OVERDUE_DAYS_KEY } from '@shared/constants/alerts'
import { formatTL } from '@shared/utils/currency'
import { parseRetentionSetting } from '../../backup/retention'
import { loadOpenDues } from '../../domain/watchlist'
import type { NotificationRule, RuleFinding } from '../rule'

/**
 * Riskli tahsilat kuralı (FR-47; eşikler kullanıcı kararı). Cari bazında risk özeti: net borcu kredi
 * limitini aşan (limit tanımlıysa) veya eşikten (60 gün) fazla gecikmiş alacağı olan cari → uyarı;
 * ikisi birlikteyse → kritik. Fatura bazındaki geciken vade uyarısından (INVOICE_DUE) ayrıdır: bu
 * kural carinin toplam durumunu söyler. Bakiye cari hareketlerinden, gecikme fatura listesiyle aynı
 * kalan tutar kuralından gelir. Pasif cari de dahildir (alacak gerçektir). Koşul kalkınca kapanır.
 */
export const RISKY_COLLECTION_RULE_CODE = 'RISKY_COLLECTION'

export interface RiskyParty {
  accountPartyId: number
  name: string
  /** Borç − alacak; artı cari borçlu. */
  net: number
  /** 0: limit tanımlı değil. */
  creditLimit: number
  /** Eşikten fazla gecikmiş açık satış faturalarının kalanı ve en eski gecikme günü. */
  longOverdueAmount: number
  maxOverdueDays: number | null
}

export interface RiskyCollectionData {
  overdueDays: number
  parties: RiskyParty[]
}

export function riskyCollectionFindings({
  overdueDays,
  parties
}: RiskyCollectionData): RuleFinding[] {
  const findings: RuleFinding[] = []
  for (const p of parties) {
    const overLimit = p.creditLimit > 0 && p.net > p.creditLimit
    const longOverdue = p.longOverdueAmount > 0 && (p.maxOverdueDays ?? 0) > overdueDays
    if (!overLimit && !longOverdue) continue
    const parts: string[] = []
    if (overLimit) {
      parts.push(
        `Net borç ${formatTL(p.net)}, kredi limiti ${formatTL(p.creditLimit)} (${formatTL(p.net - p.creditLimit)} aşım).`
      )
    }
    if (longOverdue) {
      parts.push(
        `${String(overdueDays)} günü aşan gecikmiş alacak ${formatTL(p.longOverdueAmount)}; en eski gecikme ${String(p.maxOverdueDays)} gün.`
      )
    }
    parts.push(
      overLimit && longOverdue
        ? 'Limit aşımı ve uzun gecikme birlikte olduğu için kritik.'
        : 'Yeni satışta tahsilatı izleyin.'
    )
    findings.push({
      severity: overLimit && longOverdue ? 'CRITICAL' : 'WARNING',
      entityType: 'ACCOUNT_PARTY',
      entityId: p.accountPartyId,
      key: String(p.accountPartyId),
      title: `Riskli tahsilat: ${p.name}`,
      reason: parts.join(' ')
    })
  }
  return findings
}

export const riskyCollectionRule: NotificationRule<RiskyCollectionData> = {
  code: RISKY_COLLECTION_RULE_CODE,
  load: (db, ctx) => {
    const overdueDays = parseRetentionSetting(
      ctx.setting(RISKY_OVERDUE_DAYS_KEY),
      DEFAULT_RISKY_OVERDUE_DAYS,
      1,
      3650
    )
    const balances = db
      .prepare(
        `SELECT p.id AS accountPartyId, p.name, p.credit_limit AS creditLimit,
                COALESCE(SUM(m.debit_amount - m.credit_amount), 0) AS net
           FROM AccountParty p LEFT JOIN AccountMovement m ON m.account_party_id = p.id
          GROUP BY p.id`
      )
      .all() as { accountPartyId: number; name: string; creditLimit: number; net: number }[]
    // Vadesi geçmiş açık satış faturaları (pencere 0: yalnızca bugüne kadar vadesi gelenler).
    const overdue = new Map<number, { amount: number; maxDays: number }>()
    for (const d of loadOpenDues(db, ctx.today, 0)) {
      if (d.type !== 'SALES' || -d.daysLeft <= overdueDays) continue
      const cur = overdue.get(d.accountPartyId) ?? { amount: 0, maxDays: 0 }
      overdue.set(d.accountPartyId, {
        amount: cur.amount + d.remaining,
        maxDays: Math.max(cur.maxDays, -d.daysLeft)
      })
    }
    return {
      overdueDays,
      parties: balances.map((b) => ({
        ...b,
        longOverdueAmount: overdue.get(b.accountPartyId)?.amount ?? 0,
        maxOverdueDays: overdue.get(b.accountPartyId)?.maxDays ?? null
      }))
    }
  },
  evaluate: (data) => riskyCollectionFindings(data)
}

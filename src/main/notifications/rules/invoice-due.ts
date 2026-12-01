import { DUE_SOON_DAYS_KEY, type UpcomingDue } from '@shared/schemas/dashboard'
import type { NotificationSeverity } from '@shared/schemas/notification'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import { dueSoonDays, loadOpenDues } from '../../domain/watchlist'
import type { NotificationRule, RuleFinding } from '../rule'

/**
 * Geciken ve yaklaşan vade kuralı (FR-45, BR-12). Ana sayfadaki "Yaklaşan vadeler" ile aynı liste:
 * açık (kalanı olan) onaylı faturalar; vade yazılmamışsa düzenlendiği gün vadeli (peşin) sayılır;
 * yaklaşan penceresi `dashboard.due_soon_days` ayarı (varsayılan 7 gün).
 *
 * Her fatura için tek bildirim; durum ilerledikçe önemi artar ve yeniden okunmamış olur:
 * yaklaşıyor (bugün dahil) → bilgi; 1–30 gün gecikti → uyarı; 30 günden fazla → kritik.
 * Fatura ödenince veya iptal edilince bildirim kendiliğinden kapanır.
 */
export const INVOICE_DUE_RULE_CODE = 'INVOICE_DUE'
export const OVERDUE_CRITICAL_DAYS = 30

export interface InvoiceDueData {
  soonDays: number
  dues: UpcomingDue[]
}

export function dueSeverity(daysLeft: number): NotificationSeverity {
  if (daysLeft >= 0) return 'INFO'
  return -daysLeft > OVERDUE_CRITICAL_DAYS ? 'CRITICAL' : 'WARNING'
}

export function invoiceDueFindings({ soonDays, dues }: InvoiceDueData): RuleFinding[] {
  return dues
    .filter((d) => d.remaining > 0 && d.daysLeft <= soonDays)
    .map((d) => {
      const sales = d.type === 'SALES'
      const number = d.invoiceNumber ?? 'Numarasız fatura'
      const overdue = d.daysLeft < 0
      const kind = sales
        ? overdue
          ? 'Geciken tahsilat'
          : 'Yaklaşan tahsilat'
        : overdue
          ? 'Geciken ödeme'
          : 'Yaklaşan ödeme'
      const when = overdue
        ? `${String(-d.daysLeft)} gün gecikti`
        : d.daysLeft === 0
          ? 'vadesi bugün'
          : `${String(d.daysLeft)} gün kaldı (yaklaşan vade penceresi ${String(soonDays)} gün)`
      const missing = d.dueDateMissing
        ? ' Vade tarihi yazılmamış; düzenlendiği gün vadeli sayıldı.'
        : ''
      const severityNote =
        overdue && -d.daysLeft > OVERDUE_CRITICAL_DAYS
          ? ` ${String(OVERDUE_CRITICAL_DAYS)} günden fazla gecikme kritik sayılır.`
          : ''
      return {
        severity: dueSeverity(d.daysLeft),
        entityType: 'INVOICE',
        entityId: d.invoiceId,
        key: String(d.invoiceId),
        title: `${kind}: ${number} · ${d.partyName}`,
        reason: `Vade ${formatDate(d.dueDate)}, ${when}. Kalan ${sales ? 'alacak' : 'borç'} ${formatTL(d.remaining)}.${missing}${severityNote}`
      }
    })
}

export const invoiceDueRule: NotificationRule<InvoiceDueData> = {
  code: INVOICE_DUE_RULE_CODE,
  load: (db, ctx) => {
    const soonDays = dueSoonDays(ctx.setting(DUE_SOON_DAYS_KEY))
    return { soonDays, dues: loadOpenDues(db, ctx.today, soonDays) }
  },
  evaluate: (data) => invoiceDueFindings(data)
}

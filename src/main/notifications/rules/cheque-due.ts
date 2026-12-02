import { CHEQUE_KIND_LABELS } from '@shared/constants/cheque'
import { DUE_SOON_DAYS_KEY } from '@shared/schemas/dashboard'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import { addDays, daysBetween } from '@shared/utils/period'
import { dueSoonDays } from '../../domain/watchlist'
import type { NotificationRule, RuleFinding } from '../rule'
import { OVERDUE_CRITICAL_DAYS, dueSeverity } from './invoice-due'

/**
 * Çek/senet vade kuralı (S7-A4.4). Portföydeki alınan ve verilmiş (henüz ödenmemiş) kayıtlar için;
 * pencere ve önem basamakları fatura vade kuralıyla aynıdır (`dashboard.due_soon_days`, 30 gün kritik).
 * Her kayıt için tek bildirim; tahsil, ödeme, ciro, karşılıksız veya iptal edilince kendiliğinden kapanır.
 * Bildirim ilgili cariye bağlanır (yeni varlık türü gerekmedi).
 */
export const CHEQUE_DUE_RULE_CODE = 'CHEQUE_DUE'

export interface DueCheque {
  id: number
  kind: 'CHEQUE' | 'NOTE'
  direction: 'RECEIVED' | 'ISSUED'
  documentNumber: string
  accountPartyId: number
  partyName: string
  dueDate: string
  amount: number
  daysLeft: number
}

export interface ChequeDueData {
  soonDays: number
  cheques: DueCheque[]
}

export function chequeDueFindings({ soonDays, cheques }: ChequeDueData): RuleFinding[] {
  return cheques
    .filter((c) => c.daysLeft <= soonDays)
    .map((c) => {
      const received = c.direction === 'RECEIVED'
      const overdue = c.daysLeft < 0
      const kind = received
        ? overdue
          ? 'Vadesi geçen çek/senet tahsili'
          : 'Yaklaşan çek/senet tahsili'
        : overdue
          ? 'Vadesi geçen çek/senet ödemesi'
          : 'Yaklaşan çek/senet ödemesi'
      const when = overdue
        ? `${String(-c.daysLeft)} gün gecikti`
        : c.daysLeft === 0
          ? 'vadesi bugün'
          : `${String(c.daysLeft)} gün kaldı (yaklaşan vade penceresi ${String(soonDays)} gün)`
      const severityNote =
        overdue && -c.daysLeft > OVERDUE_CRITICAL_DAYS
          ? ` ${String(OVERDUE_CRITICAL_DAYS)} günden fazla gecikme kritik sayılır.`
          : ''
      return {
        severity: dueSeverity(c.daysLeft),
        entityType: 'ACCOUNT_PARTY',
        entityId: c.accountPartyId,
        key: String(c.id),
        title: `${kind}: ${CHEQUE_KIND_LABELS[c.kind]} ${c.documentNumber} · ${c.partyName}`,
        reason: `Vade ${formatDate(c.dueDate)}, ${when}. Tutar ${formatTL(c.amount)}; ${received ? 'portföyde' : 'verilmiş, ödenmedi'}.${severityNote}`
      }
    })
}

export const chequeDueRule: NotificationRule<ChequeDueData> = {
  code: CHEQUE_DUE_RULE_CODE,
  load: (db, ctx) => {
    const soonDays = dueSoonDays(ctx.setting(DUE_SOON_DAYS_KEY))
    const rows = db
      .prepare(
        `SELECT c.id, c.kind, c.direction, c.document_number AS documentNumber,
                c.account_party_id AS accountPartyId, p.name AS partyName,
                c.due_date AS dueDate, c.amount
           FROM Cheque c JOIN AccountParty p ON p.id = c.account_party_id
          WHERE c.status IN ('PORTFOLIO', 'ISSUED') AND c.due_date <= ?`
      )
      .all(addDays(ctx.today, soonDays)) as Omit<DueCheque, 'daysLeft'>[]
    return {
      soonDays,
      cheques: rows.map((r) => ({ ...r, daysLeft: daysBetween(ctx.today, r.dueDate) }))
    }
  },
  evaluate: (data) => chequeDueFindings(data)
}

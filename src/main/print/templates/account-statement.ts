import type { AccountMovementItem } from '@shared/schemas/account-movement'
import type { CompanyInfo } from '@shared/schemas/company'
import { ACCOUNT_MOVEMENT_TYPE_LABELS } from '@shared/types/account-movement'
import type { AccountPartyRecord } from '@shared/types/account-party'
import { balanceText } from '@shared/utils/balance-text'
import { formatTL } from '@shared/utils/currency'
import { formatDate, formatDateTime } from '@shared/utils/date'
import { escapeHtml, type PrintDocument } from '../print-html'
import { renderCompanyHeader } from './company-header'
import {
  moneyOrDash,
  type PrintColumn,
  renderEmpty,
  renderSummary,
  renderTable
} from './report-table'

export interface StatementSummary {
  totalDebit: number
  totalCredit: number
  netBalance: number
}

const COLUMNS: readonly PrintColumn<AccountMovementItem>[] = [
  { header: 'Tarih', cell: (m) => formatDate(m.date) },
  { header: 'Hareket', cell: (m) => ACCOUNT_MOVEMENT_TYPE_LABELS[m.movementType] },
  { header: 'Fatura no', cell: (m) => m.invoiceNumber ?? '—' },
  { header: 'Açıklama', cell: (m) => m.description ?? '' },
  { header: 'Borç', numeric: true, cell: (m) => moneyOrDash(m.debitAmount) },
  { header: 'Alacak', numeric: true, cell: (m) => moneyOrDash(m.creditAmount) },
  { header: 'Bakiye', numeric: true, cell: (m) => balanceText(m.runningBalance) }
]

function partyHtml(party: AccountPartyRecord): string {
  const tax = [party.taxOffice, party.taxNumber].filter((v): v is string => !!v).join(' / ')
  const lines = [
    party.code ? `Cari kodu: ${party.code}` : '',
    party.address ?? '',
    tax ? `Vergi dairesi / no: ${tax}` : '',
    party.phone ? `Telefon: ${party.phone}` : ''
  ].filter((l) => l !== '')
  return `<section class="parties"><div>
  <div class="label">Cari</div>
  <p><strong>${escapeHtml(party.name)}</strong>${party.isActive ? '' : ' (pasif)'}</p>
  ${lines.map((l) => `<p class="muted">${escapeHtml(l)}</p>`).join('\n  ')}
</div></section>`
}

/**
 * Cari hesap ekstresi (S7-A1.3): ekrandaki "Cari hareketleri" ile aynı veri, tüm geçmiş; kâğıtta
 * eskiden yeniye, yürüyen bakiyeli. Toplamlar hareketlerden türetilmiş cari özetinden gelir.
 * `movements` yeniden eskiye (ekrandaki sırayla) verilir.
 */
export function renderAccountStatement(
  company: CompanyInfo,
  party: AccountPartyRecord,
  movements: readonly AccountMovementItem[],
  summary: StatementSummary,
  now: Date
): PrintDocument {
  const ascending = [...movements].reverse()
  const first = ascending[0]
  const last = ascending[ascending.length - 1]
  const range =
    first && last
      ? `Tüm hareketler: ${formatDate(first.date)} – ${formatDate(last.date)} (${String(ascending.length)} hareket)`
      : 'Tüm hareketler'
  const bodyHtml = `
${renderCompanyHeader(company)}
<h2>Cari hesap ekstresi</h2>
<p class="muted">${escapeHtml(range)}</p>
${partyHtml(party)}
${
  ascending.length === 0
    ? renderEmpty('Bu cari için hareket yok.')
    : renderTable('Ekstre hareketleri', COLUMNS, ascending)
}
${renderSummary('Ekstre toplamları', [
  ['Toplam borç', formatTL(summary.totalDebit)],
  ['Toplam alacak', formatTL(summary.totalCredit)],
  ['Net bakiye', balanceText(summary.netBalance)]
])}
<p class="doc-footer">Bakiye: borç cari borçlu, alacak cari alacaklı demektir. Yazdırma: ${escapeHtml(formatDateTime(now.toISOString()))}</p>
`
  return { title: `Cari ekstre ${party.name}`, bodyHtml }
}

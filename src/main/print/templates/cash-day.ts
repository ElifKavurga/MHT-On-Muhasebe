import {
  CASH_DAY_IN_KINDS,
  CASH_DAY_KINDS,
  CASH_DAY_KIND_LABELS,
  type CashDayAccount,
  type CashDayMovement,
  type CashDayReport
} from '@shared/schemas/cash-day'
import type { CompanyInfo } from '@shared/schemas/company'
import { formatTL } from '@shared/utils/currency'
import { formatDate, formatDateTime } from '@shared/utils/date'
import { escapeHtml, type PrintDocument } from '../print-html'
import { renderCompanyHeader } from './company-header'
import { moneyOrDash, type PrintColumn, renderEmpty, renderTable } from './report-table'

type AccountRow = Pick<CashDayAccount, 'opening' | 'inflow' | 'outflow' | 'closing'> & {
  label: string
}

const ACCOUNT_COLUMNS: readonly PrintColumn<AccountRow>[] = [
  { header: 'Hesap', cell: (r) => r.label },
  { header: 'Gün başı', numeric: true, cell: (r) => formatTL(r.opening) },
  { header: 'Giriş', numeric: true, cell: (r) => moneyOrDash(r.inflow) },
  { header: 'Çıkış', numeric: true, cell: (r) => moneyOrDash(r.outflow) },
  { header: 'Gün sonu', numeric: true, cell: (r) => formatTL(r.closing) }
]

interface KindRow {
  label: string
  inflow: number | null
  outflow: number | null
}

const KIND_COLUMNS: readonly PrintColumn<KindRow>[] = [
  { header: 'Tür', cell: (r) => r.label },
  { header: 'Giriş', numeric: true, cell: (r) => moneyOrDash(r.inflow) },
  { header: 'Çıkış', numeric: true, cell: (r) => moneyOrDash(r.outflow) }
]

const MOVEMENT_COLUMNS: readonly PrintColumn<CashDayMovement>[] = [
  { header: 'Saat', cell: (m) => formatDateTime(m.createdAt).slice(-5) },
  { header: 'Hesap', cell: (m) => m.accountName },
  { header: 'Tür', cell: (m) => CASH_DAY_KIND_LABELS[m.kind] },
  { header: 'Cari / karşı hesap', cell: (m) => m.partyName ?? m.counterpartAccountName ?? '' },
  { header: 'Açıklama', cell: (m) => m.description ?? '' },
  { header: 'Giriş', numeric: true, cell: (m) => (m.type === 'IN' ? formatTL(m.amount) : '—') },
  { header: 'Çıkış', numeric: true, cell: (m) => (m.type === 'OUT' ? formatTL(m.amount) : '—') },
  { header: 'Bakiye', numeric: true, cell: (m) => formatTL(m.runningBalance) }
]

/**
 * Gün sonu kasa raporu (S7-A1.3): ekranda seçilen gün ve hesapla (veya tüm hesaplar) aynı veri.
 * Hesap özeti (gün başı, giriş, çıkış, gün sonu), tür kırılımı ve günün hareketleri.
 */
export function renderCashDay(
  company: CompanyInfo,
  report: CashDayReport,
  now: Date
): PrintDocument {
  const day = formatDate(report.date)
  const accounts: AccountRow[] = report.accounts.map((a) => ({
    ...a,
    label: `${a.name}${a.isActive ? '' : ' (pasif)'}`
  }))
  const scope =
    report.cashAccountId === null ? 'Tüm hesaplar' : (report.accounts[0]?.name ?? 'Seçili hesap')
  const totalRow: AccountRow = { ...report.totals, label: 'Toplam' }
  const kinds: KindRow[] = CASH_DAY_KINDS.filter((k) => report.totals.breakdown[k] > 0).map((k) => {
    const amount = report.totals.breakdown[k]
    const incoming = CASH_DAY_IN_KINDS.includes(k)
    return {
      label: CASH_DAY_KIND_LABELS[k],
      inflow: incoming ? amount : null,
      outflow: incoming ? null : amount
    }
  })
  const bodyHtml = `
${renderCompanyHeader(company)}
<h2>Gün sonu kasa raporu</h2>
<p class="muted">${escapeHtml(day)} · ${escapeHtml(scope)} · ${String(report.totals.movementCount)} hareket</p>
${
  accounts.length === 0
    ? renderEmpty('Kasa/banka hesabı yok.')
    : renderTable(
        'Hesap özeti',
        ACCOUNT_COLUMNS,
        accounts,
        accounts.length > 1 ? totalRow : undefined
      )
}
<h2>Tür kırılımı</h2>
${kinds.length === 0 ? renderEmpty('Bu gün giriş veya çıkış yok.') : renderTable('Tür kırılımı', KIND_COLUMNS, kinds)}
<h2>Günün hareketleri</h2>
${
  report.movements.length === 0
    ? renderEmpty('Bu gün hareket yok.')
    : renderTable('Günün hareketleri', MOVEMENT_COLUMNS, report.movements)
}
<p class="doc-footer">Bakiyeler kasa/banka hareketlerinden hesaplanır. Yazdırma: ${escapeHtml(formatDateTime(now.toISOString()))}</p>
`
  return { title: `Gün sonu kasa raporu ${day}`, bodyHtml }
}

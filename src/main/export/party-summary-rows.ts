import type { PartySummaryRow } from '@shared/schemas/party-summary'
import { ACCOUNT_PARTY_TYPE_LABELS } from '@shared/types/account-party'
import type { ExportColumn } from './export-format'

/** Cari özetinin dışa aktarma sütunları; bakiye işareti ekstreyle aynı (artı: cari borçlu). */
export const PARTY_SUMMARY_COLUMNS: readonly ExportColumn<PartySummaryRow>[] = [
  { header: 'Cari kodu', type: 'text', value: (r) => r.code, width: 12 },
  { header: 'Cari', type: 'text', value: (r) => r.name, width: 32 },
  { header: 'Tür', type: 'text', value: (r) => ACCOUNT_PARTY_TYPE_LABELS[r.type], width: 20 },
  { header: 'Durum', type: 'text', value: (r) => (r.isActive ? 'Aktif' : 'Pasif'), width: 8 },
  { header: 'Dönem başı bakiye', type: 'money', value: (r) => r.opening },
  { header: 'Borç', type: 'money', value: (r) => r.debit },
  { header: 'Alacak', type: 'money', value: (r) => r.credit },
  { header: 'Dönem sonu bakiye', type: 'money', value: (r) => r.closing },
  { header: 'Satış faturası', type: 'money', value: (r) => r.sales },
  { header: 'Satış adedi', type: 'number', value: (r) => r.salesCount },
  { header: 'Alış faturası', type: 'money', value: (r) => r.purchases },
  { header: 'Alış adedi', type: 'number', value: (r) => r.purchaseCount },
  { header: 'Tahsilat', type: 'money', value: (r) => r.collections },
  { header: 'Ödeme', type: 'money', value: (r) => r.payments }
]

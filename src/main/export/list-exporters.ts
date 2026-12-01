import type { z } from 'zod'
import { ACCOUNT_PARTY_TYPE_LABELS, type AccountPartyRecord } from '@shared/types/account-party'
import type { ProductRecord } from '@shared/types/product'
import type { PartySummaryRow } from '@shared/schemas/party-summary'
import type { ProductSummaryRow } from '@shared/schemas/product-summary'
import type { ExportListName, exportListRequestSchema } from '@shared/schemas/export'
import { MAX_PAGE_SIZE } from '@shared/schemas/account-party'
import type { AccountPartyService } from '../services/account-party-service'
import type { ProductService } from '../services/product-service'
import type { AgingService } from '../services/aging-service'
import type { CashflowService } from '../services/cashflow-service'
import type { CashDayService } from '../services/cash-day-service'
import type { AuditLogService } from '../services/audit-log-service'
import type { AuditLogRecord } from '@shared/schemas/audit-log'
import { AUDIT_LOG_COLUMNS } from './audit-log-rows'
import type { ReportService } from '../services/report-service'
import type { ExportColumn } from './export-format'
import { AGING_COLUMNS, type AgingExportRow, agingExportRows } from './aging-rows'
import { CASHFLOW_COLUMNS, type CashflowExportRow, cashflowExportRows } from './cashflow-rows'
import { CASH_DAY_COLUMNS, type CashDayExportRow, cashDayExportRows } from './cash-day-rows'
import { PARTY_SUMMARY_COLUMNS } from './party-summary-rows'
import { PRODUCT_SUMMARY_COLUMNS } from './product-summary-rows'
import { REPORT_LINE_COLUMNS, type ReportLine, periodReportLines } from './report-lines'

type ExportRequest = z.output<typeof exportListRequestSchema>
type FiltersOf<L extends ExportListName> = Extract<ExportRequest, { list: L }>['filters']

/** Bir dışa aktarılabilir liste: başlık, dosya adı kökü, sütunlar ve süzgeçle tüm satırlar. */
export interface ListExporter<Row, Filters> {
  /** Sayfa adı ve dosya adı kökü (ör. "Cariler"). */
  title: string
  columns: readonly ExportColumn<Row>[]
  /** Ekrandaki süzgeçle tüm sayfaları okur (oturum denetimi servistedir). */
  fetchAll: (filters: Filters) => Row[]
}

/**
 * Sayfalı liste servisini sonuna kadar okur. Liste servisi zaten süzgeç, sıralama ve oturum
 * denetimini yapar; dışa aktarma ekrandakiyle aynı satırları, tüm sayfalarıyla alır.
 */
export function readAllPages<Row>(
  page: (page: number, pageSize: number) => { items: Row[]; total: number }
): Row[] {
  const rows: Row[] = []
  for (let n = 1; ; n++) {
    const { items, total } = page(n, MAX_PAGE_SIZE)
    rows.push(...items)
    if (items.length === 0 || rows.length >= total) return rows
  }
}

const ACTIVE_TEXT = (active: boolean): string => (active ? 'Aktif' : 'Pasif')

/** Cari listesi: ekrandaki sütunlar (işlemler hariç) ve ekranda olmayan iletişim/vergi alanları. */
export const ACCOUNT_PARTY_COLUMNS: readonly ExportColumn<AccountPartyRecord>[] = [
  { header: 'Cari kodu', type: 'text', value: (r) => r.code, width: 12 },
  { header: 'Ad', type: 'text', value: (r) => r.name, width: 32 },
  { header: 'Tür', type: 'text', value: (r) => ACCOUNT_PARTY_TYPE_LABELS[r.type], width: 20 },
  { header: 'Vergi dairesi', type: 'text', value: (r) => r.taxOffice },
  { header: 'Vergi/TC no', type: 'text', value: (r) => r.taxNumber, width: 14 },
  { header: 'Telefon', type: 'text', value: (r) => r.phone, width: 16 },
  { header: 'E-posta', type: 'text', value: (r) => r.email },
  { header: 'Vade (gün)', type: 'number', value: (r) => r.paymentTermDays },
  { header: 'Kredi limiti', type: 'money', value: (r) => r.creditLimit },
  { header: 'Alacak bakiyesi', type: 'money', value: (r) => r.alacakBakiye },
  { header: 'Borç bakiyesi', type: 'money', value: (r) => r.borcBakiye },
  { header: 'Durum', type: 'text', value: (r) => ACTIVE_TEXT(r.isActive), width: 10 },
  { header: 'Oluşturma tarihi', type: 'date', value: (r) => r.createdAt }
]

export const PRODUCT_COLUMNS: readonly ExportColumn<ProductRecord>[] = [
  { header: 'Stok kodu', type: 'text', value: (r) => r.code, width: 12 },
  { header: 'Barkod', type: 'text', value: (r) => r.barcode, width: 16 },
  { header: 'Ürün adı', type: 'text', value: (r) => r.name, width: 32 },
  { header: 'Birim', type: 'text', value: (r) => r.unit, width: 8 },
  { header: 'KDV (%)', type: 'number', value: (r) => r.vatRate },
  { header: 'Alış fiyatı', type: 'money', value: (r) => r.purchasePrice },
  { header: 'Satış fiyatı', type: 'money', value: (r) => r.salePrice },
  { header: 'Stok', type: 'number', value: (r) => r.stockQuantity },
  { header: 'Kritik stok', type: 'number', value: (r) => r.criticalStockLevel },
  { header: 'Durum', type: 'text', value: (r) => ACTIVE_TEXT(r.isActive), width: 10 }
]

export interface ListServices {
  accountParties: Pick<AccountPartyService, 'list'>
  products: Pick<ProductService, 'list'>
  reports: Pick<ReportService, 'getPeriodReport' | 'getPartySummary' | 'getProductSummary'>
  aging: Pick<AgingService, 'getAging'>
  cashflow: Pick<CashflowService, 'getProjection'>
  cashDay: Pick<CashDayService, 'getDayEnd'>
  auditLog: Pick<AuditLogService, 'listAll'>
}

interface RowOf {
  'account-party': AccountPartyRecord
  product: ProductRecord
  'period-report': ReportLine
  aging: AgingExportRow
  'party-summary': PartySummaryRow
  'product-summary': ProductSummaryRow
  cashflow: CashflowExportRow
  'cash-day': CashDayExportRow
  'audit-log': AuditLogRecord
}

export type ListExporters = {
  [L in ExportListName]: ListExporter<RowOf[L], FiltersOf<L>>
}

/** Kayıt defteri: yeni bir liste burada bir giriş ve şemada bir üyeyle dışa aktarılabilir olur. */
export function createListExporters(services: ListServices): ListExporters {
  return {
    'account-party': {
      title: 'Cariler',
      columns: ACCOUNT_PARTY_COLUMNS,
      fetchAll: (filters) =>
        readAllPages((page, pageSize) =>
          services.accountParties.list({ ...filters, page, pageSize })
        )
    },
    product: {
      title: 'Ürünler',
      columns: PRODUCT_COLUMNS,
      fetchAll: (filters) =>
        readAllPages((page, pageSize) => services.products.list({ ...filters, page, pageSize }))
    },
    'period-report': {
      title: 'Dönem raporu',
      columns: REPORT_LINE_COLUMNS,
      fetchAll: (range) => periodReportLines(services.reports.getPeriodReport(range))
    },
    aging: {
      title: 'Yaşlandırma',
      columns: AGING_COLUMNS,
      fetchAll: (filters) => agingExportRows(services.aging.getAging(filters))
    },
    'party-summary': {
      title: 'Cari özeti',
      columns: PARTY_SUMMARY_COLUMNS,
      fetchAll: (filters) => services.reports.getPartySummary(filters).rows
    },
    'product-summary': {
      title: 'Ürün özeti',
      columns: PRODUCT_SUMMARY_COLUMNS,
      fetchAll: (filters) => services.reports.getProductSummary(filters).rows
    },
    cashflow: {
      title: 'Nakit akışı',
      columns: CASHFLOW_COLUMNS,
      fetchAll: () => cashflowExportRows(services.cashflow.getProjection())
    },
    'cash-day': {
      title: 'Gün sonu kasa',
      columns: CASH_DAY_COLUMNS,
      fetchAll: (filters) => cashDayExportRows(services.cashDay.getDayEnd(filters))
    },
    'audit-log': {
      title: 'Denetim kaydı',
      columns: AUDIT_LOG_COLUMNS,
      fetchAll: (filters) => services.auditLog.listAll(filters)
    }
  }
}

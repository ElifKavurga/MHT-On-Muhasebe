import type Database from 'better-sqlite3'
import {
  type CriticalStockItem,
  DEFAULT_DUE_SOON_DAYS,
  type UpcomingDue
} from '@shared/schemas/dashboard'
import { isCriticalStock } from '@shared/schemas/product-summary'
import { addDays, daysBetween } from '@shared/utils/period'
import { parseRetentionSetting } from '../backup/retention'
import { DashboardRepository } from '../repositories/dashboard-repository'
import { InvoiceRepository } from '../repositories/invoice-repository'

/**
 * Ana sayfa blokları (S6-A1.4) ve uyarı kuralları (S6-A4.2) için ortak "izlenecekler" hesabı: iki
 * yerde ayrı hesap olmasın diye vade ve kritik stok tek yerden yüklenir.
 */

/** `dashboard.due_soon_days` ayarı; geçersiz veya yoksa varsayılan (7), 1–365 arası. */
export function dueSoonDays(settingValue: string | null): number {
  return parseRetentionSetting(settingValue, DEFAULT_DUE_SOON_DAYS, 1, 365)
}

/**
 * Geciken ve `soonDays` gün içinde vadesi gelecek açık onaylı faturalar, en eski vade önce. Kalan
 * tutar fatura listesiyle aynı kuralla hesaplanır; kalanı olmayan fatura gelmez. Vade tarihi
 * yazılmamış fatura düzenlendiği gün vadeli (peşin) sayılır.
 */
export function loadOpenDues(
  db: Database.Database,
  today: string,
  soonDays: number
): UpcomingDue[] {
  const rows = new DashboardRepository(db).issuedDueUntil(addDays(today, soonDays))
  const remaining = new InvoiceRepository(db).remainingByInvoice([
    ...new Set(rows.map((r) => r.partyId))
  ])
  return rows
    .map((r) => ({
      invoiceId: r.id,
      invoiceNumber: r.invoiceNumber,
      type: r.type,
      accountPartyId: r.partyId,
      partyName: r.partyName,
      dueDate: r.dueDate,
      dueDateMissing: r.dueDateMissing === 1,
      daysLeft: daysBetween(today, r.dueDate),
      remaining: remaining.get(r.id) ?? 0
    }))
    .filter((d) => d.remaining > 0)
}

/** Aktif ürünlerin stok hareketlerinden türeyen stoku (kritik olsun olmasın). */
export function loadActiveStocks(db: Database.Database): CriticalStockItem[] {
  return new DashboardRepository(db).activeProductStocks()
}

/** Kritik stoktaki ürünler (ürün özeti ve ana sayfayla aynı kural), en çok eksilen önce. */
export function criticalItems(stocks: readonly CriticalStockItem[]): CriticalStockItem[] {
  return stocks
    .filter((s) => isCriticalStock(s.stock, s.criticalLevel))
    .sort(
      (a, b) =>
        a.stock - a.criticalLevel - (b.stock - b.criticalLevel) ||
        a.name.localeCompare(b.name, 'tr')
    )
}

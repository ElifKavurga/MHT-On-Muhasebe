import type { CriticalStockItem } from '@shared/schemas/dashboard'
import { criticalItems, loadActiveStocks } from '../../domain/watchlist'
import type { NotificationRule, RuleFinding } from '../rule'

/**
 * Kritik stok kuralı (FR-17, FR-45). Ürün özeti ve ana sayfayla aynı kural: kritik seviye tanımlıysa
 * (> 0) stok bu seviyede ya da altında, veya stok eksiye düşmüş. Stok hareketlerden türetilir.
 * Önem: stok sıfır veya eksi → kritik; seviyede ya da altında ama artı → uyarı. Stok girince bildirim
 * kendiliğinden kapanır.
 */
export const CRITICAL_STOCK_RULE_CODE = 'CRITICAL_STOCK'

const label = (p: CriticalStockItem): string => (p.code ? `${p.code} · ${p.name}` : p.name)

export function criticalStockFindings(stocks: readonly CriticalStockItem[]): RuleFinding[] {
  return criticalItems(stocks).map((p) => {
    const qty = `${String(p.stock)} ${p.unit}`
    if (p.stock < 0) {
      return {
        severity: 'CRITICAL',
        entityType: 'PRODUCT',
        entityId: p.productId,
        key: String(p.productId),
        title: `Stok eksiye düştü: ${label(p)}`,
        reason: `Stok ${qty}. Eksi stok, kayıtlı girişten fazla çıkış yapıldığını gösterir; alış faturası veya sayım düzeltmesiyle stoğu güncelleyin.${p.criticalLevel > 0 ? ` Kritik seviye ${String(p.criticalLevel)}.` : ''}`
      }
    }
    return {
      severity: p.stock === 0 ? 'CRITICAL' : 'WARNING',
      entityType: 'PRODUCT',
      entityId: p.productId,
      key: String(p.productId),
      title: p.stock === 0 ? `Stok tükendi: ${label(p)}` : `Kritik stok: ${label(p)}`,
      reason: `Stok ${qty}, kritik seviye ${String(p.criticalLevel)}: stok kritik seviyede ya da altında.`
    }
  })
}

export const criticalStockRule: NotificationRule<CriticalStockItem[]> = {
  code: CRITICAL_STOCK_RULE_CODE,
  load: (db) => loadActiveStocks(db),
  evaluate: (stocks) => criticalStockFindings(stocks)
}

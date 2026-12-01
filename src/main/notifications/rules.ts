import type { AnyNotificationRule } from './rule'
import { criticalStockRule } from './rules/critical-stock'
import { invoiceDueRule } from './rules/invoice-due'

/**
 * Uygulamanın uyarı kuralları (S6-A4.2: kritik stok, geciken/yaklaşan vade). Sıra dışı gider ve riskli
 * tahsilat S6-A4.3'te eklenir.
 */
export const NOTIFICATION_RULES: readonly AnyNotificationRule[] = [
  criticalStockRule,
  invoiceDueRule
]

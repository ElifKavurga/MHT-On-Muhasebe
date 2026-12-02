import type { AnyNotificationRule } from './rule'
import { chequeDueRule } from './rules/cheque-due'
import { criticalStockRule } from './rules/critical-stock'
import { invoiceDueRule } from './rules/invoice-due'
import { riskyCollectionRule } from './rules/risky-collection'
import { unusualExpenseRule } from './rules/unusual-expense'

/**
 * Uygulamanın uyarı kuralları: kritik stok, geciken/yaklaşan vade (S6-A4.2), sıra dışı gider ve riskli
 * tahsilat (S6-A4.3), çek/senet vadesi (S7-A4.4).
 */
export const NOTIFICATION_RULES: readonly AnyNotificationRule[] = [
  criticalStockRule,
  invoiceDueRule,
  unusualExpenseRule,
  riskyCollectionRule,
  chequeDueRule
]

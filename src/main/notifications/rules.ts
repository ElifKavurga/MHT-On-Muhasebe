import type { AnyNotificationRule } from './rule'

/**
 * Uygulamanın uyarı kuralları. S6-A4.1'de altyapı kuruldu, liste boş; kurallar S6-A4.2 (kritik stok,
 * geciken/yaklaşan vade) ve S6-A4.3'te (sıra dışı gider, riskli tahsilat) eklenir.
 */
export const NOTIFICATION_RULES: readonly AnyNotificationRule[] = []

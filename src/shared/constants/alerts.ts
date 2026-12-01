/**
 * Uyarı kuralı eşikleri (S6-A4.3, kullanıcı kararı 01.12.2026). Ayarlarda tutulur; ekranı yok
 * (sonra eklenebilir). Geçersiz değer varsayılana döner.
 */

/** Sıra dışı gider: bu ayın alışları önceki N tam ayın ortalamasının yüzde kaçını aşarsa uyarı. */
export const UNUSUAL_EXPENSE_WARN_PCT_KEY = 'alerts.unusual_expense_warn_pct'
export const DEFAULT_UNUSUAL_EXPENSE_WARN_PCT = 150
/** … yüzde kaçını aşarsa kritik. */
export const UNUSUAL_EXPENSE_CRITICAL_PCT_KEY = 'alerts.unusual_expense_critical_pct'
export const DEFAULT_UNUSUAL_EXPENSE_CRITICAL_PCT = 200
/** Karşılaştırılan önceki tam ay sayısı. */
export const UNUSUAL_EXPENSE_MONTHS_KEY = 'alerts.unusual_expense_months'
export const DEFAULT_UNUSUAL_EXPENSE_MONTHS = 3

/** Riskli tahsilat: bu günden fazla gecikmiş alacak riskli sayılır. */
export const RISKY_OVERDUE_DAYS_KEY = 'alerts.risky_overdue_days'
export const DEFAULT_RISKY_OVERDUE_DAYS = 60

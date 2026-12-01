import type Database from 'better-sqlite3'
import type { NotificationEntityType, NotificationSeverity } from '@shared/schemas/notification'

/**
 * Uyarı kuralı altyapısı (FR-47, BR-14). Her kural iki parçadır:
 * - `load`: gereken veriyi okur (yalnızca okur, yazmaz);
 * - `evaluate`: saf fonksiyon; veri + ayarlar + bugün → gerekçeli bulgular.
 * Böylece kuralın mantığı veritabanı olmadan birim testiyle sınanır. Yapay zekâ/istatistik iddiası
 * yoktur; her bulgu hangi eşiğin hangi değerle aşıldığını okunur Türkçeyle söyler.
 */

export interface RuleFinding {
  severity: NotificationSeverity
  /** İlgili kayıt; kayda bağlı olmayan bulguda ikisi de null. */
  entityType: NotificationEntityType | null
  entityId: number | null
  /**
   * Kural içinde koşulu tekil kılan anahtar (ör. ürün kimliği, "2026-11"). Değerlendirici kural koduyla
   * birleştirir; aynı anahtar açık kaldıkça tek bildirim olur.
   */
  key: string
  title: string
  /** Gerekçe: hangi kural, eşik ve değer. Boş olamaz. */
  reason: string
}

export interface RuleContext {
  /** Bugün, Türkiye günü ("YYYY-AA-GG"). */
  today: string
  /** Ayar okuma (yoksa null). */
  setting: (key: string) => string | null
}

export interface NotificationRule<Data> {
  /** Benzersiz kural kodu (ör. "CRITICAL_STOCK"); bildirimde saklanır. */
  code: string
  load: (db: Database.Database, ctx: RuleContext) => Data
  evaluate: (data: Data, ctx: RuleContext) => RuleFinding[]
}

/** Farklı veri türlerindeki kuralları tek listede tutmak için. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- kural listesi farklı Data türleri taşır
export type AnyNotificationRule = NotificationRule<any>

/** Değerlendiricinin sakladığı tekil anahtar: "KOD:anahtar". */
export function dedupeKey(ruleCode: string, findingKey: string): string {
  return `${ruleCode}:${findingKey}`
}

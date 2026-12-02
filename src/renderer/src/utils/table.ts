/**
 * Tablolarda para sütunları sağa hizalanır, haneler alt alta gelir ve satıra bölünmez
 * (`.mht-money`, surfaces.css). Sabit genişlik, milyar TL'lik tutarın tek satırda sığmasını sağlar;
 * daha dar bir sütun gerekiyorsa `width` yayılımdan sonra yazılır.
 */
export const MONEY_COLUMN = { align: 'right', className: 'mht-money', width: 160 } as const

/**
 * AppList için dar sütun genişlikleri (px). Yatay kaydırma olmadığından yalnızca tutar, durum, tarih
 * ve kod gibi dar sütunlara genişlik verilir; metin sütunları kalan yeri paylaşır.
 */
export const LIST_COLUMN_WIDTH = { code: 96, date: 104, status: 88, tag: 140, money: 128 } as const

/** Metin sütunlarının (ad, açıklama) genişliği; sığmayan metin üç noktayla kısalır. */
export const TEXT_COLUMN_WIDTH = 220

/**
 * Yatay kaydırma genişliği: sütun genişliklerinin toplamı (genişliği verilmemiş sütun metin
 * sütunu sayılır). Dar pencerede sütunlar ezilip üst üste binmez, tablo kartın içinde kayar;
 * geniş pencerede tablo yine tüm genişliği doldurur. `max-content` yerine sayı verilir, çünkü
 * `max-content` uzun metni tam genişlikte açar ve üç noktayla kısaltmayı devre dışı bırakır.
 */
export function tableScroll(columns: readonly { width?: number | string }[]): { x: number } {
  return {
    x: columns.reduce(
      (sum, c) => sum + (typeof c.width === 'number' ? c.width : TEXT_COLUMN_WIDTH),
      0
    )
  }
}

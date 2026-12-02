export type NavKey =
  | 'ozet'
  | 'cariler'
  | 'faturalar'
  | 'hizli-satis'
  | 'urun-stok'
  | 'kasa-banka'
  | 'cek-senet'
  | 'raporlar'
  | 'yedekleme'
  | 'denetim'
  | 'ayarlar'

export const NAV_ITEMS: readonly { key: NavKey; label: string }[] = [
  { key: 'ozet', label: 'Özet' },
  { key: 'cariler', label: 'Cariler' },
  { key: 'faturalar', label: 'Faturalar' },
  { key: 'hizli-satis', label: 'Hızlı satış' },
  { key: 'urun-stok', label: 'Ürün/stok' },
  { key: 'kasa-banka', label: 'Kasa/banka' },
  { key: 'cek-senet', label: 'Çek/senet' },
  { key: 'raporlar', label: 'Raporlar' },
  { key: 'yedekleme', label: 'Yedekleme' },
  { key: 'denetim', label: 'Denetim kaydı' },
  { key: 'ayarlar', label: 'Ayarlar' }
]

/** Girişten sonra ve her yeni oturumda açılan varsayılan sayfa (Özet / ana sayfa). */
export const DEFAULT_NAV_KEY: NavKey = 'ozet'

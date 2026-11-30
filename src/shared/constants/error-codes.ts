/** IPC yanıtlarında kullanılan merkezi hata kodları. */
export const AppErrorCode = {
  /** İstek şemaya uymuyor; alan hataları `fieldErrors` içinde. */
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  /** İstenen kayıt yok. */
  NOT_FOUND: 'NOT_FOUND',
  /** Oturum yok veya geçersiz. */
  UNAUTHORIZED: 'UNAUTHORIZED',
  /** Benzersiz olması gereken değer zaten var (ör. fatura numarası, kullanıcı adı). */
  ALREADY_EXISTS: 'ALREADY_EXISTS',
  /** İş kuralı işlemi engelliyor (ör. kapalı dönemde kayıt, yetersiz stok). */
  BUSINESS_RULE: 'BUSINESS_RULE',
  /** Yedek dosyası oluşturulamadı (ör. disk dolu, klasöre yazılamıyor). */
  BACKUP_FAILED: 'BACKUP_FAILED',
  /** Geri yüklenecek yedek doğrulamadan geçmedi (bozuk, değiştirilmiş, yeni sürüm); geri yüklenmez. */
  BACKUP_INVALID: 'BACKUP_INVALID',
  /** Google girişi tamamlanamadı (zaman aşımı, ret, ağ, belirteç); mesaj nedeni söyler. */
  GOOGLE_AUTH_FAILED: 'GOOGLE_AUTH_FAILED',
  /** Beklenmeyen hata; ayrıntı arayüze verilmez. */
  INTERNAL_ERROR: 'INTERNAL_ERROR'
} as const

export type AppErrorCode = (typeof AppErrorCode)[keyof typeof AppErrorCode]

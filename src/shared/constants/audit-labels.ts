import { AUDIT_ACTIONS } from './audit-actions'

/**
 * Denetim kaydı kodlarının Türkçe adları (ekran ve dışa aktarma aynı eşlemeyi kullanır). Bilinmeyen
 * kod olduğu gibi gösterilir.
 */
export const ACTION_LABELS: Readonly<Record<string, string>> = {
  [AUDIT_ACTIONS.LOGIN]: 'Giriş yapıldı',
  [AUDIT_ACTIONS.LOGOUT]: 'Çıkış yapıldı',
  [AUDIT_ACTIONS.PASSWORD_CHANGE]: 'Parola değiştirildi',
  [AUDIT_ACTIONS.PASSWORD_RESET]: 'Parola sıfırlandı',
  [AUDIT_ACTIONS.RECOVERY_CODE_REGENERATE]: 'Kurtarma kodu yenilendi',
  [AUDIT_ACTIONS.ACCOUNT_PARTY_CREATE]: 'Cari oluşturuldu',
  [AUDIT_ACTIONS.ACCOUNT_PARTY_UPDATE]: 'Cari güncellendi',
  [AUDIT_ACTIONS.ACCOUNT_PARTY_ARCHIVE]: 'Cari pasife alındı',
  [AUDIT_ACTIONS.ACCOUNT_PARTY_ACTIVATE]: 'Cari yeniden aktif edildi',
  [AUDIT_ACTIONS.PRODUCT_CREATE]: 'Ürün eklendi',
  [AUDIT_ACTIONS.PRODUCT_UPDATE]: 'Ürün güncellendi',
  [AUDIT_ACTIONS.PRODUCT_ARCHIVE]: 'Ürün pasife alındı',
  [AUDIT_ACTIONS.CASH_ACCOUNT_CREATE]: 'Kasa/banka hesabı oluşturuldu',
  [AUDIT_ACTIONS.CASH_ACCOUNT_UPDATE]: 'Kasa/banka hesabı güncellendi',
  [AUDIT_ACTIONS.CASH_ACCOUNT_ARCHIVE]: 'Kasa/banka hesabı pasife alındı',
  [AUDIT_ACTIONS.CATEGORY_CREATE]: 'Kategori eklendi',
  [AUDIT_ACTIONS.CATEGORY_UPDATE]: 'Kategori güncellendi',
  [AUDIT_ACTIONS.CATEGORY_ARCHIVE]: 'Kategori pasife alındı',
  [AUDIT_ACTIONS.UNIT_CREATE]: 'Birim eklendi',
  [AUDIT_ACTIONS.UNIT_UPDATE]: 'Birim güncellendi',
  [AUDIT_ACTIONS.UNIT_ARCHIVE]: 'Birim pasife alındı',
  [AUDIT_ACTIONS.WAREHOUSE_CREATE]: 'Depo eklendi',
  [AUDIT_ACTIONS.WAREHOUSE_UPDATE]: 'Depo güncellendi',
  [AUDIT_ACTIONS.WAREHOUSE_ARCHIVE]: 'Depo pasife alındı',
  [AUDIT_ACTIONS.COMPANY_INFO_UPDATE]: 'Firma bilgileri güncellendi',
  [AUDIT_ACTIONS.INVOICE_CREATE]: 'Fatura oluşturuldu',
  [AUDIT_ACTIONS.INVOICE_CANCEL]: 'Fatura iptal edildi',
  [AUDIT_ACTIONS.INVOICE_DRAFT_CREATE]: 'Taslak fatura oluşturuldu',
  [AUDIT_ACTIONS.INVOICE_DRAFT_UPDATE]: 'Taslak fatura güncellendi',
  [AUDIT_ACTIONS.INVOICE_APPROVE]: 'Taslak fatura onaylandı',
  [AUDIT_ACTIONS.COLLECTION_CREATE]: 'Tahsilat alındı',
  [AUDIT_ACTIONS.PAYMENT_CREATE]: 'Ödeme yapıldı',
  [AUDIT_ACTIONS.CASH_TRANSFER]: 'Hesaplar arası virman yapıldı',
  [AUDIT_ACTIONS.CHEQUE_CREATE]: 'Çek/senet kaydı eklendi',
  [AUDIT_ACTIONS.CHEQUE_TRANSITION]: 'Çek/senet durumu değiştirildi',
  [AUDIT_ACTIONS.PRICE_LIST_SAVE]: 'Fiyat listesi kaydedildi',
  [AUDIT_ACTIONS.PRICE_BULK_UPDATE]: 'Toplu fiyat güncellendi',
  [AUDIT_ACTIONS.INCOME_EXPENSE_CREATE]: 'Gelir/gider kaydı eklendi',
  [AUDIT_ACTIONS.INCOME_EXPENSE_CANCEL]: 'Gelir/gider kaydı iptal edildi',
  [AUDIT_ACTIONS.INVOICE_PAYMENT_CREATE]: 'Fatura tahsilatı veya ödemesi girildi',
  [AUDIT_ACTIONS.BACKUP_MANUAL_CREATE]: 'Elle yedek alındı',
  [AUDIT_ACTIONS.BACKUP_FOLDER_SAVE]: 'Yedek klasöre kaydedildi',
  [AUDIT_ACTIONS.BACKUP_RESTORE]: 'Yedekten geri yüklendi',
  [AUDIT_ACTIONS.GOOGLE_CONNECT]: 'Google hesabı bağlandı',
  [AUDIT_ACTIONS.GOOGLE_DISCONNECT]: 'Google bağlantısı kesildi',
  [AUDIT_ACTIONS.LIST_EXPORT]: 'Liste dışa aktarıldı',
  [AUDIT_ACTIONS.DOCUMENT_PDF_SAVE]: 'Belge PDF olarak kaydedildi',
  [AUDIT_ACTIONS.INVOICE_RETURN_CREATE]: 'İade faturası kesildi',
  [AUDIT_ACTIONS.IMPORT_COMMIT]: 'Excel dosyasından içe aktarıldı'
}

export const ENTITY_TYPE_LABELS: Readonly<Record<string, string>> = {
  AccountParty: 'Cari',
  Import: 'İçe aktarma',
  Product: 'Ürün',
  CashAccount: 'Kasa/banka hesabı',
  CashMovement: 'Kasa/banka hareketi',
  IncomeExpense: 'Gelir/gider kaydı',
  Cheque: 'Çek/senet',
  PriceList: 'Fiyat listesi',
  Invoice: 'Fatura',
  Payment: 'Fatura ödemesi',
  Category: 'Kategori',
  Unit: 'Birim',
  Warehouse: 'Depo',
  Company: 'Firma',
  User: 'Kullanıcı',
  Backup: 'Yedek',
  BackupLog: 'Yedek',
  Google: 'Google',
  Export: 'Dışa aktarma',
  Document: 'Belge',
  Setting: 'Ayar'
}

export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action
}

export function entityTypeLabel(entityType: string | null): string {
  if (!entityType) return ''
  return ENTITY_TYPE_LABELS[entityType] ?? entityType
}

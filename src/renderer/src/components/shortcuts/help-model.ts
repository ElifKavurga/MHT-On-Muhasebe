import { NAV_ITEMS } from '@renderer/components/layout/nav-items'
import { SHORTCUTS } from '@renderer/shortcuts'

/** F1 penceresinin satırları; tuş metinleri merkezi kısayol dosyasından okunur. */
export const SHORTCUT_HELP: readonly { keys: string; action: string }[] = [
  { keys: SHORTCUTS.search, action: 'Cari, fatura, ürün veya sayfa ara' },
  { keys: SHORTCUTS.newRecord, action: 'Açık listede yeni kayıt' },
  {
    keys: SHORTCUTS.modules,
    action: `Sayfaya geç: ${NAV_ITEMS.slice(0, 9)
      .map((item, i) => `${String(i + 1)} ${item.label}`)
      .join(', ')}`
  },
  { keys: SHORTCUTS.save, action: 'Açık formu kaydet (faturada taslak olarak)' },
  { keys: SHORTCUTS.confirm, action: 'Yeni faturayı kaydet ve onayla' },
  { keys: SHORTCUTS.close, action: 'Pencereyi kapat' },
  { keys: 'Enter', action: 'Seçili satırın ayrıntısını aç; barkod alanında ürünü ekle' },
  { keys: SHORTCUTS.print, action: 'Yazdırma önizlemesi' },
  { keys: SHORTCUTS.printPdf, action: 'PDF olarak kaydet' },
  { keys: SHORTCUTS.toggleMenu, action: 'Sol menüyü daralt veya aç' },
  {
    keys: `${SHORTCUTS.previousRecord} / ${SHORTCUTS.nextRecord}`,
    action: 'Denetim kaydı ayrıntısında önceki / sonraki kayıt'
  },
  { keys: SHORTCUTS.help, action: 'Bu pencere' }
]

export const HELP_NOTES: readonly string[] = [
  'Listede satıra tıklayınca ayrıntı açılır; diğer işlemler satırın sağındaki ⋯ menüsünde veya ayrıntı penceresindedir.',
  'Finansal kayıtlar silinmez; iptal veya ters kayıtla düzeltilir.',
  'Sorun bildirmek için üst çubuktaki “Hatayı bildir” simgesini kullanın.'
]

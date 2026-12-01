import type { PrintDocumentRequest } from '@shared/schemas/print'

export {
  PDF_FAILED_MESSAGE,
  PREVIEW_FAILED_MESSAGE,
  type PrintActionResult,
  openPreview,
  savePdf
} from '@renderer/components/print/print-actions'

export const TEST_PAGE_REQUEST: PrintDocumentRequest = { document: 'test-page' }

export const PRINT_HELP =
  'Deneme sayfası firma bilgilerinizle A4 olarak hazırlanır. Önizleme penceresinin Dosya menüsünden yazdırabilir (Ctrl+P) veya PDF olarak kaydedebilirsiniz (Ctrl+S).'

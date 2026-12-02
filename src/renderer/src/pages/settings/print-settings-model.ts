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
  'Deneme sayfası firma bilgilerinizle A4 olarak hazırlanır. Önizleme penceresinde Ctrl+P ile yazdırabilir, Ctrl+S ile PDF olarak kaydedebilirsiniz. Bu ekranda Ctrl+P önizlemeyi, Ctrl+Shift+P PDF kaydını açar.'

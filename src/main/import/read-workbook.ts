import ExcelJS from 'exceljs'
import { IMPORT_MAX_COLUMNS, IMPORT_MAX_ROWS } from '@shared/schemas/import-read'
import { AppError } from '../errors/app-error'

export interface ParsedWorkbook {
  sheetName: string
  headers: string[]
  /** Veri satırları (boş satırlar atlanmış); her satır başlık sayısı kadar metin hücresi. */
  rows: string[][]
  /** Her veri satırının dosyadaki (Excel) satır numarası; boş satırlar atlandığı için rows ile aynı sırada. */
  rowNumbers: number[]
}

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024
export const IMPORT_READ_FAILED =
  'Dosya okunamadı. Excel çalışma kitabı (.xlsx) olduğundan ve şifresiz olduğundan emin olun.'

const pad = (n: number): string => String(n).padStart(2, '0')

/** Hücre değerini düz metne çevirir; formülde sonucu, zengin metinde düz metni alır. */
export function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) {
    return `${String(value.getUTCFullYear())}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`
  }
  if (typeof value === 'object') {
    if ('result' in value) return cellText(value.result)
    if ('richText' in value)
      return value.richText
        .map((r) => r.text)
        .join('')
        .trim()
    if ('text' in value) return cellText(value.text)
    if ('error' in value) return ''
    return ''
  }
  return String(value).trim()
}

/**
 * .xlsx içeriğini okur: "Şablon" sayfası varsa o, yoksa ilk sayfa. İlk satır başlıktır; sondaki boş
 * sütunlar ve tamamen boş satırlar atılır. Boyut/satır sınırı aşılırsa anlaşılır hata verir.
 */
export async function parseImportWorkbook(buffer: Buffer): Promise<ParsedWorkbook> {
  if (buffer.length > IMPORT_MAX_BYTES) {
    throw AppError.businessRule(
      'Dosya 5 MB sınırından büyük. Satırları bölüp ayrı dosyalarla deneyin.'
    )
  }
  const workbook = new ExcelJS.Workbook()
  try {
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer)
  } catch {
    throw AppError.businessRule(IMPORT_READ_FAILED)
  }
  const sheet = workbook.getWorksheet('Şablon') ?? workbook.worksheets[0]
  if (!sheet) throw AppError.businessRule('Dosyada sayfa yok.')

  const headerCells = sheet.getRow(1)
  let width = Math.min(headerCells.cellCount, IMPORT_MAX_COLUMNS + 1)
  const headers: string[] = []
  for (let c = 1; c <= width; c++) headers.push(cellText(headerCells.getCell(c).value))
  while (headers.length > 0 && headers[headers.length - 1] === '') headers.pop()
  width = headers.length
  if (width === 0) {
    throw AppError.businessRule(
      'İlk satırda sütun başlıkları bulunamadı. Şablondaki başlıkları kullanın.'
    )
  }
  if (width > IMPORT_MAX_COLUMNS) {
    throw AppError.businessRule(`Dosyada en fazla ${String(IMPORT_MAX_COLUMNS)} sütun olabilir.`)
  }

  const rows: string[][] = []
  const rowNumbers: number[] = []
  for (let r = 2; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r)
    const cells = headers.map((_, i) => cellText(row.getCell(i + 1).value))
    if (cells.every((c) => c === '')) continue
    rows.push(cells)
    rowNumbers.push(r)
    if (rows.length > IMPORT_MAX_ROWS) {
      throw AppError.businessRule(
        `Dosyada en fazla ${String(IMPORT_MAX_ROWS)} satır olabilir. Satırları bölüp ayrı dosyalarla deneyin.`
      )
    }
  }
  if (rows.length === 0) {
    throw AppError.businessRule(
      'Başlık satırının altında veri yok. Satırları 2. satırdan başlayarak yazın.'
    )
  }
  return { sheetName: sheet.name, headers, rows, rowNumbers }
}

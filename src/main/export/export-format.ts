import ExcelJS from 'exceljs'

/** Sütun türü: biçimlendirme ve Excel hücre türü buna göre seçilir. */
export type ExportColumnType = 'text' | 'date' | 'money' | 'number'

export interface ExportColumn<Row> {
  header: string
  type: ExportColumnType
  /**
   * Hücre değeri: text → metin; money → kuruş (tam sayı); number → sayı; date → ISO tarih
   * ("2026-11-30" veya tam zaman). Boş hücre için null.
   */
  value: (row: Row) => string | number | null
  /** Excel sütun genişliği (karakter); verilmezse başlığa ve türe göre. */
  width?: number
}

/** Kuruştan TL'ye (sayı); kayan nokta hatası 2 basamağa yuvarlanarak giderilir. */
export function kurusToTl(kurus: number): number {
  return Math.round(kurus) / 100
}

/** ISO tarihi (yerel gün) Date'e çevirir; saat kısmı yoksa yerel gece yarısı. */
export function parseExportDate(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  const date = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * Excel tarihi saat dilimi taşımaz; exceljs Date'i UTC olarak yazar. Yerel gün/saat aynen görünsün
 * diye yerel bileşenler UTC olarak kurulur (yoksa Türkiye'de gece yarısı bir önceki güne kayar).
 */
export function toExcelDate(local: Date): Date {
  return new Date(
    Date.UTC(
      local.getFullYear(),
      local.getMonth(),
      local.getDate(),
      local.getHours(),
      local.getMinutes(),
      local.getSeconds()
    )
  )
}

const pad = (n: number): string => String(n).padStart(2, '0')

/** Türkçe gün biçimi: 30.11.2026. */
export function formatTrDate(date: Date): string {
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${String(date.getFullYear())}`
}

/** CSV için para: 1234,56 (binlik ayırıcı yok; Türkçe Excel sayı olarak okur). */
export function formatCsvMoney(kurus: number): string {
  const negative = kurus < 0
  const abs = Math.abs(Math.round(kurus))
  const text = `${String(Math.floor(abs / 100))},${pad(abs % 100)}`
  return negative ? `-${text}` : text
}

/**
 * Formül enjeksiyonu: =, +, -, @ (ve sekme/satır başı) ile başlayan metin hücreleri tablo
 * programında formül sayılabilir; başına tek tırnak eklenerek düz metin yapılır.
 */
export function escapeFormula(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
}

function csvField(text: string): string {
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function csvCell<Row>(column: ExportColumn<Row>, row: Row): string {
  const value = column.value(row)
  if (value === null) return ''
  switch (column.type) {
    case 'money':
      return formatCsvMoney(Number(value))
    case 'number':
      return String(value).replace('.', ',')
    case 'date': {
      const date = parseExportDate(String(value))
      return date ? formatTrDate(date) : ''
    }
    case 'text':
      return csvField(escapeFormula(String(value)))
  }
}

/** CSV: UTF-8 BOM, ";" ayırıcı, CRLF (Türkçe Excel'in doğrudan açabildiği biçim). */
export function toCsv<Row>(columns: readonly ExportColumn<Row>[], rows: readonly Row[]): Buffer {
  const lines = [columns.map((c) => csvField(escapeFormula(c.header))).join(';')]
  for (const row of rows) lines.push(columns.map((c) => csvCell(c, row)).join(';'))
  return Buffer.concat([
    Buffer.from([0xef, 0xbb, 0xbf]),
    Buffer.from(`${lines.join('\r\n')}\r\n`, 'utf8')
  ])
}

export const MONEY_FORMAT = '#,##0.00 "₺"'
export const DATE_FORMAT = 'dd.mm.yyyy'
export const NUMBER_FORMAT = '#,##0.##'

function defaultWidth(column: ExportColumn<unknown>): number {
  const base = { text: 24, date: 12, money: 16, number: 10 }[column.type]
  return Math.max(base, column.header.length + 2)
}

/**
 * .xlsx: para sayı olarak (TL, ₺ biçimi), tarih gerçek Excel tarihi (gg.aa.yyyy), metin düz metin
 * hücresi (formül olarak yazılmaz; gerçek Excel'de denendi). Başlık kalın ve dondurulmuş, süzgeç açık.
 */
export async function toXlsx<Row>(
  columns: readonly ExportColumn<Row>[],
  rows: readonly Row[],
  sheetName: string
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'MHT Ön Muhasebe'
  const sheet = workbook.addWorksheet(sheetName.slice(0, 31), {
    views: [{ state: 'frozen', ySplit: 1 }]
  })
  sheet.columns = columns.map((c) => ({
    header: c.header,
    width: c.width ?? defaultWidth(c as ExportColumn<unknown>),
    style:
      c.type === 'money'
        ? { numFmt: MONEY_FORMAT }
        : c.type === 'date'
          ? { numFmt: DATE_FORMAT }
          : c.type === 'number'
            ? { numFmt: NUMBER_FORMAT }
            : {}
  }))
  sheet.getRow(1).font = { bold: true }
  for (const row of rows) {
    sheet.addRow(
      columns.map((c) => {
        const value = c.value(row)
        if (value === null) return null
        switch (c.type) {
          case 'money':
            return kurusToTl(Number(value))
          case 'number':
            return Number(value)
          case 'date': {
            const date = parseExportDate(String(value))
            return date ? toExcelDate(date) : null
          }
          case 'text':
            // Metin hücresi olarak yazılır (exceljs dizeyi formüle çevirmez); Excel "=" ile başlasa
            // da çalıştırmaz. Kaçırma yapılmaz, yoksa başa eklenen tırnak hücrede görünürdü.
            return String(value)
        }
      })
    )
  }
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } }
  return Buffer.from(await workbook.xlsx.writeBuffer())
}

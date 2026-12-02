import ExcelJS from 'exceljs'
import { IMPORT_TEMPLATES, type ImportTemplateKind } from '@shared/constants/import-templates'

const REQUIRED_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFDCE6FF' }
}

/**
 * Şablon çalışma kitabı: "Şablon" (yalnızca başlıklar; içe aktarma bu sayfayı okur), "Örnek" (iki
 * dolu satır, içe aktarılmaz) ve "Açıklama" (sütun kuralları). Kod/telefon gibi sütunlar metin
 * biçimindedir; Excel baştaki sıfırı silmesin diye.
 */
export async function buildImportTemplate(kind: ImportTemplateKind): Promise<Buffer> {
  const spec = IMPORT_TEMPLATES[kind]
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'MHT Ön Muhasebe'

  const template = workbook.addWorksheet('Şablon', { views: [{ state: 'frozen', ySplit: 1 }] })
  template.columns = spec.columns.map((c) => ({
    header: c.header,
    width: Math.max(16, c.header.length + 4)
  }))
  spec.columns.forEach((c, i) => {
    const cell = template.getCell(1, i + 1)
    cell.font = { bold: true }
    if (c.required) cell.fill = REQUIRED_FILL
    if (typeof c.examples[0] === 'string') template.getColumn(i + 1).numFmt = '@'
  })

  const sample = workbook.addWorksheet('Örnek', { views: [{ state: 'frozen', ySplit: 1 }] })
  sample.columns = template.columns.map((c) => ({ header: String(c.header), width: c.width }))
  sample.getRow(1).font = { bold: true }
  for (const n of [0, 1] as const) sample.addRow(spec.columns.map((c) => c.examples[n]))

  const help = workbook.addWorksheet('Açıklama')
  help.columns = [
    { header: 'Sütun', width: 18 },
    { header: 'Zorunlu mu', width: 12 },
    { header: 'Kural', width: 80 }
  ]
  help.getRow(1).font = { bold: true }
  for (const c of spec.columns) help.addRow([c.header, c.required ? 'Evet' : 'Hayır', c.rule])
  help.addRow([])
  for (const note of spec.notes) help.addRow([note])

  return Buffer.from(await workbook.xlsx.writeBuffer())
}

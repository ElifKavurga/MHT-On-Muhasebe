import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { IMPORT_MAX_COLUMNS } from '@shared/schemas/import-read'
import { cellText, IMPORT_MAX_BYTES, parseImportWorkbook } from './read-workbook'

/** S9-A4.1: dosya sınırları ve hücre türleri. */

async function workbook(build: (wb: ExcelJS.Workbook) => void): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  build(wb)
  return Buffer.from(await wb.xlsx.writeBuffer())
}

describe('içe aktarma dosyası sınırları', () => {
  it('5 MB üstü dosya açılmadan reddedilir', async () => {
    await expect(parseImportWorkbook(Buffer.alloc(IMPORT_MAX_BYTES + 1))).rejects.toThrow(
      /5 MB sınırından büyük/
    )
  })

  it('sayfasız dosya reddedilir', async () => {
    await expect(parseImportWorkbook(await workbook(() => undefined))).rejects.toThrow(
      /Dosyada sayfa yok/
    )
  })

  it('sütun sınırı aşılırsa reddedilir', async () => {
    const buffer = await workbook((wb) => {
      const sheet = wb.addWorksheet('Sayfa1')
      const headers = Array.from({ length: IMPORT_MAX_COLUMNS + 1 }, (_, i) => `S${String(i)}`)
      sheet.addRow(headers)
      sheet.addRow(headers)
    })
    await expect(parseImportWorkbook(buffer)).rejects.toThrow(/sütun olabilir/)
  })

  it('formülde sonuç, zengin metinde düz metin, bağlantıda yazı, hatalı hücrede boş okunur', () => {
    expect(cellText({ formula: 'A1', result: 12 })).toBe('12')
    expect(cellText({ richText: [{ text: ' Ka' }, { text: 'lem ' }] })).toBe('Kalem')
    expect(cellText({ text: 'site', hyperlink: 'https://ornek.com' })).toBe('site')
    expect(cellText({ error: '#DIV/0!' })).toBe('')
    expect(cellText(new Date(Date.UTC(2026, 0, 5)))).toBe('2026-01-05')
  })
})

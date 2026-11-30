import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import {
  DATE_FORMAT,
  type ExportColumn,
  MONEY_FORMAT,
  escapeFormula,
  formatCsvMoney,
  formatTrDate,
  kurusToTl,
  parseExportDate,
  toCsv,
  toXlsx
} from './export-format'

interface Row {
  name: string | null
  amount: number
  qty: number
  day: string | null
}

const columns: ExportColumn<Row>[] = [
  { header: 'Ad', type: 'text', value: (r) => r.name },
  { header: 'Tutar', type: 'money', value: (r) => r.amount },
  { header: 'Miktar', type: 'number', value: (r) => r.qty },
  { header: 'Tarih', type: 'date', value: (r) => r.day }
]

const rows: Row[] = [
  { name: 'Yılmaz; Ticaret "A.Ş."', amount: 123456, qty: 3, day: '2026-11-30' },
  { name: '=HYPERLINK("http://x")', amount: -5, qty: 0, day: null },
  { name: null, amount: 0, qty: 1.5, day: '2026-01-01T09:30:00.000Z' }
]

describe('para ve tarih dönüşümü', () => {
  it('kuruştan TL’ye (sayı) kayan nokta hatası olmadan', () => {
    expect(kurusToTl(123456)).toBe(1234.56)
    expect(kurusToTl(10)).toBe(0.1)
    expect(kurusToTl(-5)).toBe(-0.05)
    expect(kurusToTl(0)).toBe(0)
  })

  it('CSV para metni: virgüllü, binlik ayırıcısız, negatif', () => {
    expect(formatCsvMoney(123456)).toBe('1234,56')
    expect(formatCsvMoney(5)).toBe('0,05')
    expect(formatCsvMoney(-5)).toBe('-0,05')
    expect(formatCsvMoney(100000000)).toBe('1000000,00')
  })

  it('Türkçe tarih; yalnızca gün olan tarih yerel güne düşer', () => {
    expect(formatTrDate(parseExportDate('2026-11-30') as Date)).toBe('30.11.2026')
    expect(parseExportDate('geçersiz')).toBeNull()
  })
})

describe('formül enjeksiyonu', () => {
  it.each(['=1+1', '+90 555', '-5', '@SUM(A1)', '\t=x', '\r=x'])('%j başına tırnak alır', (v) => {
    expect(escapeFormula(v)).toBe(`'${v}`)
  })
  it('normal metin değişmez', () => {
    expect(escapeFormula('Ali 5-6')).toBe('Ali 5-6')
  })
})

describe('CSV', () => {
  const text = toCsv(columns, rows)

  it('UTF-8 BOM, ";" ayırıcı, CRLF; Türkçe karakter bozulmaz', () => {
    expect([...text.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    const body = text.subarray(3).toString('utf8')
    expect(body.split('\r\n')[0]).toBe('Ad;Tutar;Miktar;Tarih')
    expect(body.endsWith('\r\n')).toBe(true)
    expect(body).toContain('Yılmaz')
  })

  it('ayırıcı/tırnak içeren metin tırnaklanır; para, sayı, tarih Türkçe biçimde; boş hücre boş', () => {
    const lines = text.subarray(3).toString('utf8').split('\r\n')
    expect(lines[1]).toBe('"Yılmaz; Ticaret ""A.Ş.""";1234,56;3;30.11.2026')
    expect(lines[3]).toBe(';0,00;1,5;01.01.2026')
  })

  it('formülle başlayan hücre kaçırılır', () => {
    const lines = text.subarray(3).toString('utf8').split('\r\n')
    expect(lines[2]).toBe(`"'=HYPERLINK(""http://x"")";-0,05;0;`)
  })
})

describe('.xlsx', () => {
  async function read(buffer: Buffer): Promise<ExcelJS.Worksheet> {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buffer as unknown as ArrayBuffer)
    const sheet = wb.worksheets[0]
    if (!sheet) throw new Error('sayfa yok')
    return sheet
  }

  it('geri okununca değerler ve türler doğru: para TL sayı, tarih aynı gün, metin formül değil', async () => {
    const sheet = await read(await toXlsx(columns, rows, 'Cariler'))
    expect(sheet.name).toBe('Cariler')
    expect(sheet.getRow(1).values).toEqual([undefined, 'Ad', 'Tutar', 'Miktar', 'Tarih'])
    expect(sheet.getRow(1).font.bold).toBe(true)
    expect(sheet.rowCount).toBe(4)

    const r2 = sheet.getRow(2)
    expect(r2.getCell(1).value).toBe('Yılmaz; Ticaret "A.Ş."')
    expect(r2.getCell(2).value).toBe(1234.56)
    expect(r2.getCell(2).numFmt).toBe(MONEY_FORMAT)
    expect(r2.getCell(3).value).toBe(3)
    const day = r2.getCell(4).value as Date
    expect(day.toISOString().slice(0, 10)).toBe('2026-11-30')
    expect(r2.getCell(4).numFmt).toBe(DATE_FORMAT)

    const r3 = sheet.getRow(3)
    expect(r3.getCell(1).type).toBe(ExcelJS.ValueType.String)
    // Metin hücresi: formül değil, olduğu gibi (başına tırnak eklenmez).
    expect(r3.getCell(1).value).toBe('=HYPERLINK("http://x")')
    expect(r3.getCell(1).formula).toBeUndefined()
    expect(r3.getCell(2).value).toBe(-0.05)
    expect(r3.getCell(4).value).toBeNull()

    expect(sheet.getRow(4).getCell(1).value).toBeNull()
    expect(sheet.getRow(4).getCell(3).value).toBe(1.5)
  })

  it('başlık dondurulmuş ve süzgeç açık; 31 karakterden uzun sayfa adı kısaltılır', async () => {
    const sheet = await read(await toXlsx(columns, [], 'Çok uzun bir sayfa adı olan liste deneme'))
    expect(sheet.name.length).toBeLessThanOrEqual(31)
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 })
    expect(sheet.autoFilter).toBeTruthy()
  })
})

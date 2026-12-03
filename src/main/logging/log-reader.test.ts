import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FileLogger } from './file-logger'
import { formatLogLine, readRecentLogLines } from './log-reader'

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-log-reader-'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

function entry(message: string, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    ts: '2026-12-03T10:00:00.000Z',
    level: 'ERROR',
    module: 'ipc',
    message,
    ...extra
  })
}

describe('readRecentLogLines', () => {
  it('günlükçünün yazdığını okunur biçime çevirir', () => {
    const logger = new FileLogger({ dir, now: () => new Date('2026-12-03T10:00:00.000Z') })
    logger.forModule('ipc').error('İşleyici hatası: x:y', {
      code: 'INTERNAL_ERROR',
      error: new TypeError('gizli ayrıntı')
    })
    expect(readRecentLogLines(dir, 10)).toEqual([
      '2026-12-03T10:00:00.000Z ERROR ipc: İşleyici hatası: x:y [INTERNAL_ERROR] (TypeError)'
    ])
  })

  it('en yeni satırları eskiden yeniye verir; dosyalar tarih ve sıra numarasına göre', () => {
    writeFileSync(join(dir, 'mht-2026-12-02.log'), `${entry('a')}\n${entry('b')}\n`)
    writeFileSync(join(dir, 'mht-2026-12-03.log'), `${entry('c')}\n`)
    writeFileSync(join(dir, 'mht-2026-12-03.10.log'), `${entry('e')}\n`)
    writeFileSync(join(dir, 'mht-2026-12-03.2.log'), `${entry('d')}\n`)
    writeFileSync(join(dir, 'baska.txt'), entry('günlük değil'))
    const messages = readRecentLogLines(dir, 4).map((l) => l.split(': ')[1])
    expect(messages).toEqual(['b', 'c', 'd', 'e'])
  })

  it('klasör yoksa boş döner', () => {
    expect(readRecentLogLines(join(dir, 'yok'), 10)).toEqual([])
  })
})

describe('formatLogLine', () => {
  it('bozuk ya da beklenmeyen satırı atar', () => {
    expect(formatLogLine('düz metin: Ahmet 1.250 TL')).toBeNull()
    expect(formatLogLine('null')).toBeNull()
    expect(formatLogLine(entry('x', { level: 'DEBUG' }))).toBeNull()
    expect(formatLogLine(entry('x', { ts: 'dün' }))).toBeNull()
  })

  it('bilinmeyen alanları almaz, mesaja kaçmış yol ve e-postayı siler', () => {
    const line = formatLogLine(
      entry('C:\\Users\\biri\\mht.db okunamadı biri@ornek.com', {
        stack: 'gizli',
        musteri: 'Ahmet',
        code: 'küçük harf'
      })
    )
    expect(line).toBe('2026-12-03T10:00:00.000Z ERROR ipc: [yol] okunamadı [e-posta]')
  })
})

describe('eski günlük satırları', () => {
  it('önceki sürümün yazdığı belge adı rapora girmez (S9-A3.3)', () => {
    expect(formatLogLine(entry('Cari ekstre Ahmet Yılmaz PDF olarak kaydedildi'))).toBe(
      '2026-12-03T10:00:00.000Z ERROR ipc: PDF kaydedildi'
    )
  })
})

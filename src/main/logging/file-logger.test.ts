import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FileLogger, sanitizeMessage } from './file-logger'

let dir: string
let clock: Date

const at = (iso: string): void => {
  clock = new Date(iso)
}
const make = (options: { maxBytes?: number; retentionDays?: number } = {}): FileLogger =>
  new FileLogger({ dir, now: () => clock, ...options })
const files = (): string[] => readdirSync(dir).sort()
const lines = (file: string): Record<string, unknown>[] =>
  readFileSync(join(dir, file), 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as Record<string, unknown>)

beforeEach(() => {
  dir = join(mkdtempSync(join(tmpdir(), 'mht-log-test-')), 'logs')
  at('2026-11-04T10:00:00.000Z')
})

afterEach(() => {
  rmSync(join(dir, '..'), { recursive: true, force: true })
})

describe('FileLogger', () => {
  it('klasörü oluşturur ve UTC ISO zaman damgalı satır yazar', () => {
    make().forModule('ipc').info('Başladı')
    expect(files()).toEqual(['mht-2026-11-04.log'])
    expect(lines('mht-2026-11-04.log')).toEqual([
      { ts: '2026-11-04T10:00:00.000Z', level: 'INFO', module: 'ipc', message: 'Başladı' }
    ])
  })

  it('seviye ve genel hata kodunu yazar', () => {
    const log = make().forModule('db')
    log.warn('Yavaş sorgu', { code: 'SLOW_QUERY' })
    log.error('Hata', { code: 'INTERNAL_ERROR' })
    expect(lines('mht-2026-11-04.log').map((e) => [e['level'], e['code']])).toEqual([
      ['WARN', 'SLOW_QUERY'],
      ['ERROR', 'INTERNAL_ERROR']
    ])
  })

  it('hata nesnesinden yalnızca tür ve kodu yazar; mesaj ve yığın yazılmaz', () => {
    const err = Object.assign(new TypeError('parola=Gizli123 C:\\Users\\Elif\\musteri.db'), {
      code: 'SQLITE_CONSTRAINT'
    })
    make().forModule('db').error('Yazılamadı', { error: err })
    const raw = readFileSync(join(dir, 'mht-2026-11-04.log'), 'utf8')
    expect(raw).not.toContain('Gizli123')
    expect(raw).not.toContain('musteri')
    expect(raw).not.toContain('Users')
    expect(raw).not.toContain(' at ')
    expect(lines('mht-2026-11-04.log')[0]).toMatchObject({
      code: 'SQLITE_CONSTRAINT',
      errorName: 'TypeError'
    })
  })

  it('geçersiz biçimli kod ve modül adını yazmaz', () => {
    const log = make().forModule('kötü modül\n')
    log.error('x', { code: 'ahmet@firma.com' })
    const entry = lines('mht-2026-11-04.log')[0]
    expect(entry).toMatchObject({ module: 'unknown' })
    expect(entry).not.toHaveProperty('code')
  })

  it('boyut aşılınca aynı günün sonraki dosyasına geçer', () => {
    const log = make({ maxBytes: 200 }).forModule('t')
    for (let i = 0; i < 8; i++) log.info(`satır ${i}`)
    const names = files()
    expect(names).toContain('mht-2026-11-04.log')
    expect(names).toContain('mht-2026-11-04.1.log')
    expect(names.reduce((n, f) => n + lines(f).length, 0)).toBe(8)
  })

  it('yeniden başlatınca günün son dosyasından devam eder', () => {
    make({ maxBytes: 200 }).forModule('t').info('a'.repeat(190))
    make({ maxBytes: 200 }).forModule('t').info('b')
    expect(files()).toEqual(['mht-2026-11-04.1.log', 'mht-2026-11-04.log'])
    expect(lines('mht-2026-11-04.1.log')[0]).toMatchObject({ message: 'b' })
  })

  it('gün değişince yeni dosyaya yazar', () => {
    const log = make().forModule('t')
    log.info('dün')
    at('2026-11-05T00:00:01.000Z')
    log.info('bugün')
    expect(files()).toEqual(['mht-2026-11-04.log', 'mht-2026-11-05.log'])
  })

  it('saklama süresinden eski dosyaları siler, yenileri ve ilgisizleri korur', () => {
    mkdirSync(dir, { recursive: true })
    for (const name of [
      'mht-2026-10-27.log',
      'mht-2026-10-28.log',
      'mht-2026-10-29.1.log',
      'mht-2026-10-30.log',
      'notlar.txt'
    ]) {
      writeFileSync(join(dir, name), 'x')
    }
    make({ retentionDays: 7 }).forModule('t').info('x')
    expect(files()).toEqual([
      'mht-2026-10-29.1.log',
      'mht-2026-10-30.log',
      'mht-2026-11-04.log',
      'notlar.txt'
    ])
  })

  it('yazma hatasında fırlatmaz', () => {
    mkdirSync(join(dir, '..'), { recursive: true })
    writeFileSync(join(dir, '..', 'dosya'), 'x')
    const log = new FileLogger({ dir: join(dir, '..', 'dosya', 'alt'), now: () => clock })
    expect(() => {
      log.forModule('t').error('x')
    }).not.toThrow()
  })
})

describe('sanitizeMessage', () => {
  it('Windows, POSIX ve ağ yollarını siler', () => {
    expect(sanitizeMessage('Açılamadı C:\\Users\\Elif\\a.db tamam')).toBe('Açılamadı [yol] tamam')
    expect(sanitizeMessage('Açılamadı /home/elif/a.db')).toBe('Açılamadı [yol]')
    expect(sanitizeMessage('Açılamadı \\\\sunucu\\paylasim\\a.db')).toBe('Açılamadı [yol]')
  })

  it('e-posta adresini siler', () => {
    expect(sanitizeMessage('Gönderilemedi ahmet@firma.com')).toBe('Gönderilemedi [e-posta]')
  })

  it('satır sonlarını tek boşluğa indirir ve uzunluğu sınırlar', () => {
    expect(sanitizeMessage('a\nb\r\nc')).toBe('a b c')
    expect(sanitizeMessage('x'.repeat(500))).toHaveLength(200)
  })

  it('kanal adı gibi kısa metinleri bozmaz', () => {
    expect(sanitizeMessage('İşleyici hatası: app:ping')).toBe('İşleyici hatası: app:ping')
  })
})

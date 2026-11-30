import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  type RestoreMarker,
  markerPath,
  readRestoreMarker,
  removeRestoreMarker,
  replaceDatabaseFile,
  writeRestoreMarker
} from './restore-swap'

let dir: string
let dbPath: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-swap-'))
  dbPath = join(dir, 'mht_local.db')
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('replaceDatabaseFile', () => {
  it('yeni dosyayı yerine koyar, eski WAL/SHM dosyalarını ve kenara alınanları kaldırır', () => {
    writeFileSync(dbPath, 'eski')
    writeFileSync(`${dbPath}-wal`, 'eski wal')
    writeFileSync(`${dbPath}-shm`, 'eski shm')
    const fresh = join(dir, '.restore-abc.db')
    writeFileSync(fresh, 'yeni')

    replaceDatabaseFile(dbPath, fresh)

    expect(readFileSync(dbPath, 'utf8')).toBe('yeni')
    expect(readdirSync(dir)).toEqual(['mht_local.db'])
  })

  it('yeni dosya taşınamazsa eski dosyalar geri konur ve hata iletilir', () => {
    writeFileSync(dbPath, 'eski')
    writeFileSync(`${dbPath}-wal`, 'eski wal')

    expect(() => {
      replaceDatabaseFile(dbPath, join(dir, 'olmayan.db'))
    }).toThrow()

    expect(readFileSync(dbPath, 'utf8')).toBe('eski')
    expect(readFileSync(`${dbPath}-wal`, 'utf8')).toBe('eski wal')
    expect(readdirSync(dir).some((f) => f.includes('before-restore'))).toBe(false)
  })

  it('mevcut veritabanı yoksa (ilk kurulum) yalnızca yeni dosyayı koyar', () => {
    const fresh = join(dir, 'yeni.db')
    writeFileSync(fresh, 'yeni')
    replaceDatabaseFile(dbPath, fresh)
    expect(readFileSync(dbPath, 'utf8')).toBe('yeni')
  })

  it('hedef bir klasörse (taşıma imkânsız) eski veri bozulmaz', () => {
    writeFileSync(dbPath, 'eski')
    const fresh = join(dir, 'klasor')
    mkdirSync(join(fresh, 'ic'), { recursive: true })
    expect(() => {
      replaceDatabaseFile(dbPath, join(fresh, 'ic', 'yok.db'))
    }).toThrow()
    expect(readFileSync(dbPath, 'utf8')).toBe('eski')
  })
})

describe('geri yükleme işaret dosyası', () => {
  const marker: RestoreMarker = {
    version: 1,
    restoredAt: '2026-11-30T10:00:00.000Z',
    userId: 1,
    source: { sha256: 'a'.repeat(64), kind: 'HOURLY', checksumKnown: true },
    backupLog: []
  }

  it('yazılır, okunur, silinir; yarım (.tmp) dosya kalmaz', () => {
    expect(readRestoreMarker(dbPath)).toBeNull()
    writeRestoreMarker(dbPath, marker)
    expect(readRestoreMarker(dbPath)).toEqual(marker)
    expect(existsSync(`${markerPath(dbPath)}.tmp`)).toBe(false)
    removeRestoreMarker(dbPath)
    expect(readRestoreMarker(dbPath)).toBeNull()
  })

  it.each(['{bozuk', '{"version":2}', '{"version":1,"backupLog":"x","source":{}}'])(
    'bozuk içerik "invalid" döner: %s',
    (content) => {
      writeFileSync(markerPath(dbPath), content)
      expect(readRestoreMarker(dbPath)).toBe('invalid')
    }
  )
})

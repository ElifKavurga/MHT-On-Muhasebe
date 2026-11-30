import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { copyBackupToFolder, toCopyError } from './backup-copy'
import { BackupFailedError, sha256File } from './backup-engine'

let dir: string
let source: string
let target: string
let sha: string

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mht-backup-copy-'))
  mkdirSync(join(dir, 'Yedekler'))
  source = join(dir, 'Yedekler', 'mht-20261130-0905-0.1.0.db.gz')
  writeFileSync(source, Buffer.from('yedek içeriği '.repeat(500)))
  sha = await sha256File(source)
  target = join(dir, 'USB')
  mkdirSync(target)
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

async function failure(promise: Promise<unknown>): Promise<BackupFailedError> {
  const err = await promise.catch((e: unknown) => e)
  expect(err).toBeInstanceOf(BackupFailedError)
  return err as BackupFailedError
}

describe('copyBackupToFolder', () => {
  it('dosyayı kopyalar, sağlama toplamı kaynakla aynı, yarım dosya kalmaz', async () => {
    const copied = await copyBackupToFolder(source, target, sha)
    expect(copied.fileName).toBe('mht-20261130-0905-0.1.0.db.gz')
    expect(readdirSync(target)).toEqual([copied.fileName])
    expect(await sha256File(join(target, copied.fileName))).toBe(sha)
    expect(copied.sizeBytes).toBe(readFileSync(source).length)
  })

  it('hedefte aynı adlı dosya varsa üzerine yazmaz, -2 eki verir', async () => {
    writeFileSync(join(target, 'mht-20261130-0905-0.1.0.db.gz'), 'başka')
    const copied = await copyBackupToFolder(source, target, sha)
    expect(copied.fileName).toBe('mht-20261130-0905-0.1.0-2.db.gz')
    expect(readFileSync(join(target, 'mht-20261130-0905-0.1.0.db.gz'), 'utf8')).toBe('başka')
  })

  it('kopyanın sağlama toplamı tutmazsa reddeder ve hedefte dosya bırakmaz', async () => {
    const err = await failure(copyBackupToFolder(source, target, 'f'.repeat(64)))
    expect(err.reason).toBe('CHECKSUM_MISMATCH')
    expect(err.message).toMatch(/sağlama toplamı tutmuyor/)
    expect(readdirSync(target)).toEqual([])
  })

  it('hedef klasör yoksa (USB çıkarıldı) ne yapılacağını söyler', async () => {
    const err = await failure(copyBackupToFolder(source, join(dir, 'yok'), sha))
    expect(err.reason).toBe('TARGET_MISSING')
    expect(err.message).toMatch(/USB bellek takılı mı/)
  })

  it('hedef bir dosyaysa reddeder', async () => {
    const file = join(dir, 'dosya.txt')
    writeFileSync(file, 'x')
    const err = await failure(copyBackupToFolder(source, file, sha))
    expect(err.reason).toBe('TARGET_MISSING')
  })

  it('kaynak dosya yoksa hata verir, hedefte dosya bırakmaz', async () => {
    rmSync(source)
    await failure(copyBackupToFolder(source, target, sha))
    expect(readdirSync(target)).toEqual([])
  })
})

describe('toCopyError', () => {
  it.each([
    ['ENOSPC', 'DISK_FULL', /yer yok/],
    ['EACCES', 'NO_ACCESS', /yazılamıyor/],
    ['EPERM', 'NO_ACCESS', /yazılamıyor/],
    ['EROFS', 'NO_ACCESS', /yazma korumasını/],
    ['ENOENT', 'TARGET_MISSING', /USB bellek/],
    ['EIO', 'TARGET_MISSING', /USB bellek/],
    ['EBUSY', 'UNKNOWN', /Tekrar deneyin/]
  ])('%s → %s', (code, reason, message) => {
    const err = toCopyError(Object.assign(new Error('x'), { code }))
    expect(err.reason).toBe(reason)
    expect(err.code).toBe('BACKUP_FAILED')
    expect(err.message).toMatch(message)
  })
})

import { describe, expect, it } from 'vitest'
import type { BackupLogRecord } from '@shared/constants/backup'
import {
  PICK_FILE_ERROR,
  RESTORE_ERROR,
  UNKNOWN_CHECKSUM_WARNING,
  canRestore,
  candidateFromPicked,
  candidateFromRecord,
  runPickRestoreFile,
  runRestore
} from './restore-model'

const fmt = (iso: string): string => `T(${iso})`

const record: BackupLogRecord = {
  id: 4,
  kind: 'HOURLY',
  target: 'LOCAL',
  status: 'OK',
  fileName: 'mht-20261130-0905-0.1.0.db.gz',
  sizeBytes: 2048,
  sha256: 'abcdef0123456789'.repeat(4),
  errorCode: null,
  appVersion: '0.1.0',
  createdAt: '2026-11-30T06:05:00.000Z',
  prunedAt: null
}

const picked = {
  status: 'picked' as const,
  token: 'a'.repeat(32),
  fileName: 'usb.db.gz',
  sizeBytes: 1024,
  modifiedAt: '2026-11-29T10:00:00.000Z',
  checksumKnown: false
}

describe('canRestore', () => {
  it('yalnızca dosyası duran başarılı yerel yedek', () => {
    expect(canRestore(record)).toBe(true)
    expect(canRestore({ ...record, target: 'FOLDER' })).toBe(false)
    expect(canRestore({ ...record, status: 'FAILED', errorCode: 'UNKNOWN' })).toBe(false)
    expect(canRestore({ ...record, prunedAt: 'x' })).toBe(false)
  })
})

describe('aday', () => {
  it('listedeki yedekten: tarih, tür, boyut, kısa sağlama toplamı; uyarı yok', () => {
    expect(candidateFromRecord(record, fmt)).toEqual({
      request: { source: 'backup', backupId: 4 },
      title: 'mht-20261130-0905-0.1.0.db.gz',
      rows: [
        ['Yedek tarihi', 'T(2026-11-30T06:05:00.000Z)'],
        ['Tür', 'Saatlik'],
        ['Boyut', '2 KB'],
        ['Sağlama toplamı', 'abcdef012345']
      ],
      warning: null
    })
  })

  it('kayıtsız dosyada uyarı gösterilir, kayıtlıda gösterilmez', () => {
    const unknown = candidateFromPicked(picked, fmt)
    expect(unknown.request).toEqual({ source: 'file', token: picked.token })
    expect(unknown.warning).toBe(UNKNOWN_CHECKSUM_WARNING)
    expect(unknown.rows).toContainEqual(['Sağlama toplamı', 'Kayıtlı değil'])

    const known = candidateFromPicked({ ...picked, checksumKnown: true }, fmt)
    expect(known.warning).toBeNull()
  })
})

describe('çağrılar', () => {
  it('dosya seçimi: seçildi, vazgeçildi, hata, istisna', async () => {
    expect(
      await runPickRestoreFile(
        { pickRestoreFile: () => Promise.resolve({ ok: true, data: picked }) },
        fmt
      )
    ).toMatchObject({ ok: true, candidate: { title: 'usb.db.gz' } })
    expect(
      await runPickRestoreFile(
        { pickRestoreFile: () => Promise.resolve({ ok: true, data: { status: 'cancelled' } }) },
        fmt
      )
    ).toEqual({ ok: true, candidate: null })
    expect(
      await runPickRestoreFile(
        {
          pickRestoreFile: () =>
            Promise.resolve({ ok: false, code: 'VALIDATION_ERROR', message: 'Uzantı yanlış' })
        },
        fmt
      )
    ).toEqual({ ok: false, message: 'Uzantı yanlış' })
    expect(
      await runPickRestoreFile({ pickRestoreFile: () => Promise.reject(new Error('x')) }, fmt)
    ).toEqual({ ok: false, message: PICK_FILE_ERROR })
  })

  it('geri yükleme: hata mesajı iletilir, istisnada genel metin', async () => {
    const request = { source: 'backup' as const, backupId: 4 }
    expect(
      await runRestore(
        {
          restore: () =>
            Promise.resolve({ ok: false, code: 'BUSINESS_RULE', message: 'Henüz etkin değil' })
        },
        request
      )
    ).toEqual({ ok: false, message: 'Henüz etkin değil' })
    expect(await runRestore({ restore: () => Promise.reject(new Error('x')) }, request)).toEqual({
      ok: false,
      message: RESTORE_ERROR
    })
    expect(
      await runRestore(
        { restore: () => Promise.resolve({ ok: true, data: { status: 'restarting' } }) },
        request
      )
    ).toEqual({ ok: true })
  })
})

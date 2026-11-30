import { describe, expect, it } from 'vitest'
import type { BackupLogRecord } from '@shared/constants/backup'
import { BACKUP_NOW_ERROR, formatBytes, runBackupNow } from './backup-now-model'

const record: BackupLogRecord = {
  id: 3,
  kind: 'MANUAL',
  target: 'LOCAL',
  status: 'OK',
  fileName: 'mht-20261130-0905-0.1.0.db.gz',
  sizeBytes: 52_429,
  sha256: 'a'.repeat(64),
  errorCode: null,
  appVersion: '0.1.0',
  createdAt: '2026-11-30T06:05:00.000Z',
  prunedAt: null
}

describe('formatBytes', () => {
  it.each([
    [0, '0 B'],
    [1023, '1023 B'],
    [1024, '1 KB'],
    [52_429, '51,2 KB'],
    [5 * 1024 * 1024, '5 MB'],
    [3 * 1024 ** 3, '3 GB']
  ])('%d → %s', (bytes, text) => {
    expect(formatBytes(bytes)).toBe(text)
  })
})

describe('runBackupNow', () => {
  it('başarılı yedekte dosya adı ve boyutla sade bir bildirim döner', async () => {
    const result = await runBackupNow({
      createNow: () => Promise.resolve({ ok: true, data: record })
    })
    expect(result).toEqual({
      ok: true,
      notice: 'Yedek alındı: mht-20261130-0905-0.1.0.db.gz (51,2 KB)'
    })
  })

  it('sunucu hatasının mesajını iletir', async () => {
    const result = await runBackupNow({
      createNow: () =>
        Promise.resolve({
          ok: false,
          code: 'BACKUP_FAILED',
          message: 'Yedek alınamadı: diskte yer yok. Yer açıp tekrar deneyin.'
        })
    })
    expect(result).toEqual({
      ok: false,
      message: 'Yedek alınamadı: diskte yer yok. Yer açıp tekrar deneyin.'
    })
  })

  it('istisnada genel hata metni döner', async () => {
    const result = await runBackupNow({ createNow: () => Promise.reject(new Error('ipc')) })
    expect(result).toEqual({ ok: false, message: BACKUP_NOW_ERROR })
  })
})

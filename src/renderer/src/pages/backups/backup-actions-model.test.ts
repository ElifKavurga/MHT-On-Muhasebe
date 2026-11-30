import { describe, expect, it, vi } from 'vitest'
import type { BackupLogRecord } from '@shared/constants/backup'
import {
  BACKUP_NOW_ERROR,
  SAVE_TO_FOLDER_ERROR,
  formatBytes,
  runBackupNow,
  runSaveToFolder
} from './backup-actions-model'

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

describe('runSaveToFolder', () => {
  it('kaydedilince klasör, dosya adı ve boyutla bildirim döner; seçilen yedeği iletir', async () => {
    const saveToFolder = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        data: {
          status: 'saved' as const,
          folder: 'E:\\Yedek',
          fileName: 'mht-20261130-0905-0.1.0.db.gz',
          sizeBytes: 2048
        }
      })
    )
    expect(await runSaveToFolder({ saveToFolder }, 7)).toEqual({
      ok: true,
      notice: 'Yedek klasöre kaydedildi: E:\\Yedek — mht-20261130-0905-0.1.0.db.gz (2 KB)'
    })
    expect(saveToFolder).toHaveBeenCalledWith({ backupId: 7 })
  })

  it('id verilmezse boş istek gönderir; vazgeçilirse bildirim yok', async () => {
    const saveToFolder = vi.fn(() =>
      Promise.resolve({ ok: true as const, data: { status: 'cancelled' as const } })
    )
    expect(await runSaveToFolder({ saveToFolder })).toEqual({ ok: true, notice: null })
    expect(saveToFolder).toHaveBeenCalledWith({})
  })

  it('hata mesajını iletir; istisnada genel metin döner', async () => {
    expect(
      await runSaveToFolder({
        saveToFolder: () =>
          Promise.resolve({
            ok: false,
            code: 'BACKUP_FAILED',
            message: 'Seçilen klasörde yer yok.'
          })
      })
    ).toEqual({ ok: false, message: 'Seçilen klasörde yer yok.' })
    expect(await runSaveToFolder({ saveToFolder: () => Promise.reject(new Error('x')) })).toEqual({
      ok: false,
      message: SAVE_TO_FOLDER_ERROR
    })
  })
})

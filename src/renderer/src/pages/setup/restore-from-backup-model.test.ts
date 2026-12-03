import { describe, expect, it, vi } from 'vitest'
import {
  DOWNLOAD_ERROR,
  DRIVE_LIST_ERROR,
  type DriveBackupItem,
  candidateFromDrive,
  googleUsable,
  loadDriveBackups,
  runDownload,
  runSetupPick,
  runSetupRestore
} from './restore-from-backup-model'

const fmt = (iso: string): string => `T(${iso.slice(0, 10)})`
const TOKEN = 'a'.repeat(32)

const item: DriveBackupItem = {
  fileId: 'dosya1',
  fileName: 'mht-20261129-1800-0.1.0.db.gz',
  sizeBytes: 2048,
  kind: 'MANUAL',
  createdAt: '2026-11-29T15:00:00.000Z'
}

const picked = {
  status: 'picked' as const,
  token: TOKEN,
  fileName: item.fileName,
  sizeBytes: 2048,
  modifiedAt: item.createdAt,
  checksumKnown: true
}

const ok = <T>(data: T) => Promise.resolve({ ok: true as const, data })
const fail = (message: string) =>
  Promise.resolve({ ok: false as const, code: 'BUSINESS_RULE' as const, message })

describe('Google bölümü', () => {
  it('yapılandırılmamış veya güvenli saklama yoksa gösterilmez', () => {
    const ready = (state: 'disabled' | 'unavailable' | 'disconnected' | 'connected') => ({
      status: 'ready' as const,
      data: { state, connectedAt: null, mailAllowed: false }
    })
    expect(googleUsable(ready('disabled'))).toBe(false)
    expect(googleUsable(ready('unavailable'))).toBe(false)
    expect(googleUsable(ready('disconnected'))).toBe(true)
    expect(googleUsable(ready('connected'))).toBe(true)
    expect(googleUsable({ status: 'loading' })).toBe(false)
  })
})

describe('Drive listesi', () => {
  it('dolu, boş (klasör var/yok), hata ve istisna', async () => {
    expect(
      await loadDriveBackups({ listDriveBackups: () => ok({ folderFound: true, items: [item] }) })
    ).toEqual({ status: 'ready', items: [item] })
    expect(
      await loadDriveBackups({ listDriveBackups: () => ok({ folderFound: false, items: [] }) })
    ).toEqual({ status: 'empty', folderFound: false })
    expect(
      await loadDriveBackups({ listDriveBackups: () => ok({ folderFound: true, items: [] }) })
    ).toEqual({ status: 'empty', folderFound: true })
    expect(await loadDriveBackups({ listDriveBackups: () => fail('Drive yok') })).toEqual({
      status: 'error',
      message: 'Drive yok'
    })
    expect(
      await loadDriveBackups({ listDriveBackups: () => Promise.reject(new Error('x')) })
    ).toEqual({ status: 'error', message: DRIVE_LIST_ERROR })
  })
})

describe('indirme ve geri yükleme', () => {
  it('indirilen yedeğin onay bilgisi: tarih, tür, boyut, Drive sağlama toplamı', () => {
    expect(candidateFromDrive(picked, item, fmt)).toEqual({
      request: { source: 'file', token: TOKEN },
      title: item.fileName,
      rows: [
        ['Yedek tarihi', 'T(2026-11-29)'],
        ['Tür', 'Elle'],
        ['Boyut', '2 KB'],
        ['Sağlama toplamı', 'Drive’daki değerle tutuyor']
      ],
      warning: null
    })
  })

  it('indirme: dosya kimliği gönderilir; hata ve istisna mesajı', async () => {
    const download = vi.fn(() => ok(picked))
    const result = await runDownload({ downloadDriveBackup: download }, item, fmt)
    expect(download).toHaveBeenCalledWith({ fileId: 'dosya1' })
    expect(result.ok).toBe(true)
    expect(await runDownload({ downloadDriveBackup: () => fail('bozuk') }, item, fmt)).toEqual({
      ok: false,
      message: 'bozuk'
    })
    expect(
      await runDownload({ downloadDriveBackup: () => Promise.reject(new Error('x')) }, item, fmt)
    ).toEqual({ ok: false, message: DOWNLOAD_ERROR })
  })

  it('dosyadan: vazgeçilirse aday yok, seçilirse uyarısız/uyarılı aday', async () => {
    expect(
      await runSetupPick({ pickRestoreFile: () => ok({ status: 'cancelled' as const }) }, fmt)
    ).toEqual({ ok: true, candidate: null })
    const r = await runSetupPick(
      { pickRestoreFile: () => ok({ ...picked, checksumKnown: false }) },
      fmt
    )
    expect(r.ok && r.candidate?.warning).toBeTruthy()
  })

  it('geri yükleme yalnızca token gönderir', async () => {
    const restore = vi.fn(() => ok({ status: 'restarting' as const }))
    const candidate = candidateFromDrive(picked, item, fmt)
    expect(await runSetupRestore({ restore }, candidate)).toEqual({ ok: true })
    expect(restore).toHaveBeenCalledWith({ token: TOKEN })
    expect(
      await runSetupRestore(
        { restore },
        { ...candidate, request: { source: 'backup', backupId: 1 } }
      )
    ).toMatchObject({ ok: false })
    expect(restore).toHaveBeenCalledTimes(1)
  })
})

import { describe, expect, it } from 'vitest'
import type { BackupListItem } from '@shared/constants/backup'
import {
  kindLabel,
  INITIAL_FILTERS,
  LIST_LOAD_ERROR,
  STATUS_LOAD_ERROR,
  TARGET_FILTER_OPTIONS,
  canSaveToFolder,
  driveStatusView,
  failureLabel,
  hasPendingDrive,
  loadBackupStatus,
  loadBackups,
  relativeTime,
  rowStatus,
  shortSha,
  summarizeStatus,
  toListRequest
} from './backups-list-model'

const NOW = new Date('2026-11-30T12:00:00.000Z')

function rec(over: Partial<BackupListItem> = {}): BackupListItem {
  return {
    id: 1,
    kind: 'HOURLY',
    target: 'LOCAL',
    status: 'OK',
    fileName: 'mht-20261130-1500-0.1.0.db.gz',
    sizeBytes: 1024,
    sha256: 'abcdef0123456789'.repeat(4),
    errorCode: null,
    appVersion: '0.1.0',
    createdAt: '2026-11-30T11:25:00.000Z',
    prunedAt: null,
    driveStatus: null,
    ...over
  }
}

const fmt = (iso: string): string => `T(${iso.slice(11, 16)})`

describe('satır durumu ve eylemler', () => {
  it('başarılı, başarısız ve silinmiş ayrılır', () => {
    expect(rowStatus(rec())).toBe('ok')
    expect(rowStatus(rec({ status: 'FAILED', errorCode: 'DISK_FULL' }))).toBe('failed')
    expect(rowStatus(rec({ prunedAt: '2026-11-30T12:00:00.000Z' }))).toBe('pruned')
  })

  it('yalnızca dosyası duran başarılı yerel yedek klasöre kaydedilebilir', () => {
    expect(canSaveToFolder(rec())).toBe(true)
    expect(canSaveToFolder(rec({ target: 'FOLDER' }))).toBe(false)
    expect(canSaveToFolder(rec({ status: 'FAILED', errorCode: 'UNKNOWN' }))).toBe(false)
    expect(canSaveToFolder(rec({ prunedAt: 'x' }))).toBe(false)
  })

  it('hata kodları Türkçe etikete çevrilir, bilinmeyen kod genel etikete düşer', () => {
    expect(failureLabel('DISK_FULL')).toBe('Diskte yer yok')
    expect(failureLabel('TARGET_MISSING')).toBe('Klasöre ulaşılamadı')
    expect(failureLabel('BAŞKA')).toBe('Bilinmeyen hata')
    expect(failureLabel(null)).toBe('Bilinmeyen hata')
  })

  it('sağlama toplamı kısaltılır', () => {
    expect(shortSha(rec().sha256)).toBe('abcdef012345')
    expect(shortSha(null)).toBe('—')
  })
})

describe('kindLabel', () => {
  it('güncellemeden önceki yedeği dosya adından tanır', () => {
    expect(
      kindLabel({ kind: 'MANUAL', fileName: 'mht-20261204-1230-1.0.0-guncelleme-oncesi.db.gz' })
    ).toBe('Güncelleme öncesi')
    expect(kindLabel({ kind: 'MANUAL', fileName: 'mht-20261204-1230-1.0.0.db.gz' })).toBe('Elle')
    expect(kindLabel({ kind: 'HOURLY', fileName: null })).toBe('Saatlik')
  })
})

describe('relativeTime', () => {
  it.each([
    ['2026-11-30T11:59:40.000Z', 'az önce'],
    ['2026-11-30T11:25:00.000Z', '35 dk önce'],
    ['2026-11-30T09:00:00.000Z', '3 sa önce'],
    ['2026-11-28T10:00:00.000Z', '2 gün önce']
  ])('%s → %s', (iso, text) => {
    expect(relativeTime(iso, NOW)).toBe(text)
  })
})

describe('summarizeStatus', () => {
  it('son yedek başarılıysa yeşil ve zamanını söyler', () => {
    expect(
      summarizeStatus({ available: true, lastLocalOk: rec(), lastLocalFailure: null }, NOW, fmt)
    ).toEqual({ tone: 'success', title: 'Son yerel yedek: T(11:25) (35 dk önce)', detail: null })
  })

  it('son deneme başarısızsa kırmızı, nedeni ve ne yapılacağını söyler', () => {
    const summary = summarizeStatus(
      {
        available: true,
        lastLocalOk: rec(),
        lastLocalFailure: rec({ id: 2, status: 'FAILED', errorCode: 'DISK_FULL' })
      },
      NOW,
      fmt
    )
    expect(summary.tone).toBe('error')
    expect(summary.title).toBe('Son yedek denemesi başarısız: Diskte yer yok')
    expect(summary.detail).toContain('Şimdi yedekle')
  })

  it('hiç yedek yoksa uyarı', () => {
    expect(
      summarizeStatus({ available: true, lastLocalOk: null, lastLocalFailure: null }, NOW, fmt).tone
    ).toBe('warning')
  })

  it('zamanlayıcı çalışmıyorsa hata ve ne yapılacağı', () => {
    const summary = summarizeStatus(
      { available: false, lastLocalOk: rec(), lastLocalFailure: null },
      NOW,
      fmt
    )
    expect(summary).toMatchObject({ tone: 'error', title: 'Otomatik yedekleme çalışmıyor' })
    expect(summary.detail).toContain('yeniden açın')
  })
})

describe('yükleme', () => {
  it('istek süzgeçten oluşur', () => {
    expect(toListRequest({ target: 'FOLDER', page: 2, pageSize: 25 })).toEqual({
      target: 'FOLDER',
      page: 2,
      pageSize: 25
    })
  })

  it('liste: dolu, boş (süzgeçli/süzgeçsiz), hata ve istisna', async () => {
    const ok = (items: BackupListItem[]) => ({
      list: () => Promise.resolve({ ok: true as const, data: { items, total: items.length } })
    })
    expect(await loadBackups(ok([rec()]), INITIAL_FILTERS)).toEqual({
      status: 'ready',
      items: [rec()],
      total: 1
    })
    expect(await loadBackups(ok([]), INITIAL_FILTERS)).toEqual({
      status: 'empty',
      hasFilters: false
    })
    expect(await loadBackups(ok([]), { ...INITIAL_FILTERS, target: 'LOCAL' })).toEqual({
      status: 'empty',
      hasFilters: true
    })
    expect(
      await loadBackups(
        { list: () => Promise.resolve({ ok: false, code: 'UNAUTHORIZED', message: 'Oturum yok' }) },
        INITIAL_FILTERS
      )
    ).toEqual({ status: 'error', message: 'Oturum yok' })
    expect(
      await loadBackups({ list: () => Promise.reject(new Error('x')) }, INITIAL_FILTERS)
    ).toEqual({ status: 'error', message: LIST_LOAD_ERROR })
  })

  it('durum: hazır, hata ve istisna', async () => {
    const data = { available: true, lastLocalOk: null, lastLocalFailure: null }
    expect(
      await loadBackupStatus({ getStatus: () => Promise.resolve({ ok: true, data }) })
    ).toEqual({ status: 'ready', data })
    expect(await loadBackupStatus({ getStatus: () => Promise.reject(new Error('x')) })).toEqual({
      status: 'error',
      message: STATUS_LOAD_ERROR
    })
  })
})

describe('Drive sütunu', () => {
  it('yerel yedekte kuyruk durumu metin + renkle; kuyrukta yoksa ve Drive satırında boş', () => {
    expect(driveStatusView(rec({ driveStatus: 'PENDING' }))).toMatchObject({
      text: 'Bekliyor',
      tone: 'warning'
    })
    expect(driveStatusView(rec({ driveStatus: 'UPLOADED' }))).toMatchObject({
      text: 'Gönderildi',
      tone: 'success'
    })
    expect(driveStatusView(rec({ driveStatus: 'FAILED' }))).toMatchObject({
      text: 'Gönderilemedi',
      tone: 'error'
    })
    expect(driveStatusView(rec({ driveStatus: 'DROPPED' }))?.text).toBe('Gönderilmedi')
    expect(driveStatusView(rec())).toBeNull()
    expect(driveStatusView(rec({ target: 'DRIVE', driveStatus: null }))).toBeNull()
  })

  it('bekleyen varsa sayfa kendini yeniler', () => {
    const ready = (items: BackupListItem[]) => ({ status: 'ready' as const, items, total: 1 })
    expect(hasPendingDrive(ready([rec({ driveStatus: 'PENDING' })]))).toBe(true)
    expect(hasPendingDrive(ready([rec({ driveStatus: 'UPLOADED' })]))).toBe(false)
    expect(hasPendingDrive({ status: 'loading' })).toBe(false)
  })

  it('Drive hata nedenleri Türkçe; hedef süzgecinde Google Drive var', () => {
    expect(failureLabel('NETWORK')).toBe('İnternet bağlantısı yok')
    expect(failureLabel('STORAGE_FULL')).toBe('Drive’da yer yok')
    expect(failureLabel('BILINMEYEN')).toBe('Bilinmeyen hata')
    expect(TARGET_FILTER_OPTIONS.map((o) => o.value)).toContain('DRIVE')
  })
})

import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { BackupLogRecord, DriveUploadRecord } from '@shared/constants/backup'

const SIDE_FILES = ['-wal', '-shm', '-journal'] as const
const ASIDE_SUFFIX = '.before-restore'

/**
 * Kapalı veritabanı dosyasını doğrulanmış yenisiyle değiştirir:
 * 1) mevcut dosya ve yan dosyaları (-wal/-shm/-journal) `.before-restore` adıyla kenara alınır,
 * 2) yeni dosya asıl ada taşınır (aynı diskte, tek adımda),
 * 3) başarılıysa kenara alınanlar silinir (güvenlik kopyası PRE_RESTORE yedeğidir).
 * Herhangi bir adımda hata olursa kenara alınanlar geri konur ve hata fırlatılır; eski veri bozulmaz.
 * Bağlantı bu fonksiyon çağrılmadan önce kapatılmış olmalıdır.
 */
export function replaceDatabaseFile(dbPath: string, newDbPath: string): void {
  const moved: { from: string; to: string }[] = []
  try {
    for (const suffix of ['', ...SIDE_FILES]) {
      const from = `${dbPath}${suffix}`
      if (!existsSync(from)) continue
      const to = `${from}${ASIDE_SUFFIX}`
      rmSync(to, { force: true })
      renameSync(from, to)
      moved.push({ from, to })
    }
    renameSync(newDbPath, dbPath)
  } catch (err) {
    for (const { from, to } of moved.reverse()) {
      try {
        rmSync(from, { force: true })
        renameSync(to, from)
      } catch {
        // Geri koyma da başarısızsa kenara alınan dosya `.before-restore` adıyla yerinde kalır.
      }
    }
    throw err
  }
  for (const { to } of moved) rmSync(to, { force: true })
}

export const RESTORE_MARKER_FILE = 'restore-pending.json'

/**
 * Yeniden başlatmadan sonra yeni veritabanında tamamlanacak iş. Kişisel/finansal veri içermez:
 * yedek dosyalarının kaydı (ad, boyut, sağlama toplamı) ve geri yüklenen kaynağın bilgisi.
 */
export interface RestoreMarker {
  version: 1
  restoredAt: string
  /** Geri yüklemeyi yapan kullanıcı; kurulum sihirbazından (kullanıcı yokken) null. */
  userId: number | null
  /** Geri yüklenen yedeğin sağlama toplamı ve türü (kayıtlıysa). */
  source: { sha256: string; kind: string | null; checksumKnown: boolean }
  /** Bu bilgisayardaki yedek dosyalarının güncel kaydı; yeni veritabanına aktarılır. */
  backupLog: BackupLogRecord[]
  /**
   * Bozuk veritabanından dönüşte (S9-A3.4) güncel kayıt okunamaz; yedeğin içindeki yedek kayıtları
   * ve Drive kuyruğu olduğu gibi kalır.
   */
  keepExistingRecords?: boolean
  /** Drive yükleme kuyruğu (S5-A5.2); eski işaret dosyalarında yoktur. */
  driveQueue?: DriveUploadRecord[]
}

export function markerPath(dbPath: string): string {
  return join(dirname(dbPath), RESTORE_MARKER_FILE)
}

/** İşaret dosyasını önce geçici adla yazıp taşır; yarım dosya kalmaz. */
export function writeRestoreMarker(dbPath: string, marker: RestoreMarker): void {
  const path = markerPath(dbPath)
  const temp = `${path}.tmp`
  writeFileSync(temp, JSON.stringify(marker), 'utf8')
  renameSync(temp, path)
}

/** İşaret dosyasını okur; yoksa null, bozuksa `invalid`. */
export function readRestoreMarker(dbPath: string): RestoreMarker | 'invalid' | null {
  const path = markerPath(dbPath)
  if (!existsSync(path)) return null
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<RestoreMarker>
    if (parsed.version !== 1 || !Array.isArray(parsed.backupLog) || !parsed.source) return 'invalid'
    if (parsed.driveQueue !== undefined && !Array.isArray(parsed.driveQueue)) return 'invalid'
    return parsed as RestoreMarker
  } catch {
    return 'invalid'
  }
}

export function removeRestoreMarker(dbPath: string): void {
  rmSync(markerPath(dbPath), { force: true })
}

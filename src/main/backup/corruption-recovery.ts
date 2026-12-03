import { existsSync, readdirSync, renameSync, statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { AppError } from '../errors/app-error'
import { type Logger, noopLogger } from '../logging/file-logger'
import { RestoreRejectedError, type VerifiedBackup, verifyBackupFile } from './backup-verify'
import { removeRestoreMarker, writeRestoreMarker } from './restore-swap'

/**
 * Açılışta veritabanı bozuk çıktığında (S9-A3.4, NFR-06): uygulama açılmaz; kullanıcı en son sağlam
 * yerel yedeği ya da seçtiği yedek dosyasını geri yükler veya kapatır. Bozuk dosya silinmez, kenara
 * alınır. Veritabanı okunamadığı için arayüz yerine ana süreç pencereleri kullanılır.
 */

const BACKUP_NAME = /^mht-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})-.+\.db\.gz$/
const SIDE_SUFFIXES = ['', '-wal', '-shm', '-journal'] as const

export const CORRUPT_TITLE = 'Veritabanı bozuk görünüyor'
export const CHOICE_LATEST = 'Son sağlam yedeği geri yükle'
export const CHOICE_FILE = 'Yedek dosyası seç'
export const CHOICE_QUIT = 'Kapat'

export interface LocalBackup {
  path: string
  /** "03.12.2026 14:05" (dosya adındaki yerel saat). */
  takenAt: string
}

/** Yerel yedek klasöründeki yedekler; en yeni önce. */
export function listLocalBackups(backupDir: string): LocalBackup[] {
  if (!existsSync(backupDir)) return []
  return readdirSync(backupDir)
    .flatMap((name) => {
      const m = BACKUP_NAME.exec(name)
      if (!m) return []
      const [, y, mo, d, h, mi] = m
      const path = join(backupDir, name)
      return [
        {
          path,
          takenAt: `${d ?? ''}.${mo ?? ''}.${y ?? ''} ${h ?? ''}:${mi ?? ''}`,
          stamp: `${y ?? ''}${mo ?? ''}${d ?? ''}${h ?? ''}${mi ?? ''}`,
          modified: statSync(path).mtimeMs
        }
      ]
    })
    .sort((a, b) => b.stamp.localeCompare(a.stamp) || b.modified - a.modified)
    .map(({ path, takenAt }) => ({ path, takenAt }))
}

export interface RecoveryOptions {
  dbPath: string
  backupDir: string
  appSchemaVersion: number
  /** Düğmeli uyarı penceresi; seçilen düğmenin metnini döner. */
  ask: (message: string, detail: string, buttons: string[]) => Promise<string>
  pickFile: () => Promise<string | null>
  showError: (message: string) => Promise<void>
  log?: Logger
  now?: () => Date
}

export type RecoveryResult = 'restored' | 'quit'

interface Found {
  backup: LocalBackup
  verified: VerifiedBackup
}

function verify(options: RecoveryOptions, path: string): Promise<VerifiedBackup> {
  return verifyBackupFile({
    path,
    // Kayıt (BackupLog) bozuk veritabanında olduğu için beklenen sağlama toplamı yoktur;
    // gzip denetimi ve integrity_check yine uygulanır.
    expectedSha256: null,
    appSchemaVersion: options.appSchemaVersion,
    workDir: dirname(options.dbPath)
  })
}

/** En yeniden başlayarak doğrulamadan geçen ilk yedek; geçmeyenler atlanır. */
async function latestGoodBackup(options: RecoveryOptions): Promise<Found | null> {
  for (const backup of listLocalBackups(options.backupDir)) {
    try {
      return { backup, verified: await verify(options, backup.path) }
    } catch (err) {
      if (!(err instanceof RestoreRejectedError)) throw err
    }
  }
  return null
}

function fileStamp(date: Date): string {
  return date.toISOString().replace(/\D/g, '').slice(0, 14)
}

/**
 * Bozuk veritabanını (yan dosyalarıyla) `-bozuk-<zaman>` adıyla kenara alır ve doğrulanmış yedeği
 * yerine koyar. Hata olursa dosyalar eski adlarına döner. Kenara alınan dosyanın adını döner.
 */
export function replaceCorruptDatabase(dbPath: string, newDbPath: string, now: Date): string {
  const aside = join(dirname(dbPath), `${basename(dbPath, '.db')}-bozuk-${fileStamp(now)}.db`)
  const moved: { from: string; to: string }[] = []
  try {
    for (const suffix of SIDE_SUFFIXES) {
      const from = `${dbPath}${suffix}`
      if (!existsSync(from)) continue
      renameSync(from, `${aside}${suffix}`)
      moved.push({ from, to: `${aside}${suffix}` })
    }
    renameSync(newDbPath, dbPath)
  } catch (err) {
    for (const { from, to } of moved.reverse()) renameSync(to, from)
    throw err
  }
  return basename(aside)
}

function apply(options: RecoveryOptions, verified: VerifiedBackup): void {
  const now = (options.now ?? (() => new Date()))()
  // Yeniden açılışta denetim kaydı yazılır; yedeğin içindeki yedek kayıtlarına dokunulmaz.
  writeRestoreMarker(options.dbPath, {
    version: 1,
    restoredAt: now.toISOString(),
    userId: null,
    source: { sha256: verified.sha256, kind: null, checksumKnown: false },
    backupLog: [],
    keepExistingRecords: true
  })
  try {
    replaceCorruptDatabase(options.dbPath, verified.dbPath, now)
  } catch (err) {
    removeRestoreMarker(options.dbPath)
    throw err
  }
}

const FAILED_MESSAGE =
  'Yedek geri yüklenemedi; bozuk dosya yerinde duruyor. Diskte yer olduğunu kontrol edip tekrar deneyin.'

export async function runCorruptionRecovery(options: RecoveryOptions): Promise<RecoveryResult> {
  const log = options.log ?? noopLogger
  for (;;) {
    let found: Found | null = null
    // Yedekler denetlenemediyse (ör. disk dolu) "sağlam yedek yok" denmez; nedeni yazılır.
    let checkFailure: string | null = null
    try {
      found = await latestGoodBackup(options)
    } catch (err) {
      log.error('Yedekler doğrulanamadı', { error: err })
      checkFailure =
        err instanceof AppError
          ? err.message
          : 'Bu bilgisayardaki yedekler denetlenemedi. Diskte yer olduğunu kontrol edip tekrar deneyin.'
    }
    const detail = [
      'Uygulama bu haliyle açılmaz. Bozuk dosya silinmez, veri klasöründe saklanır.',
      found
        ? `Son sağlam yedek: ${found.backup.takenAt}. Geri yüklerseniz bu saatten sonraki kayıtlar gelmez.`
        : (checkFailure ??
          'Bu bilgisayarda sağlam bir yedek bulunamadı. USB’deki ya da Google Drive’dan indirdiğiniz yedek dosyasını seçin.')
    ].join('\n\n')
    const choice = await options.ask(CORRUPT_TITLE, detail, [
      ...(found ? [CHOICE_LATEST] : []),
      CHOICE_FILE,
      CHOICE_QUIT
    ])

    let verified: VerifiedBackup | null = null
    try {
      if (choice === CHOICE_LATEST && found) {
        verified = found.verified
      } else {
        found?.verified.discard()
        if (choice !== CHOICE_FILE) return 'quit'
        const path = await options.pickFile()
        if (!path) continue
        verified = await verify(options, path)
      }
      apply(options, verified)
      log.info('Bozuk veritabanı kenara alındı, yedek geri yüklendi')
      return 'restored'
    } catch (err) {
      verified?.discard()
      log.error('Bozuk veritabanı için geri yükleme yapılamadı', { error: err })
      await options.showError(err instanceof AppError ? err.message : FAILED_MESSAGE)
    }
  }
}

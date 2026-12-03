import Database from 'better-sqlite3'
import { randomBytes } from 'node:crypto'
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync
} from 'node:fs'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'
import { AppErrorCode } from '@shared/constants/error-codes'
import { AppError } from '../errors/app-error'
import { sha256File } from './backup-engine'

/** Yedeğin neden reddedildiği; günlüğe yalnızca bu kod yazılır. */
export const RestoreRejectReason = {
  SOURCE_MISSING: 'SOURCE_MISSING',
  CHECKSUM_MISMATCH: 'CHECKSUM_MISMATCH',
  NOT_GZIP: 'NOT_GZIP',
  NOT_SQLITE: 'NOT_SQLITE',
  INTEGRITY_FAILED: 'INTEGRITY_FAILED',
  NOT_MHT: 'NOT_MHT',
  SCHEMA_TOO_NEW: 'SCHEMA_TOO_NEW'
} as const
export type RestoreRejectReason = (typeof RestoreRejectReason)[keyof typeof RestoreRejectReason]

const MESSAGES: Record<RestoreRejectReason, string> = {
  SOURCE_MISSING:
    'Yedek dosyası okunamadı. Dosya silinmiş veya USB bellek çıkarılmış olabilir; kontrol edip yeniden seçin.',
  CHECKSUM_MISMATCH:
    'Yedek reddedildi: sağlama toplamı tutmuyor, dosya bozulmuş veya değiştirilmiş. Başka bir yedek seçin.',
  NOT_GZIP:
    'Yedek reddedildi: dosya açılamadı, bozuk veya bir MHT yedeği değil. Başka bir yedek seçin.',
  NOT_SQLITE:
    'Yedek reddedildi: dosyanın içinde geçerli bir veritabanı yok. Başka bir yedek seçin.',
  INTEGRITY_FAILED:
    'Yedek reddedildi: veritabanı bütünlük kontrolünden geçmedi. Başka bir yedek seçin.',
  NOT_MHT: 'Yedek reddedildi: bu dosya MHT Ön Muhasebe yedeği değil. Başka bir yedek seçin.',
  SCHEMA_TOO_NEW:
    'Yedek reddedildi: yedek bu uygulamadan daha yeni bir sürümle alınmış. Uygulamayı güncelleyip tekrar deneyin.'
}

/** Doğrulamadan geçmeyen yedek; geri yükleme yapılmaz (BR-13). */
export class RestoreRejectedError extends AppError {
  readonly reason: RestoreRejectReason

  constructor(reason: RestoreRejectReason) {
    super(AppErrorCode.BACKUP_INVALID, MESSAGES[reason])
    this.name = 'RestoreRejectedError'
    this.reason = reason
  }
}

export interface VerifyBackupOptions {
  /** `.db.gz` yedek dosyası. */
  path: string
  /** Beklenen SHA-256 (kayıttan veya dosya seçildiği andan); null ise karşılaştırılmaz. */
  expectedSha256: string | null
  /** Uygulamanın bildiği en yüksek migration sürümü; yedek bundan yeni olamaz. */
  appSchemaVersion: number
  /** Açılmış veritabanının yazılacağı klasör (veri klasörüyle aynı diskte olmalı). */
  workDir: string
}

export interface VerifiedBackup {
  /** Açılmış ve doğrulanmış SQLite dosyası; çağıran kullanır veya `discard` ile siler. */
  dbPath: string
  sha256: string
  schemaVersion: number
  /** Geçici dosyayı siler; birden çok çağrılabilir. */
  discard: () => void
}

/** Geçici dosya yazılamadı: yedek bozuk değil, bu bilgisayarda yer veya izin sorunu var. */
function workDirError(err: unknown): AppError {
  const code = (err as { code?: unknown }).code
  return new AppError(
    AppErrorCode.BACKUP_FAILED,
    code === 'ENOSPC'
      ? 'Geri yükleme yapılmadı: diskte yer yok. Yer açıp tekrar deneyin.'
      : 'Geri yükleme yapılmadı: veri klasörüne yazılamıyor. Klasör izinlerini kontrol edip tekrar deneyin.'
  )
}

function check(db: Database.Database): number {
  let integrity: unknown
  try {
    integrity = db.pragma('integrity_check', { simple: true })
  } catch (err) {
    const code = (err as { code?: unknown }).code
    throw new RestoreRejectedError(
      code === 'SQLITE_NOTADB'
        ? RestoreRejectReason.NOT_SQLITE
        : RestoreRejectReason.INTEGRITY_FAILED
    )
  }
  if (integrity !== 'ok') throw new RestoreRejectedError(RestoreRejectReason.INTEGRITY_FAILED)

  const hasMigrations = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'SchemaMigration'")
    .get()
  if (!hasMigrations) throw new RestoreRejectedError(RestoreRejectReason.NOT_MHT)
  const version = db.prepare('SELECT MAX(version) FROM SchemaMigration').pluck().get()
  if (typeof version !== 'number') throw new RestoreRejectedError(RestoreRejectReason.NOT_MHT)
  return version
}

/**
 * Geri yüklemeden önce yedeği doğrular (FR-60, FR-65, BR-13):
 * 1) SHA-256 beklenenle aynı, 2) gzip açılıyor, 3) SQLite `integrity_check` = ok,
 * 4) MHT şeması (SchemaMigration) var ve sürümü uygulamanınkinden yeni değil.
 * Biri başarısızsa `RestoreRejectedError` fırlatılır ve geçici dosya silinir.
 */
export async function verifyBackupFile(options: VerifyBackupOptions): Promise<VerifiedBackup> {
  let sha256: string
  try {
    sha256 = await sha256File(options.path)
  } catch {
    throw new RestoreRejectedError(RestoreRejectReason.SOURCE_MISSING)
  }
  if (options.expectedSha256 !== null && sha256 !== options.expectedSha256) {
    throw new RestoreRejectedError(RestoreRejectReason.CHECKSUM_MISMATCH)
  }

  const dbPath = join(options.workDir, `.restore-${randomBytes(6).toString('hex')}.db`)
  const discard = (): void => {
    for (const suffix of ['', '-wal', '-shm', '-journal'])
      rmSync(`${dbPath}${suffix}`, { force: true })
  }

  try {
    try {
      mkdirSync(options.workDir, { recursive: true })
    } catch (err) {
      throw workDirError(err)
    }
    try {
      await pipeline(createReadStream(options.path), createGunzip(), createWriteStream(dbPath))
    } catch (err) {
      const code = (err as { code?: unknown }).code
      // Yazma tarafındaki hata (disk dolu, izin) yedeğin bozuk olduğunu göstermez.
      if (code === 'ENOSPC' || code === 'EACCES' || code === 'EPERM' || code === 'EROFS') {
        throw workDirError(err)
      }
      throw new RestoreRejectedError(
        code === 'ENOENT' || code === 'EIO'
          ? RestoreRejectReason.SOURCE_MISSING
          : RestoreRejectReason.NOT_GZIP
      )
    }

    let db: Database.Database
    try {
      db = new Database(dbPath, { readonly: true, fileMustExist: true })
    } catch {
      throw new RestoreRejectedError(RestoreRejectReason.NOT_SQLITE)
    }
    let schemaVersion: number
    try {
      schemaVersion = check(db)
    } finally {
      db.close()
    }
    if (schemaVersion > options.appSchemaVersion) {
      throw new RestoreRejectedError(RestoreRejectReason.SCHEMA_TOO_NEW)
    }
    return { dbPath, sha256, schemaVersion, discard }
  } catch (err) {
    discard()
    throw err
  }
}

const STALE_VERIFY_PATTERN = /^\.restore-[0-9a-f]{12}\.db(?:-wal|-shm|-journal)?$/

/**
 * Doğrulama sırasında uygulama zorla kapanırsa açılmış (sıkıştırılmamış) veritabanı kopyası kalır;
 * açılışta silinir. Yalnızca bu modülün ürettiği adlara dokunur.
 */
export function removeStaleVerifyFiles(workDir: string): number {
  if (!existsSync(workDir)) return 0
  let removed = 0
  for (const name of readdirSync(workDir)) {
    if (!STALE_VERIFY_PATTERN.test(name)) continue
    rmSync(join(workDir, name), { force: true })
    removed++
  }
  return removed
}

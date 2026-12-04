import type Database from 'better-sqlite3'
import { createHash, randomBytes } from 'node:crypto'
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGzip, gzipSync } from 'node:zlib'
import { BackupFailureReason } from '@shared/constants/backup'
import { AppErrorCode } from '@shared/constants/error-codes'
import { AppError } from '../errors/app-error'
import { type Logger, noopLogger } from '../logging/file-logger'

/** Veri klasörü altındaki yerel yedek klasörünün adı. */
export const BACKUP_DIR_NAME = 'Yedekler'

export interface BackupSnapshotOptions {
  /** Yedeklerin yazılacağı klasör; yoksa oluşturulur. */
  backupDir: string
  /** Dosya adına yazılan uygulama sürümü (ör. app.getVersion()). */
  appVersion: string
  now?: () => Date
  log?: Logger
}

export interface SyncSnapshotOptions extends BackupSnapshotOptions {
  /** Dosya adının sonuna eklenen kısa etiket (ör. `guncelleme-oncesi`). */
  label: string
}

export interface BackupSnapshot {
  fileName: string
  filePath: string
  sizeBytes: number
  /** Sıkıştırılmış (.db.gz) dosyanın SHA-256 özeti, küçük harf onaltılık. */
  sha256: string
  createdAt: Date
}

const VERSION_PATTERN = /^[0-9A-Za-z.+-]{1,32}$/

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** Yerel saate göre `mht-YYYYMMDD-HHmm-<sürüm>` (uzantısız). */
export function backupBaseName(date: Date, appVersion: string): string {
  const version = VERSION_PATTERN.test(appVersion) ? appVersion : 'surumsuz'
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}`
  return `mht-${day}-${time}-${version}`
}

/** Aynı dakikada ikinci yedek alınırsa `-2`, `-3` … eki verilir; var olan dosyanın üzerine yazılmaz. */
function uniqueFileName(dir: string, baseName: string): string {
  let fileName = `${baseName}.db.gz`
  for (let n = 2; existsSync(join(dir, fileName)); n++) {
    fileName = `${baseName}-${n}.db.gz`
  }
  return fileName
}

const STALE_TEMP_PATTERN = /^(?:\.snapshot-[0-9a-f]+\.db|mht-.+\.db\.gz\.partial)$/

/**
 * Yarıda kalmış yedekten (zorla kapanma, kapanış süresi aşımı) kalan geçici dosyaları siler.
 * Yalnızca bu modülün ürettiği adlara dokunur; tamamlanmış `.db.gz` dosyaları silinmez.
 */
export function removeStaleTempFiles(backupDir: string): number {
  if (!existsSync(backupDir)) return 0
  let removed = 0
  for (const name of readdirSync(backupDir)) {
    if (!STALE_TEMP_PATTERN.test(name)) continue
    rmSync(join(backupDir, name), { force: true })
    removed++
  }
  return removed
}

/** Dosyanın SHA-256 özetini akışla hesaplar (büyük dosyayı belleğe almaz). */
export async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

/** Yedek alınamadığında fırlatılır; `reason` BackupLog'a yazılacak genel neden kodudur. */
export class BackupFailedError extends AppError {
  readonly reason: BackupFailureReason

  constructor(reason: BackupFailureReason, message: string) {
    super(AppErrorCode.BACKUP_FAILED, message)
    this.name = 'BackupFailedError'
    this.reason = reason
  }
}

function toBackupError(err: unknown): BackupFailedError {
  const code =
    typeof err === 'object' && err !== null ? (err as { code?: unknown }).code : undefined
  if (code === 'ENOSPC' || code === 'SQLITE_FULL') {
    return new BackupFailedError(
      BackupFailureReason.DISK_FULL,
      'Yedek alınamadı: diskte yer yok. Yer açıp tekrar deneyin.'
    )
  }
  if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS' || code === 'SQLITE_CANTOPEN') {
    return new BackupFailedError(
      BackupFailureReason.NO_ACCESS,
      'Yedek alınamadı: yedek klasörüne yazılamıyor. Klasör izinlerini kontrol edip tekrar deneyin.'
    )
  }
  return new BackupFailedError(BackupFailureReason.UNKNOWN, 'Yedek alınamadı. Tekrar deneyin.')
}

/**
 * Açık bağlantıdan tutarlı anlık görüntü alır: `VACUUM INTO` ile geçici dosyaya yazar
 * (dosya kopyalama değil), gzip ile sıkıştırır, SHA-256 özetini hesaplar ve geçici dosyayı siler.
 * Sıkıştırılmış dosya önce `.partial` adıyla yazılır, bitince asıl adına taşınır;
 * hata olursa yarım dosya bırakılmaz ve `BACKUP_FAILED` kodlu `AppError` fırlatılır.
 */
export async function createBackupSnapshot(
  db: Database.Database,
  options: BackupSnapshotOptions
): Promise<BackupSnapshot> {
  const log = options.log ?? noopLogger
  const createdAt = (options.now ?? (() => new Date()))()
  const token = randomBytes(6).toString('hex')
  const rawPath = join(options.backupDir, `.snapshot-${token}.db`)
  let partialPath: string | undefined

  try {
    mkdirSync(options.backupDir, { recursive: true })
    db.prepare('VACUUM INTO ?').run(rawPath)

    const fileName = uniqueFileName(
      options.backupDir,
      backupBaseName(createdAt, options.appVersion)
    )
    const filePath = join(options.backupDir, fileName)
    partialPath = `${filePath}.partial`
    await pipeline(
      createReadStream(rawPath),
      createGzip({ level: 9 }),
      createWriteStream(partialPath)
    )
    const sha256 = await sha256File(partialPath)
    const sizeBytes = statSync(partialPath).size
    renameSync(partialPath, filePath)
    partialPath = undefined

    log.info(`Yedek alındı: ${fileName} (${sizeBytes} bayt)`)
    return { fileName, filePath, sizeBytes, sha256, createdAt }
  } catch (err) {
    const error = toBackupError(err)
    log.error('Yedek alınamadı', { code: AppErrorCode.BACKUP_FAILED, error: err })
    throw error
  } finally {
    rmSync(rawPath, { force: true })
    if (partialPath) rmSync(partialPath, { force: true })
  }
}

/**
 * `createBackupSnapshot` ile aynı çıktıyı senkron üretir: açılışta migration'lardan önceki yedek,
 * veritabanı açılışının (senkron) bir adımıdır. Dosyayı belleğe alır.
 */
export function createBackupSnapshotSync(
  db: Database.Database,
  options: SyncSnapshotOptions
): BackupSnapshot {
  const log = options.log ?? noopLogger
  const createdAt = (options.now ?? (() => new Date()))()
  const token = randomBytes(6).toString('hex')
  const rawPath = join(options.backupDir, `.snapshot-${token}.db`)
  let partialPath: string | undefined

  try {
    mkdirSync(options.backupDir, { recursive: true })
    db.prepare('VACUUM INTO ?').run(rawPath)

    const baseName = `${backupBaseName(createdAt, options.appVersion)}-${options.label}`
    const fileName = uniqueFileName(options.backupDir, baseName)
    const filePath = join(options.backupDir, fileName)
    partialPath = `${filePath}.partial`
    const compressed = gzipSync(readFileSync(rawPath), { level: 9 })
    writeFileSync(partialPath, compressed, { flush: true })
    const sha256 = createHash('sha256').update(readFileSync(partialPath)).digest('hex')
    const sizeBytes = statSync(partialPath).size
    renameSync(partialPath, filePath)
    partialPath = undefined

    log.info(`Yedek alındı: ${fileName} (${sizeBytes} bayt)`)
    return { fileName, filePath, sizeBytes, sha256, createdAt }
  } catch (err) {
    const error = toBackupError(err)
    log.error('Yedek alınamadı', { code: AppErrorCode.BACKUP_FAILED, error: err })
    throw error
  } finally {
    rmSync(rawPath, { force: true })
    if (partialPath) rmSync(partialPath, { force: true })
  }
}

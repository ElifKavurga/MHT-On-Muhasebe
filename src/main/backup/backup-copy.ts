import { copyFile, rename, rm, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, join } from 'node:path'
import { BackupFailureReason } from '@shared/constants/backup'
import { BackupFailedError, sha256File } from './backup-engine'

export interface CopiedBackup {
  /** Hedef klasördeki dosya adı (aynı adlı dosya varsa `-2`, `-3` … eki alır). */
  fileName: string
  sizeBytes: number
}

/** Hedefte aynı adlı dosya varsa `-2`, `-3` … eki verilir; var olan dosyanın üzerine yazılmaz. */
function uniqueTargetName(dir: string, fileName: string): string {
  const base = fileName.replace(/\.db\.gz$/, '')
  let candidate = fileName
  for (let n = 2; existsSync(join(dir, candidate)); n++) candidate = `${base}-${n}.db.gz`
  return candidate
}

/** Dosya sistemi hatasını kullanıcıya ne yapacağını söyleyen hataya çevirir. */
export function toCopyError(err: unknown): BackupFailedError {
  const code =
    typeof err === 'object' && err !== null ? (err as { code?: unknown }).code : undefined
  if (code === 'ENOSPC') {
    return new BackupFailedError(
      BackupFailureReason.DISK_FULL,
      'Seçilen klasörde yer yok. Başka bir klasör veya USB bellek seçin.'
    )
  }
  if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') {
    return new BackupFailedError(
      BackupFailureReason.NO_ACCESS,
      'Seçilen klasöre yazılamıyor. Başka bir klasör seçin veya USB belleğin yazma korumasını kaldırın.'
    )
  }
  if (code === 'ENOENT' || code === 'ENOTDIR' || code === 'ENODEV' || code === 'EIO') {
    return new BackupFailedError(
      BackupFailureReason.TARGET_MISSING,
      'Seçilen klasöre ulaşılamıyor. USB bellek takılı mı kontrol edip tekrar deneyin.'
    )
  }
  return new BackupFailedError(
    BackupFailureReason.UNKNOWN,
    'Yedek klasöre kaydedilemedi. Tekrar deneyin.'
  )
}

/** Hedef klasör var ve klasör mü; değilse kullanıcıya ne yapacağını söyleyen hata fırlatır. */
export async function assertTargetFolder(targetDir: string): Promise<void> {
  try {
    const info = await stat(targetDir)
    if (!info.isDirectory()) throw Object.assign(new Error('not a directory'), { code: 'ENOTDIR' })
  } catch (err) {
    throw toCopyError(err)
  }
}

/**
 * Yedek dosyasını hedef klasöre kopyalar ve kopyanın SHA-256 özetini beklenenle karşılaştırır.
 * Önce `.partial` adıyla yazılır, doğrulanınca asıl adına taşınır; hata veya uyuşmazlıkta
 * hedefte yarım ya da bozuk dosya bırakılmaz.
 */
export async function copyBackupToFolder(
  sourcePath: string,
  targetDir: string,
  expectedSha256: string
): Promise<CopiedBackup> {
  let partialPath: string | undefined
  try {
    const info = await stat(targetDir)
    if (!info.isDirectory()) throw Object.assign(new Error('not a directory'), { code: 'ENOTDIR' })

    const fileName = uniqueTargetName(targetDir, basename(sourcePath))
    const finalPath = join(targetDir, fileName)
    partialPath = `${finalPath}.partial`
    await copyFile(sourcePath, partialPath)
    const actual = await sha256File(partialPath)
    if (actual !== expectedSha256) {
      throw new BackupFailedError(
        BackupFailureReason.CHECKSUM_MISMATCH,
        'Kopya doğrulanamadı: sağlama toplamı tutmuyor. USB belleği değiştirip tekrar deneyin.'
      )
    }
    const sizeBytes = (await stat(partialPath)).size
    await rename(partialPath, finalPath)
    partialPath = undefined
    return { fileName, sizeBytes }
  } catch (err) {
    throw err instanceof BackupFailedError ? err : toCopyError(err)
  } finally {
    if (partialPath) await rm(partialPath, { force: true }).catch(() => undefined)
  }
}

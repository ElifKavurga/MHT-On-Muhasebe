/** Diskte yer kalmadığında SQLite'ın ve dosya sisteminin verdiği hata kodları. */
const DISK_FULL_CODES = new Set(['SQLITE_FULL', 'ENOSPC'])

export const DISK_FULL_MESSAGE = 'İşlem tamamlanamadı: diskte yer yok. Yer açıp tekrar deneyin.'

export const DISK_FULL_STARTUP_MESSAGE =
  'Veritabanı açılamadı: diskte yer yok. Yer açıp uygulamayı yeniden açın.'

/** Hata bu bilgisayarda dosya yazılamamasından mı (yer ya da izin)? */
export function isLocalWriteError(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code
  return isDiskFullError(err) || code === 'EACCES' || code === 'EPERM' || code === 'EROFS'
}

export function isDiskFullError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false
  const { code, cause } = err as { code?: unknown; cause?: unknown }
  if (typeof code === 'string' && DISK_FULL_CODES.has(code)) return true
  return cause !== undefined && isDiskFullError(cause)
}

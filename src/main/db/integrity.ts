import type Database from 'better-sqlite3'

/** SQLite'ın dosyanın bozuk ya da veritabanı olmadığını bildirdiği hata kodları. */
const CORRUPTION_CODES = /^SQLITE_(CORRUPT|NOTADB)/

/**
 * Açılış bütünlük kontrolü (NFR-06) geçmedi. Kilitli dosya, izin ya da migration hatası bu sınıfa
 * girmez: onlarda dosya bozuk değildir, yedekten dönüş önerilmez.
 */
export class DatabaseCorruptError extends Error {
  readonly code = 'DB_CORRUPT'

  constructor(options?: ErrorOptions) {
    super('Veritabanı bütünlük kontrolünden geçmedi', options)
    this.name = 'DatabaseCorruptError'
  }
}

export function isCorruptionError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false
  const code = (err as { code?: unknown }).code
  return typeof code === 'string' && CORRUPTION_CODES.test(code)
}

/** `PRAGMA integrity_check`: sayfalar, dizinler ve kısıtlar. Sorun varsa `DatabaseCorruptError`. */
export function assertIntegrity(db: Database.Database): void {
  if (db.pragma('integrity_check', { simple: true }) !== 'ok') throw new DatabaseCorruptError()
}

/**
 * Karşılığı olmayan bağlantı sayısı. Dosya bozulması değildir (eski onarım/elle müdahale izi
 * olabilir); uygulamayı kapatmaz, yalnızca günlüğe uyarı yazılır.
 */
export function countForeignKeyViolations(db: Database.Database): number {
  return (db.pragma('foreign_key_check') as unknown[]).length
}

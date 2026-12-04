import Database from 'better-sqlite3'
import { existsSync } from 'node:fs'
import { isCorruptionError } from './integrity'
import { type Migration, readSchemaState } from './migration-runner'

/**
 * Veritabanı bu uygulamanın bilmediği daha yeni bir sürümün şemasını taşıyor (uygulama eskiye
 * döndürülmüş). Dosya bozuk değildir; açılmaz ve değiştirilmez.
 */
export class DatabaseTooNewError extends Error {
  readonly code = 'DB_SCHEMA_TOO_NEW'

  constructor(
    readonly databaseVersion: number,
    readonly appVersion: number
  ) {
    super(`Veritabanı şeması (${databaseVersion}) uygulamanınkinden (${appVersion}) yeni`)
    this.name = 'DatabaseTooNewError'
  }
}

export const DB_TOO_NEW_MESSAGE =
  'Bu veriler uygulamanın daha yeni bir sürümüyle kullanılmış; bu eski sürüm onları açamaz. ' +
  'Verileriniz değiştirilmedi. Uygulamayı güncelleyin: en son kurulum dosyasını çalıştırıp yeniden açın.'

/**
 * Dosyayı salt okunur açıp daha yeni şemayı reddeder; veritabanı dosyasına yazılmaz (salt okunur
 * bağlantı kapanırken WAL'ı da dosyaya aktarmaz). Dosya yoksa ya da bozuksa sessizce döner:
 * bozukluğu açılış bütünlük kontrolü bildirir.
 */
export function assertSchemaNotNewer(path: string, migrations: Migration[]): void {
  if (!existsSync(path)) return
  const known = Math.max(0, ...migrations.map((m) => m.version))
  let newest: number
  try {
    const db = new Database(path, { readonly: true, fileMustExist: true })
    try {
      newest = Math.max(0, ...readSchemaState(db).applied)
    } finally {
      db.close()
    }
  } catch (err) {
    if (isCorruptionError(err)) return
    throw err
  }
  if (newest > known) throw new DatabaseTooNewError(newest, known)
}

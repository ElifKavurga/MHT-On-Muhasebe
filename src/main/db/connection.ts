import type Database from 'better-sqlite3'
import { app } from 'electron'
import { join } from 'node:path'
import { getLogger } from '../logging'
import { countForeignKeyViolations } from './integrity'
import { loadMigrations } from './migrations-loader'
import { openDatabase } from './open-database'

export const DB_FILE_NAME = 'mht_local.db'

let instance: Database.Database | null = null

export function getDbPath(): string {
  return join(app.getPath('userData'), DB_FILE_NAME)
}

/** Veritabanını açar (zaten açıksa mevcut bağlantıyı döndürür); WAL ve foreign_keys ayarlanır, bekleyen migration'lar uygulanır. */
export function openDb(): Database.Database {
  if (instance) return instance
  try {
    instance = openDatabase(getDbPath(), loadMigrations())
  } catch (err) {
    getLogger('db').error('Veritabanı açılamadı', { error: err })
    throw err
  }
  if (countForeignKeyViolations(instance) > 0) {
    getLogger('db').warn('Karşılığı olmayan kayıt bağlantısı var', {
      code: 'FOREIGN_KEY_VIOLATION'
    })
  }
  return instance
}

/** Açık bağlantıyı döndürür; openDb çağrılmadan kullanılırsa hata verir. */
export function getDb(): Database.Database {
  if (!instance) throw new Error('Veritabanı bağlantısı açık değil')
  return instance
}

export function closeDb(): void {
  if (!instance) return
  const db = instance
  instance = null
  db.close()
}

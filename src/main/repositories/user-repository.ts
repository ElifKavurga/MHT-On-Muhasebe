import type Database from 'better-sqlite3'

export interface NewUser {
  username: string
  passwordHash: string
  recoveryCodeHash: string
}

export interface UserCredentials {
  id: number
  username: string
  passwordHash: string
}

/** `User` tablosuna yalnızca SQL erişimi. Uygulama tek kullanıcılıdır. */
export class UserRepository {
  private readonly findStmt: Database.Statement<[string], UserCredentials>
  private readonly countStmt: Database.Statement<[], { count: number }>
  private readonly insertStmt: Database.Statement<[string, string, string, string, string]>

  constructor(db: Database.Database) {
    this.findStmt = db.prepare(
      'SELECT id, username, password_hash AS passwordHash FROM User WHERE username = ?'
    )
    this.countStmt = db.prepare('SELECT COUNT(*) AS count FROM User')
    this.insertStmt = db.prepare(
      `INSERT INTO User (username, password_hash, recovery_code_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    )
  }

  /** Kullanıcı adına göre kullanıcıyı bulur (tam eşleşme, büyük/küçük harf duyarlı). */
  findByUsername(username: string): UserCredentials | null {
    return this.findStmt.get(username) ?? null
  }

  count(): number {
    return this.countStmt.get()?.count ?? 0
  }

  hasUser(): boolean {
    return this.count() > 0
  }

  /** Yeni kullanıcıyı ekler ve `id` değerini döndürür. */
  create(user: NewUser): number {
    const now = new Date().toISOString()
    const result = this.insertStmt.run(
      user.username,
      user.passwordHash,
      user.recoveryCodeHash,
      now,
      now
    )
    return Number(result.lastInsertRowid)
  }
}

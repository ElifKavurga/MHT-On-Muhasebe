import type Database from 'better-sqlite3'

export interface NewUser {
  username: string
  passwordHash: string
  recoveryCodeHash: string
}

export interface RecoveryTarget {
  id: number
  recoveryCodeHash: string | null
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
  private readonly recoveryTargetStmt: Database.Statement<[], RecoveryTarget>
  private readonly resetStmt: Database.Statement<[string, string, number]>
  private readonly findByIdStmt: Database.Statement<[number], UserCredentials>
  private readonly setPasswordStmt: Database.Statement<[string, string, number]>
  private readonly setRecoveryStmt: Database.Statement<[string, string, number]>

  constructor(db: Database.Database) {
    this.findStmt = db.prepare(
      'SELECT id, username, password_hash AS passwordHash FROM User WHERE username = ?'
    )
    this.recoveryTargetStmt = db.prepare(
      'SELECT id, recovery_code_hash AS recoveryCodeHash FROM User ORDER BY id LIMIT 1'
    )
    this.resetStmt = db.prepare(
      'UPDATE User SET password_hash = ?, recovery_code_hash = NULL, updated_at = ? WHERE id = ?'
    )
    this.findByIdStmt = db.prepare(
      'SELECT id, username, password_hash AS passwordHash FROM User WHERE id = ?'
    )
    this.setPasswordStmt = db.prepare(
      'UPDATE User SET password_hash = ?, updated_at = ? WHERE id = ?'
    )
    this.setRecoveryStmt = db.prepare(
      'UPDATE User SET recovery_code_hash = ?, updated_at = ? WHERE id = ?'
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

  /** Tek kullanıcının kurtarma kodu hash'i (oturumsuz sıfırlama için). */
  findRecoveryTarget(): RecoveryTarget | null {
    return this.recoveryTargetStmt.get() ?? null
  }

  /** Tek UPDATE ile yeni parola hash'i yazılır ve kullanılan kurtarma kodu geçersiz kılınır. */
  resetPasswordAndClearRecovery(id: number, passwordHash: string): void {
    this.resetStmt.run(passwordHash, new Date().toISOString(), id)
  }

  findById(id: number): UserCredentials | null {
    return this.findByIdStmt.get(id) ?? null
  }

  /** Parola hash'ini günceller; ham parola buraya gelmez. */
  updatePasswordHash(id: number, passwordHash: string): void {
    this.setPasswordStmt.run(passwordHash, new Date().toISOString(), id)
  }

  /** Kurtarma kodu hash'ini günceller; eski kod geçersiz olur. */
  updateRecoveryCodeHash(id: number, recoveryCodeHash: string): void {
    this.setRecoveryStmt.run(recoveryCodeHash, new Date().toISOString(), id)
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

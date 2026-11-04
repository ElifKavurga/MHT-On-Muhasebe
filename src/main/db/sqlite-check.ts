import Database from 'better-sqlite3'

/** Native modülün Electron main sürecinde yüklendiğini bellek içi `SELECT 1` ile doğrular. */
export function checkSqlite(): void {
  const db = new Database(':memory:')
  try {
    const row = db.prepare('SELECT 1 AS ok').get() as { ok: number }
    if (row.ok !== 1) throw new Error('SQLite doğrulama sorgusu beklenen sonucu vermedi')
  } finally {
    db.close()
  }
}

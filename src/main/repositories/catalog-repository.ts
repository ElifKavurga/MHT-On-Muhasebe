import type Database from 'better-sqlite3'
import type {
  CategoryInput,
  CategoryRecord,
  UnitInput,
  UnitRecord,
  WarehouseInput,
  WarehouseRecord
} from '@shared/schemas/catalog'

export interface CatalogFilter {
  search?: string | undefined
  isActive: boolean | 'all'
  page: number
  pageSize: number
}

/** Depo, kategori ve birim tablolarının ortak erişim arayüzü. */
export interface CatalogRepo<Rec extends { id: number }, In> {
  list(filter: CatalogFilter): { items: Rec[]; total: number }
  findById(id: number): Rec | undefined
  create(input: In): Rec
  update(id: number, input: In): Rec | undefined
  /** Pasife alır; kayıt yoksa false. */
  archive(id: number): boolean
}

interface Config<Rec, In> {
  table: string
  /** Aramada bakılan sütunlar. */
  searchColumns: string[]
  columns: string
  map: (row: Record<string, unknown>) => Rec
  insertColumns: string[]
  values: (input: In) => unknown[]
}

class SqlCatalogRepo<Rec extends { id: number }, In> implements CatalogRepo<Rec, In> {
  constructor(
    private readonly db: Database.Database,
    private readonly cfg: Config<Rec, In>
  ) {}

  list(filter: CatalogFilter): { items: Rec[]; total: number } {
    const where: string[] = []
    const params: unknown[] = []
    if (filter.isActive !== 'all') {
      where.push('is_active = ?')
      params.push(filter.isActive ? 1 : 0)
    }
    const search = filter.search?.trim()
    if (search) {
      const like = `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
      where.push(`(${this.cfg.searchColumns.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(' OR ')})`)
      for (let i = 0; i < this.cfg.searchColumns.length; i++) params.push(like)
    }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
    const total = (
      this.db.prepare(`SELECT COUNT(*) AS n FROM ${this.cfg.table} ${clause}`).get(...params) as {
        n: number
      }
    ).n
    const rows = this.db
      .prepare(
        `SELECT ${this.cfg.columns} FROM ${this.cfg.table} ${clause}
         ORDER BY name COLLATE NOCASE, id LIMIT ? OFFSET ?`
      )
      .all(...params, filter.pageSize, (filter.page - 1) * filter.pageSize) as Record<
      string,
      unknown
    >[]
    return { items: rows.map(this.cfg.map), total }
  }

  findById(id: number): Rec | undefined {
    const row = this.db
      .prepare(`SELECT ${this.cfg.columns} FROM ${this.cfg.table} WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined
    return row ? this.cfg.map(row) : undefined
  }

  create(input: In): Rec {
    const cols = this.cfg.insertColumns
    const result = this.db
      .prepare(
        `INSERT INTO ${this.cfg.table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`
      )
      .run(...this.cfg.values(input))
    return this.findById(Number(result.lastInsertRowid)) as Rec
  }

  update(id: number, input: In): Rec | undefined {
    const cols = this.cfg.insertColumns
    const result = this.db
      .prepare(
        `UPDATE ${this.cfg.table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`
      )
      .run(...this.cfg.values(input), id)
    return result.changes > 0 ? this.findById(id) : undefined
  }

  archive(id: number): boolean {
    return (
      this.db.prepare(`UPDATE ${this.cfg.table} SET is_active = 0 WHERE id = ?`).run(id).changes > 0
    )
  }
}

const bool = (v: unknown): boolean => v === 1

export class CategoryRepository extends SqlCatalogRepo<CategoryRecord, CategoryInput> {
  constructor(db: Database.Database) {
    super(db, {
      table: 'Category',
      searchColumns: ['name'],
      columns: 'id, name, is_active, created_at',
      map: (r) => ({
        id: r['id'] as number,
        name: r['name'] as string,
        isActive: bool(r['is_active']),
        createdAt: r['created_at'] as string
      }),
      insertColumns: ['name'],
      values: (i) => [i.name]
    })
  }
}

export class UnitRepository extends SqlCatalogRepo<UnitRecord, UnitInput> {
  constructor(db: Database.Database) {
    super(db, {
      table: 'Unit',
      searchColumns: ['name', 'code'],
      columns: 'id, name, code, is_active, created_at',
      map: (r) => ({
        id: r['id'] as number,
        name: r['name'] as string,
        code: r['code'] as string,
        isActive: bool(r['is_active']),
        createdAt: r['created_at'] as string
      }),
      insertColumns: ['name', 'code'],
      values: (i) => [i.name, i.code]
    })
  }
}

export class WarehouseRepository extends SqlCatalogRepo<WarehouseRecord, WarehouseInput> {
  constructor(private readonly conn: Database.Database) {
    super(conn, {
      table: 'Warehouse',
      searchColumns: ['name', 'code'],
      columns: 'id, code, name, is_default, is_active, created_at',
      map: (r) => ({
        id: r['id'] as number,
        code: r['code'] as string,
        name: r['name'] as string,
        isDefault: bool(r['is_default']),
        isActive: bool(r['is_active']),
        createdAt: r['created_at'] as string
      }),
      insertColumns: ['code', 'name'],
      values: (i) => [i.code, i.name]
    })
  }

  /** `DEP-0001` biçimindeki kodlardan en büyük numara; yoksa 0. */
  maxCodeNumber(): number {
    const row = this.conn
      .prepare(
        "SELECT MAX(CAST(SUBSTR(code, 5) AS INTEGER)) AS n FROM Warehouse WHERE code GLOB 'DEP-[0-9]*'"
      )
      .get() as { n: number | null }
    return row.n ?? 0
  }
}

import { categoryInputSchema, unitInputSchema, warehouseInputSchema } from '@shared/schemas/catalog'
import type { FieldErrors } from '@shared/types/ipc'

export type CatalogKind = 'warehouse' | 'category' | 'unit'

export type CatalogFieldName = 'code' | 'name'

export interface CatalogFieldDef {
  name: CatalogFieldName
  label: string
  hint?: string
  maxLength: number
}

export interface CatalogConfig {
  kind: CatalogKind
  /** Sekme başlığı. */
  tabLabel: string
  emptyTitle: string
  emptyDescription: string
  loadingMessage: string
  fields: CatalogFieldDef[]
}

export const CATALOGS: readonly CatalogConfig[] = [
  {
    kind: 'warehouse',
    tabLabel: 'Depolar',
    emptyTitle: 'Henüz depo kartı bulunmuyor',
    emptyDescription: 'Yeni depo ekleyerek başlayın',
    loadingMessage: 'Depolar yükleniyor',
    fields: [
      {
        name: 'code',
        label: 'Depo kodu',
        hint: 'Boş bırakırsanız otomatik verilir (örn. DEP-0002)',
        maxLength: 20
      },
      { name: 'name', label: 'Depo adı', maxLength: 80 }
    ]
  },
  {
    kind: 'category',
    tabLabel: 'Kategoriler',
    emptyTitle: 'Henüz kategori bulunmuyor',
    emptyDescription: 'Yeni kategori ekleyerek başlayın',
    loadingMessage: 'Kategoriler yükleniyor',
    fields: [{ name: 'name', label: 'Kategori adı', maxLength: 80 }]
  },
  {
    kind: 'unit',
    tabLabel: 'Birimler',
    emptyTitle: 'Henüz birim bulunmuyor',
    emptyDescription: 'Yeni birim ekleyerek başlayın',
    loadingMessage: 'Birimler yükleniyor',
    fields: [
      { name: 'name', label: 'Birim adı', maxLength: 40 },
      { name: 'code', label: 'Birim kodu', hint: 'Örn. ADT, KG', maxLength: 10 }
    ]
  }
]

export function catalogConfig(kind: CatalogKind): CatalogConfig {
  return CATALOGS.find((c) => c.kind === kind) as CatalogConfig
}

export type CatalogValues = Partial<Record<CatalogFieldName, string>>

export type CatalogConvertResult =
  | { ok: true; input: { name: string; code?: string } }
  | { ok: false; fieldErrors: Partial<Record<CatalogFieldName, string>> }

const SCHEMAS = {
  warehouse: warehouseInputSchema,
  category: categoryInputSchema,
  unit: unitInputSchema
} as const

/** Form değerlerini ilgili kartın şemasıyla doğrular; hatalar alan bazında Türkçe döner. */
export function convertCatalogValues(
  kind: CatalogKind,
  values: CatalogValues
): CatalogConvertResult {
  const names = catalogConfig(kind).fields.map((f) => f.name)
  const raw = Object.fromEntries(names.map((n) => [n, values[n] ?? '']))
  const parsed = SCHEMAS[kind].safeParse(raw)
  if (parsed.success) return { ok: true, input: parsed.data }
  const fieldErrors: Partial<Record<CatalogFieldName, string>> = {}
  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0])
    if ((key === 'code' || key === 'name') && !fieldErrors[key]) fieldErrors[key] = issue.message
  }
  return { ok: false, fieldErrors }
}

/** Sunucu alan hatalarından forma bağlanabilenler (ilk mesaj). */
export function serverCatalogErrors(
  fieldErrors: FieldErrors | undefined
): Partial<Record<CatalogFieldName, string>> {
  const out: Partial<Record<CatalogFieldName, string>> = {}
  for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
    const first = messages[0]
    if ((key === 'code' || key === 'name') && first) out[key] = first
  }
  return out
}

export const DEFAULT_WARNING = 'Varsayılan depo pasife alınamaz'

/** Varsayılan depo için pasife alma düğmesi kapalıdır. */
export function canArchive(record: { isActive: boolean; isDefault?: boolean }): boolean {
  return record.isActive && record.isDefault !== true
}

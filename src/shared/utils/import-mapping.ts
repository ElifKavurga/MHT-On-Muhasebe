import { IMPORT_TEMPLATES, type ImportTemplateKind } from '../constants/import-templates'

/** Başlık karşılaştırması için: Türkçe küçük harf, aksansız, yalnızca harf ve rakam. */
export function normalizeHeader(text: string): string {
  return text
    .toLocaleLowerCase('tr')
    .replaceAll('ı', 'i')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

/**
 * Dosya başlıklarını şablon sütunlarına eşler: sonuç şablon sütunu sırasında, dosyadaki sütun
 * dizini veya eşleşme yoksa null. Başlık farkı (büyük/küçük harf, boşluk, Türkçe karakter)
 * önemsizdir; aynı başlık iki kez varsa ilki alınır.
 */
export function suggestMapping(
  kind: ImportTemplateKind,
  headers: readonly string[]
): (number | null)[] {
  const normalized = headers.map(normalizeHeader)
  return IMPORT_TEMPLATES[kind].columns.map((column) => {
    const wanted = normalizeHeader(column.header)
    const index = normalized.indexOf(wanted)
    return index === -1 ? null : index
  })
}

/** Eşleştirme geçerli mi: zorunlu şablon sütunları eşlenmiş olmalı; bir dosya sütunu iki kez seçilemez. */
export function mappingProblems(
  kind: ImportTemplateKind,
  mapping: readonly (number | null)[]
): string[] {
  const problems: string[] = []
  const seen = new Set<number>()
  IMPORT_TEMPLATES[kind].columns.forEach((column, i) => {
    const target = mapping[i] ?? null
    if (target === null) {
      if (column.required) problems.push(`"${column.header}" sütunu için dosyadan bir sütun seçin`)
    } else if (seen.has(target)) {
      problems.push(`Bir dosya sütunu yalnızca bir alana eşlenebilir ("${column.header}")`)
    } else seen.add(target)
  })
  return problems
}

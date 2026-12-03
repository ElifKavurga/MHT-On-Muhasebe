import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CODE_PATTERN, LOG_FILE_PATTERN, MODULE_PATTERN, sanitizeMessage } from './file-logger'

const LEVELS = new Set(['INFO', 'WARN', 'ERROR'])
const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/

/** Günlük dosyaları, eskiden yeniye (tarih, sonra aynı günün sıra numarası). */
function logFiles(dir: string): string[] {
  return readdirSync(dir)
    .flatMap((name) => {
      const match = LOG_FILE_PATTERN.exec(name)
      return match?.[1] ? [{ name, date: match[1], index: Number(match[2] ?? 0) }] : []
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.index - b.index)
    .map((f) => f.name)
}

/** S9-A3.3 öncesi sürümler bu satıra belge adını (cari adı içerebilir) yazıyordu. */
const OLD_PDF_LINE = /^.+ PDF olarak kaydedildi$/

/**
 * Bir günlük satırını rapora girecek metne çevirir. Yalnızca bilinen alanlar alınır ve yeniden
 * temizlenir; beklenmeyen biçimdeki satır atılır (elle eklenmiş ya da bozuk içerik rapora girmez).
 */
export function formatLogLine(line: string): string | null {
  let entry: unknown
  try {
    entry = JSON.parse(line)
  } catch {
    return null
  }
  if (typeof entry !== 'object' || entry === null) return null
  const { ts, level, module, message, code, errorName } = entry as Record<string, unknown>
  if (typeof ts !== 'string' || !TIMESTAMP_PATTERN.test(ts)) return null
  if (typeof level !== 'string' || !LEVELS.has(level)) return null
  if (typeof module !== 'string' || !MODULE_PATTERN.test(module)) return null
  if (typeof message !== 'string') return null
  const codeText = typeof code === 'string' && CODE_PATTERN.test(code) ? ` [${code}]` : ''
  const nameText =
    typeof errorName === 'string' && MODULE_PATTERN.test(errorName) ? ` (${errorName})` : ''
  const text = sanitizeMessage(message).replace(OLD_PDF_LINE, 'PDF kaydedildi')
  return `${ts} ${level} ${module}: ${text}${codeText}${nameText}`
}

/** Son `limit` günlük satırı, eskiden yeniye. Klasör ya da dosya okunamazsa o kısım atlanır. */
export function readRecentLogLines(dir: string, limit: number): string[] {
  let files: string[]
  try {
    files = logFiles(dir)
  } catch {
    return []
  }
  let lines: string[] = []
  for (const file of files.reverse()) {
    if (lines.length >= limit) break
    try {
      const formatted = readFileSync(join(dir, file), 'utf8')
        .split('\n')
        .flatMap((line) => formatLogLine(line) ?? [])
      lines = [...formatted, ...lines]
    } catch {
      continue
    }
  }
  return lines.slice(-limit)
}

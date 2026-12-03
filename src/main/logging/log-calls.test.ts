import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * S9-A3.3 (kural 6): günlük mesajı sabit metindir. Mesaja giren her değişken burada tek tek, neden
 * güvenli olduğuyla onaylıdır; yeni bir değişken eklenirse bu test kişisel veri açısından baktırır.
 */

const ROOT = resolve(__dirname, '..')

/** `dosya | ifade` -> neden kişisel/finansal veri taşımaz. */
const APPROVED: Readonly<Record<string, string>> = {
  'backup/backup-engine.ts | fileName': 'tarih ve sürümden üretilen yedek adı',
  'backup/backup-engine.ts | sizeBytes': 'bayt sayısı',
  'export/export-service.ts | title': 'sabit liste adı (Cariler, Ürünler …)',
  'export/export-service.ts | request.format': 'xlsx ya da csv',
  'export/export-service.ts | String(rowCount)': 'satır sayısı',
  'import/import-validate-service.ts | String(valid.length)': 'satır sayısı',
  'import/import-validate-service.ts | String(file.rows.length - valid.length)': 'satır sayısı',
  'ipc/handler.ts | channel': 'sabit IPC kanal adı',
  'ipc/index.ts | channel': 'sabit IPC kanal adı',
  'notifications/evaluator.ts | rule.code': 'sabit kural kodu',
  'print/print-service.ts | request.document': 'sabit belge türü',
  'services/backup-service.ts | removed': 'silinen yedek sayısı',
  'services/drive-folder-service.ts | String(found.length)': 'bulunan klasör sayısı',
  'services/drive-retention-service.ts | String(trashed)': 'çöpe taşınan yedek sayısı',
  'services/drive-upload-service.ts | existing': 'iki sabit metinden biri',
  'services/drive-upload-service.ts | String(failed)': 'deneme sayısı',
  "services/restore-service.ts | pre.fileName ?? ''": 'tarih ve sürümden üretilen yedek adı',
  // Mesajın tamamı değişken olanlar.
  'index.ts | describeGoogleConfig(googleConfig)': 'sabit yapılandırma durumu metni',
  'services/google-auth-service.ts | logMessage': 'çağıranların verdiği sabit metin'
}

const CALL = /(?:\blog|Log|\blog\?|getLogger\('[\w-]+'\))\)?\??\.(?:info|warn|error)\(\s*/g

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sources(path)
    return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : []
  })
}

/** Günlük çağrılarında mesaja giren değişken ifadeler. */
function dynamicParts(source: string): string[] {
  const found: string[] = []
  for (const match of source.matchAll(CALL)) {
    const rest = source.slice(match.index + match[0].length)
    if (rest.startsWith("'")) continue
    if (rest.startsWith('`')) {
      const template = rest.slice(1, rest.indexOf('`', 1))
      for (const part of template.matchAll(/\$\{([^}]*)\}/g)) found.push(part[1] ?? '')
    } else if (rest.startsWith('revokedAtGoogle')) {
      continue // iki sabit metinden biri
    } else {
      found.push((/^[\w.]+(?:\([\w.]*\))?/.exec(rest)?.[0] ?? rest.slice(0, 40)).trim())
    }
  }
  return found
}

describe('günlük mesajları', () => {
  const used = sources(ROOT).flatMap((file) => {
    const name = relative(ROOT, file).replace(/\\/g, '/')
    return dynamicParts(readFileSync(file, 'utf8')).map((part) => `${name} | ${part}`)
  })

  it('tarama günlük çağrılarını bulur', () => {
    expect(used.length).toBeGreaterThan(10)
    expect(dynamicParts('this.log.info(`${doc.title} kaydedildi`)')).toEqual(['doc.title'])
    expect(dynamicParts('log.warn(party.name)')).toEqual(['party.name'])
  })

  it('mesaja yalnızca onaylı değişkenler girer', () => {
    expect(used.filter((u) => !(u in APPROVED))).toEqual([])
  })

  it('onay listesinde kullanılmayan kayıt kalmaz', () => {
    expect(Object.keys(APPROVED).filter((key) => !used.includes(key))).toEqual([])
  })
})

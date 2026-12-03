import { existsSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

/** Yazdırma belgesinin geçici klasör öneki; `mkdtemp` sonuna altı karakter ekler. */
export const PRINT_TEMP_PREFIX = 'mht-print-'

const STALE_DIR_PATTERN = /^mht-print-[A-Za-z0-9]{6}$/

/**
 * Önizleme açıkken uygulama zorla kapanırsa belge (cari ekstre, fatura) geçici klasörde kalır;
 * açılışta silinir. Yalnızca bu uygulamanın ürettiği adlara dokunur; silinemeyen klasör atlanır.
 */
export function removeStalePrintDirs(tempDir: string): number {
  if (!existsSync(tempDir)) return 0
  let removed = 0
  for (const entry of readdirSync(tempDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !STALE_DIR_PATTERN.test(entry.name)) continue
    try {
      rmSync(join(tempDir, entry.name), { recursive: true, force: true })
      removed++
    } catch {
      // Dosya başka bir süreçte açıksa sonraki açılışta yeniden denenir.
    }
  }
  return removed
}

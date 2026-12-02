import { execFile } from 'node:child_process'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/**
 * 3 günlük deneme (S9-A1.1 kararı). Başlangıç anı iki yere yazılır (veri klasöründe dosya ve
 * Windows kayıt defteri); ikisinden eski olan geçerlidir, biri silinirse diğerinden onarılır.
 * Saat geri alınırsa deneme bitmiş sayılır. Amaç sıradan hileyi zorlaştırmaktır; iki kayıt da
 * silinirse deneme yeniden başlar (belgelenmiş sınır, docs/LISANS_TASARIMI.md).
 */

export const TRIAL_MS = 72 * 60 * 60 * 1000
/** Son görülen andan bu kadar geriye giden saat, saat oynamış sayılır. */
export const CLOCK_TOLERANCE_MS = 24 * 60 * 60 * 1000
/** Son görülen an diske bu aralıktan sık yazılmaz. */
const LAST_SEEN_WRITE_INTERVAL_MS = 10 * 60 * 1000

export interface TrialRecord {
  /** Deneme başlangıcı (epoch ms). */
  start: number
  /** Uygulamanın en son açık görüldüğü an (epoch ms). */
  lastSeen: number
}

export interface TrialBackend {
  read: () => Promise<TrialRecord | null>
  write: (record: TrialRecord) => Promise<void>
}

export interface TrialEvaluation {
  endsAt: number
  msLeft: number
  expired: boolean
  clockTampered: boolean
}

export function evaluateTrial(record: TrialRecord, now: number): TrialEvaluation {
  const endsAt = record.start + TRIAL_MS
  const clockTampered =
    now < record.lastSeen - CLOCK_TOLERANCE_MS || now < record.start - CLOCK_TOLERANCE_MS
  const msLeft = Math.max(0, endsAt - now)
  return { endsAt, msLeft, expired: clockTampered || msLeft === 0, clockTampered }
}

/** Kayıtları birleştirir: en eski başlangıç, en geç görülme; hiç kayıt yoksa şimdi başlar. */
export function mergeRecords(records: (TrialRecord | null)[], now: number): TrialRecord {
  const valid = records.filter((r): r is TrialRecord => r !== null)
  if (valid.length === 0) return { start: now, lastSeen: now }
  return {
    start: Math.min(...valid.map((r) => r.start)),
    lastSeen: Math.max(...valid.map((r) => r.lastSeen))
  }
}

function parseRecord(value: unknown): TrialRecord | null {
  if (typeof value !== 'object' || value === null) return null
  const { start, lastSeen } = value as Record<string, unknown>
  if (typeof start !== 'number' || typeof lastSeen !== 'number') return null
  if (!Number.isFinite(start) || !Number.isFinite(lastSeen) || start <= 0 || lastSeen <= 0) {
    return null
  }
  return { start, lastSeen }
}

/** Veri klasöründeki JSON dosyası. */
export function fileBackend(path: string): TrialBackend {
  return {
    async read() {
      try {
        return parseRecord(JSON.parse(await readFile(path, 'utf8')))
      } catch {
        return null
      }
    },
    async write(record) {
      await mkdir(dirname(path), { recursive: true })
      const temp = `${path}.tmp`
      await writeFile(temp, JSON.stringify(record), 'utf8')
      await rename(temp, path)
    }
  }
}

const REG_KEY = 'HKCU\\Software\\MHT On Muhasebe'
const REG_VALUE = 'Deneme'

function reg(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('reg.exe', args, { windowsHide: true, timeout: 10_000 }, (err, stdout) => {
      if (err) reject(new Error(`Kayıt defteri işlemi başarısız: ${err.message}`))
      else resolve(stdout)
    })
  })
}

/** Windows kayıt defteri (HKCU). */
export function registryBackend(): TrialBackend {
  return {
    async read() {
      try {
        const out = await reg(['query', REG_KEY, '/v', REG_VALUE])
        const match = /REG_SZ\s+(\d+),(\d+)/.exec(out)
        return match ? parseRecord({ start: Number(match[1]), lastSeen: Number(match[2]) }) : null
      } catch {
        return null
      }
    },
    async write(record) {
      await reg([
        'add',
        REG_KEY,
        '/v',
        REG_VALUE,
        '/t',
        'REG_SZ',
        '/d',
        `${String(record.start)},${String(record.lastSeen)}`,
        '/f'
      ])
    }
  }
}

/**
 * Deneme durumu bellekte tutulur (kayıt defteri her sorguda okunmaz); açılışta `load` ile
 * kayıtlar birleştirilir, eksik olan kopya onarılır. Son görülme anı seyrek yazılır.
 */
export class TrialStore {
  private record: TrialRecord | null = null
  private lastWrite = 0

  constructor(
    private readonly backends: readonly TrialBackend[],
    private readonly now: () => number = Date.now
  ) {}

  async load(): Promise<void> {
    const now = this.now()
    const read = await Promise.all(this.backends.map((b) => b.read()))
    const merged = mergeRecords(read, now)
    // Saat geri alınmışsa son görülme anı düşürülmez; denetim `evaluate`te yapılır.
    this.record = { start: merged.start, lastSeen: Math.max(merged.lastSeen, merged.start) }
    const { start, lastSeen } = this.record
    // Eksik ya da eskimiş kopya (silinmiş kayıt defteri/dosya) onarılır.
    if (read.some((r) => r === null || r.start !== start || r.lastSeen !== lastSeen)) {
      await this.persist(now)
    }
  }

  /** Şimdiki durumu değerlendirir; saat normalse son görülme anını (seyrek) ilerletir. */
  async evaluate(): Promise<TrialEvaluation> {
    if (!this.record) await this.load()
    const record = this.record as TrialRecord
    const now = this.now()
    const result = evaluateTrial(record, now)
    if (!result.clockTampered && now > record.lastSeen) {
      record.lastSeen = now
      if (now - this.lastWrite >= LAST_SEEN_WRITE_INTERVAL_MS) await this.persist(now)
    }
    return result
  }

  private async persist(now: number): Promise<void> {
    const record = this.record
    if (!record) return
    this.lastWrite = now
    // Bir yedek yazılamasa da (ör. kayıt defteri engelli) öbürü yazılır.
    await Promise.allSettled(this.backends.map((b) => b.write(record)))
  }
}

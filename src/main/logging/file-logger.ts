import { appendFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'

export type LogLevel = 'INFO' | 'WARN' | 'ERROR'

export interface LogContext {
  /** Genel hata kodu (ör. INTERNAL_ERROR, SQLITE_CONSTRAINT). */
  code?: string
  /** Yalnızca türü (`name`) ve kodu (`code`) günlüğe yazılır; mesajı ve yığını yazılmaz. */
  error?: unknown
}

export interface Logger {
  info(message: string, context?: LogContext): void
  warn(message: string, context?: LogContext): void
  error(message: string, context?: LogContext): void
}

export interface FileLoggerOptions {
  dir: string
  /** Bir dosyanın azami boyutu; aşılınca aynı günün sonraki dosyasına geçilir. */
  maxBytes?: number
  /** Kaç günlük dosya tutulur (bugün dahil); eskileri silinir. */
  retentionDays?: number
  now?: () => Date
}

export const LOG_FILE_PATTERN = /^mht-(\d{4}-\d{2}-\d{2})(?:\.(\d+))?\.log$/
export const MODULE_PATTERN = /^[a-z0-9:_.-]{1,40}$/i
export const CODE_PATTERN = /^[A-Z0-9_]{1,40}$/
const MAX_MESSAGE_LENGTH = 200

/** Güvenlik ağı: mesaja kaçan yol ve e-posta gibi değerleri siler, tek satıra indirir. */
export function sanitizeMessage(message: string): string {
  return message
    .replace(/[A-Za-z]:[\\/][^\s"']*/g, '[yol]')
    .replace(/(?:\/[\w.@~-]+){2,}/g, '[yol]')
    .replace(/\\\\[^\s"']+/g, '[yol]')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[e-posta]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_MESSAGE_LENGTH)
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const code = (error as { code?: unknown }).code
  return typeof code === 'string' && CODE_PATTERN.test(code) ? code : undefined
}

function errorName(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined
  return MODULE_PATTERN.test(error.name) ? error.name : 'Error'
}

function utcDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/**
 * Günlük ve boyuta göre dönen günlük dosyası. Satır biçimi (JSON):
 * `{"ts","level","module","message","code?","errorName?"}`. Kişisel/finansal veri, parola,
 * tam dosya yolu, hata mesajı ve yığın yazılmaz. Günlük yazma hatası uygulamayı etkilemez.
 */
export class FileLogger {
  private readonly dir: string
  private readonly maxBytes: number
  private readonly retentionDays: number
  private readonly now: () => Date
  private currentDate: string | null = null
  private index = 0

  constructor(options: FileLoggerOptions) {
    this.dir = options.dir
    this.maxBytes = options.maxBytes ?? 5 * 1024 * 1024
    this.retentionDays = options.retentionDays ?? 7
    this.now = options.now ?? (() => new Date())
  }

  forModule(module: string): Logger {
    const name = MODULE_PATTERN.test(module) ? module : 'unknown'
    return {
      info: (message, context) => {
        this.write('INFO', name, message, context)
      },
      warn: (message, context) => {
        this.write('WARN', name, message, context)
      },
      error: (message, context) => {
        this.write('ERROR', name, message, context)
      }
    }
  }

  write(level: LogLevel, module: string, message: string, context: LogContext = {}): void {
    try {
      const date = this.now()
      mkdirSync(this.dir, { recursive: true })
      this.rollIfNeeded(utcDate(date))

      const code = context.code ?? errorCode(context.error)
      const name = errorName(context.error)
      const entry = {
        ts: date.toISOString(),
        level,
        module,
        message: sanitizeMessage(message),
        ...(code !== undefined && CODE_PATTERN.test(code) ? { code } : {}),
        ...(name !== undefined ? { errorName: name } : {})
      }
      appendFileSync(this.filePath(), JSON.stringify(entry) + '\n', 'utf8')
    } catch {
      // Günlük yazılamıyorsa uygulama çalışmaya devam eder.
    }
  }

  private filePath(): string {
    const suffix = this.index === 0 ? '' : `.${this.index}`
    return join(this.dir, `mht-${this.currentDate}${suffix}.log`)
  }

  private rollIfNeeded(date: string): void {
    if (date !== this.currentDate) {
      this.currentDate = date
      this.index = this.highestIndex(date)
      this.cleanup(date)
    }
    const path = this.filePath()
    if (existsSync(path) && statSync(path).size >= this.maxBytes) this.index += 1
  }

  private highestIndex(date: string): number {
    let highest = 0
    for (const file of readdirSync(this.dir)) {
      const match = LOG_FILE_PATTERN.exec(file)
      if (match?.[1] === date) highest = Math.max(highest, Number(match[2] ?? 0))
    }
    return highest
  }

  private cleanup(today: string): void {
    const cutoff = new Date(`${today}T00:00:00.000Z`)
    cutoff.setUTCDate(cutoff.getUTCDate() - (this.retentionDays - 1))
    const cutoffDate = utcDate(cutoff)
    for (const file of readdirSync(this.dir)) {
      const match = LOG_FILE_PATTERN.exec(file)
      if (match?.[1] !== undefined && match[1] < cutoffDate) {
        try {
          unlinkSync(join(this.dir, file))
        } catch {
          // Silinemeyen eski dosya bir sonraki temizlikte yeniden denenir.
        }
      }
    }
  }
}

export const noopLogger: Logger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined
}

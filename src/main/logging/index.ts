import { app } from 'electron'
import { join } from 'node:path'
import { FileLogger, type Logger, noopLogger } from './file-logger'

export type { LogContext, Logger } from './file-logger'

let fileLogger: FileLogger | null = null

export function getLogDir(): string {
  return join(app.getPath('userData'), 'logs')
}

/** `userData/logs` altına yazan günlükçüyü başlatır; uygulama açılışında bir kez çağrılır. */
export function initLogging(): void {
  fileLogger ??= new FileLogger({ dir: getLogDir() })
}

/** Modüle özel günlükçü; `initLogging` çağrılmadan önce hiçbir şey yazmaz. */
export function getLogger(module: string): Logger {
  return fileLogger ? fileLogger.forModule(module) : noopLogger
}

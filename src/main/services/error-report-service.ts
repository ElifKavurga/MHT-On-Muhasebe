import { ERROR_REPORT_LOG_LINES, type ErrorReportContext } from '@shared/schemas/error-report'
import type { SessionStore } from '../auth/session-store'
import { readRecentLogLines } from '../logging/log-reader'

export interface ErrorReportDependencies {
  appVersion: string
  /** Ör. "Windows_NT 10.0.26100 (x64)". */
  os: string
  /** `userData/logs`. */
  logDir: string
  getInstallationId: () => Promise<string>
  now?: () => Date
}

/**
 * “Hatayı bildir” içeriği (FR-67, NFR-10). Veritabanını okumaz: yalnızca sürüm, işletim sistemi,
 * kurulum kimliği ve zaten kişisel/finansal veri içermeyen günlük satırları. Hiçbir şey göndermez.
 */
export class ErrorReportService {
  constructor(
    private readonly session: SessionStore,
    private readonly deps: ErrorReportDependencies
  ) {}

  async getContext(): Promise<ErrorReportContext> {
    this.session.require()
    let installationId: string | null = null
    try {
      installationId = await this.deps.getInstallationId()
    } catch {
      // Kimlik okunamasa da rapor hazırlanabilir.
    }
    return {
      createdAt: (this.deps.now?.() ?? new Date()).toISOString(),
      appVersion: this.deps.appVersion,
      os: this.deps.os,
      installationId,
      logLines: readRecentLogLines(this.deps.logDir, ERROR_REPORT_LOG_LINES)
    }
  }
}

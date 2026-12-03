import { writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { DEVELOPER_EMAIL } from '@shared/constants/app'
import { AppErrorCode } from '@shared/constants/error-codes'
import { composeErrorReport } from '@shared/error-report-text'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import {
  ERROR_REPORT_LOG_LINES,
  type ErrorReportContext,
  errorReportSaveRequestSchema,
  errorReportSendRequestSchema
} from '@shared/schemas/error-report'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { sendGmail } from '../google/gmail-client'
import type { FetchLike } from '../google/oauth-flow'
import { type Logger, noopLogger } from '../logging/file-logger'
import { readRecentLogLines } from '../logging/log-reader'

export const ERROR_REPORT_SUBJECT = 'MHT Ön Muhasebe hata raporu'

export const REPORT_STALE_MESSAGE = 'Rapor içeriği güncel değil. Pencereyi kapatıp yeniden açın.'
export const REPORT_NO_PERMISSION_MESSAGE =
  'Gmail gönderme izni yok. Google hesabını Yedekleme sayfasından bağlayıp bu pencereden Gmail izni verin.'
export const REPORT_OFFLINE_MESSAGE = 'İnternet bağlantısı yok. Bağlantı gelince yeniden gönderin.'
export const REPORT_BUSY_MESSAGE = 'Rapor gönderiliyor. Bitmesini bekleyin.'

export const REPORT_SAVE_FAILED_MESSAGE =
  'Rapor dosyası kaydedilemedi. Başka bir klasör seçip yeniden deneyin.'

/** Windows Not Defteri için satır sonu CRLF; başta UTF-8 işareti (Türkçe karakterler). */
const BOM = String.fromCharCode(0xfeff)
const toFileContent = (text: string): string => `${BOM}${text.replace(/\r?\n/g, '\r\n')}\r\n`

/** Ör. "mht-hata-raporu-2026-12-03-1200.txt" (UTC). */
export function reportFileName(createdAt: string): string {
  return `mht-hata-raporu-${createdAt.slice(0, 10)}-${createdAt.slice(11, 16).replace(':', '')}.txt`
}

const SEND_FAILURES = {
  unauthorized: 'Google oturumu kabul edilmedi. Yedekleme sayfasından yeniden bağlanın.',
  forbidden:
    'Google gönderime izin vermedi. Gmail iznini yeniden verin; sürerse geliştiriciye bildirin.',
  rejected: 'Google raporu kabul etmedi. Bir süre sonra yeniden deneyin.',
  network:
    'Google’dan yanıt alınamadı; rapor gitmemiş olabilir. İnternet bağlantısını kontrol edip yeniden gönderin.'
} as const

/** Gönderim için gereken Google erişimi (`GoogleAuthService`). */
export interface ReportMailAccess {
  getStatus: () => Promise<{ mailAllowed: boolean }>
  getAccessToken: () => Promise<string>
  invalidateAccessToken: () => void
}

export interface ErrorReportDependencies {
  /** Kayıt penceresi (main süreç); vazgeçilirse null. */
  chooseSavePath: (defaultName: string) => Promise<string | null>
  mail: ReportMailAccess
  fetchImpl?: FetchLike
  isOnline?: () => boolean
  log?: Logger
  appVersion: string
  /** Ör. "Windows_NT 10.0.26100 (x64)". */
  os: string
  /** `userData/logs`. */
  logDir: string
  getInstallationId: () => Promise<string>
  now?: () => Date
}

/**
 * “Hatayı bildir” (FR-67, NFR-10). Veritabanını okumaz: yalnızca sürüm, işletim sistemi, kurulum
 * kimliği ve zaten kişisel/finansal veri içermeyen günlük satırları. Yalnızca kullanıcı onaylayıp
 * gönderince, gösterdiği içeriğin aynısını geliştiriciye yollar. Rapor ve açıklama günlüğe yazılmaz.
 */
export class ErrorReportService {
  /** Önizlemede gösterilen son içerik; gönderilen de budur. */
  private shown: ErrorReportContext | null = null
  private sending = false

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
    this.shown = {
      createdAt: (this.deps.now?.() ?? new Date()).toISOString(),
      appVersion: this.deps.appVersion,
      os: this.deps.os,
      installationId,
      logLines: readRecentLogLines(this.deps.logDir, ERROR_REPORT_LOG_LINES)
    }
    return this.shown
  }

  async send(request: IpcRequest<'error-report:send'>): Promise<IpcResponse<'error-report:send'>> {
    this.session.require()
    const { description, createdAt } = errorReportSendRequestSchema.parse(request)
    if (this.sending) throw AppError.businessRule(REPORT_BUSY_MESSAGE)
    const context = this.requireShown(createdAt)
    this.sending = true
    try {
      if (!(await this.deps.mail.getStatus()).mailAllowed) {
        throw AppError.businessRule(REPORT_NO_PERMISSION_MESSAGE)
      }
      if (this.deps.isOnline?.() === false) throw AppError.businessRule(REPORT_OFFLINE_MESSAGE)
      await this.deliver(composeErrorReport(description, context))
      // Aynı içerik ikinci kez gönderilemez.
      this.shown = null
      this.deps.log?.info('Hata raporu gönderildi')
      return { sent: true }
    } finally {
      this.sending = false
    }
  }

  /**
   * Gönderilemeyen raporun yedek yolu (FR-68): internet ve Google gerekmez. Dosyayı kullanıcı kendisi
   * gönderir. Yazılan, önizlemede gösterilenin aynısıdır; dosya yolu günlüğe yazılmaz.
   */
  async save(request: IpcRequest<'error-report:save'>): Promise<IpcResponse<'error-report:save'>> {
    this.session.require()
    const { description, createdAt } = errorReportSaveRequestSchema.parse(request)
    const context = this.requireShown(createdAt)
    const path = await this.deps.chooseSavePath(reportFileName(createdAt))
    if (!path) return { status: 'cancelled', fileName: null }
    try {
      await writeFile(path, toFileContent(composeErrorReport(description, context)), 'utf8')
    } catch (err) {
      this.deps.log?.warn('Hata raporu dosyaya kaydedilemedi', { error: err })
      throw AppError.businessRule(REPORT_SAVE_FAILED_MESSAGE)
    }
    return { status: 'saved', fileName: basename(path) }
  }

  /** İsteğin, önizlemede gösterilen içeriğe ait olduğunu doğrular. */
  private requireShown(createdAt: string): ErrorReportContext {
    if (!this.shown || this.shown.createdAt !== createdAt) {
      throw AppError.businessRule(REPORT_STALE_MESSAGE)
    }
    return this.shown
  }

  /** Reddedilen erişim belirteci bir kez yenilenip yeniden denenir. */
  private async deliver(text: string): Promise<void> {
    const mail = { to: DEVELOPER_EMAIL, subject: ERROR_REPORT_SUBJECT, text }
    const attempt = async () =>
      sendGmail(mail, await this.deps.mail.getAccessToken(), this.deps.fetchImpl)
    let result = await attempt()
    if (!result.ok && result.reason === 'unauthorized') {
      this.deps.mail.invalidateAccessToken()
      result = await attempt()
    }
    if (result.ok) return
    ;(this.deps.log ?? noopLogger).warn('Hata raporu gönderilemedi', {
      code: `GMAIL_${result.status ?? 'NETWORK'}`
    })
    throw new AppError(AppErrorCode.BUSINESS_RULE, SEND_FAILURES[result.reason])
  }
}

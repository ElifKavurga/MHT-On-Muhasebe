import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { composeErrorReport } from '@shared/error-report-text'
import { ipcContract } from '@shared/ipc/contract'
import { errorReportContextSchema, errorReportFormSchema } from '@shared/schemas/error-report'
import { SessionStore } from '../auth/session-store'
import { ErrorReportService } from './error-report-service'

let dir: string
let session: SessionStore

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-error-report-'))
  session = new SessionStore()
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

function service(getInstallationId = () => Promise.resolve('MHT-AAAAA-BBBBB-CCCCC-DDDDD')) {
  return new ErrorReportService(session, {
    appVersion: '1.0.0',
    os: 'Windows_NT 10.0 (x64)',
    logDir: dir,
    getInstallationId,
    now: () => new Date('2026-12-03T12:00:00.000Z')
  })
}

describe('ErrorReportService', () => {
  it('oturum yoksa reddeder', async () => {
    await expect(service().getContext()).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    expect(ipcContract).toHaveProperty('error-report:get-context')
  })

  it('sürüm, işletim sistemi, kurulum kimliği ve son 100 günlük satırını verir', async () => {
    session.start(1, 'deneme')
    const lines = Array.from({ length: 130 }, (_, i) =>
      JSON.stringify({
        ts: '2026-12-03T10:00:00.000Z',
        level: 'INFO',
        module: 'app',
        message: `satır ${i}`
      })
    )
    writeFileSync(join(dir, 'mht-2026-12-03.log'), lines.join('\n'))
    const context = errorReportContextSchema.parse(await service().getContext())
    expect(context).toMatchObject({
      createdAt: '2026-12-03T12:00:00.000Z',
      appVersion: '1.0.0',
      installationId: 'MHT-AAAAA-BBBBB-CCCCC-DDDDD'
    })
    expect(context.logLines).toHaveLength(100)
    expect(context.logLines[99]).toContain('satır 129')
  })

  it('kurulum kimliği okunamazsa rapor yine hazırlanır', async () => {
    session.start(1, 'deneme')
    const context = await service(() => Promise.reject(new Error('reg yok'))).getContext()
    expect(context.installationId).toBeNull()
    const text = composeErrorReport('  Fatura onaylanmadı  ', context)
    expect(text).toContain('Açıklama:\nFatura onaylanmadı\n')
    expect(text).toContain('Kurulum kimliği: (okunamadı)')
    expect(text).toContain('(günlük kaydı yok)')
  })
})

describe('hata raporu formu', () => {
  it('açıklama ve onay zorunludur', () => {
    const empty = errorReportFormSchema.safeParse({ description: '   ', consent: false })
    expect(empty.error?.issues.map((i) => i.path[0])).toEqual(['description', 'consent'])
    expect(
      errorReportFormSchema.safeParse({ description: 'Yazdırma penceresi açılmadı', consent: true })
        .success
    ).toBe(true)
  })
})

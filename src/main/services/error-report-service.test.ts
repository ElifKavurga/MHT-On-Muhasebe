import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { composeErrorReport } from '@shared/error-report-text'
import { ipcContract } from '@shared/ipc/contract'
import { errorReportContextSchema, errorReportFormSchema } from '@shared/schemas/error-report'
import { SessionStore } from '../auth/session-store'
import {
  type ErrorReportDependencies,
  ErrorReportService,
  REPORT_BUSY_MESSAGE,
  REPORT_NO_PERMISSION_MESSAGE,
  REPORT_OFFLINE_MESSAGE,
  REPORT_SAVE_FAILED_MESSAGE,
  REPORT_STALE_MESSAGE
} from './error-report-service'

let dir: string
let session: SessionStore

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-error-report-'))
  session = new SessionStore()
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

function mailAccess(mailAllowed = true) {
  return {
    getStatus: vi.fn(() => Promise.resolve({ mailAllowed })),
    getAccessToken: vi.fn(() => Promise.resolve('ERISIM')),
    invalidateAccessToken: vi.fn()
  }
}

function service(overrides: Partial<ErrorReportDependencies> = {}) {
  return new ErrorReportService(session, {
    appVersion: '1.0.0',
    os: 'Windows_NT 10.0 (x64)',
    logDir: dir,
    getInstallationId: () => Promise.resolve('MHT-AAAAA-BBBBB-CCCCC-DDDDD'),
    now: () => new Date('2026-12-03T12:00:00.000Z'),
    mail: mailAccess(),
    chooseSavePath: () => Promise.resolve(null),
    ...overrides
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
    const context = await service({
      getInstallationId: () => Promise.reject(new Error('reg yok'))
    }).getContext()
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

describe('ErrorReportService.send', () => {
  const REQUEST = {
    description: 'Yazdırma penceresi açılmadı',
    consent: true,
    createdAt: '2026-12-03T12:00:00.000Z'
  }
  it('gönderim sürerken ikinci gönderim reddedilir', async () => {
    session.start(1, 'deneme')
    let release: (value: { mailAllowed: boolean }) => void = () => undefined
    const mail = mailAccess()
    mail.getStatus.mockReturnValue(new Promise((resolve) => (release = resolve)))
    const s = service({ mail })
    await s.getContext()
    const first = s.send(REQUEST)
    await expect(s.send(REQUEST)).rejects.toMatchObject({ message: REPORT_BUSY_MESSAGE })
    release({ mailAllowed: false })
    await expect(first).rejects.toMatchObject({ message: REPORT_NO_PERMISSION_MESSAGE })
    // İlk gönderim bitince kilit açılır.
    await expect(s.send(REQUEST)).rejects.toMatchObject({ message: REPORT_NO_PERMISSION_MESSAGE })
  })

  const reply = (...statuses: number[]) => {
    const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
    for (const status of statuses) fn.mockResolvedValueOnce(new Response('{}', { status }))
    return fn
  }
  const sentText = (fetchImpl: ReturnType<typeof reply>) => {
    const { raw } = JSON.parse(fetchImpl.mock.calls[0]?.[1].body as string) as { raw: string }
    const mime = Buffer.from(raw, 'base64url').toString('utf8')
    const [headers = '', body = ''] = mime.split('\r\n\r\n')
    return { headers, text: Buffer.from(body, 'base64').toString('utf8') }
  }

  beforeEach(() => {
    session.start(1, 'deneme')
  })

  it('önizlemedeki içeriğin aynısını geliştiriciye bir kez gönderir', async () => {
    const fetchImpl = reply(200)
    const s = service({ fetchImpl })
    const context = await s.getContext()
    // Önizlemeden sonra yazılan günlük satırı gönderime girmez.
    writeFileSync(
      join(dir, 'mht-2026-12-03.log'),
      JSON.stringify({ ts: REQUEST.createdAt, level: 'INFO', module: 'app', message: 'sonradan' })
    )
    expect(await s.send(REQUEST)).toEqual({ sent: true })
    const { headers, text } = sentText(fetchImpl)
    expect(headers).toContain('To: mht.on.muhasebe@gmail.com')
    expect(text).toBe(composeErrorReport(REQUEST.description, context))
    expect(text).not.toContain('sonradan')
    expect(fetchImpl.mock.calls[0]?.[1].headers).toMatchObject({ authorization: 'Bearer ERISIM' })
    await expect(s.send(REQUEST)).rejects.toMatchObject({ message: REPORT_STALE_MESSAGE })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('onaysız, oturumsuz ya da gösterilmemiş içeriği göndermez', async () => {
    const fetchImpl = reply(200)
    const s = service({ fetchImpl })
    await expect(s.send(REQUEST)).rejects.toMatchObject({ message: REPORT_STALE_MESSAGE })
    await s.getContext()
    await expect(s.send({ ...REQUEST, consent: false })).rejects.toThrow()
    session.end()
    await expect(s.send(REQUEST)).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it("Gmail izni ya da internet yoksa Google'a gitmez", async () => {
    const fetchImpl = reply(200)
    const noPermission = service({ fetchImpl, mail: mailAccess(false) })
    await noPermission.getContext()
    await expect(noPermission.send(REQUEST)).rejects.toMatchObject({
      message: REPORT_NO_PERMISSION_MESSAGE
    })
    const offline = service({ fetchImpl, isOnline: () => false })
    await offline.getContext()
    await expect(offline.send(REQUEST)).rejects.toMatchObject({ message: REPORT_OFFLINE_MESSAGE })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('reddedilen belirteci bir kez yeniler', async () => {
    const mail = mailAccess()
    const fetchImpl = reply(401, 200)
    const s = service({ fetchImpl, mail })
    await s.getContext()
    expect(await s.send(REQUEST)).toEqual({ sent: true })
    expect(mail.invalidateAccessToken).toHaveBeenCalledTimes(1)
  })

  it('hatada ne yapılacağını söyler ve rapor yeniden gönderilebilir', async () => {
    const warn = vi.fn()
    const fetchImpl = reply(403)
    fetchImpl.mockRejectedValueOnce(new TypeError('ağ')).mockResolvedValueOnce(new Response('{}'))
    const s = service({ fetchImpl, log: { info: vi.fn(), warn, error: vi.fn() } })
    await s.getContext()
    await expect(s.send(REQUEST)).rejects.toThrow(/gönderime izin vermedi/)
    await expect(s.send(REQUEST)).rejects.toThrow(/yanıt alınamadı/)
    expect(await s.send(REQUEST)).toEqual({ sent: true })
    expect(warn.mock.calls.map((c) => (c[1] as { code: string }).code)).toEqual([
      'GMAIL_403',
      'GMAIL_NETWORK'
    ])
    expect(JSON.stringify(warn.mock.calls)).not.toContain('Yazdırma')
  })
})

describe('ErrorReportService.save (FR-68)', () => {
  const REQUEST = {
    description: 'Yazdırma penceresi açılmadı',
    createdAt: '2026-12-03T12:00:00.000Z'
  }

  beforeEach(() => {
    session.start(1, 'deneme')
  })

  it('internet ve Gmail izni olmadan önizlemedeki içeriği seçilen dosyaya yazar', async () => {
    const path = join(dir, 'rapor.txt')
    const chooseSavePath = vi.fn(() => Promise.resolve(path))
    const mail = mailAccess(false)
    const s = service({ chooseSavePath, mail, isOnline: () => false })
    const context = await s.getContext()
    expect(await s.save(REQUEST)).toEqual({ status: 'saved', fileName: 'rapor.txt' })
    expect(chooseSavePath).toHaveBeenCalledWith('mht-hata-raporu-2026-12-03-1200.txt')
    const content = readFileSync(path, 'utf8')
    expect(content.charCodeAt(0)).toBe(0xfeff)
    expect(content.slice(1).replace(/\r\n/g, '\n')).toBe(
      `${composeErrorReport(REQUEST.description, context)}\n`
    )
    expect(content).toContain('\r\n')
    expect(mail.getAccessToken).not.toHaveBeenCalled()
    // Kaydettikten sonra aynı rapor yeniden kaydedilebilir.
    expect((await s.save(REQUEST)).status).toBe('saved')
  })

  it('vazgeçilirse dosya yazmaz', async () => {
    const s = service()
    await s.getContext()
    expect(await s.save(REQUEST)).toEqual({ status: 'cancelled', fileName: null })
  })

  it('yazılamazsa ne yapılacağını söyler', async () => {
    const path = join(dir, 'yok', 'rapor.txt')
    const s = service({ chooseSavePath: () => Promise.resolve(path) })
    await s.getContext()
    await expect(s.save(REQUEST)).rejects.toMatchObject({ message: REPORT_SAVE_FAILED_MESSAGE })
    expect(existsSync(path)).toBe(false)
  })

  it('oturumsuz ya da gösterilmemiş içerikte kayıt penceresi açılmaz', async () => {
    const chooseSavePath = vi.fn(() => Promise.resolve(null))
    const s = service({ chooseSavePath })
    await expect(s.save(REQUEST)).rejects.toMatchObject({ message: REPORT_STALE_MESSAGE })
    session.end()
    await expect(s.save(REQUEST)).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    expect(chooseSavePath).not.toHaveBeenCalled()
  })
})

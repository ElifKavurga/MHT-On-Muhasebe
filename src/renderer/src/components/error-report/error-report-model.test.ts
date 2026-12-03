import { describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { loadErrorReport, saveErrorReport, sendErrorReport } from './error-report-model'

const context = {
  createdAt: '2026-12-03T12:00:00.000Z',
  appVersion: '1.0.0',
  os: 'Windows_NT',
  installationId: null,
  logLines: []
}

describe('loadErrorReport', () => {
  it('içeriği, servis hatasını ve iletişim hatasını ayırır', async () => {
    await expect(
      loadErrorReport({ getContext: () => Promise.resolve({ ok: true, data: context }) })
    ).resolves.toEqual({ status: 'ready', context })
    await expect(
      loadErrorReport({
        getContext: () =>
          Promise.resolve({ ok: false, code: AppErrorCode.INTERNAL_ERROR, message: 'Olmadı.' })
      })
    ).resolves.toEqual({ status: 'error', message: 'Olmadı.' })
    await expect(
      loadErrorReport({ getContext: () => Promise.reject(new Error('x')) })
    ).resolves.toMatchObject({ status: 'error' })
  })
})

describe('sendErrorReport', () => {
  const request = { description: 'Yazdırma açılmadı', consent: true, createdAt: 'x' }

  it('sonucu, servis hatasını ve iletişim hatasını ayırır', async () => {
    await expect(
      sendErrorReport({ send: () => Promise.resolve({ ok: true, data: { sent: true } }) }, request)
    ).resolves.toEqual({ ok: true })
    await expect(
      sendErrorReport(
        {
          send: () =>
            Promise.resolve({ ok: false, code: AppErrorCode.BUSINESS_RULE, message: 'İzin yok.' })
        },
        request
      )
    ).resolves.toEqual({ ok: false, message: 'İzin yok.' })
    await expect(
      sendErrorReport({ send: () => Promise.reject(new Error('x')) }, request)
    ).resolves.toMatchObject({ ok: false })
  })
})

describe('saveErrorReport', () => {
  const request = { description: 'Yazdırma açılmadı', createdAt: 'x' }

  it('kaydedilince nereye gönderileceğini söyler, vazgeçilince susar', async () => {
    const saved = await saveErrorReport(
      {
        save: () => Promise.resolve({ ok: true, data: { status: 'saved', fileName: 'r.txt' } })
      },
      request
    )
    expect(saved).toMatchObject({ ok: true })
    expect(saved.ok && saved.notice).toContain('r.txt kaydedildi')
    expect(saved.ok && saved.notice).toContain('mht.on.muhasebe@gmail.com')
    await expect(
      saveErrorReport(
        {
          save: () => Promise.resolve({ ok: true, data: { status: 'cancelled', fileName: null } })
        },
        request
      )
    ).resolves.toEqual({ ok: true, notice: null })
    await expect(
      saveErrorReport({ save: () => Promise.reject(new Error('x')) }, request)
    ).resolves.toMatchObject({ ok: false })
  })
})

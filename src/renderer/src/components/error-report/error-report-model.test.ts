import { describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { loadErrorReport } from './error-report-model'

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

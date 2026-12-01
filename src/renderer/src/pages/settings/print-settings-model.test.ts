import { describe, expect, it, vi } from 'vitest'
import {
  PDF_FAILED_MESSAGE,
  PREVIEW_FAILED_MESSAGE,
  TEST_PAGE_REQUEST,
  openPreview,
  savePdf
} from './print-settings-model'

const failure = { ok: false as const, code: 'UNAUTHORIZED' as const, message: 'Oturum açık değil.' }

function api(overrides: Partial<Parameters<typeof savePdf>[0]> = {}) {
  return {
    preview: vi.fn(() =>
      Promise.resolve({ ok: true as const, data: { status: 'opened' as const } })
    ),
    savePdf: vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        data: { status: 'saved' as const, fileName: 'Deneme.pdf' }
      })
    ),
    ...overrides
  }
}

describe('yazdırma ayarları modeli', () => {
  it('önizleme yalnızca belge türünü gönderir, başarıda bildirim yoktur', async () => {
    const a = api()
    expect(await openPreview(a, TEST_PAGE_REQUEST)).toEqual({ ok: true, notice: null })
    expect(a.preview).toHaveBeenCalledWith({ document: 'test-page' })
  })

  it('PDF kaydedilince dosya adı bildirilir, vazgeçilince bildirim yoktur', async () => {
    expect(await savePdf(api(), TEST_PAGE_REQUEST)).toEqual({
      ok: true,
      notice: 'PDF kaydedildi: Deneme.pdf'
    })
    const cancelled = api({
      savePdf: vi.fn(() =>
        Promise.resolve({ ok: true as const, data: { status: 'cancelled' as const } })
      )
    })
    expect(await savePdf(cancelled, TEST_PAGE_REQUEST)).toEqual({ ok: true, notice: null })
  })

  it('sunucu hatası mesajıyla, istisna sabit mesajla döner', async () => {
    const failing = api({
      preview: vi.fn(() => Promise.resolve(failure)),
      savePdf: vi.fn(() => Promise.reject(new Error('ipc koptu')))
    })
    expect(await openPreview(failing, TEST_PAGE_REQUEST)).toEqual({
      ok: false,
      message: 'Oturum açık değil.'
    })
    expect(await savePdf(failing, TEST_PAGE_REQUEST)).toEqual({
      ok: false,
      message: PDF_FAILED_MESSAGE
    })
    const throwing = api({ preview: vi.fn(() => Promise.reject(new Error('x'))) })
    expect(await openPreview(throwing, TEST_PAGE_REQUEST)).toEqual({
      ok: false,
      message: PREVIEW_FAILED_MESSAGE
    })
  })
})

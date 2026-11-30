import { describe, expect, it, vi } from 'vitest'
import { EXPORT_ERROR, exportNotice, runExport, withoutPaging } from './export-model'

describe('dışa aktarma modeli', () => {
  it('sayfa alanları ayıklanır, süzgeç kalır (tüm sayfalar aktarılır)', () => {
    expect(
      withoutPaging({ search: 'gıda', isActive: true as const, page: 3, pageSize: 25 })
    ).toEqual({ search: 'gıda', isActive: true })
  })

  it('istek: liste + süzgeç + seçilen biçim', async () => {
    const list = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        data: { status: 'saved' as const, fileName: 'Cariler-2026-11-30.xlsx', rowCount: 12 }
      })
    )
    const result = await runExport(
      { list },
      { list: 'account-party', filters: { isActive: true } },
      'xlsx'
    )
    expect(list).toHaveBeenCalledWith({
      list: 'account-party',
      filters: { isActive: true },
      format: 'xlsx'
    })
    expect(result).toEqual({ ok: true, notice: '12 satır kaydedildi: Cariler-2026-11-30.xlsx' })
  })

  it('vazgeçilince bildirim yok; hata ve istisna mesajı', async () => {
    expect(exportNotice({ status: 'cancelled' })).toBeNull()
    expect(
      await runExport(
        {
          list: () =>
            Promise.resolve({ ok: false as const, code: 'BUSINESS_RULE' as const, message: 'Açık' })
        },
        { list: 'product', filters: {} },
        'csv'
      )
    ).toEqual({ ok: false, message: 'Açık' })
    expect(
      await runExport(
        { list: () => Promise.reject(new Error('x')) },
        { list: 'product', filters: {} },
        'csv'
      )
    ).toEqual({ ok: false, message: EXPORT_ERROR })
  })
})

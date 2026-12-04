import { describe, expect, it, vi } from 'vitest'
import { PARTY_LOAD_ERROR, PARTY_OPTION_LIMIT, loadPartyOptions } from './quick-payment-model'

const page = { items: [], total: 0, page: 1, pageSize: PARTY_OPTION_LIMIT }

describe('hızlı tahsilat/ödeme cari listesi', () => {
  it('yalnızca aktif carileri ister; boş aramayı göndermez', async () => {
    const list = vi.fn().mockResolvedValue({ ok: true, data: page })
    expect(await loadPartyOptions({ list }, '  ')).toEqual({
      status: 'ready',
      parties: [],
      total: 0
    })
    expect(list).toHaveBeenCalledWith({ isActive: true, page: 1, pageSize: PARTY_OPTION_LIMIT })
  })

  it('arama metnini kırparak gönderir', async () => {
    const list = vi.fn().mockResolvedValue({ ok: true, data: page })
    await loadPartyOptions({ list }, ' kaya ')
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ search: 'kaya' }))
  })

  it('sunucu hatasını ve çağrı hatasını hata durumuna çevirir', async () => {
    const refused = vi.fn().mockResolvedValue({ ok: false, code: 'X', message: 'Oturum kapalı' })
    expect(await loadPartyOptions({ list: refused }, '')).toEqual({
      status: 'error',
      message: 'Oturum kapalı'
    })
    const broken = vi.fn().mockRejectedValue(new Error('ipc'))
    expect(await loadPartyOptions({ list: broken }, '')).toEqual({
      status: 'error',
      message: PARTY_LOAD_ERROR
    })
  })
})

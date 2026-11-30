import { describe, expect, it, vi } from 'vitest'
import { EMPTY_COMPANY_INFO } from '@shared/schemas/company'
import {
  COMPANY_LOAD_ERROR,
  COMPANY_SAVED_MESSAGE,
  DEFAULT_SETTINGS_TAB,
  SETTINGS_TABS,
  loadCompanyInfo
} from './settings-model'

const info = { ...EMPTY_COMPANY_INFO, title: 'MHT Ticaret', taxNo: '1234567890' }

describe('Ayarlar sekmeleri', () => {
  it('varsayılan sekme Firma bilgileridir ve listede bulunur', () => {
    expect(DEFAULT_SETTINGS_TAB).toBe('company')
    expect(SETTINGS_TABS).toEqual([
      { key: 'company', label: 'Firma bilgileri' },
      { key: 'security', label: 'Güvenlik' },
      { key: 'stock', label: 'Stok' },
      { key: 'backup', label: 'Yedekleme' },
      { key: 'audit', label: 'Denetim kayıtları' }
    ])
  })

  it('başarı bildirimi cümle düzeninde, süssüzdür', () => {
    expect(COMPANY_SAVED_MESSAGE).toBe('Firma bilgileri kaydedildi')
  })
})

describe('loadCompanyInfo', () => {
  it('başarılı yanıtta bilgiyi hazır durumda döner', async () => {
    const get = vi.fn().mockResolvedValue({ ok: true, data: info })
    expect(await loadCompanyInfo({ get })).toEqual({ status: 'ready', info })
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('kayıt yoksa boş alanlarla hazır durumda döner (hata değildir)', async () => {
    const get = vi.fn().mockResolvedValue({ ok: true, data: EMPTY_COMPANY_INFO })
    expect(await loadCompanyInfo({ get })).toEqual({ status: 'ready', info: EMPTY_COMPANY_INFO })
  })

  it('başarısız yanıtta sunucu mesajıyla hata durumu verir', async () => {
    const get = vi
      .fn()
      .mockResolvedValue({ ok: false, code: 'UNAUTHORIZED', message: 'Oturum açık değil.' })
    expect(await loadCompanyInfo({ get })).toEqual({
      status: 'error',
      message: 'Oturum açık değil.'
    })
  })

  it('istisnada hata durumu verir', async () => {
    const get = vi.fn().mockRejectedValue(new Error('köprü koptu'))
    expect(await loadCompanyInfo({ get })).toEqual({
      status: 'error',
      message: COMPANY_LOAD_ERROR
    })
  })
})

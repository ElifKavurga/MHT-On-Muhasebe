import { describe, expect, it, vi } from 'vitest'
import {
  GROUP_LIMIT,
  SEARCH_FAILED_MESSAGE,
  type SearchApi,
  commandEntries,
  moveSelection,
  searchRecords
} from './search-model'

const page = <T>(items: T[]) => ({
  ok: true as const,
  data: { items, total: items.length, page: 1, pageSize: GROUP_LIMIT }
})

function fakeApi() {
  return {
    accountParty: {
      list: vi
        .fn()
        .mockResolvedValue(
          page([{ id: 1, name: 'Deneme Ltd.', type: 'CUSTOMER', isActive: false }])
        )
    },
    invoice: {
      list: vi.fn().mockResolvedValue(
        page([
          {
            id: 2,
            invoiceNumber: null,
            accountPartyName: 'Deneme Ltd.',
            issueDate: '2026-03-05',
            grandTotal: 12000,
            status: 'DRAFT'
          }
        ])
      )
    },
    product: {
      list: vi
        .fn()
        .mockResolvedValue(page([{ id: 3, name: 'Defter', code: 'D-1', isActive: true }]))
    }
  } satisfies SearchApi
}

describe('genel arama', () => {
  it('iki karakterden kısa aramada servis çağırmaz', async () => {
    const api = fakeApi()
    expect(await searchRecords(api, ' d ')).toEqual({ ok: true, entries: [] })
    expect(api.accountParty.list).not.toHaveBeenCalled()
  })

  it('cari, fatura ve ürünü açılacak kayıtla döner; pasif belirtilir', async () => {
    const api = fakeApi()
    const result = await searchRecords(api, ' de ')
    if (!result.ok) throw new Error(result.message)
    expect(result.entries.map((e) => [e.group, e.kind === 'record' ? e.target : null])).toEqual([
      ['Cariler', { kind: 'party', id: 1 }],
      ['Faturalar', { kind: 'invoice', id: 2 }],
      ['Ürünler', { kind: 'product', id: 3 }]
    ])
    expect(result.entries[0]?.detail).toContain('Pasif')
    expect(result.entries[1]?.title).toBe('Taslak · Deneme Ltd.')
    expect(api.accountParty.list).toHaveBeenCalledWith({
      search: 'de',
      page: 1,
      pageSize: GROUP_LIMIT,
      isActive: 'all'
    })
  })

  it('servis hatasını ve beklenmeyen hatayı mesajla döner', async () => {
    const api = fakeApi()
    api.invoice.list.mockResolvedValue({
      ok: false,
      code: 'UNAUTHENTICATED',
      message: 'Yeniden giriş yapın'
    })
    expect(await searchRecords(api, 'de')).toEqual({ ok: false, message: 'Yeniden giriş yapın' })
    api.invoice.list.mockRejectedValue(new Error('x'))
    expect(await searchRecords(api, 'de')).toEqual({ ok: false, message: SEARCH_FAILED_MESSAGE })
  })

  it('sayfa komutlarını Türkçe harf kuralıyla süzer', () => {
    expect(commandEntries('').length).toBeGreaterThan(10)
    expect(commandEntries('ÇEK').map((e) => e.title)).toEqual(['Çek/senet'])
    expect(commandEntries('yardım').map((e) => e.kind)).toEqual(['help'])
  })

  it('ok tuşları listenin ucunda döner', () => {
    expect(moveSelection(0, -1, 3)).toBe(2)
    expect(moveSelection(2, 1, 3)).toBe(0)
    expect(moveSelection(0, 1, 0)).toBe(0)
  })
})

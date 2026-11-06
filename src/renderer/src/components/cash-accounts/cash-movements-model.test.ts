import { describe, expect, it, vi } from 'vitest'
import { directionAmount, loadCashMovements } from './cash-movements-model'

describe('loadCashMovements', () => {
  it('boş, hata, özel durum ve hazır durumlarını döner', async () => {
    const empty = vi.fn().mockResolvedValue({ ok: true, data: { items: [], total: 0 } })
    expect(await loadCashMovements({ list: empty }, 1, 1)).toEqual({ status: 'empty' })
    expect(empty).toHaveBeenCalledWith({ cashAccountId: 1, page: 1, pageSize: 20 })

    const fail = vi.fn().mockResolvedValue({ ok: false, code: 'X', message: 'Olmadı' })
    expect(await loadCashMovements({ list: fail }, 1, 1)).toEqual({
      status: 'error',
      message: 'Olmadı'
    })

    const boom = vi.fn().mockRejectedValue(new Error('x'))
    expect(await loadCashMovements({ list: boom }, 1, 1)).toMatchObject({ status: 'error' })

    const items = [{ id: 1 }]
    const ok = vi.fn().mockResolvedValue({ ok: true, data: { items, total: 1 } })
    expect(await loadCashMovements({ list: ok }, 1, 1)).toEqual({
      status: 'ready',
      items,
      total: 1
    })
  })
})

describe('directionAmount', () => {
  it('yalnızca kendi yönündeki sütunda tutar gösterir', () => {
    expect(directionAmount({ type: 'IN', amount: 500 }, 'IN')).toBe(500)
    expect(directionAmount({ type: 'IN', amount: 500 }, 'OUT')).toBeNull()
    expect(directionAmount({ type: 'OUT', amount: 300 }, 'OUT')).toBe(300)
  })
})

import { describe, expect, it } from 'vitest'
import type { RecentActivity } from '@shared/schemas/dashboard'
import {
  RECORD_LOAD_FAILED_MESSAGE,
  type RecordApi,
  activityTarget,
  openRecord
} from './record-target'

const activity = (over: Partial<RecentActivity>): RecentActivity => ({
  key: 'X-1',
  kind: 'COLLECTION',
  date: '2026-02-01',
  partyName: 'A',
  amount: 100,
  reference: null,
  invoiceId: null,
  accountPartyId: null,
  cashAccountId: null,
  ...over
})

describe('activityTarget', () => {
  it('fatura önce, sonra cari, sonra hesap', () => {
    expect(activityTarget(activity({ invoiceId: 3, accountPartyId: 1 }))).toEqual({
      kind: 'invoice',
      id: 3
    })
    expect(activityTarget(activity({ accountPartyId: 1, cashAccountId: 2 }))).toEqual({
      kind: 'party',
      id: 1
    })
    expect(activityTarget(activity({ cashAccountId: 2 }))).toEqual({ kind: 'account', id: 2 })
    expect(activityTarget(activity({}))).toBeNull()
  })
})

describe('openRecord', () => {
  const ok =
    <T>(data: T) =>
    () =>
      Promise.resolve({ ok: true as const, data })
  const api = (over: Partial<RecordApi> = {}): RecordApi => ({
    invoice: { getById: ok({ id: 1 } as never) },
    accountParty: { getById: ok({ id: 2 } as never) },
    cashAccount: { getById: ok({ id: 3 } as never) },
    product: { getById: ok({ id: 4 } as never) },
    ...over
  })

  it('hedefe göre doğru kanaldan yükler', async () => {
    expect(await openRecord(api(), { kind: 'product', id: 4 })).toEqual({
      ok: true,
      opened: { kind: 'product', record: { id: 4 } }
    })
    expect(await openRecord(api(), { kind: 'account', id: 3 })).toMatchObject({
      opened: { kind: 'account' }
    })
  })

  it('kimliği isteğe koyar', async () => {
    let asked = 0
    const a = api({
      invoice: {
        getById: (r) => {
          asked = r.id
          return Promise.resolve({ ok: true as const, data: { id: r.id } as never })
        }
      }
    })
    await openRecord(a, { kind: 'invoice', id: 42 })
    expect(asked).toBe(42)
  })

  it('bulunamazsa sunucu mesajı, özel durumda sabit mesaj', async () => {
    const missing = api({
      accountParty: {
        getById: () =>
          Promise.resolve({
            ok: false as const,
            code: 'NOT_FOUND' as const,
            message: 'Cari bulunamadı'
          })
      }
    })
    expect(await openRecord(missing, { kind: 'party', id: 9 })).toEqual({
      ok: false,
      message: 'Cari bulunamadı'
    })
    const broken = api({ product: { getById: () => Promise.reject(new Error('x')) } })
    expect(await openRecord(broken, { kind: 'product', id: 1 })).toEqual({
      ok: false,
      message: RECORD_LOAD_FAILED_MESSAGE
    })
  })
})

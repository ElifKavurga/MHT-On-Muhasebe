import { describe, expect, it, vi } from 'vitest'
import { ipcContract } from '@shared/ipc/contract'
import { api } from './api'

/** S9-A4.1: arayüze açılan API, sözleşmedeki kanalların tamamını ve yalnızca onları çağırır. */

const invoke = vi.hoisted(() =>
  vi.fn<(channel: string, request: unknown) => Promise<unknown>>(() => Promise.resolve(null))
)

vi.mock('electron', () => ({ ipcRenderer: { invoke } }))

type Method = (request?: unknown) => Promise<unknown>
const groups = Object.entries(api as unknown as Record<string, Record<string, Method>>)

describe('preload API', () => {
  it('her yöntem kendi kanalını çağırır, isteği değiştirmeden iletir', () => {
    const channels: string[] = []
    for (const [group, methods] of groups) {
      for (const [name, method] of Object.entries(methods)) {
        invoke.mockClear()
        const request = { isaret: `${group}.${name}` }
        void method(request)
        expect(invoke, `${group}.${name}`).toHaveBeenCalledTimes(1)
        const [channel, sent] = invoke.mock.calls[0] ?? []
        channels.push(channel ?? '')
        // İstek alan yöntem aynısını iletir; almayan hiçbir şey göndermez.
        if (sent !== undefined) expect(sent, `${group}.${name}`).toEqual(request)
      }
    }
    expect(channels.sort()).toEqual(Object.keys(ipcContract).sort())
  })

  it('arayüz API nesnesini değiştiremez', () => {
    expect(Object.isFrozen(api)).toBe(true)
    expect(groups.filter(([, methods]) => !Object.isFrozen(methods))).toEqual([])
  })
})

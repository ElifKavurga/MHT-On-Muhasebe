import { describe, expect, it, vi } from 'vitest'
import { ipcContract } from '@shared/ipc/contract'
import type { LicenseActions } from './license-actions'
import { registerLicenseHandlers } from './license-handlers'

/** S9-A4.1: her lisans kanalı kendi eylemine, istekteki değerle bağlıdır. */

const registered = vi.hoisted(() => new Map<string, (request: unknown) => unknown>())

vi.mock('../ipc', () => ({
  handleIpc: (channel: string, handler: (request: unknown) => unknown) =>
    registered.set(channel, handler)
}))

describe('lisans kanalları', () => {
  const cases: [string, keyof LicenseActions, unknown, unknown[]][] = [
    ['license:get-status', 'getStatus', undefined, []],
    ['license:install-text', 'installText', { text: 'metin' }, ['metin']],
    ['license:install-file', 'installFile', undefined, []],
    ['license:start-demo', 'startDemo', undefined, []],
    ['license:exit-demo', 'exitDemo', undefined, []],
    ['license:request', 'requestLicense', { companyTitle: 'Firma' }, ['Firma']],
    ['license:save-backup', 'saveBackup', undefined, []]
  ]
  const actions = Object.fromEntries(cases.map(([, method]) => [method, vi.fn(() => method)]))
  registerLicenseHandlers(actions as unknown as LicenseActions)

  it('sözleşmedeki bütün lisans kanalları kaydedilir', () => {
    const channels = Object.keys(ipcContract).filter((c) => c.startsWith('license:'))
    expect([...registered.keys()].sort()).toEqual(channels.sort())
    expect(cases.map(([c]) => c).sort()).toEqual(channels.sort())
  })

  it.each(cases)('%s → %s', (channel, method, request, args) => {
    expect(registered.get(channel)?.(request)).toBe(method)
    expect(actions[method]).toHaveBeenLastCalledWith(...args)
  })
})

import { describe, expect, it } from 'vitest'
import { getMachineId, isValidMachineId } from './machine-id'

describe('getMachineId (gerçek kayıt defteri)', () => {
  it.skipIf(process.platform !== 'win32')(
    'bu bilgisayar için geçerli ve kararlı kimlik verir',
    async () => {
      const first = await getMachineId()
      expect(isValidMachineId(first)).toBe(true)
      expect(await getMachineId()).toBe(first)
    }
  )

  it.skipIf(process.platform === 'win32')('Windows dışında hata fırlatır', async () => {
    await expect(getMachineId()).rejects.toThrow()
  })
})

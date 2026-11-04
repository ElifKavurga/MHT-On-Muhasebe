import { describe, expect, it, vi } from 'vitest'
import { createIpcHandler } from './handler'

describe('createIpcHandler', () => {
  it('geçerli istekte işleyiciyi çalıştırır', async () => {
    const run = createIpcHandler('app:ping', ({ message }) => ({ message, receivedAt: 'x' }))
    expect(await run({ message: 'merhaba' })).toEqual({
      ok: true,
      data: { message: 'merhaba', receivedAt: 'x' }
    })
  })

  it('isteksiz kanalda undefined kabul eder', async () => {
    const run = createIpcHandler('app:get-info', () => ({ name: 'a', motto: 'b' }))
    expect(await run(undefined)).toEqual({ ok: true, data: { name: 'a', motto: 'b' } })
  })

  it('geçersiz yükü reddeder ve işleyiciyi çağırmaz', async () => {
    const fn = vi.fn()
    const run = createIpcHandler('app:ping', fn)
    const result = await run({ message: '' })
    expect(result).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    if (!result.ok) expect(result.fieldErrors?.['message']?.length).toBeGreaterThan(0)
    expect(fn).not.toHaveBeenCalled()
  })

  it('yanlış tip, eksik alan ve nesne olmayan yükü reddeder', async () => {
    const run = createIpcHandler('app:ping', vi.fn())
    const wrongType = await run({ message: 42 })
    const missing = await run({})
    const notObject = await run('x')
    for (const r of [wrongType, missing, notObject]) {
      expect(r).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    }
    if (!notObject.ok) expect(notObject.fieldErrors?.['_']?.length).toBeGreaterThan(0)
  })

  it('isteksiz kanalda beklenmeyen yükü reddeder', async () => {
    const run = createIpcHandler('app:get-info', vi.fn())
    expect(await run({ x: 1 })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
  })

  it('işleyici hatasını ayrıntı sızdırmadan standart hataya çevirir', async () => {
    const run = createIpcHandler('app:ping', () => {
      throw new Error('gizli ayrıntı 12345')
    })
    const result = await run({ message: 'a' })
    expect(result).toMatchObject({ ok: false, code: 'INTERNAL_ERROR' })
    expect(JSON.stringify(result)).not.toContain('gizli')
  })
})

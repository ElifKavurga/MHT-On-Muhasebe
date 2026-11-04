import { describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { createIpcHandler } from '../ipc/handler'
import { AppError } from './app-error'

const throwing = (err: unknown) =>
  createIpcHandler('app:ping', () => {
    throw err
  })

describe('AppError', () => {
  it('kod, mesaj ve alan hatalarını taşır', () => {
    const err = AppError.alreadyExists('Bu kullanıcı adı kullanılıyor.', {
      username: ['Başka bir kullanıcı adı seçin.']
    })
    expect(err).toBeInstanceOf(Error)
    expect(err.name).toBe('AppError')
    expect(err.code).toBe(AppErrorCode.ALREADY_EXISTS)
    expect(err.fieldErrors).toEqual({ username: ['Başka bir kullanıcı adı seçin.'] })
  })

  it('yardımcı fabrikalar doğru kodu verir', () => {
    expect(AppError.validation('m', { a: ['b'] }).code).toBe('VALIDATION_ERROR')
    expect(AppError.notFound('m').code).toBe('NOT_FOUND')
    expect(AppError.unauthorized().code).toBe('UNAUTHORIZED')
    expect(AppError.alreadyExists('m').code).toBe('ALREADY_EXISTS')
    expect(AppError.businessRule('m').code).toBe('BUSINESS_RULE')
  })
})

describe('IPC standart yanıt biçimi', () => {
  it('başarıda { ok, data } döner', async () => {
    const run = createIpcHandler('app:ping', () => ({ message: 'a', receivedAt: 'b' }))
    expect(await run({ message: 'a' })).toEqual({
      ok: true,
      data: { message: 'a', receivedAt: 'b' }
    })
  })

  it('AppError kodunu, mesajını ve alan hatalarını aynen iletir', async () => {
    const run = throwing(
      AppError.alreadyExists('Bu kullanıcı adı kullanılıyor.', { username: ['Başka ad seçin.'] })
    )
    expect(await run({ message: 'a' })).toEqual({
      ok: false,
      code: 'ALREADY_EXISTS',
      message: 'Bu kullanıcı adı kullanılıyor.',
      fieldErrors: { username: ['Başka ad seçin.'] }
    })
  })

  it('alan hatası olmayan AppError yanıtında fieldErrors bulunmaz', async () => {
    const result = await throwing(AppError.notFound('Cari bulunamadı.'))({ message: 'a' })
    expect(result).toEqual({ ok: false, code: 'NOT_FOUND', message: 'Cari bulunamadı.' })
    expect('fieldErrors' in result).toBe(false)
  })

  it('UNAUTHORIZED ve BUSINESS_RULE iletilir', async () => {
    expect(await throwing(AppError.unauthorized())({ message: 'a' })).toMatchObject({
      ok: false,
      code: 'UNAUTHORIZED'
    })
    expect(await throwing(AppError.businessRule('Stok yetersiz.'))({ message: 'a' })).toMatchObject(
      { ok: false, code: 'BUSINESS_RULE', message: 'Stok yetersiz.' }
    )
  })

  it('doğrulama hatası VALIDATION_ERROR ve alan hatası döner', async () => {
    const result = await createIpcHandler('app:ping', () => {
      throw new Error('çağrılmamalı')
    })({ message: '' })
    expect(result).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(!result.ok && result.fieldErrors?.['message']?.length).toBeGreaterThan(0)
  })

  it('bilinmeyen hatayı ayrıntı sızdırmadan INTERNAL_ERROR yapar', async () => {
    const result = await throwing(new Error('gizli ayrıntı 12345'))({ message: 'a' })
    expect(result).toEqual({
      ok: false,
      code: 'INTERNAL_ERROR',
      message: 'İşlem tamamlanamadı. Tekrar deneyin.'
    })
    const thrownString = await throwing('gizli metin')({ message: 'a' })
    expect(JSON.stringify(thrownString)).not.toContain('gizli')
  })
})

describe('INTERNAL_ERROR günlüğü', () => {
  it('bilinmeyen hatayı yalnızca kanal adı, kod ve hata nesnesiyle günlükçüye verir', async () => {
    const calls: unknown[][] = []
    const log = {
      info: () => undefined,
      warn: () => undefined,
      error: (...args: unknown[]) => void calls.push(args)
    }
    const run = createIpcHandler(
      'app:ping',
      () => {
        throw new Error('gizli ayrıntı')
      },
      log
    )
    await run({ message: 'a' })
    expect(calls).toHaveLength(1)
    expect(calls[0]?.[0]).toBe('İşleyici hatası: app:ping')
    expect(calls[0]?.[1]).toMatchObject({ code: 'INTERNAL_ERROR' })
  })

  it('AppError ve doğrulama hatalarını ERROR olarak günlüğe yazmaz', async () => {
    let count = 0
    const log = {
      info: () => undefined,
      warn: () => undefined,
      error: () => {
        count++
      }
    }
    await createIpcHandler(
      'app:ping',
      () => {
        throw AppError.notFound('x')
      },
      log
    )({ message: 'a' })
    await createIpcHandler('app:ping', () => ({ message: '', receivedAt: '' }), log)({})
    expect(count).toBe(0)
  })
})

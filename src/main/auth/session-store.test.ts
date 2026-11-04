import { describe, expect, it } from 'vitest'
import { AppError } from '../errors/app-error'
import { SessionStore } from './session-store'

const fixedNow = (): Date => new Date('2026-01-01T08:00:00.000Z')

describe('SessionStore', () => {
  it('başlangıçta oturum yoktur', () => {
    expect(new SessionStore(fixedNow).current()).toBeNull()
  })

  it('oturum başlatır ve başlama zamanını UTC olarak kaydeder', () => {
    const store = new SessionStore(fixedNow)
    const session = store.start(7, 'elif')
    expect(session).toEqual({ userId: 7, username: 'elif', startedAt: '2026-01-01T08:00:00.000Z' })
    expect(store.current()).toBe(session)
  })

  it('oturum nesnesi değiştirilemez', () => {
    const session = new SessionStore(fixedNow).start(1, 'elif')
    expect(Object.isFrozen(session)).toBe(true)
  })

  it('yeni oturum öncekinin yerine geçer', () => {
    const store = new SessionStore(fixedNow)
    store.start(1, 'ilk')
    store.start(2, 'ikinci')
    expect(store.current()?.username).toBe('ikinci')
  })

  it('end oturumu temizler ve oturum varsa true döner', () => {
    const store = new SessionStore(fixedNow)
    store.start(1, 'elif')
    expect(store.end()).toBe(true)
    expect(store.current()).toBeNull()
    expect(store.end()).toBe(false)
  })

  it('require oturum varken oturumu döndürür', () => {
    const store = new SessionStore(fixedNow)
    store.start(1, 'elif')
    expect(store.require().username).toBe('elif')
  })

  it('require oturum yokken UNAUTHORIZED fırlatır', () => {
    const store = new SessionStore(fixedNow)
    expect(() => store.require()).toThrow(AppError)
    expect(() => store.require()).toThrow(expect.objectContaining({ code: 'UNAUTHORIZED' }))
    store.start(1, 'elif')
    store.end()
    expect(() => store.require()).toThrow(expect.objectContaining({ code: 'UNAUTHORIZED' }))
  })
})

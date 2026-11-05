import { describe, expect, it } from 'vitest'
import { type EntryState, resolveEntryScreen, toEntryState } from './entry-screen'

const setupDone = { ok: true, data: { isSetupComplete: true } } as const
const setupMissing = { ok: true, data: { isSetupComplete: false } } as const
const session = { username: 'elif', startedAt: '2026-01-01T08:00:00.000Z' }

describe('toEntryState', () => {
  it('kurulum yoksa oturum yanıtını beklemez', () => {
    expect(toEntryState(setupMissing, null)).toEqual({
      phase: 'ready',
      isSetupComplete: false,
      session: null
    })
  })

  it('kurulum tamamsa oturum bilgisini taşır', () => {
    expect(toEntryState(setupDone, { ok: true, data: { session } })).toEqual({
      phase: 'ready',
      isSetupComplete: true,
      session
    })
    expect(toEntryState(setupDone, { ok: true, data: { session: null } })).toMatchObject({
      session: null
    })
  })

  it('başarısız veya eksik yanıtı hata durumuna çevirir', () => {
    const failure = { ok: false, code: 'INTERNAL_ERROR', message: 'İşlem tamamlanamadı.' } as const
    expect(toEntryState(failure, null)).toEqual({ phase: 'error' })
    expect(toEntryState(setupDone, failure)).toEqual({ phase: 'error' })
    expect(toEntryState(setupDone, null)).toEqual({ phase: 'error' })
  })
})

describe('resolveEntryScreen', () => {
  it('kullanıcı yoksa kurulum sihirbazını seçer', () => {
    expect(resolveEntryScreen({ phase: 'ready', isSetupComplete: false, session: null })).toBe(
      'setup'
    )
  })

  it('oturum yoksa giriş ekranını seçer', () => {
    expect(resolveEntryScreen({ phase: 'ready', isSetupComplete: true, session: null })).toBe(
      'login'
    )
  })

  it('oturum varsa ana uygulamayı seçer', () => {
    expect(resolveEntryScreen({ phase: 'ready', isSetupComplete: true, session })).toBe('main')
  })

  it('yükleniyor ve hata durumlarını aynen iletir', () => {
    expect(resolveEntryScreen({ phase: 'loading' })).toBe('loading')
    expect(resolveEntryScreen({ phase: 'error' })).toBe('error')
  })
})

describe('giriş ve çıkış akışı', () => {
  it('giriş -> ana uygulama -> çıkış -> giriş -> ana uygulama döngüsü çalışır', () => {
    const loggedOut: EntryState = { phase: 'ready', isSetupComplete: true, session: null }
    const loggedIn: EntryState = { phase: 'ready', isSetupComplete: true, session }
    expect(resolveEntryScreen(loggedOut)).toBe('login')
    expect(resolveEntryScreen(loggedIn)).toBe('main')
    expect(resolveEntryScreen(loggedOut)).toBe('login')
    expect(resolveEntryScreen(loggedIn)).toBe('main')
  })
})

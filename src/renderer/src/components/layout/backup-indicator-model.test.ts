import { describe, expect, it } from 'vitest'
import {
  type BackupIndicatorData,
  evaluateDrive,
  evaluateIndicator,
  evaluateLocal,
  indicatorText,
  loadIndicator
} from './backup-indicator-model'

const NOW = new Date('2026-11-30T12:00:00.000Z')
const hoursBefore = (h: number): string => new Date(NOW.getTime() - h * 3600 * 1000).toISOString()

function data(
  over: {
    local?: Partial<BackupIndicatorData['local']>
    drive?: Partial<BackupIndicatorData['drive']>
    thresholds?: Partial<BackupIndicatorData['thresholds']>
  } = {}
): BackupIndicatorData {
  return {
    local: {
      available: true,
      lastOkAt: hoursBefore(0.5),
      lastFailed: false,
      unsavedChanges: false,
      ...over.local
    },
    drive: {
      state: 'connected',
      lastOkAt: hoursBefore(2),
      lastFailed: false,
      pending: 0,
      oldestPendingAt: null,
      ...over.drive
    },
    thresholds: { localHours: 24, driveHours: 48, ...over.thresholds }
  }
}

describe('yerel eşik', () => {
  it('güncel yedek: sorun yok, göreli zaman', () => {
    expect(evaluateLocal(data(), NOW)).toEqual({
      label: 'Yerel 30 dk önce',
      tone: 'ok',
      reason: null
    })
  })

  it('son yedek 26 saat önce ve sonra veri değişti: uyarı ve gerekçe', () => {
    const part = evaluateLocal(
      data({ local: { lastOkAt: hoursBefore(26), unsavedChanges: true } }),
      NOW
    )
    expect(part.tone).toBe('warning')
    expect(part.reason).toBe('Son yedek 26 saat önce; sonra değişen veri yedeklenmedi.')
  })

  it('son yedek eski ama veri değişmedi (hafta sonu): uyarı yok', () => {
    expect(evaluateLocal(data({ local: { lastOkAt: hoursBefore(60) } }), NOW).tone).toBe('ok')
  })

  it('eşik sınırı: tam eşikte uyarı yok, aşınca var; eşik ayardan gelir', () => {
    const at = (h: number, limit = 24) =>
      evaluateLocal(
        data({
          local: { lastOkAt: hoursBefore(h), unsavedChanges: true },
          thresholds: { localHours: limit }
        }),
        NOW
      ).tone
    expect(at(24)).toBe('ok')
    expect(at(24.1)).toBe('warning')
    expect(at(7, 6)).toBe('warning')
  })

  it('son deneme başarısız: hata, son başarılı yedeğin zamanıyla', () => {
    const part = evaluateLocal(data({ local: { lastFailed: true, lastOkAt: hoursBefore(5) } }), NOW)
    expect(part).toMatchObject({ tone: 'error', label: 'Yerel yedek başarısız' })
    expect(part.reason).toContain('5 saat önce')
  })

  it('zamanlayıcı çalışmıyor: hata', () => {
    expect(evaluateLocal(data({ local: { available: false } }), NOW).tone).toBe('error')
  })

  it('hiç yedek yok: veri girildiyse uyarı, girilmediyse bilgi', () => {
    expect(evaluateLocal(data({ local: { lastOkAt: null, unsavedChanges: true } }), NOW).tone).toBe(
      'warning'
    )
    expect(evaluateLocal(data({ local: { lastOkAt: null } }), NOW).tone).toBe('muted')
  })
})

describe('Drive eşiği', () => {
  it('bağlı değil: "bağlı değil", uyarı yok; kapalı/kullanılamıyor: gösterilmez', () => {
    expect(evaluateDrive(data({ drive: { state: 'disconnected' } }), NOW)).toEqual({
      label: 'Drive bağlı değil',
      tone: 'muted',
      reason: null
    })
    expect(evaluateDrive(data({ drive: { state: 'disabled' } }), NOW)).toBeNull()
    expect(evaluateDrive(data({ drive: { state: 'unavailable' } }), NOW)).toBeNull()
  })

  it('bağlantının yenilenmesi gerekiyor: uyarı', () => {
    expect(evaluateDrive(data({ drive: { state: 'reconnect-required' } }), NOW)?.tone).toBe(
      'warning'
    )
  })

  it('güncel: göreli zaman; bekleyen var ama eşik altında: sorun yok, sayı yazılır', () => {
    expect(evaluateDrive(data(), NOW)?.label).toBe('Drive 2 sa önce')
    expect(
      evaluateDrive(data({ drive: { pending: 1, oldestPendingAt: hoursBefore(3) } }), NOW)
    ).toMatchObject({ tone: 'ok', label: 'Drive 2 sa önce (1 bekliyor)' })
  })

  it('bekleyen yedek 50 saattir gönderilemedi: uyarı ve gerekçe', () => {
    const part = evaluateDrive(
      data({ drive: { pending: 3, oldestPendingAt: hoursBefore(50), lastOkAt: hoursBefore(51) } }),
      NOW
    )
    expect(part).toMatchObject({ tone: 'warning', label: 'Drive’a 3 yedek bekliyor' })
    expect(part?.reason).toContain('50 saat önce')
  })

  it('Drive’daki son yedek eski ama bekleyen yok (veri değişmedi): uyarı yok', () => {
    expect(evaluateDrive(data({ drive: { lastOkAt: hoursBefore(200) } }), NOW)?.tone).toBe('ok')
  })

  it('son yükleme kalıcı hatayla bitti: hata', () => {
    expect(evaluateDrive(data({ drive: { lastFailed: true } }), NOW)?.tone).toBe('error')
  })

  it('bağlı ama henüz Drive yedeği yok: bilgi', () => {
    expect(evaluateDrive(data({ drive: { lastOkAt: null } }), NOW)).toMatchObject({
      tone: 'muted',
      label: 'Drive’da yedek yok'
    })
  })
})

describe('genel gösterge', () => {
  it('sorun yoksa iki kısım birlikte yazılır', () => {
    const view = evaluateIndicator(data(), NOW)
    expect(view.tone).toBe('ok')
    expect(indicatorText(view)).toBe('Yerel 30 dk önce · Drive 2 sa önce')
  })

  it('en ağır sorun genel rengi belirler ve yalnızca o kısım yazılır', () => {
    const view = evaluateIndicator(
      data({
        local: { lastOkAt: hoursBefore(30), unsavedChanges: true },
        drive: { lastFailed: true }
      }),
      NOW
    )
    expect(view.tone).toBe('error')
    expect(indicatorText(view)).toBe('Drive yüklemesi başarısız')
  })

  it('Drive kapalıysa yalnızca yerel', () => {
    const view = evaluateIndicator(data({ drive: { state: 'disabled' } }), NOW)
    expect(view.drive).toBeNull()
    expect(indicatorText(view)).toBe('Yerel 30 dk önce')
  })

  it('Drive bağlı değilse genel ton uyarı olmaz', () => {
    const view = evaluateIndicator(data({ drive: { state: 'disconnected' } }), NOW)
    expect(view.tone).toBe('ok')
    expect(indicatorText(view)).toBe('Yerel 30 dk önce · Drive bağlı değil')
  })
})

describe('yükleme durumu', () => {
  it('hazır, hata ve istisna', async () => {
    const d = data()
    expect(
      await loadIndicator({ getIndicator: () => Promise.resolve({ ok: true, data: d }) })
    ).toEqual({
      status: 'ready',
      data: d
    })
    expect(
      await loadIndicator({
        getIndicator: () =>
          Promise.resolve({ ok: false, code: 'UNAUTHORIZED', message: 'Oturum yok' })
      })
    ).toEqual({ status: 'error' })
    expect(await loadIndicator({ getIndicator: () => Promise.reject(new Error('x')) })).toEqual({
      status: 'error'
    })
  })
})

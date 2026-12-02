import { describe, expect, it } from 'vitest'
import {
  CHEQUE_DIRECTIONS,
  CHEQUE_STATUSES,
  CHEQUE_STATUS_LABELS,
  canTransition,
  isFinalStatus
} from './cheque'

describe('çek/senet durum geçişleri', () => {
  it('alınan: portföyden tahsil, ciro, karşılıksız ve iptale geçilir; ciro edilen karşılıksız çıkabilir', () => {
    for (const to of ['COLLECTED', 'ENDORSED', 'BOUNCED', 'CANCELLED'] as const) {
      expect(canTransition('RECEIVED', 'PORTFOLIO', to)).toBe(true)
    }
    expect(canTransition('RECEIVED', 'ENDORSED', 'BOUNCED')).toBe(true)
  })

  it('alınan: tahsil edilen, karşılıksız ve iptal son durumdur; geri dönüş ve yön dışı durum yok', () => {
    for (const s of ['COLLECTED', 'BOUNCED', 'CANCELLED'] as const) {
      expect(isFinalStatus('RECEIVED', s)).toBe(true)
      expect(canTransition('RECEIVED', s, 'PORTFOLIO')).toBe(false)
    }
    expect(canTransition('RECEIVED', 'PORTFOLIO', 'PAID')).toBe(false)
    expect(canTransition('RECEIVED', 'ENDORSED', 'COLLECTED')).toBe(false)
    expect(isFinalStatus('RECEIVED', 'PORTFOLIO')).toBe(false)
  })

  it('verilen: verildi → ödendi, karşılıksız, iptal; ödendi son durumdur', () => {
    for (const to of ['PAID', 'BOUNCED', 'CANCELLED'] as const) {
      expect(canTransition('ISSUED', 'ISSUED', to)).toBe(true)
    }
    expect(canTransition('ISSUED', 'ISSUED', 'COLLECTED')).toBe(false)
    expect(canTransition('ISSUED', 'ISSUED', 'ENDORSED')).toBe(false)
    expect(isFinalStatus('ISSUED', 'PAID')).toBe(true)
  })

  it('her durumun Türkçe etiketi var', () => {
    expect(CHEQUE_STATUSES.every((s) => CHEQUE_STATUS_LABELS[s].length > 0)).toBe(true)
    expect(CHEQUE_DIRECTIONS).toHaveLength(2)
  })
})

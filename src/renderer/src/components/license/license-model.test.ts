import { describe, expect, it } from 'vitest'
import type { LicenseStatus } from '@shared/schemas/license'
import { formatTrialLeft, licenseChip } from './license-model'

const HOUR = 60 * 60 * 1000

function status(over: Partial<LicenseStatus>): LicenseStatus {
  return {
    state: 'TRIAL',
    machineId: 'MHT-AAAAA-BBBBB-CCCCC-DDDDD',
    trialEndsAt: null,
    trialMsLeft: null,
    customer: null,
    licenseNo: null,
    problem: null,
    hasData: true,
    companyTitle: null,
    ...over
  }
}

describe('formatTrialLeft', () => {
  it('gün, saat ve süre doldu metinleri', () => {
    expect(formatTrialLeft(72 * HOUR)).toBe('3 gün kaldı')
    expect(formatTrialLeft(24 * HOUR)).toBe('1 gün kaldı')
    expect(formatTrialLeft(30 * HOUR)).toBe('2 gün kaldı')
    expect(formatTrialLeft(5 * HOUR)).toBe('5 saat kaldı')
    expect(formatTrialLeft(10 * 60 * 1000)).toBe('bir saatten az kaldı')
    expect(formatTrialLeft(0)).toBe('süre doldu')
  })
})

describe('licenseChip', () => {
  it('denemede kalan süreyi gösterir, son gün uyarı rengindedir', () => {
    expect(licenseChip(status({ trialMsLeft: 72 * HOUR }))).toMatchObject({
      text: 'Deneme: 3 gün kaldı',
      tone: 'neutral'
    })
    expect(licenseChip(status({ trialMsLeft: 5 * HOUR }))).toMatchObject({ tone: 'warning' })
  })

  it('demoda ve kilitlide etiket vardır, lisanslıda ve geliştirmede yoktur', () => {
    expect(licenseChip(status({ state: 'DEMO' }))?.text).toBe('Demo: veriler gerçek değil')
    expect(licenseChip(status({ state: 'LOCKED' }))?.tone).toBe('error')
    expect(licenseChip(status({ state: 'LICENSED' }))).toBeNull()
    expect(licenseChip(status({ state: 'DEV' }))).toBeNull()
  })
})

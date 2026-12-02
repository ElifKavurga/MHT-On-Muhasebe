import type { LicenseStatus } from '@shared/schemas/license'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/** Kalan deneme süresini kısa Türkçe metne çevirir (tam gün ya da saat). */
export function formatTrialLeft(msLeft: number): string {
  if (msLeft <= 0) return 'süre doldu'
  if (msLeft >= DAY_MS) return `${String(Math.ceil(msLeft / DAY_MS))} gün kaldı`
  if (msLeft >= HOUR_MS) return `${String(Math.ceil(msLeft / HOUR_MS))} saat kaldı`
  return 'bir saatten az kaldı'
}

export type LicenseChipTone = 'neutral' | 'warning' | 'error'

export interface LicenseChip {
  text: string
  tone: LicenseChipTone
  /** İpucu: ne yapılacağını söyler. */
  hint: string
}

/** Üst çubuktaki lisans etiketi; yalnızca deneme ve demo kipinde görünür, lisanslıda yok. */
export function licenseChip(status: LicenseStatus): LicenseChip | null {
  switch (status.state) {
    case 'TRIAL': {
      const left = status.trialMsLeft ?? 0
      return {
        text: `Deneme: ${formatTrialLeft(left)}`,
        tone: left < DAY_MS ? 'warning' : 'neutral',
        hint: 'Deneme bitmeden lisansı etkinleştirin. Ayrıntı için tıklayın.'
      }
    }
    case 'LOCKED':
      return {
        text: 'Deneme bitti',
        tone: 'error',
        hint: 'Uygulamayı yeniden açtığınızda etkinleştirme gerekir. Ayrıntı için tıklayın.'
      }
    case 'DEMO':
      return {
        text: 'Demo: veriler gerçek değil',
        tone: 'warning',
        hint: 'Bu ekrandaki kayıtlar örnektir, gerçek verinize dokunulmaz. Ayrıntı için tıklayın.'
      }
    case 'LICENSED':
    case 'DEV':
      return null
  }
}

/** Bilgisayar kimliği Türkçe alt metni için kısa açıklama. */
export const MACHINE_ID_HELP =
  'Lisans bu bilgisayar kimliğine göre hazırlanır. Lisans isterken bu kimliği iletin.'

/** Lisans isteklerinin gittiği adres (ekranda gösterilir; taslak main süreçte kurulur). */
export const LICENSE_REQUEST_EMAIL = 'mht.on.muhasebe@gmail.com'

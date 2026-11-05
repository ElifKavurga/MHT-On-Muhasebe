import horizontalUrl from '@renderer/assets/logo/logo-horizontal.png'
import markUrl from '@renderer/assets/logo/logo-mark.png'
import stackedUrl from '@renderer/assets/logo/logo-stacked.png'

/** Logo biçimleri: yanda yazılı (kenar çubuğu, sihirbaz), altta yazılı (giriş), yazısız (yedek). */
export type LogoVariant = 'horizontal' | 'stacked' | 'mark'

export const LOGO_ASSETS: Record<LogoVariant, { src: string; width: number; height: number }> = {
  horizontal: { src: horizontalUrl, width: 1600, height: 727 },
  stacked: { src: stackedUrl, width: 1235, height: 1274 },
  mark: { src: markUrl, width: 1254, height: 1254 }
}

export const LOGO_ALT = 'MHT Ön Muhasebe'

/** Görsel yüklenemezse gösterilecek metin; logo olmadan da uygulama kullanılabilir kalır. */
export const LOGO_FALLBACK_TEXT = 'MHT Ön Muhasebe'

/** Verilen görüntüleme genişliğine göre oranı koruyan yüksekliği döndürür. */
export function logoHeightFor(variant: LogoVariant, displayWidth: number): number {
  const { width, height } = LOGO_ASSETS[variant]
  return Math.round((displayWidth * height) / width)
}

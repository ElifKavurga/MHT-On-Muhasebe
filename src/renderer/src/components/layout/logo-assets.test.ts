import horizontalData from '@renderer/assets/logo/logo-horizontal.png?inline'
import markData from '@renderer/assets/logo/logo-mark.png?inline'
import stackedData from '@renderer/assets/logo/logo-stacked.png?inline'
import { describe, expect, it } from 'vitest'
import { LOGO_ASSETS, type LogoVariant, logoHeightFor } from './logo-assets'

const INLINE: Record<LogoVariant, string> = {
  horizontal: horizontalData,
  stacked: stackedData,
  mark: markData
}

/** PNG başlığından imza ve boyutu okur. */
function readPngHeader(dataUri: string): { signature: string; width: number; height: number } {
  const binary = atob(dataUri.slice(dataUri.indexOf(',') + 1))
  const u32 = (at: number): number =>
    (binary.charCodeAt(at) << 24) |
    (binary.charCodeAt(at + 1) << 16) |
    (binary.charCodeAt(at + 2) << 8) |
    binary.charCodeAt(at + 3)
  return { signature: binary.slice(1, 4), width: u32(16), height: u32(20) }
}

describe('logo varlıkları', () => {
  it.each(Object.keys(INLINE) as LogoVariant[])(
    '%s dosyası geçerli PNG ve boyutu tanımlıyla aynı',
    (variant) => {
      const header = readPngHeader(INLINE[variant])
      expect(header.signature).toBe('PNG')
      expect(header.width).toBe(LOGO_ASSETS[variant].width)
      expect(header.height).toBe(LOGO_ASSETS[variant].height)
    }
  )

  it('her biçim için derlenmiş kaynak adresi tanımlıdır', () => {
    for (const variant of Object.keys(INLINE) as LogoVariant[]) {
      expect(LOGO_ASSETS[variant].src).toBeTruthy()
    }
  })

  it('yüksekliği oranı koruyarak hesaplar', () => {
    expect(logoHeightFor('horizontal', 160)).toBe(73)
    expect(logoHeightFor('mark', 100)).toBe(100)
  })
})

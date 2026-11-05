import { useState } from 'react'
import {
  LOGO_ALT,
  LOGO_ASSETS,
  LOGO_FALLBACK_TEXT,
  type LogoVariant,
  logoHeightFor
} from './logo-assets'

interface LogoProps {
  variant?: LogoVariant
  /** Görüntüleme genişliği (px); yükseklik orandan hesaplanır. */
  width?: number
}

/** Gerçek MHT logosu. Görsel yüklenemezse metin gösterilir. */
export function Logo({ variant = 'horizontal', width = 160 }: LogoProps): React.JSX.Element {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <div className="mht-logo">
        <span className="mht-logo-text">{LOGO_FALLBACK_TEXT}</span>
      </div>
    )
  }
  return (
    <div className="mht-logo">
      <img
        src={LOGO_ASSETS[variant].src}
        alt={LOGO_ALT}
        width={width}
        height={logoHeightFor(variant, width)}
        draggable={false}
        onError={() => {
          setFailed(true)
        }}
      />
    </div>
  )
}

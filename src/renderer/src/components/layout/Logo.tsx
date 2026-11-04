import { BRAND_BLUE, BRAND_NAVY } from '@renderer/theme'

/** Logo yer tutucusu: lacivert ve mavi bloklar. Resmî logo dosyası gelince bununla değiştirilir. */
export function Logo(): React.JSX.Element {
  return (
    <div className="mht-logo">
      <svg width="28" height="28" viewBox="0 0 28 28" role="img" aria-label="MHT logosu">
        <rect x="0" y="0" width="28" height="28" rx="6" fill={BRAND_NAVY} />
        <rect x="6" y="6" width="7" height="16" rx="1.5" fill="#fff" />
        <rect x="15" y="12" width="7" height="10" rx="1.5" fill={BRAND_BLUE} />
      </svg>
      <span className="mht-logo-text">MHT Ön Muhasebe</span>
    </div>
  )
}

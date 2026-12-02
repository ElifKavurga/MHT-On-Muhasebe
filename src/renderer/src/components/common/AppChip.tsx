import type { ReactNode } from 'react'

export type ChipTone = 'blue' | 'neutral' | 'solid'

interface AppChipProps {
  tone?: ChipTone
  children: ReactNode
  /** Verilirse etiket süzgeç düğmesi olur (klavyeyle seçilir); verilmezse düz metindir. */
  onClick?: () => void
  /** Süzgeç düğmesi seçili mi (`aria-pressed`). */
  pressed?: boolean
}

/** Tür, süzgeç ve sayaç etiketi. Durum (yeşil/turuncu/kırmızı) için antd `Tag` kullanılır. */
export function AppChip({
  tone = 'neutral',
  children,
  onClick,
  pressed
}: AppChipProps): React.JSX.Element {
  const className = `mht-chip mht-chip--${tone}`
  if (!onClick) return <span className={className}>{children}</span>
  return (
    <button type="button" className={className} onClick={onClick} aria-pressed={pressed}>
      {children}
    </button>
  )
}

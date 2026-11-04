import type { ReactNode } from 'react'

/** Tablo ekranları (fatura, cari, stok, kasa) için sade, opak sayfa zemini. */
export function TableSurface({ children }: { children: ReactNode }): React.JSX.Element {
  return <div className="mht-table-surface">{children}</div>
}

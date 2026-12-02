import type { ReactNode } from 'react'

/** Tablo ekranları (fatura, cari, stok, kasa) için aynı zemin; lekeler daha sönük, satırlar yoğun. */
export function TableSurface({ children }: { children: ReactNode }): React.JSX.Element {
  return <div className="mht-table-surface">{children}</div>
}

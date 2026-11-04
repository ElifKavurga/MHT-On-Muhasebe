import { Card, type CardProps } from 'antd'

/** Tablo ekranları (fatura, cari, stok, kasa) için opak, yoğun, düz kart; gövde boşluksuzdur. */
export function AppTableCard({ className, ...props }: CardProps): React.JSX.Element {
  return (
    <Card
      size="small"
      {...props}
      className={className ? `mht-table-card ${className}` : 'mht-table-card'}
    />
  )
}

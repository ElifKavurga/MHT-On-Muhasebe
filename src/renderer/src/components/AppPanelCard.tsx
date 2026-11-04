import { Card, type CardProps } from 'antd'

/** Özet ekranları için yarı saydam, yuvarlak kart. `PanelSurface` üzerinde kullanılır. */
export function AppPanelCard({ className, ...props }: CardProps): React.JSX.Element {
  return (
    <Card
      variant="borderless"
      {...props}
      className={className ? `mht-panel-card ${className}` : 'mht-panel-card'}
    />
  )
}

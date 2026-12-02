import type { ReactNode } from 'react'

/** Ana sayfa ve özet ekranları için açık mavi, bulanık logo renkli zemin (tam renkli). */
export function PanelSurface({ children }: { children: ReactNode }): React.JSX.Element {
  return <div className="mht-panel-surface">{children}</div>
}

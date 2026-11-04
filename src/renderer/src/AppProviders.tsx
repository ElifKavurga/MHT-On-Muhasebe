import { ConfigProvider } from 'antd'
import trTR from 'antd/locale/tr_TR'
import type { ReactNode } from 'react'
import { themeConfig } from './theme'

export function AppProviders({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <ConfigProvider locale={trTR} theme={themeConfig}>
      {children}
    </ConfigProvider>
  )
}

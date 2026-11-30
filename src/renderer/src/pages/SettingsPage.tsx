import { Space, Tabs, Typography, message } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { PanelSurface } from '@renderer/components/PanelSurface'
import { CompanyInfoForm } from '@renderer/components/company/CompanyInfoForm'
import { AuditLogTab } from '@renderer/components/settings/AuditLogTab'
import { BackupTab } from '@renderer/components/settings/BackupTab'
import { StockSettingsTab } from '@renderer/components/settings/StockSettingsTab'
import { SecurityTab } from '@renderer/components/security/SecurityTab'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import {
  COMPANY_SAVED_MESSAGE,
  type CompanyLoadState,
  DEFAULT_SETTINGS_TAB,
  SETTINGS_TABS,
  type SettingsTabKey,
  isSettingsTabKey,
  loadCompanyInfo
} from './settings/settings-model'

/** Ayarlar sayfası (panel stili): şimdilik Firma bilgileri sekmesi. */
export function SettingsPage(): React.JSX.Element {
  const [loaded, setLoaded] = useState<{ key: number; state: CompanyLoadState } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [tab, setTab] = useState<SettingsTabKey>(DEFAULT_SETTINGS_TAB)
  const [messageApi, messageHolder] = message.useMessage()

  // Yükleniyor durumu türetilir: yanıtın anahtarı güncel istekle uyuşmuyorsa veri henüz gelmemiştir.
  const state: CompanyLoadState = loaded?.key === reloadKey ? loaded.state : { status: 'loading' }

  useEffect(() => {
    let cancelled = false
    void loadCompanyInfo(window.api.company).then((next) => {
      if (!cancelled) setLoaded({ key: reloadKey, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const reload = useCallback(() => {
    setReloadKey((n) => n + 1)
  }, [])

  let body: React.JSX.Element
  switch (state.status) {
    case 'loading':
      body = <LoadingState message="Firma bilgileri yükleniyor" />
      break
    case 'error':
      body = (
        <ErrorState
          message={state.message}
          hint="Yeniden deneyin; sorun sürerse uygulamayı kapatıp açın."
          onRetry={reload}
        />
      )
      break
    case 'ready':
      body = (
        <div style={{ maxWidth: 560 }}>
          <CompanyInfoForm
            initialValues={state.info}
            save={(values) => window.api.company.update(values)}
            submitLabel="Kaydet"
            onSaved={() => {
              void messageApi.success(COMPANY_SAVED_MESSAGE)
              // Kaydedilen bilgi sunucudan yeniden okunur; form güncel değerle kurulur.
              reload()
            }}
          />
        </div>
      )
      break
  }

  return (
    <PanelSurface>
      {messageHolder}
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Ayarlar
        </Typography.Title>
        <AppPanelCard>
          <Tabs
            activeKey={tab}
            onChange={(key) => {
              if (isSettingsTabKey(key)) setTab(key)
            }}
            items={SETTINGS_TABS.map((t) => ({ key: t.key, label: t.label }))}
          />
          {tab === 'company' ? (
            body
          ) : tab === 'security' ? (
            <SecurityTab />
          ) : tab === 'stock' ? (
            <StockSettingsTab
              onSaved={(notice) => {
                void messageApi.success(notice)
              }}
            />
          ) : tab === 'backup' ? (
            <BackupTab
              onSaved={(notice) => {
                void messageApi.success(notice)
              }}
            />
          ) : (
            <AuditLogTab />
          )}
        </AppPanelCard>
      </Space>
    </PanelSurface>
  )
}
